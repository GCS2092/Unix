import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useLocation, useSearchParams } from "react-router-dom"
import {
  purchaseOrdersApi, supplierPaymentsApi,
  type PurchaseOrderPayload, type PurchaseOrderRow, type PurchaseOrderStatus, type SupplierBalance,
} from "../../api/purchases"
import { suppliersApi, type SupplierRow } from "../../api/suppliers"
import type { Product } from "../../types"
import { formatPrice } from "../../lib/format"
import { getErrorMessage } from "../../lib/errors"
import { saveBlob } from "../../lib/download"
import { toast } from "../../stores/toastStore"
import { confirmAction } from "../../stores/confirmStore"
import { EmptyState, ErrorState } from "../../components/States"
import { ListSkeleton } from "../../components/Skeleton"
import Button from "../../components/Button"
import { Drawer, IconButton, PageHeader, Pill, StatCard, Svg, Tabs, type Tone } from "../../components/admin/ui"
import { inputClass } from "../../components/admin/adminStyles"
import { buttonClass } from "../../components/buttonStyles"
import { Avatar, Field, FormSection, InlineEmpty, ProductSearch, ProgressBar } from "../../components/admin/purchasingUi"
import { ICON, textInput } from "../../components/admin/purchasingShared"

const KEY = ["admin-purchase-orders"]
const PAY_KEY = ["admin-supplier-payments"]
const SUP_KEY = ["admin-suppliers"]

const STATUS_TONE: Record<PurchaseOrderStatus, Tone> = {
  draft: "neutral",
  sent: "info",
  partially_received: "warn",
  received: "success",
  cancelled: "neutral",
}

/* Couleur du liseré gauche de chaque ligne de la liste */
const STATUS_EDGE: Record<PurchaseOrderStatus, string> = {
  draft: "border-l-slate-300",
  sent: "border-l-primary",
  partially_received: "border-l-amber-500",
  received: "border-l-emerald-500",
  cancelled: "border-l-slate-300",
}

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: "", label: "Tous les statuts" },
  { value: "draft", label: "Brouillons" },
  { value: "sent", label: "Envoyés" },
  { value: "partially_received", label: "Réception partielle" },
  { value: "received", label: "Reçus" },
  { value: "cancelled", label: "Annulés" },
]

function fmtDate(d?: string | null): string {
  if (!d) return "—"
  const t = new Date(d)
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })
}

function receivedPct(o: { units_ordered?: number | null; units_received?: number | null }): number {
  return o.units_ordered ? ((o.units_received ?? 0) / o.units_ordered) * 100 : 0
}

function poMessage(o: PurchaseOrderRow): string {
  const s = o.supplier
  const date = fmtDate(o.order_date)
  const count = o.items?.length ?? o.items_count ?? 0
  const units = o.units_ordered ?? 0
  return `Bonjour${s?.contact_name ? ` ${s.contact_name}` : ""}, voici notre bon de commande ${o.reference}${date && date !== "—" ? ` du ${date}` : ""} : ${count} article(s), ${units} unité(s), total ${formatPrice(o.total_amount)}. Merci de confirmer la disponibilité et le délai de livraison.`
}

/* ------------------------------------------------------------------ */
/* Formulaire de bon de commande                                       */
/* ------------------------------------------------------------------ */

interface LineDraft {
  product_id: number
  product_name: string
  quantity_ordered: number
  unit_cost: number | null
  supplier_sku: string
  cost_custom?: boolean
  sku_custom?: boolean
}

function OrderForm({ suppliers, initial, onDone }: { suppliers: SupplierRow[]; initial?: PurchaseOrderRow; onDone: () => void }) {
  const queryClient = useQueryClient()
  const activeSuppliers = suppliers.filter((s) => s.is_active)
  const [supplierId, setSupplierId] = useState<number | "">(initial?.supplier?.id ?? "")
  const [orderDate, setOrderDate] = useState(initial?.order_date ?? new Date().toISOString().slice(0, 10))
  const [expectedDate, setExpectedDate] = useState(initial?.expected_date ?? "")
  const [notes, setNotes] = useState(initial?.notes ?? "")
  const [lines, setLines] = useState<LineDraft[]>(() =>
    (initial?.items ?? []).map((i) => ({
      product_id: i.product_id ?? 0,
      product_name: i.product_name ?? `Produit #${i.product_id}`,
      quantity_ordered: i.quantity_ordered,
      unit_cost: i.unit_cost,
      supplier_sku: i.supplier_sku ?? "",
      cost_custom: false,
      sku_custom: false,
    })).filter((l) => l.product_id > 0),
  )

  const supplier = suppliers.find((s) => s.id === supplierId)
  const linked = useMemo(() => new Set(lines.map((l) => l.product_id)), [lines])

  function addProduct(p: Product) {
    const link = supplier?.products.find((sp) => sp.id === p.id)
    setLines((ls) => [...ls, {
      product_id: p.id,
      product_name: p.name,
      quantity_ordered: 1,
      unit_cost: link?.cost_price ?? null,
      supplier_sku: link?.supplier_sku ?? "",
      cost_custom: false,
      sku_custom: false,
    }])
  }

  const patchLine = (idx: number, p: Partial<LineDraft>) => setLines((ls) => ls.map((x, i) => (i === idx ? {
    ...x,
    ...p,
    ...(p.unit_cost !== undefined ? { cost_custom: true } : {}),
    ...(p.supplier_sku !== undefined ? { sku_custom: true } : {}),
  } : x)))

  function chooseSupplier(id: number | "") {
    setSupplierId(id)
    const s = suppliers.find((x) => x.id === id)
    setLines((ls) => ls.map((l) => {
      const link = s?.products.find((sp) => sp.id === l.product_id)
      return {
        ...l,
        unit_cost: l.cost_custom ? l.unit_cost : link?.cost_price ?? null,
        supplier_sku: l.sku_custom ? l.supplier_sku : link?.supplier_sku ?? "",
      }
    }))
  }

  const total = lines.reduce((sum, l) => sum + l.quantity_ordered * (l.unit_cost ?? 0), 0)
  const missingCost = lines.some((l) => l.unit_cost === null)

  const save = useMutation({
    mutationFn: () => {
      const payload: PurchaseOrderPayload = {
        supplier_id: Number(supplierId),
        order_date: orderDate,
        expected_date: expectedDate || null,
        notes: notes.trim() || null,
        items: lines.map((l) => ({
          product_id: l.product_id,
          quantity_ordered: l.quantity_ordered,
          unit_cost: l.unit_cost,
          supplier_sku: l.supplier_sku.trim() === "" ? null : l.supplier_sku.trim(),
        })),
      }
      return initial ? purchaseOrdersApi.update(initial.id, payload) : purchaseOrdersApi.create(payload)
    },
    onSuccess: async () => {
      toast.success(initial ? "Bon de commande mis à jour." : "Bon de commande créé (brouillon).")
      await queryClient.invalidateQueries({ queryKey: KEY })
      onDone()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const valid = supplierId !== "" && orderDate !== "" && lines.length > 0
    && lines.every((l) => Number.isInteger(l.quantity_ordered) && l.quantity_ordered >= 1)

  return (
    <form
      data-tour="po-form"
      className="space-y-4 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6"
      onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate() }}
    >
      <h2 className="text-lg font-bold">{initial ? `Modifier ${initial.reference}` : "Nouveau bon de commande"}</h2>

      <FormSection icon={ICON.truck} title="Fournisseur et dates">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Fournisseur *">
            <select className={textInput} value={supplierId} onChange={(e) => chooseSupplier(e.target.value === "" ? "" : Number(e.target.value))}>
              <option value="">Choisir…</option>
              {activeSuppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}{s.reference_prefix ? ` (${s.reference_prefix})` : ""}</option>
              ))}
            </select>
          </Field>
          <Field label="Date de commande *">
            <input type="date" className={textInput} value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
          </Field>
          <Field label="Livraison prévue">
            <input type="date" className={textInput} value={expectedDate} min={orderDate} onChange={(e) => setExpectedDate(e.target.value)} />
          </Field>
        </div>
      </FormSection>

      <FormSection icon={ICON.box} title="Produits commandés" hint={supplier ? "Prix d'achat et référence fournisseur sont repris de la fiche fournisseur quand le produit y est lié ; tu peux quand même corriger une ligne." : "Choisis d'abord un fournisseur pour pré-remplir prix et références."}>
        <div className="space-y-3">
          {lines.length === 0 ? (
            <InlineEmpty icon={ICON.box} title="Aucun produit" text="Cherche un produit ci-dessous pour l'ajouter au bon." />
          ) : (
            <ul className="space-y-2">
              {lines.map((l, idx) => (
                <li key={l.product_id} className="rounded-xl border border-line bg-surface p-3">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{l.product_name}</span>
                    <span className="shrink-0 text-sm font-bold text-primary">{formatPrice(l.quantity_ordered * (l.unit_cost ?? 0))}</span>
                    <IconButton label="Retirer la ligne" danger onClick={() => setLines((ls) => ls.filter((_, i) => i !== idx))}><Svg d={ICON.trash} className="h-4 w-4" /></IconButton>
                  </div>
                  <div className="mt-2 grid grid-cols-2 items-end gap-2 min-[560px]:grid-cols-3">
                    <Field label="Quantité">
                      <input type="number" min={1} step={1} inputMode="numeric" className={textInput} value={l.quantity_ordered}
                        onChange={(e) => patchLine(idx, { quantity_ordered: Number(e.target.value) })} />
                    </Field>
                    <Field label="Prix d'achat (FCFA)">
                      <input type="number" min={0} step={1} inputMode="numeric" className={textInput} value={l.unit_cost ?? ""} placeholder="—"
                        onChange={(e) => patchLine(idx, { unit_cost: e.target.value === "" ? null : Number(e.target.value) })} />
                    </Field>
                    <Field label="Réf. fournisseur" className="col-span-2 min-[560px]:col-span-1">
                      <input type="text" className={textInput} value={l.supplier_sku} maxLength={100} placeholder="—"
                        onChange={(e) => patchLine(idx, { supplier_sku: e.target.value })} />
                    </Field>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <ProductSearch onPick={addProduct} exclude={linked} placeholder="Ajouter un produit (nom)" />
        </div>
      </FormSection>

      <Field label="Notes" hint="Conditions, délai de paiement, référence externe…">
        <textarea rows={2} className={textInput} value={notes} maxLength={5000} onChange={(e) => setNotes(e.target.value)} />
      </Field>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <div>
          <p className="text-xs text-muted">Total estimé</p>
          <p className="money text-xl font-extrabold">{formatPrice(total)}</p>
          {missingCost && <p className="text-xs text-amber-700">Certains prix d'achat manquent.</p>}
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={onDone}>Annuler</Button>
          <Button type="submit" loading={save.isPending} disabled={!valid}>{initial ? "Enregistrer" : "Créer le brouillon"}</Button>
        </div>
      </div>
    </form>
  )
}

/* ------------------------------------------------------------------ */
/* Réception                                                           */
/* ------------------------------------------------------------------ */

function ReceiveForm({ order, onDone }: { order: PurchaseOrderRow; onDone: () => void }) {
  const lines = (order.items ?? []).filter((i) => i.remaining > 0)
  const [qty, setQty] = useState<Record<number, number>>(() => Object.fromEntries(lines.map((i) => [i.id, i.remaining])))
  const [note, setNote] = useState("")
  const qc = useQueryClient()

  const payload = lines
    .map((i) => ({ item_id: i.id, quantity: qty[i.id] ?? 0 }))
    .filter((l) => l.quantity > 0)
  const units = payload.reduce((s, l) => s + l.quantity, 0)

  const receive = useMutation({
    mutationFn: () => purchaseOrdersApi.receive(order.id, payload, note.trim() || undefined),
    onSuccess: async (res) => {
      toast.success(res.status === "received" ? "Réception complète : le bon est soldé." : "Réception enregistrée, stock mis à jour.")
      await qc.invalidateQueries({ queryKey: KEY })
      await qc.invalidateQueries({ queryKey: ["admin-stock"] })
      onDone()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  return (
    <div data-tour="po-receive" className="rounded-xl border border-primary/30 bg-primary/5 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold">Réceptionner des marchandises</p>
          <p className="text-xs text-muted">Indique ce que tu as réellement reçu. Le stock est mis à jour à la validation.</p>
        </div>
        <button type="button" className="text-xs font-semibold text-primary hover:underline"
          onClick={() => setQty(Object.fromEntries(lines.map((i) => [i.id, i.remaining])))}>
          Tout recevoir
        </button>
      </div>
      <ul className="space-y-2">
        {lines.map((i) => (
          <li key={i.id} className="flex items-center gap-3 rounded-lg bg-surface px-3 py-2 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{i.product_name}</span>
              <span className="block text-xs text-muted">Commandé {i.quantity_ordered} · déjà reçu {i.quantity_received} · reste {i.remaining}</span>
            </span>
            <input
              type="number" min={0} max={i.remaining} step={1} inputMode="numeric" aria-label={`Quantité reçue : ${i.product_name}`}
              className={`${inputClass} !w-24 text-right`} value={qty[i.id] ?? 0}
              onChange={(e) => setQty((q) => ({ ...q, [i.id]: Math.min(i.remaining, Math.max(0, Number(e.target.value) || 0)) }))}
            />
          </li>
        ))}
      </ul>
      <input
        type="text" className={`${inputClass} mt-3`} value={note} maxLength={500}
        placeholder="Note (ex. bon de livraison n° …)" onChange={(e) => setNote(e.target.value)}
      />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted"><span className="font-bold text-ink">{units}</span> unité(s) à entrer en stock</p>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={onDone}>Fermer</Button>
          <Button type="button" loading={receive.isPending} disabled={payload.length === 0} onClick={() => receive.mutate()}>Valider la réception</Button>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Détail d'un bon                                                     */
/* ------------------------------------------------------------------ */

const STEPS = ["Brouillon", "Envoyé", "Reçu"]

function StatusStepper({ status }: { status: PurchaseOrderStatus }) {
  if (status === "cancelled") {
    return <p className="rounded-lg bg-page px-3 py-2 text-sm font-medium text-muted">Ce bon a été annulé.</p>
  }
  const current = status === "draft" ? 0 : status === "received" ? 2 : 1
  const labels = [...STEPS]
  if (status === "partially_received") labels[1] = "Réception partielle"
  return (
    <ol data-tour="po-stepper" className="flex items-center gap-2" aria-label="Avancement du bon">
      {labels.map((label, i) => {
        const done = i < current || status === "received"
        const active = i === current
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center gap-2 last:flex-none">
            <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${done ? "bg-emerald-500 text-white" : active ? "bg-primary text-white ring-4 ring-primary/15" : "bg-line text-muted"}`}>
              {done ? <Svg d={ICON.check} className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className={`truncate text-xs font-semibold ${active || done ? "text-ink" : "text-muted"}`}>{label}</span>
            {i < labels.length - 1 && <span className={`h-0.5 min-w-4 flex-1 rounded-full ${i < current ? "bg-emerald-500" : "bg-line"}`} />}
          </li>
        )
      })}
    </ol>
  )
}

function OrderDetail({ order, suppliers, onChanged }: { order: PurchaseOrderRow; suppliers: SupplierRow[]; onChanged: () => void }) {
  const [mode, setMode] = useState<"view" | "receive">("view")
  const [edit, setEdit] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const qc = useQueryClient()

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: KEY })
    onChanged()
  }

  const send = useMutation({
    mutationFn: () => purchaseOrdersApi.send(order.id),
    onSuccess: async (res) => {
      const emailed = res.meta?.emailed
      if (emailed === "queued") toast.success("Bon envoyé — e-mail avec PDF parti chez le fournisseur.")
      else if (emailed === "no_email") toast.success("Bon envoyé (pas d'e-mail fournisseur : envoyez le PDF manuellement).")
      else if (emailed === "failed") toast.error("Bon envoyé, mais l'e-mail a échoué : envoyez le PDF manuellement.")
      else toast.success("Bon envoyé au fournisseur.")
      await refresh()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })
  const cancel = useMutation({
    mutationFn: () => purchaseOrdersApi.cancel(order.id),
    onSuccess: async () => { toast.success("Bon annulé."); await refresh() },
    onError: (e) => toast.error(getErrorMessage(e)),
  })
  const remove = useMutation({
    mutationFn: () => purchaseOrdersApi.remove(order.id),
    onSuccess: async () => { toast.success("Brouillon supprimé."); await refresh() },
    onError: (e) => toast.error(getErrorMessage(e)),
  })
  const resendEmail = useMutation({
    mutationFn: () => purchaseOrdersApi.email(order.id),
    onSuccess: async (res) => {
      const emailed = res.meta?.emailed
      if (emailed === "queued") toast.success("E-mail renvoyé — PDF joint chez le fournisseur.")
      else if (emailed === "no_email") toast.error("Ce fournisseur n’a pas d’e-mail : utilisez WhatsApp ou le PDF.")
      else if (emailed === "failed") toast.error("Envoi impossible : vérifie la configuration mail et réessaie.")
      else toast.success("E-mail renvoyé.")
      await refresh()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  async function downloadPdf() {
    if (pdfBusy) return
    setPdfBusy(true)
    try {
      const res = await purchaseOrdersApi.pdf(order.id)
      saveBlob(res.data, `${order.reference}.pdf`)
      toast.success("PDF du bon téléchargé.")
    } catch (e) {
      toast.error(getErrorMessage(e))
    } finally {
      setPdfBusy(false)
    }
  }

  async function handleCancel() {
    const { ok } = await confirmAction({
      title: `Annuler le bon ${order.reference} ?`,
      message: order.units_received
        ? "Des marchandises ont déjà été réceptionnées : le stock ne sera pas modifié, mais le bon ne comptera plus dans les dettes pour le reste."
        : "Le bon ne comptera plus dans les dettes fournisseur.",
      confirmLabel: "Annuler le bon",
      danger: true,
    })
    if (ok) cancel.mutate()
  }

  async function handleDelete() {
    const { ok } = await confirmAction({
      title: `Supprimer le brouillon ${order.reference} ?`,
      message: "Cette action est définitive.",
      confirmLabel: "Supprimer",
      danger: true,
    })
    if (ok) remove.mutate()
  }

  if (edit) {
    return <OrderForm suppliers={suppliers} initial={order} onDone={() => { setEdit(false); void refresh() }} />
  }

  const canSend = order.status === "draft"
  const canCancel = order.status === "draft" || order.status === "sent"
  const canReceive = order.status === "sent" || order.status === "partially_received"
  const items = order.items ?? []
  const pct = receivedPct(order)

  return (
    <div className="space-y-5 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={order.supplier?.name ?? order.reference} className="h-12 w-12 text-sm" />
          <div className="min-w-0">
            <p className="font-mono text-lg font-bold leading-tight">{order.reference}</p>
            <p className="truncate text-sm text-muted">{order.supplier?.name ?? "Fournisseur inconnu"}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted">Montant du bon</p>
          <p className="money text-2xl font-extrabold">{formatPrice(order.total_amount)}</p>
          {order.received_amount !== undefined && order.received_amount !== order.total_amount && (
            <p className="text-xs text-muted">dont reçu : {formatPrice(order.received_amount)}</p>
          )}
        </div>
      </div>

      <StatusStepper status={order.status} />

      <dl className="grid grid-cols-2 gap-3 rounded-xl bg-page/60 p-3 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-muted">Commandé le</dt><dd className="font-semibold">{fmtDate(order.order_date)}</dd></div>
        <div><dt className="text-xs text-muted">Livraison prévue</dt><dd className="font-semibold">{fmtDate(order.expected_date)}</dd></div>
        <div><dt className="text-xs text-muted">Créé par</dt><dd className="truncate font-semibold">{order.created_by ?? "—"}</dd></div>
        <div>
          <dt className="text-xs text-muted">Réception</dt>
          <dd className="font-semibold">{order.units_received ?? 0} / {order.units_ordered ?? 0} u.</dd>
          <ProgressBar value={pct} tone={pct >= 100 ? "success" : "warn"} className="mt-1" />
        </div>
      </dl>

      {order.notes && <p className="rounded-lg border-l-4 border-primary/40 bg-page/60 px-3 py-2 text-sm text-muted">{order.notes}</p>}

      {mode === "receive" ? (
        <ReceiveForm order={order} onDone={() => { setMode("view"); void refresh() }} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-page text-left text-xs text-muted">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Produit</th>
                <th className="px-3 py-2.5 text-right font-semibold">Commandé</th>
                <th className="px-3 py-2.5 font-semibold">Reçu</th>
                <th className="px-3 py-2.5 text-right font-semibold">Prix d'achat</th>
                <th className="px-3 py-2.5 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/70">
              {items.map((i) => {
                const rp = i.quantity_ordered ? (i.quantity_received / i.quantity_ordered) * 100 : 0
                return (
                  <tr key={i.id}>
                    <td className="px-3 py-2.5">
                      {i.product_slug
                        ? <Link to={`/admin/boutique/produits?q=${encodeURIComponent(i.product_name ?? "")}`} className="font-medium hover:text-primary">{i.product_name}</Link>
                        : <span className="font-medium">{i.product_name ?? `Produit #${i.product_id}`}</span>}
                      {i.supplier_sku && <span className="ml-2 font-mono text-xs text-muted">{i.supplier_sku}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold">{i.quantity_ordered}</td>
                    <td className="w-36 px-3 py-2.5">
                      <span className="text-xs text-muted">{i.quantity_received} / {i.quantity_ordered}{i.remaining > 0 ? ` · reste ${i.remaining}` : ""}</span>
                      <ProgressBar value={rp} tone={rp >= 100 ? "success" : "warn"} className="mt-1" />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">{i.unit_cost === null ? "—" : formatPrice(i.unit_cost)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">{formatPrice(i.line_total)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <div data-tour="po-actions" className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/admin/boutique/achats/${order.id}/bon`} data-tour="po-print" className={buttonClass({ variant: "secondary", size: "sm" })}>
            <Svg d={ICON.print} className="h-4 w-4" /> Bon à imprimer
          </Link>
          <Button type="button" size="sm" variant="secondary" loading={pdfBusy} onClick={() => void downloadPdf()}>
            <Svg d={ICON.file} className="h-4 w-4" /> PDF
          </Button>
          <Button
            type="button" size="sm" variant="secondary" loading={resendEmail.isPending}
            disabled={!order.supplier?.email}
            title={order.supplier?.email ? `Envoyer à ${order.supplier.email}` : "Aucun e-mail fournisseur"}
            onClick={() => resendEmail.mutate()}
          >
            <Svg d={ICON.mail} className="h-4 w-4" /> {order.status === "draft" ? "Envoyer" : "Renvoyer l’e-mail"}
          </Button>
          {order.supplier?.phone && (
            <a
              href={`https://wa.me/${order.supplier.phone.replace(/\D/g, "").replace(/^00/, "")}?text=${encodeURIComponent(poMessage(order))}`}
              target="_blank" rel="noopener noreferrer"
              className={buttonClass({ variant: "secondary", size: "sm" })}
            >
              <Svg d={ICON.phone} className="h-4 w-4" /> WhatsApp
            </a>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {order.editable && (
            <>
              <Button type="button" size="sm" variant="secondary" onClick={() => setEdit(true)}>Modifier</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => void handleDelete()} loading={remove.isPending}>Supprimer</Button>
            </>
          )}
          {canCancel && <Button type="button" size="sm" variant="secondary" onClick={() => void handleCancel()} loading={cancel.isPending}>Annuler le bon</Button>}
          {canReceive && mode === "view" && <Button type="button" size="sm" onClick={() => setMode("receive")}><Svg d={ICON.box} className="h-4 w-4" /> Réceptionner</Button>}
          {canSend && <Button type="button" size="sm" onClick={() => send.mutate()} loading={send.isPending}><Svg d={ICON.send} className="h-4 w-4" /> Envoyer au fournisseur</Button>}
        </div>
      </div>

      {(order.receipts?.length ?? 0) > 0 && (
        <div>
          <p className="mb-2 text-sm font-bold">Historique des réceptions</p>
          <ol className="space-y-3 border-l-2 border-line pl-4">
            {order.receipts!.map((r) => (
              <li key={r.id} className="relative text-sm">
                <span className="absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-4 ring-surface" />
                <p className="font-semibold">{r.items.reduce((s, i) => s + i.quantity, 0)} unité(s) reçue(s)</p>
                <p className="text-xs text-muted">
                  {r.created_at ? fmtDate(r.created_at) : ""}{r.received_by ? ` · ${r.received_by}` : ""}{r.note ? ` · « ${r.note} »` : ""}
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Paiements et dettes                                                 */
/* ------------------------------------------------------------------ */

function PaymentForm({ suppliers, balances, onDone }: { suppliers: SupplierRow[]; balances: SupplierBalance[]; onDone: () => void }) {
  const qc = useQueryClient()
  const [supplierId, setSupplierId] = useState<number | "">(balances.find((b) => b.balance > 0)?.supplier_id ?? balances[0]?.supplier_id ?? "")
  const [amount, setAmount] = useState("")
  const [method, setMethod] = useState("")
  const [paidAt, setPaidAt] = useState(new Date().toISOString().slice(0, 10))
  const [note, setNote] = useState("")
  const [orderId, setOrderId] = useState<number | "">("")

  const orders = useQuery({
    queryKey: ["admin-po-for-payment", supplierId],
    queryFn: () => purchaseOrdersApi.list({ supplier_id: Number(supplierId) }),
    enabled: supplierId !== "",
    staleTime: 15_000,
  })
  const poOptions = (orders.data?.data ?? []).filter((o) => o.status === "sent" || o.status === "partially_received")
  const balance = balances.find((b) => b.supplier_id === supplierId)

  const save = useMutation({
    mutationFn: () => supplierPaymentsApi.create({
      supplier_id: Number(supplierId),
      purchase_order_id: orderId === "" ? null : Number(orderId),
      amount: Number(amount),
      method: method.trim() || null,
      paid_at: paidAt || null,
      note: note.trim() || null,
    }),
    onSuccess: async () => {
      toast.success("Paiement enregistré.")
      await qc.invalidateQueries({ queryKey: PAY_KEY })
      onDone()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const valid = supplierId !== "" && Number.isInteger(Number(amount)) && Number(amount) > 0

  return (
    <form data-tour="dt-form" className="space-y-4 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6" onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate() }}>
      <h2 className="text-lg font-bold">Enregistrer un paiement</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Fournisseur *">
          <select className={textInput} value={supplierId} onChange={(e) => { setSupplierId(e.target.value === "" ? "" : Number(e.target.value)); setOrderId("") }}>
            <option value="">Choisir…</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Montant (FCFA) *" hint={balance ? `Reste dû : ${formatPrice(balance.balance)}` : undefined}>
          <input type="number" min={1} step={1} inputMode="numeric" className={textInput} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="ex. 150000" />
        </Field>
        {balance && balance.balance > 0 && (
          <div className="sm:col-span-2 -mt-1">
            <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={() => setAmount(String(balance.balance))}>
              Solder la dette ({formatPrice(balance.balance)})
            </button>
          </div>
        )}
        <Field label="Date du paiement">
          <input type="date" className={textInput} value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
        </Field>
        <Field label="Moyen de paiement" hint="Espèces, virement, mobile money…">
          <input type="text" className={textInput} value={method} maxLength={50} onChange={(e) => setMethod(e.target.value)} placeholder="ex. virement" />
        </Field>
      </div>
      {supplierId !== "" && (
        <Field label="Bon de commande concerné" hint="Laisse « Paiement global » pour une avance ou un règlement groupé.">
          <select className={textInput} value={orderId} onChange={(e) => setOrderId(e.target.value === "" ? "" : Number(e.target.value))}>
            <option value="">Paiement global</option>
            {poOptions.map((o) => <option key={o.id} value={o.id}>{o.reference} : {formatPrice(o.total_amount)}</option>)}
          </select>
        </Field>
      )}
      <Field label="Note">
        <input type="text" className={textInput} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="ex. acompte 50 %" />
      </Field>
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button type="button" variant="secondary" onClick={onDone}>Annuler</Button>
        <Button type="submit" loading={save.isPending} disabled={!valid}>Enregistrer le paiement</Button>
      </div>
    </form>
  )
}

function DebtsTab({ suppliers }: { suppliers: SupplierRow[] }) {
  const qc = useQueryClient()
  const [paying, setPaying] = useState(false)

  const balances = useQuery({ queryKey: [...PAY_KEY, "balances"], queryFn: supplierPaymentsApi.balances, staleTime: 15_000 })
  const payments = useQuery({ queryKey: [...PAY_KEY, "list"], queryFn: () => supplierPaymentsApi.list(), staleTime: 15_000 })

  const remove = useMutation({
    mutationFn: (id: number) => supplierPaymentsApi.remove(id),
    onSuccess: async () => {
      toast.success("Paiement supprimé.")
      await qc.invalidateQueries({ queryKey: PAY_KEY })
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const totals = useMemo(() => (balances.data ?? []).reduce(
    (acc, b) => ({ ordered: acc.ordered + b.ordered, paid: acc.paid + b.paid, balance: acc.balance + b.balance, owed: acc.owed + (b.balance > 0 ? 1 : 0) }),
    { ordered: 0, paid: 0, balance: 0, owed: 0 },
  ), [balances.data])

  return (
    <div className="space-y-5">
      <div data-tour="dt-kpi" className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-3">
        <StatCard label="Total commandé" value={formatPrice(totals.ordered)} icon={ICON.file} tone="info" />
        <StatCard label="Total payé" value={formatPrice(totals.paid)} icon={ICON.check} tone="success" />
        <StatCard label="Reste à payer" value={formatPrice(totals.balance)} hint={totals.owed > 0 ? `${totals.owed} fournisseur(s) à régler` : "Tout est réglé"} icon={ICON.wallet} tone={totals.balance > 0 ? "warn" : "success"} />
      </div>

      {paying ? (
        <PaymentForm suppliers={suppliers} balances={balances.data ?? []} onDone={() => setPaying(false)} />
      ) : (
        <div className="flex justify-end">
          <Button type="button" data-tour="dt-payment" onClick={() => setPaying(true)}><Svg d={ICON.plus} className="h-4 w-4" /> Paiement fournisseur</Button>
        </div>
      )}

      {balances.isLoading && <ListSkeleton />}
      {balances.isError && <ErrorState error={balances.error} onRetry={() => void balances.refetch()} />}
      {balances.data && balances.data.length === 0 && !balances.isLoading && (
        <EmptyState message="Aucune dette pour l'instant." description="Les dettes apparaissent dès qu'un bon est envoyé à un fournisseur." />
      )}

      {balances.data && balances.data.length > 0 && (
        <ul data-tour="dt-balances" className="grid gap-3 lg:grid-cols-2">
          {balances.data.map((b) => {
            const pct = b.ordered > 0 ? (b.paid / b.ordered) * 100 : 0
            const tone: Tone = b.balance > 0 ? "warn" : "success"
            return (
              <li key={b.supplier_id} className="rounded-2xl border border-line bg-surface p-4 shadow-card">
                <div className="flex items-center gap-3">
                  <Avatar name={b.supplier} className="h-10 w-10 text-xs" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{b.supplier}</p>
                    <p className="text-xs text-muted">{b.orders_count} bon{b.orders_count > 1 ? "s" : ""}</p>
                  </div>
                  <div className="text-right">
                    <p className={`money text-lg font-extrabold ${b.balance > 0 ? "text-amber-700" : b.balance < 0 ? "text-emerald-700" : "text-muted"}`}>{formatPrice(b.balance)}</p>
                    <p className="text-xs text-muted">{b.balance < 0 ? "avance versée" : b.balance > 0 ? "reste dû" : "soldé"}</p>
                  </div>
                </div>
                <ProgressBar value={pct} tone={tone} className="mt-3" />
                <p className="mt-1.5 flex justify-between text-xs text-muted">
                  <span>Payé {formatPrice(b.paid)}</span>
                  <span>Commandé {formatPrice(b.ordered)}</span>
                </p>
              </li>
            )
          })}
        </ul>
      )}

      {(payments.data?.data.length ?? 0) > 0 && (
        <div data-tour="dt-payments">
          <p className="mb-2 text-sm font-bold">Derniers paiements</p>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface shadow-card">
            {payments.data!.data.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-500/10 text-emerald-700"><Svg d={ICON.arrowOut} className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{formatPrice(p.amount)} <span className="font-normal text-muted">à {p.supplier?.name}</span></span>
                  <span className="block text-xs text-muted">
                    {fmtDate(p.paid_at)}{p.purchase_order ? ` · ${p.purchase_order.reference}` : " · paiement global"}{p.created_by ? ` · ${p.created_by}` : ""}{p.note ? ` · « ${p.note} »` : ""}
                  </span>
                </span>
                {p.method && <Pill tone="neutral">{p.method}</Pill>}
                <IconButton label="Supprimer le paiement" danger onClick={async () => {
                  const { ok } = await confirmAction({ title: "Supprimer ce paiement ?", message: "Le solde du fournisseur sera recalculé.", confirmLabel: "Supprimer", danger: true })
                  if (ok) remove.mutate(p.id)
                }}><Svg d={ICON.trash} className="h-4 w-4" /></IconButton>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function AdminPurchasesPage() {
  const location = useLocation()
  const [, setSearchParams] = useSearchParams()
  const [tab, setTab] = useState<"orders" | "debts">("orders")
  const [status, setStatus] = useState("")
  const [supplierId, setSupplierId] = useState<number | "">(() => {
    const sid = Number(new URLSearchParams(location.search).get("supplier"))
    return Number.isInteger(sid) && sid > 0 ? sid : ""
  })
  const [q, setQ] = useState("")
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [creating, setCreating] = useState(() => new URLSearchParams(location.search).get("create") === "1")
  const [lastSearch, setLastSearch] = useState(location.search)

  if (location.search !== lastSearch) {
    setLastSearch(location.search)
    const params = new URLSearchParams(location.search)
    const sid = Number(params.get("supplier"))
    setSupplierId(Number.isInteger(sid) && sid > 0 ? sid : "")
    if (params.get("create") === "1") {
      setCreating(true)
      setTab("orders")
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    if (params.get("create") === "1") {
      params.delete("create")
      setSearchParams(params, { replace: true })
    }
  }, [location.search, setSearchParams])

  const suppliers = useQuery({ queryKey: SUP_KEY, queryFn: suppliersApi.list, staleTime: 30_000 })
  const supplierList = suppliers.data ?? []

  const orders = useQuery({
    queryKey: [...KEY, status, supplierId, q],
    queryFn: () => purchaseOrdersApi.list({ status: status || undefined, supplier_id: supplierId === "" ? undefined : supplierId, q: q || undefined }),
    staleTime: 10_000,
  })
  const everything = useQuery({
    queryKey: [...KEY, "all"],
    queryFn: () => purchaseOrdersApi.list({}),
    staleTime: 30_000,
  })
  const detail = useQuery({
    queryKey: [...KEY, "detail", selectedId],
    queryFn: () => purchaseOrdersApi.get(selectedId!),
    enabled: selectedId !== null,
  })

  const counts = useMemo(() => {
    const out: Record<string, { n: number; amount: number }> = {}
    for (const o of everything.data?.data ?? []) {
      const c = out[o.status] ?? { n: 0, amount: 0 }
      out[o.status] = { n: c.n + 1, amount: c.amount + o.total_amount }
    }
    return out
  }, [everything.data])

  const toggleStatus = (s: string) => setStatus((cur) => (cur === s ? "" : s))
  const hasFilter = status !== "" || supplierId !== "" || q.trim() !== ""
  const list = orders.data?.data ?? []

  return (
    <div className="space-y-5">
      <PageHeader
        title="Achats"
        subtitle="Bons de commande, réceptions de stock et dettes fournisseurs."
        actions={tab === "orders" ? (
          <Button type="button" data-tour="po-new" onClick={() => setCreating((v) => !v)}><Svg d={ICON.plus} className="h-4 w-4" /> Nouveau bon</Button>
        ) : undefined}
      />

      <Tabs
        tour="po-tabs"
        value={tab}
        onChange={(t) => { setTab(t); setCreating(false) }}
        items={[{ id: "orders", label: "Bons de commande" }, { id: "debts", label: "Dettes et paiements" }]}
      />

      {tab === "debts" ? (
        <DebtsTab suppliers={supplierList} />
      ) : (
        <>
          <div data-tour="po-kpi" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Brouillons" value={counts.draft?.n ?? 0} hint={formatPrice(counts.draft?.amount ?? 0)} icon={ICON.file} tone="neutral" active={status === "draft"} onClick={() => toggleStatus("draft")} />
            <StatCard label="Envoyés" value={counts.sent?.n ?? 0} hint="en attente de livraison" icon={ICON.send} tone="info" active={status === "sent"} onClick={() => toggleStatus("sent")} />
            <StatCard label="Réception partielle" value={counts.partially_received?.n ?? 0} hint="reste à recevoir" icon={ICON.truck} tone="warn" active={status === "partially_received"} onClick={() => toggleStatus("partially_received")} />
            <StatCard label="Reçus" value={counts.received?.n ?? 0} hint={formatPrice(counts.received?.amount ?? 0)} icon={ICON.check} tone="success" active={status === "received"} onClick={() => toggleStatus("received")} />
          </div>

          <div data-tour="po-filters" className="flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-52 flex-1">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted"><Svg d={ICON.search} className="h-4 w-4" /></span>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Référence ou fournisseur…" className={`${inputClass} pl-9`} />
            </div>
            <select className={`${inputClass} sm:w-auto`} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Statut">
              {STATUS_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
            <select className={`${inputClass} sm:w-auto`} value={supplierId} onChange={(e) => setSupplierId(e.target.value === "" ? "" : Number(e.target.value))} aria-label="Fournisseur">
              <option value="">Tous les fournisseurs</option>
              {supplierList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            {hasFilter && (
              <button type="button" className="min-h-[44px] whitespace-nowrap px-2 text-sm font-semibold text-primary hover:underline" onClick={() => { setStatus(""); setSupplierId(""); setQ("") }}>Réinitialiser</button>
            )}
          </div>

          {orders.isLoading && <ListSkeleton />}
          {orders.isError && <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />}
          {orders.data && list.length === 0 && !orders.isLoading && (
            <EmptyState
              message={hasFilter ? "Aucun bon ne correspond à ces filtres." : "Aucun bon de commande pour l'instant."}
              description={hasFilter ? undefined : "Crée un bon pour commander du stock à un fournisseur."}
              actionLabel={hasFilter ? undefined : "Nouveau bon"}
              onAction={hasFilter ? undefined : () => setCreating(true)}
            />
          )}

          {list.length > 0 && (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,440px)_minmax(0,1fr)]">
              <div className="min-w-0">
                <ul data-tour="po-list" className="space-y-3">
                  {list.map((o) => {
                    const selected = selectedId === o.id
                    const pct = receivedPct(o)
                    const hasUnits = o.units_ordered !== null && o.units_ordered !== undefined && o.units_ordered > 0
                    return (
                      <li key={o.id}>
                        <button
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setSelectedId(o.id)}
                          className={`flex w-full flex-col gap-3 rounded-2xl border border-l-4 bg-surface p-4 text-left shadow-card transition hover:border-primary/40 hover:shadow-card-lg ${STATUS_EDGE[o.status]} ${selected ? "border-primary/50" : "border-line"}`}
                        >
                          <span className="flex items-start gap-3">
                            <span className="hidden min-[420px]:block"><Avatar name={o.supplier?.name ?? o.reference} className="h-10 w-10 text-xs" /></span>
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-mono text-sm font-bold">{o.reference}</span>
                                <span className="truncate text-sm text-muted">{o.supplier?.name}</span>
                              </span>
                              <span className="mt-0.5 block text-xs text-muted">
                                {fmtDate(o.order_date)}{o.expected_date ? ` · livraison ${fmtDate(o.expected_date)}` : ""}
                              </span>
                            </span>
                            <span className="flex shrink-0 flex-col items-end gap-1">
                              <span className="money font-bold">{formatPrice(o.total_amount)}</span>
                              <Pill tone={STATUS_TONE[o.status]} dot>{o.status_label}</Pill>
                            </span>
                          </span>
                          {hasUnits && o.status !== "draft" && o.status !== "cancelled" && (
                            <span className="flex items-center gap-2">
                              <ProgressBar value={pct} tone={pct >= 100 ? "success" : "warn"} className="flex-1" />
                              <span className="text-xs text-muted">{o.units_received ?? 0}/{o.units_ordered} u.</span>
                            </span>
                          )}
                          <span className="mt-auto flex items-center justify-between text-xs text-muted">
                            <span>{selected ? "Bon affiché" : "Voir le détail"}</span>
                            <Svg d={ICON.chev} className={`h-4 w-4 shrink-0 transition-transform ${selected ? "rotate-90" : ""}`} />
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>

              <aside data-tour="po-detail" className="min-w-0">
                {!selectedId ? (
                  <div className="grid min-h-[280px] place-items-center rounded-2xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
                    Sélectionne un bon pour voir son détail, ses actions et sa réception.
                  </div>
                ) : detail.isLoading ? <ListSkeleton /> : detail.isError ? (
                  <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
                ) : detail.data ? (
                  <OrderDetail order={detail.data} suppliers={supplierList} onChanged={() => {}} />
                ) : null}
              </aside>
            </div>
          )}
        </>
      )}

      {tab === "orders" && creating && (
        <Drawer open onClose={() => setCreating(false)} title="Nouveau bon de commande">
          <OrderForm suppliers={supplierList} onDone={() => setCreating(false)} />
        </Drawer>
      )}
    </div>
  )
}