import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link } from "react-router-dom"
import {
  purchaseOrdersApi, supplierPaymentsApi,
  type PurchaseOrderPayload, type PurchaseOrderRow, type PurchaseOrderStatus, type SupplierBalance,
} from "../../api/purchases"
import { suppliersApi, type SupplierRow } from "../../api/suppliers"
import { accessoriesApi } from "../../api/accessories"
import type { Product } from "../../types"
import { formatPrice } from "../../lib/format"
import { getErrorMessage } from "../../lib/errors"
import { toast } from "../../stores/toastStore"
import { confirmAction } from "../../stores/confirmStore"
import { EmptyState, ErrorState } from "../../components/States"
import { ListSkeleton } from "../../components/Skeleton"
import Button from "../../components/Button"
import { PageHeader, Pill, Svg, type Tone } from "../../components/admin/ui"
import { inputClass, labelClass } from "../../components/admin/adminStyles"
import { buttonClass } from "../../components/buttonStyles"

const KEY = ["admin-purchase-orders"]
const PAY_KEY = ["admin-supplier-payments"]
const SUP_KEY = ["admin-suppliers"]

const I_SEARCH = "M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3"
const I_PLUS = "M12 5v14M5 12h14"
const I_TRASH = "M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"
const I_SEND = "M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"
const I_BOX = "M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8"
const I_PRINT = "M6 9V3h12v6M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v7H6z"

const STATUS_TONE: Record<PurchaseOrderStatus, Tone> = {
  draft: "neutral",
  sent: "info",
  partially_received: "warn",
  received: "success",
  cancelled: "neutral",
}

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: "", label: "Tous les statuts" },
  { value: "draft", label: "Brouillons" },
  { value: "sent", label: "Envoyés" },
  { value: "partially_received", label: "Réception partielle" },
  { value: "received", label: "Reçus" },
  { value: "cancelled", label: "Annulés" },
]

function useSuppliers() {
  return useQuery({ queryKey: SUP_KEY, queryFn: suppliersApi.list, staleTime: 30_000 })
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className={labelClass}>{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
}

const textInput = `${inputClass} mt-1`

interface LineDraft {
  product_id: number
  product_name: string
  quantity_ordered: number
  unit_cost: number | null
  supplier_sku: string
}

function OrderForm({
  suppliers, initial, onDone,
}: {
  suppliers: SupplierRow[]
  initial?: PurchaseOrderRow
  onDone: () => void
}) {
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
    })).filter((l) => l.product_id > 0),
  )
  const [q, setQ] = useState("")
  const [open, setOpen] = useState(false)

  const supplier = suppliers.find((s) => s.id === supplierId)
  const term = q.trim()
  const found = useQuery({
    queryKey: ["admin-product-search", term],
    queryFn: () => accessoriesApi.search(term),
    enabled: open && term.length > 0,
    staleTime: 15_000,
  })
  const linked = new Set(lines.map((l) => l.product_id))
  const options = (found.data ?? []).filter((p) => !linked.has(p.id) && p.kind !== "bundle")

  function costFor(productId: number): number | null {
    const p = supplier?.products.find((sp) => sp.id === productId)
    return p?.cost_price ?? null
  }

  function addProduct(p: Product) {
    setLines((ls) => [...ls, {
      product_id: p.id,
      product_name: p.name,
      quantity_ordered: 1,
      unit_cost: costFor(p.id),
      supplier_sku: supplier?.products.find((sp) => sp.id === p.id)?.supplier_sku ?? "",
    }])
    setQ("")
    setOpen(false)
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
      className="space-y-5 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6"
      onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate() }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Fournisseur *">
          <select className={textInput} value={supplierId} onChange={(e) => setSupplierId(e.target.value === "" ? "" : Number(e.target.value))}>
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

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Lignes de commande</p>
        {lines.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-page/50 px-4 py-5 text-center">
            <Svg d={I_BOX} className="mx-auto h-6 w-6 text-muted/60" />
            <p className="mt-2 text-sm font-medium">Aucun produit</p>
            <p className="text-xs text-muted">Cherche un produit ci-dessous pour l'ajouter au bon.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {lines.map((l, idx) => (
              <li key={l.product_id} className="rounded-xl border border-line bg-page/40 p-2.5">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{l.product_name}</span>
                  <IconBtn label="Retirer la ligne" onClick={() => setLines((ls) => ls.filter((_, i) => i !== idx))}><Svg d={I_TRASH} className="h-3.5 w-3.5" /></IconBtn>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <input
                    type="number" min={1} step={1} inputMode="numeric" className={inputClass}
                    value={l.quantity_ordered}
                    onChange={(e) => setLines((ls) => ls.map((x, i) => i === idx ? { ...x, quantity_ordered: Number(e.target.value) } : x))}
                  />
                  <input
                    type="number" min={0} step={1} inputMode="numeric" className={inputClass}
                    value={l.unit_cost ?? ""} placeholder="Prix d'achat"
                    onChange={(e) => setLines((ls) => ls.map((x, i) => i === idx ? { ...x, unit_cost: e.target.value === "" ? null : Number(e.target.value) } : x))}
                  />
                  <input
                    type="text" className={inputClass} value={l.supplier_sku} maxLength={100} placeholder="Réf. fournisseur"
                    onChange={(e) => setLines((ls) => ls.map((x, i) => i === idx ? { ...x, supplier_sku: e.target.value } : x))}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="relative mt-2">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted"><Svg d={I_SEARCH} className="h-4 w-4" /></span>
          <input
            type="search" value={q}
            onChange={(e) => { setQ(e.target.value); setOpen(true) }}
            onFocus={() => setOpen(true)}
            placeholder="Ajouter un produit… (nom)"
            className={`${inputClass} pl-9`}
          />
          {open && term.length > 0 && (
            <>
              <button type="button" aria-label="Fermer" className="fixed inset-0 z-10 cursor-default" onClick={() => setOpen(false)} />
              <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-line bg-surface shadow-xl">
                {found.isLoading && <li className="p-3 text-sm text-muted">Recherche…</li>}
                {found.isError && <li className="p-3 text-sm text-danger">Recherche impossible.</li>}
                {!found.isLoading && !found.isError && options.length === 0 && (
                  <li className="p-3 text-sm text-muted">Aucun produit trouvé pour « {term} ».</li>
                )}
                {options.slice(0, 12).map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => addProduct(p)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-black/5">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{p.name}</span>
                        <span className="block text-xs text-muted">
                          {formatPrice(p.price)}{p.stock !== undefined && ` · stock ${p.stock}`}
                        </span>
                      </span>
                      <Svg d={I_PLUS} className="h-4 w-4 flex-none text-primary" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      <Field label="Notes" hint="Conditions, délai de paiement, référence externe…">
        <textarea rows={2} className={textInput} value={notes} maxLength={5000} onChange={(e) => setNotes(e.target.value)} />
      </Field>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-sm text-muted">
          Total estimé : <span className="font-semibold text-ink">{formatPrice(total)}</span>
          {missingCost && <span className="ml-2 text-xs text-amber-700">(certains prix d'achat manquent)</span>}
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={onDone}>Annuler</Button>
          <Button type="submit" loading={save.isPending} disabled={!valid}>{initial ? "Enregistrer" : "Créer le brouillon"}</Button>
        </div>
      </div>
    </form>
  )
}

function IconBtn({ label, onClick, children, danger = false }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button
      type="button" aria-label={label} title={label} onClick={onClick}
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line text-muted transition hover:border-primary/40 hover:text-primary ${danger ? "hover:border-danger/40 hover:text-danger" : ""}`}
    >
      {children}
    </button>
  )
}

function ReceiveForm({ order, onDone }: { order: PurchaseOrderRow; onDone: () => void }) {
  const [qty, setQty] = useState<Record<number, number>>(() =>
    Object.fromEntries((order.items ?? []).filter((i) => i.remaining > 0).map((i) => [i.id, i.remaining])),
  )
  const [note, setNote] = useState("")
  const qc = useQueryClient()

  const lines = (order.items ?? []).filter((i) => i.remaining > 0)
  const payload = lines
    .map((i) => ({ item_id: i.id, quantity: qty[i.id] ?? 0 }))
    .filter((l) => l.quantity > 0)

  const receive = useMutation({
    mutationFn: () => purchaseOrdersApi.receive(order.id, payload, note.trim() || undefined),
    onSuccess: async (res) => {
      toast.success(res.status === "received" ? "Réception complète — bon reçu." : "Réception enregistrée, stock mis à jour.")
      await qc.invalidateQueries({ queryKey: KEY })
      await qc.invalidateQueries({ queryKey: ["admin-stock"] })
      onDone()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
      <p className="mb-2 text-sm font-semibold">Réceptionner des marchandises</p>
      <ul className="space-y-2">
        {lines.map((i) => (
          <li key={i.id} className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate">{i.product_name}</span>
            <span className="text-xs text-muted">reste {i.remaining}</span>
            <input
              type="number" min={0} max={i.remaining} step={1} inputMode="numeric"
              className={`${inputClass} !w-24`} value={qty[i.id] ?? 0}
              onChange={(e) => setQty((q) => ({ ...q, [i.id]: Math.min(i.remaining, Math.max(0, Number(e.target.value) || 0)) }))}
            />
          </li>
        ))}
      </ul>
      <input
        type="text" className={`${inputClass} mt-2`} value={note} maxLength={500}
        placeholder="Note (bon de livraison,BL n°…)" onChange={(e) => setNote(e.target.value)}
      />
      <div className="mt-2 flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>Fermer</Button>
        <Button type="button" loading={receive.isPending} disabled={payload.length === 0}
          onClick={() => receive.mutate()}>
          Valider la réception
        </Button>
      </div>
    </div>
  )
}

function OrderDetail({ order, suppliers, onChanged }: { order: PurchaseOrderRow; suppliers: SupplierRow[]; onChanged: () => void }) {
  const [mode, setMode] = useState<"view" | "receive">("view")
  const [edit, setEdit] = useState(false)
  const qc = useQueryClient()

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: KEY })
    onChanged()
  }

  const send = useMutation({
    mutationFn: () => purchaseOrdersApi.send(order.id),
    onSuccess: async () => { toast.success("Bon envoyé au fournisseur."); await refresh() },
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

  async function handleCancel() {
    const { ok } = await confirmAction({
      title: `Annuler le bon ${order.reference} ?`,
      message: order.units_received ? "Des marchandises ont déjà été réceptionnées : le stock ne sera pas modifié, mais le bon ne comptera plus dans les dettes pour le reste." : "Le bon ne comptera plus dans les dettes fournisseur.",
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

  return (
    <div className="space-y-4 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-lg font-bold">{order.reference}</p>
          <p className="text-sm text-muted">
            {order.supplier?.name} · {order.order_date}
            {order.expected_date && ` · livraison prévue ${order.expected_date}`}
            {order.created_by && ` · par ${order.created_by}`}
          </p>
        </div>
        <Pill tone={STATUS_TONE[order.status]}>{order.status_label}</Pill>
      </div>

      {order.notes && <p className="rounded-lg bg-page/60 px-3 py-2 text-sm text-muted">{order.notes}</p>}

      {mode === "receive" ? (
        <ReceiveForm order={order} onDone={() => { setMode("view"); void refresh() }} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="py-2 pr-3">Produit</th>
                <th className="py-2 pr-3 text-right">Commandé</th>
                <th className="py-2 pr-3 text-right">Reçu</th>
                <th className="py-2 pr-3 text-right">Reste</th>
                <th className="py-2 pr-3 text-right">Prix d'achat</th>
                <th className="py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {(order.items ?? []).map((i) => (
                <tr key={i.id} className="border-b border-line/60 last:border-0">
                  <td className="py-2 pr-3">
                    {i.product_slug
                      ? <Link to={`/admin/boutique/produits?q=${encodeURIComponent(i.product_name ?? "")}`} className="font-medium hover:text-primary">{i.product_name}</Link>
                      : <span className="font-medium">{i.product_name ?? `Produit #${i.product_id}`}</span>}
                    {i.supplier_sku && <span className="ml-2 text-xs text-muted">réf. {i.supplier_sku}</span>}
                  </td>
                  <td className="py-2 pr-3 text-right">{i.quantity_ordered}</td>
                  <td className="py-2 pr-3 text-right">{i.quantity_received}</td>
                  <td className="py-2 pr-3 text-right">{i.remaining}</td>
                  <td className="py-2 pr-3 text-right">{i.unit_cost === null ? "—" : formatPrice(i.unit_cost)}</td>
                  <td className="py-2 text-right font-medium">{formatPrice(i.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <p className="text-sm text-muted">
          Total : <span className="font-semibold text-ink">{formatPrice(order.total_amount)}</span>
          {order.received_amount !== undefined && order.received_amount !== order.total_amount && (
            <span className="ml-2 text-xs">(reçu : {formatPrice(order.received_amount)})</span>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Link to={`/admin/boutique/achats/${order.id}/bon`} className={buttonClass({ variant: "secondary", size: "sm" })}>
            <Svg d={I_PRINT} className="h-4 w-4" /> Bon à imprimer
          </Link>
          {order.editable && (
            <>
              <Button type="button" variant="secondary" onClick={() => setEdit(true)}>Modifier</Button>
              <Button type="button" variant="secondary" onClick={() => void handleDelete()} loading={remove.isPending}>Supprimer</Button>
            </>
          )}
          {canSend && <Button type="button" onClick={() => send.mutate()} loading={send.isPending}><Svg d={I_SEND} className="h-4 w-4" /> Envoyer</Button>}
          {canReceive && mode === "view" && <Button type="button" variant="secondary" onClick={() => setMode("receive")}>Réceptionner</Button>}
          {canCancel && <Button type="button" variant="secondary" onClick={() => void handleCancel()} loading={cancel.isPending}>Annuler le bon</Button>}
        </div>
      </div>

      {(order.receipts?.length ?? 0) > 0 && (
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Réceptions</p>
          <ul className="space-y-1 text-sm">
            {order.receipts!.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-x-3 text-muted">
                <span>{r.created_at ? new Date(r.created_at).toLocaleDateString("fr-FR") : ""}</span>
                <span>{r.received_by ?? ""}</span>
                {r.note && <span className="italic">« {r.note} »</span>}
                <span>{r.items.reduce((s, i) => s + i.quantity, 0)} unité(s)</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function PaymentForm({ suppliers, balances, onDone }: { suppliers: SupplierRow[]; balances: SupplierBalance[]; onDone: () => void }) {
  const qc = useQueryClient()
  const [supplierId, setSupplierId] = useState<number | "">(balances[0]?.supplier_id ?? "")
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
    <form
      className="space-y-4 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6"
      onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate() }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Fournisseur *">
          <select className={textInput} value={supplierId} onChange={(e) => { setSupplierId(e.target.value === "" ? "" : Number(e.target.value)); setOrderId("") }}>
            <option value="">Choisir…</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Montant (XOF) *" hint={balance ? `Dette actuelle : ${formatPrice(balance.balance)}` : undefined}>
          <input type="number" min={1} step={1} inputMode="numeric" className={textInput} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="ex. 150000" />
        </Field>
        <Field label="Date du paiement">
          <input type="date" className={textInput} value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
        </Field>
        <Field label="Moyen" hint="Espèces, virement, mobile money…">
          <input type="text" className={textInput} value={method} maxLength={50} onChange={(e) => setMethod(e.target.value)} placeholder="ex. virement" />
        </Field>
      </div>
      {supplierId !== "" && (
        <Field label="Bon de commande concerné" hint="Laisser vide pour un paiement global / avance.">
          <select className={textInput} value={orderId} onChange={(e) => setOrderId(e.target.value === "" ? "" : Number(e.target.value))}>
            <option value="">Paiement global</option>
            {poOptions.map((o) => <option key={o.id} value={o.id}>{o.reference} — {formatPrice(o.total_amount)}</option>)}
          </select>
        </Field>
      )}
      <Field label="Note">
        <input type="text" className={textInput} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="ex. acompte 50%" />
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
    (acc, b) => ({ ordered: acc.ordered + b.ordered, paid: acc.paid + b.paid, balance: acc.balance + b.balance, suppliers: acc.suppliers + (b.balance > 0 ? 1 : 0) }),
    { ordered: 0, paid: 0, balance: 0, suppliers: 0 },
  ), [balances.data])

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Total commandé" value={formatPrice(totals.ordered)} />
        <Stat label="Total payé" value={formatPrice(totals.paid)} />
        <Stat label="Reste à payer" value={formatPrice(totals.balance)} tone={totals.balance > 0 ? "warn" : "success"} />
      </div>

      {paying ? (
        <PaymentForm suppliers={suppliers} balances={balances.data ?? []} onDone={() => setPaying(false)} />
      ) : (
        <div className="flex justify-end">
          <Button type="button" onClick={() => setPaying(true)}><Svg d={I_PLUS} className="h-4 w-4" /> Paiement fournisseur</Button>
        </div>
      )}

      {balances.isLoading && <ListSkeleton />}
      {balances.isError && <ErrorState error={balances.error} onRetry={() => void balances.refetch()} />}
      {balances.data && balances.data.length === 0 && !balances.isLoading && (
        <EmptyState message="Aucune dette : aucun bon envoyé ou tous sont payés." />
      )}
      {balances.data && balances.data.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3">Fournisseur</th>
                <th className="px-4 py-3 text-right">Commandé</th>
                <th className="px-4 py-3 text-right">Payé</th>
                <th className="px-4 py-3 text-right">Reste dû</th>
                <th className="px-4 py-3 text-right">Bons</th>
              </tr>
            </thead>
            <tbody>
              {balances.data.map((b) => (
                <tr key={b.supplier_id} className="border-b border-line/60 last:border-0">
                  <td className="px-4 py-3 font-medium">{b.supplier}</td>
                  <td className="px-4 py-3 text-right">{formatPrice(b.ordered)}</td>
                  <td className="px-4 py-3 text-right">{formatPrice(b.paid)}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${b.balance > 0 ? "text-amber-700" : b.balance < 0 ? "text-emerald-700" : "text-muted"}`}>
                    {formatPrice(b.balance)}
                    {b.balance < 0 && <span className="ml-1 text-xs font-normal text-muted">(avance)</span>}
                  </td>
                  <td className="px-4 py-3 text-right text-muted">{b.orders_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(payments.data?.data.length ?? 0) > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Derniers paiements</p>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface shadow-card">
            {payments.data!.data.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <span className="font-semibold">{formatPrice(p.amount)}</span>
                <span>{p.supplier?.name}</span>
                {p.purchase_order && <span className="text-muted">{p.purchase_order.reference}</span>}
                <span className="text-muted">{p.paid_at}</span>
                {p.method && <Pill tone="neutral">{p.method}</Pill>}
                {p.note && <span className="text-muted italic">« {p.note} »</span>}
                <span className="ml-auto flex items-center gap-2">
                  {p.created_by && <span className="text-xs text-muted">{p.created_by}</span>}
                  <IconBtn label="Supprimer le paiement" danger onClick={async () => {
                    const { ok } = await confirmAction({ title: "Supprimer ce paiement ?", message: "Le solde du fournisseur sera recalculé.", confirmLabel: "Supprimer", danger: true })
                    if (ok) remove.mutate(p.id)
                  }}><Svg d={I_TRASH} className="h-3.5 w-3.5" /></IconBtn>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function Stat({ label, value, tone = "neutral" }: { label: string; value: string; tone?: Tone }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3 shadow-card">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 text-xl font-bold ${tone === "warn" ? "text-amber-700" : tone === "success" ? "text-emerald-700" : "text-ink"}`}>{value}</p>
    </div>
  )
}

export default function AdminPurchasesPage() {
  const [tab, setTab] = useState<"orders" | "debts">("orders")
  const [status, setStatus] = useState("")
  const [supplierId, setSupplierId] = useState<number | "">("")
  const [q, setQ] = useState("")
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [creating, setCreating] = useState(false)

  const suppliers = useSuppliers()
  const supplierList = suppliers.data ?? []

  const orders = useQuery({
    queryKey: [...KEY, status, supplierId, q],
    queryFn: () => purchaseOrdersApi.list({ status: status || undefined, supplier_id: supplierId === "" ? undefined : supplierId, q: q || undefined }),
    staleTime: 10_000,
  })
  const detail = useQuery({
    queryKey: [...KEY, "detail", selectedId],
    queryFn: () => purchaseOrdersApi.get(selectedId!),
    enabled: selectedId !== null,
  })

  return (
    <div className="space-y-5">
      <PageHeader
        title="Achats"
        subtitle="Bons de commande, réceptions de stock et dettes fournisseurs."
        actions={tab === "orders" && !creating ? (
          <Button type="button" onClick={() => setCreating(true)}><Svg d={I_PLUS} className="h-4 w-4" /> Nouveau bon</Button>
        ) : undefined}
      />

      <div className="flex gap-1 rounded-xl border border-line bg-surface p-1 shadow-card w-fit">
        {([["orders", "Bons de commande"], ["debts", "Dettes & paiements"]] as const).map(([k, label]) => (
          <button
            key={k} type="button" onClick={() => setTab(k)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${tab === k ? "bg-primary text-white" : "text-muted hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "debts" ? (
        <DebtsTab suppliers={supplierList} />
      ) : creating ? (
        <OrderForm suppliers={supplierList} onDone={() => setCreating(false)} />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-52 flex-1">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted"><Svg d={I_SEARCH} className="h-4 w-4" /></span>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Référence ou fournisseur…" className={`${inputClass} pl-9`} />
            </div>
            <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUS_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
            <select className={inputClass} value={supplierId} onChange={(e) => setSupplierId(e.target.value === "" ? "" : Number(e.target.value))}>
              <option value="">Tous les fournisseurs</option>
              {supplierList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>

          {orders.isLoading && <ListSkeleton />}
          {orders.isError && <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />}
          {orders.data && orders.data.data.length === 0 && !orders.isLoading && (
            <EmptyState message="Aucun bon de commande. Créez-en un pour commander du stock à un fournisseur." />
          )}

          {orders.data && orders.data.data.length > 0 && (
            <ul className="space-y-2">
              {orders.data.data.map((o) => (
                <li key={o.id}>
                  <button
                    type="button" onClick={() => setSelectedId(selectedId === o.id ? null : o.id)}
                    className={`flex w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border bg-surface px-4 py-3 text-left shadow-card transition hover:border-primary/40 ${selectedId === o.id ? "border-primary/50" : "border-line"}`}
                  >
                    <span className="font-bold">{o.reference}</span>
                    <span className="text-sm text-muted">{o.supplier?.name}</span>
                    <span className="text-sm text-muted">{o.order_date}</span>
                    {o.units_ordered !== null && (
                      <span className="text-xs text-muted">{o.units_received ?? 0}/{o.units_ordered} u.</span>
                    )}
                    <span className="ml-auto flex items-center gap-3">
                      <span className="font-semibold">{formatPrice(o.total_amount)}</span>
                      <Pill tone={STATUS_TONE[o.status]}>{o.status_label}</Pill>
                    </span>
                  </button>
                  {selectedId === o.id && (
                    <div className="mt-2">
                      {detail.isLoading && <ListSkeleton />}
                      {detail.data && <OrderDetail order={detail.data} suppliers={supplierList} onChanged={() => {}} />}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
