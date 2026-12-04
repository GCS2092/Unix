import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link } from "react-router-dom"
import {
  purchaseOrdersApi,
  supplierPaymentsApi,
  type PurchaseOrderStatus,
  type SupplierBalance,
} from "../../api/purchases"
import { supplierProductsApi, suppliersApi, type SupplierPayload, type SupplierProduct, type SupplierRow } from "../../api/suppliers"
import type { Product } from "../../types"
import { formatPrice } from "../../lib/format"
import { getErrorMessage } from "../../lib/errors"
import { saveBlob } from "../../lib/download"
import { ALL_COUNTRIES, countryFlag, countryName, normalizePhone, parseSnPhone, sanitizePhoneInput } from "../../lib/phone"
import { toast } from "../../stores/toastStore"
import { confirmAction } from "../../stores/confirmStore"
import { EmptyState, ErrorState } from "../../components/States"
import { ListSkeleton } from "../../components/Skeleton"
import Button from "../../components/Button"
import { buttonClass } from "../../components/buttonStyles"
import { Chip, Drawer, IconButton, PageHeader, Pill, Switch, Svg, type Tone } from "../../components/admin/ui"
import { inputClass } from "../../components/admin/adminStyles"
import { Avatar, Field, FormSection, ProductSearch } from "../../components/admin/purchasingUi"
import { ICON, textInput } from "../../components/admin/purchasingShared"

const KEY = ["admin-suppliers"]
const PAY_BALANCES_KEY = ["admin-supplier-payments", "balances"]
const ORDERS_KEY = ["admin-supplier-orders"]
const EMPTY: SupplierRow[] = []

const COUNTRY_OPTIONS = ALL_COUNTRIES
  .map((c) => ({ code: c, name: countryName(c, "fr") }))
  .sort((a, b) => a.name.localeCompare(b.name, "fr"))

const ORDER_TONE: Record<PurchaseOrderStatus, Tone> = {
  draft: "neutral",
  sent: "info",
  partially_received: "warn",
  received: "success",
  cancelled: "neutral",
}

const cellInput =
  "w-full rounded-md border border-transparent bg-transparent px-2 py-1.5 text-sm outline-none transition hover:border-line focus:border-primary focus:bg-page focus:ring-2 focus:ring-primary/20 disabled:opacity-60"

function useRefresh() {
  const qc = useQueryClient()
  return async () => {
    await qc.invalidateQueries({ queryKey: KEY })
    await qc.invalidateQueries({ queryKey: ["admin-product-suppliers"] })
    await qc.invalidateQueries({ queryKey: ["admin-supplier-payments"] })
    await qc.invalidateQueries({ queryKey: ORDERS_KEY })
  }
}

function emptyForm(): SupplierPayload {
  return { name: "", reference_prefix: null, contact_name: null, email: null, phone: null, address: null, city: null, country: null, notes: null, is_active: true }
}

function fmtDate(d?: string | null): string {
  if (!d) return "—"
  const t = new Date(d)
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })
}

const digitsOnly = (v: string) => v.replace(/\D/g, "").replace(/^0+(?=\d)/, "")

function placeOf(s: Pick<SupplierRow, "address" | "city" | "country">): string {
  return [s.city, s.country].filter(Boolean).join(", ") || s.address || "—"
}

/* ------------------------------------------------------------------ */
/* Champs d'une liaison produit (réf., prix d'achat, délai)            */
/* ------------------------------------------------------------------ */

interface LinkValues { supplier_sku: string; cost_price: string; lead_time_days: string }

function LinkFields({ v, onChange, disabled = false }: { v: LinkValues; onChange: (p: Partial<LinkValues>) => void; disabled?: boolean }) {
  return (
    <div className="@container mt-2"><div className="grid grid-cols-2 items-end gap-2 @md:grid-cols-3">
      <Field label="Réf. fournisseur" className="col-span-2 @md:col-span-1">
        <input className={textInput} value={v.supplier_sku} maxLength={100} placeholder="ex. REF-AB12" disabled={disabled} onChange={(e) => onChange({ supplier_sku: e.target.value })} />
      </Field>
      <Field label="Prix d'achat">
        <input type="number" min={0} step={1} inputMode="numeric" className={textInput} value={v.cost_price} placeholder="FCFA" disabled={disabled} onChange={(e) => onChange({ cost_price: e.target.value })} />
      </Field>
      <Field label="Délai (jours)">
        <input type="number" min={0} max={365} step={1} inputMode="numeric" className={textInput} value={v.lead_time_days} placeholder="—" disabled={disabled} onChange={(e) => onChange({ lead_time_days: e.target.value })} />
      </Field>
    </div></div>
  )
}

function PrimaryRadio({ name, checked, disabled = false, onChange }: { name: string; checked: boolean; disabled?: boolean; onChange: () => void }) {
  return (
    <label className={`flex min-h-[32px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition ${checked ? "border-primary/40 bg-primary/10 text-primary" : "border-line text-muted hover:border-primary/40"}`}>
      <input type="radio" name={name} className="h-3.5 w-3.5" checked={checked} disabled={disabled} onChange={onChange} />
      Principal
    </label>
  )
}

/* ------------------------------------------------------------------ */
/* Liaison produits à la création d'un fournisseur                     */
/* ------------------------------------------------------------------ */

interface LinkDraft extends LinkValues {
  id: number
  slug: string
  name: string
  image_url?: string | null
  is_primary: boolean
}

function ProductLinkPicker({ links, onChange }: { links: LinkDraft[]; onChange: (links: LinkDraft[]) => void }) {
  const linked = useMemo(() => new Set(links.map((l) => l.id)), [links])

  function add(p: Product) {
    onChange([...links, {
      id: p.id, slug: p.slug, name: p.name, image_url: p.image_url,
      supplier_sku: "", cost_price: "", lead_time_days: "",
      is_primary: links.length === 0,
    }])
  }
  const patch = (id: number, p: Partial<LinkValues>) => onChange(links.map((l) => (l.id === id ? { ...l, ...p } : l)))
  const setPrimary = (id: number) => onChange(links.map((l) => ({ ...l, is_primary: l.id === id })))

  return (
    <div className="space-y-3">
      {links.length > 0 && (
        <ul className="space-y-2">
          {links.map((l) => (
            <li key={l.id} className="rounded-xl border border-line bg-surface p-3">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{l.name}</span>
                <PrimaryRadio name="new-supplier-primary" checked={l.is_primary} onChange={() => setPrimary(l.id)} />
                <IconButton label="Retirer le produit" danger onClick={() => onChange(links.filter((x) => x.id !== l.id))}><Svg d={ICON.trash} className="h-4 w-4" /></IconButton>
              </div>
              <LinkFields v={l} onChange={(p) => patch(l.id, p)} />
            </li>
          ))}
        </ul>
      )}
      <ProductSearch onPick={add} exclude={linked} placeholder="Chercher un produit à lier (nom)" />
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Formulaire fournisseur                                              */
/* ------------------------------------------------------------------ */

function SupplierForm({ initial, onDone, submitLabel }: { initial: SupplierPayload & { id?: number }; onDone: () => void; submitLabel: string }) {
  const [f, setF] = useState<SupplierPayload>(initial)
  const [links, setLinks] = useState<LinkDraft[]>([])
  const isCreate = initial.id === undefined
  const refresh = useRefresh()
  const set = <K extends keyof SupplierPayload>(k: K, v: SupplierPayload[K]) => setF((p) => ({ ...p, [k]: v }))
  const phoneInfo = useMemo(() => {
    const raw = (f.phone ?? "").trim()
    return raw === "" ? null : parseSnPhone(normalizePhone(raw))
  }, [f.phone])

  const save = useMutation({
    mutationFn: async () => {
      const payload: SupplierPayload = {
        name: f.name.trim(),
        reference_prefix: f.reference_prefix?.trim() ? f.reference_prefix.trim().toUpperCase() : null,
        contact_name: f.contact_name?.trim() || null,
        email: f.email?.trim() || null,
        phone: f.phone?.trim() ? normalizePhone(f.phone) : null,
        address: f.address?.trim() || null,
        city: f.city?.trim() || null,
        country: f.country?.trim() || null,
        notes: f.notes?.trim() || null,
        is_active: f.is_active ?? true,
      }
      if (initial.id !== undefined) {
        return suppliersApi.update(initial.id, payload)
      }

      const supplier = await suppliersApi.create(payload)
      let failed = 0
      for (const l of links) {
        const cost = l.cost_price.trim() === "" ? null : Number(l.cost_price)
        const lead = l.lead_time_days.trim() === "" ? null : Number(l.lead_time_days)
        if (cost !== null && (!Number.isInteger(cost) || cost < 0)) { failed++; continue }
        if (lead !== null && (!Number.isInteger(lead) || lead < 0)) { failed++; continue }
        try {
          await supplierProductsApi.attach(supplier.id, l.slug, {
            supplier_sku: l.supplier_sku.trim() === "" ? null : l.supplier_sku.trim(),
            cost_price: cost,
            lead_time_days: lead,
            is_primary: l.is_primary,
          })
        } catch {
          failed++
        }
      }
      return { supplier, failed }
    },
    onSuccess: async (res) => {
      const failed = typeof res === "object" && res !== null && "failed" in res ? res.failed : 0
      if (failed > 0) {
        toast.error(`Fournisseur créé, mais ${failed} produit(s) n'ont pas pu être liés.`)
      } else {
        toast.success("Fournisseur enregistré.")
      }
      await refresh(); onDone()
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  return (
    <form
      data-tour="sup-form"
      className="@container space-y-4"
      onSubmit={(e) => { e.preventDefault(); if (f.name.trim() !== "") save.mutate() }}
    >
      <div className="flex items-center gap-3">
        <Avatar name={f.name.trim() || "Nouveau"} className="h-12 w-12 text-base" />
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold">{isCreate ? (f.name.trim() || "Nouveau fournisseur") : f.name}</h2>
          <p className="text-xs text-muted">{isCreate ? "Renseigne l'essentiel, le reste peut venir plus tard." : "Modifie la fiche puis enregistre."}</p>
        </div>
      </div>

      <FormSection icon={ICON.truck} title="Identité">
        <div className="grid gap-4 @xl:grid-cols-[minmax(0,1fr)_200px]">
          <Field label="Nom du fournisseur *" hint="Le nom que tu utilises en interne (ex. « Samsung Bénin »).">
            <input type="text" className={textInput} value={f.name ?? ""} maxLength={255} placeholder="ex. China Telecom" onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label="Préfixe des bons" hint={`Réf. : BC-${f.reference_prefix || "XXXXX"}-0001. Vide = auto.`}>
            <input
              type="text"
              className={`${textInput} font-mono uppercase`}
              value={f.reference_prefix ?? ""}
              maxLength={12}
              placeholder="ex. SAMBEN"
              onChange={(e) => set("reference_prefix", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            />
          </Field>
        </div>
      </FormSection>

      <FormSection icon={ICON.user} title="Contact">
        <div className="grid gap-4 @xl:grid-cols-3">
          <Field label="Personne à contacter">
            <input type="text" className={textInput} value={f.contact_name ?? ""} maxLength={255} placeholder="ex. Awa Diop" onChange={(e) => set("contact_name", e.target.value)} />
          </Field>
          <Field label="Email">
            <input type="email" className={textInput} value={f.email ?? ""} maxLength={255} placeholder="contact@fournisseur.sn" onChange={(e) => set("email", e.target.value)} />
          </Field>
          <Field label="Téléphone">
            <input
              type="tel" inputMode="tel" className={textInput}
              value={f.phone ?? ""} maxLength={50} placeholder="+221 77 123 45 67"
              onChange={(e) => set("phone", sanitizePhoneInput(e.target.value))}
            />
            {phoneInfo && (
              <span className={`mt-1 block text-xs ${phoneInfo.valid ? "text-emerald-700" : "text-amber-700"}`}>
                {phoneInfo.valid ? phoneInfo.display : "Numéro incomplet ou invalide : vérifie l'indicatif."}
              </span>
            )}
          </Field>
        </div>
      </FormSection>

      <FormSection icon={ICON.pin} title="Localisation">
        <div className="grid gap-4 @xl:grid-cols-3">
          <Field label="Adresse">
            <input type="text" className={textInput} value={f.address ?? ""} maxLength={500} placeholder="ex. Rue 10, Immeuble X" onChange={(e) => set("address", e.target.value)} />
          </Field>
          <Field label="Ville">
            <input type="text" className={textInput} value={f.city ?? ""} maxLength={120} placeholder="ex. Dakar" onChange={(e) => set("city", e.target.value)} />
          </Field>
          <Field label="Pays">
            <input type="text" className={textInput} value={f.country ?? ""} maxLength={120} placeholder="ex. Sénégal" list="supplier-countries" onChange={(e) => set("country", e.target.value)} />
            <datalist id="supplier-countries">
              {COUNTRY_OPTIONS.map((o) => (
                <option key={o.code} value={o.name}>{countryFlag(o.code)} {o.name}</option>
              ))}
            </datalist>
          </Field>
        </div>
      </FormSection>

      {isCreate && (
        <FormSection icon={ICON.link} title="Produits fournis" hint="Optionnel : tu pourras en ajouter plus tard.">
          <ProductLinkPicker links={links} onChange={setLinks} />
        </FormSection>
      )}

      <Field label="Notes" hint="Conditions, délais habituels, contact WhatsApp, quantité minimale…">
        <textarea rows={3} className={textInput} value={f.notes ?? ""} maxLength={5000} placeholder="ex. Paiement à 30 jours, livraison sous 2 semaines" onChange={(e) => set("notes", e.target.value)} />
      </Field>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <label className="flex min-h-[44px] items-center gap-3 text-sm font-medium">
          <Switch checked={f.is_active ?? true} onChange={(v) => set("is_active", v)} label="Fournisseur actif" />
          <span>
            Fournisseur actif
            <span className="block text-xs font-normal text-muted">Proposé lors de la liaison aux produits et des commandes.</span>
          </span>
        </label>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={onDone}>Annuler</Button>
          <Button type="submit" loading={save.isPending} disabled={f.name.trim() === ""}>{submitLabel}</Button>
        </div>
      </div>
    </form>
  )
}

/* ------------------------------------------------------------------ */
/* Produits liés (tableau éditable dans la fiche)                      */
/* ------------------------------------------------------------------ */

interface ProductDraft extends LinkValues {
  id: number
  slug: string
  name: string
  is_primary: boolean
  dirty: boolean
}

function toDraft(p: SupplierProduct): ProductDraft {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    supplier_sku: p.supplier_sku ?? "",
    cost_price: p.cost_price === null ? "" : String(p.cost_price),
    lead_time_days: p.lead_time_days === null ? "" : String(p.lead_time_days),
    is_primary: p.is_primary,
    dirty: false,
  }
}

function CellInput({
  value, onChange, disabled = false, numeric = false, maxLength, className = "", label, placeholder,
}: {
  value: string
  onChange: (v: string) => void
  disabled?: boolean
  numeric?: boolean
  maxLength?: number
  className?: string
  label: string
  placeholder?: string
}) {
  return (
    <input
      type="text"
      aria-label={label}
      inputMode={numeric ? "numeric" : undefined}
      autoComplete="off"
      maxLength={maxLength}
      placeholder={placeholder}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(numeric ? digitsOnly(e.target.value) : e.target.value)}
      className={`${cellInput} ${className}`}
    />
  )
}

function SupplierProducts({ supplier }: { supplier: SupplierRow }) {
  const [rows, setRows] = useState<ProductDraft[]>(() => supplier.products.map(toDraft))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const linked = useMemo(() => new Set(rows.map((r) => r.id)), [rows])

  function patch(id: number, p: Partial<ProductDraft>) {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p, dirty: true } : r)))
  }

  function payloadOf(r: ProductDraft) {
    return {
      supplier_sku: r.supplier_sku.trim() === "" ? null : r.supplier_sku.trim(),
      cost_price: r.cost_price.trim() === "" ? null : Number(r.cost_price),
      lead_time_days: r.lead_time_days.trim() === "" ? null : Number(r.lead_time_days),
      is_primary: r.is_primary,
    }
  }

  function valid(r: ProductDraft): boolean {
    if (r.cost_price.trim() !== "" && (!Number.isInteger(Number(r.cost_price)) || Number(r.cost_price) < 0)) return false
    if (r.lead_time_days.trim() !== "" && (!Number.isInteger(Number(r.lead_time_days)) || Number(r.lead_time_days) < 0 || Number(r.lead_time_days) > 365)) return false
    return true
  }

  async function run(fn: () => Promise<SupplierProduct[]>) {
    setBusy(true)
    setError(null)
    try {
      const saved = await fn()
      setRows(saved.map(toDraft))
      await queryClient.invalidateQueries({ queryKey: KEY })
      await queryClient.invalidateQueries({ queryKey: ["admin-product-suppliers"] })
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const add = (p: Product) => void run(() => supplierProductsApi.attach(supplier.id, p.slug, { is_primary: rows.length === 0 }))
  const save = (r: ProductDraft) => {
    if (!valid(r)) { setError("Le prix d'achat et le délai doivent être des entiers positifs (ou vides)."); return }
    void run(() => supplierProductsApi.attach(supplier.id, r.slug, payloadOf(r)))
  }
  const remove = (r: ProductDraft) => void run(() => supplierProductsApi.detach(supplier.id, r.slug))
  const setPrimary = (r: ProductDraft) => {
    if (r.is_primary) return
    void run(() => supplierProductsApi.attach(supplier.id, r.slug, { ...payloadOf(r), is_primary: true }))
  }

  return (
    <div className="space-y-3" data-tour="sup-products">
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-page text-left text-xs text-muted">
            <tr>
              <th className="px-3 py-2.5 font-semibold">Produit</th>
              <th className="px-3 py-2.5 font-semibold">Réf. fournisseur</th>
              <th className="w-32 px-3 py-2.5 text-right font-semibold">Prix d'achat</th>
              <th className="w-28 px-3 py-2.5 text-right font-semibold">Délai</th>
              <th className="w-44 px-3 py-2.5 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/70">
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-sm text-muted">
                  Aucun produit lié à ce fournisseur pour l'instant.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className={r.is_primary ? "bg-primary/[0.03]" : undefined}>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-3">
                    <Avatar name={r.name} className="h-9 w-9 text-xs" />
                    <div className="min-w-0">
                      <Link to={`/admin/boutique/produits?q=${encodeURIComponent(r.name)}`} className="block truncate font-semibold hover:text-primary">
                        {r.name}
                      </Link>
                      {r.is_primary && <span className="mt-1 inline-block"><Pill tone="success">Principal</Pill></span>}
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <CellInput label={`Référence ${r.name}`} value={r.supplier_sku} disabled={busy} maxLength={100} onChange={(v) => patch(r.id, { supplier_sku: v })} />
                </td>
                <td className="px-3 py-2.5">
                  <CellInput label={`Prix d'achat ${r.name}`} value={r.cost_price} disabled={busy} numeric maxLength={10} className="text-right font-semibold" onChange={(v) => patch(r.id, { cost_price: v })} />
                </td>
                <td className="px-3 py-2.5">
                  <CellInput label={`Délai ${r.name}`} value={r.lead_time_days} disabled={busy} numeric maxLength={3} className="text-right" placeholder="—" onChange={(v) => patch(r.id, { lead_time_days: v })} />
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {!r.is_primary && (
                      <button
                        type="button"
                        disabled={busy}
                        title="Définir comme fournisseur principal de ce produit"
                        onClick={() => setPrimary(r)}
                        className="rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-muted transition hover:border-primary/40 hover:text-primary disabled:opacity-50"
                      >
                        Principal
                      </button>
                    )}
                    {r.dirty && <Button size="sm" disabled={busy} onClick={() => save(r)}>Enregistrer</Button>}
                    <IconButton label="Délier le produit" danger disabled={busy} onClick={() => remove(r)}><Svg d={ICON.trash} className="h-4 w-4" /></IconButton>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ProductSearch onPick={add} exclude={linked} disabled={busy} showKind placeholder="Lier un produit : tape un nom…" />
      {error && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Bons de commande du fournisseur                                     */
/* ------------------------------------------------------------------ */

function orderMessage(o: { reference: string; order_date?: string | null; total_amount: number; items_count?: number | null; units_ordered?: number | null }, supplier: SupplierRow): string {
  const date = fmtDate(o.order_date)
  const count = o.items_count ?? 0
  const units = o.units_ordered ?? 0
  return `Bonjour${supplier.contact_name ? ` ${supplier.contact_name}` : ""}, voici notre bon de commande ${o.reference}${date && date !== "—" ? ` du ${date}` : ""} : ${count} article(s), ${units} unité(s), total ${formatPrice(o.total_amount)}. Merci de confirmer la disponibilité et le délai de livraison.`
}

function OrderSendActions({ order, supplier }: { order: { id: number; reference: string; order_date?: string | null; total_amount: number; items_count?: number | null; units_ordered?: number | null }; supplier: SupplierRow }) {
  const [busy, setBusy] = useState(false)
  const email = (supplier.email ?? "").trim()
  const phone = (supplier.phone ?? "").replace(/\D/g, "").replace(/^00/, "")
  const hasPhone = phone.length >= 8
  const message = orderMessage(order, supplier)
  const mailto = email ? `mailto:${email}?subject=${encodeURIComponent(`Bon de commande ${order.reference}`)}&body=${encodeURIComponent(message)}` : null
  const wa = hasPhone ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : null

  async function downloadPdf() {
    if (busy) return
    setBusy(true)
    try {
      const res = await purchaseOrdersApi.pdf(order.id)
      saveBlob(res.data, `${order.reference}.pdf`)
      toast.success("PDF téléchargé.")
    } catch (e) {
      toast.error(getErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <span className="flex items-center gap-1">
      <IconButton label="Ouvrir le bon" to={`/admin/boutique/achats/${order.id}/bon`}><Svg d={ICON.print} className="h-4 w-4" /></IconButton>
      <IconButton label="Télécharger le PDF" disabled={busy} onClick={() => void downloadPdf()}><Svg d={ICON.file} className="h-4 w-4" /></IconButton>
      {mailto ? (
        <a href={mailto} aria-label="Envoyer par e-mail" title="Envoyer par e-mail" className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface text-muted transition hover:border-primary/40 hover:text-ink active:scale-95 sm:h-9 sm:w-9">
          <Svg d={ICON.mail} className="h-4 w-4" />
        </a>
      ) : (
        <IconButton label="Envoyer par e-mail" disabled><Svg d={ICON.mail} className="h-4 w-4" /></IconButton>
      )}
      {wa ? (
        <a href={wa} target="_blank" rel="noopener noreferrer" aria-label="Envoyer par WhatsApp" title="Envoyer par WhatsApp" className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface text-muted transition hover:border-primary/40 hover:text-ink active:scale-95 sm:h-9 sm:w-9">
          <Svg d={ICON.phone} className="h-4 w-4" />
        </a>
      ) : (
        <IconButton label="Envoyer par WhatsApp" disabled><Svg d={ICON.phone} className="h-4 w-4" /></IconButton>
      )}
    </span>
  )
}

function SupplierOrders({ supplier }: { supplier: SupplierRow }) {
  const supplierId = supplier.id
  const orders = useQuery({
    queryKey: [...ORDERS_KEY, supplierId],
    queryFn: () => purchaseOrdersApi.list({ supplier_id: supplierId }),
    staleTime: 15_000,
  })
  const rows = orders.data?.data ?? []

  return (
    <div data-tour="sup-orders">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold">Bons de commande</h3>
        <Link to={`/admin/boutique/achats?supplier=${supplierId}`} className={buttonClass({ variant: "ghost", size: "sm" })}>
          Voir tout
        </Link>
      </div>
      <p className="mb-3 text-xs text-muted">Les plus récents pour ce fournisseur. Ouvrez le bon pour le PDF, l'e-mail ou WhatsApp.</p>

      {orders.isLoading && <ListSkeleton rows={2} />}
      {orders.isError && <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />}
      {orders.data && rows.length === 0 && (
        <p className="rounded-xl border border-dashed border-line px-4 py-5 text-center text-sm text-muted">Aucun bon pour l'instant.</p>
      )}
      {rows.length > 0 && (
        <ul className="space-y-2">
          {rows.slice(0, 5).map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line px-3 py-2.5 text-sm">
              <span className="font-mono font-bold">{o.reference}</span>
              <span className="text-xs text-muted">{fmtDate(o.order_date)}</span>
              <Pill tone={ORDER_TONE[o.status]}>{o.status_label}</Pill>
              <span className="money font-semibold">{formatPrice(o.total_amount)}</span>
              <OrderSendActions order={o} supplier={supplier} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Fiche fournisseur                                                   */
/* ------------------------------------------------------------------ */

function ContactCell({ label, children, href }: { label: string; children: string; href?: string }) {
  const value = children.trim()
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      {href && value !== "" ? (
        <a href={href} className="mt-0.5 block truncate text-sm font-semibold text-primary hover:underline">{value}</a>
      ) : (
        <p className="mt-0.5 truncate text-sm font-semibold">{value === "" ? "—" : value}</p>
      )}
    </div>
  )
}

function SupplierDetail({ supplier, balance, onEdit }: { supplier: SupplierRow; balance?: SupplierBalance; onEdit: () => void }) {
  const refresh = useRefresh()

  const toggleActive = useMutation({
    mutationFn: () => suppliersApi.update(supplier.id, { is_active: !supplier.is_active }),
    onSuccess: async () => { await refresh() },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const remove = useMutation({
    mutationFn: () => suppliersApi.remove(supplier.id),
    onSuccess: async () => { toast.success(`« ${supplier.name} » supprimé.`); await refresh() },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  async function handleDelete() {
    const { ok } = await confirmAction({
      title: `Supprimer « ${supplier.name} » ?`,
      message: supplier.products_count > 0
        ? `${supplier.products_count} produit(s) perdront ce fournisseur. L'historique des mouvements de stock est conservé.`
        : "Cette action est définitive.",
      confirmLabel: "Supprimer",
      danger: true,
    })
    if (ok) remove.mutate()
  }

  const phone = supplier.phone ? parseSnPhone(supplier.phone) : null
  const phoneValue = phone?.display || supplier.phone?.trim() || ""
  const phoneHref = phone?.valid ? phone.href ?? undefined : undefined
  const email = supplier.email?.trim() || ""
  const contact = supplier.contact_name?.trim() || ""
  const place = placeOf(supplier)

  return (
    <div data-tour="sup-detail" className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex flex-wrap items-start gap-4 border-b border-line p-4 sm:p-5">
        <Avatar name={supplier.name} className="h-14 w-14 text-lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-xl font-bold">{supplier.name}</h2>
            {supplier.reference_prefix && (
              <span className="rounded-md bg-page px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted">{supplier.reference_prefix}</span>
            )}
            <Pill tone={supplier.is_active ? "success" : "neutral"} dot>{supplier.is_active ? "Actif" : "Inactif"}</Pill>
          </div>
          {balance && (
            <p className={`mt-1 text-xs font-semibold ${balance.balance > 0 ? "text-amber-700" : balance.balance < 0 ? "text-emerald-700" : "text-muted"}`}>
              {balance.balance > 0 ? `Reste dû : ${formatPrice(balance.balance)}` : balance.balance < 0 ? `Avance : ${formatPrice(-balance.balance)}` : "Soldé"}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onEdit}>
            <Svg d={ICON.pencil} className="h-4 w-4" /> Modifier
          </Button>
          {supplier.is_active ? (
            <Link to={`/admin/boutique/achats?supplier=${supplier.id}&create=1`} className={buttonClass({ size: "sm" })}>
              <Svg d={ICON.plus} className="h-4 w-4" /> Nouveau bon
            </Link>
          ) : (
            <Button type="button" size="sm" disabled title="Réactive le fournisseur pour créer un bon">
              <Svg d={ICON.plus} className="h-4 w-4" /> Nouveau bon
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px border-b border-line bg-line sm:grid-cols-4">
        <ContactCell label="Contact">{contact}</ContactCell>
        <ContactCell label="Téléphone" href={phoneHref}>{phoneValue}</ContactCell>
        <ContactCell label="E-mail" href={email ? `mailto:${email}` : undefined}>{email}</ContactCell>
        <ContactCell label="Localisation">{place}</ContactCell>
      </div>

      <div className="space-y-5 p-4 sm:p-5">
        <section>
          <h3 className="text-base font-bold">Produits fournis ({supplier.products.length})</h3>
          <p className="mb-3 mt-0.5 text-xs text-muted">Modifie la référence, le prix d'achat ou le délai puis Enregistrer. « Principal » est le fournisseur par défaut de ce produit.</p>
          <SupplierProducts key={supplier.id} supplier={supplier} />
        </section>

        <section className="border-t border-line pt-5">
          <SupplierOrders supplier={supplier} />
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-page/50 px-4 py-3 sm:px-5">
        <label className="flex items-center gap-2 text-sm font-semibold text-muted">
          <Switch checked={supplier.is_active} disabled={toggleActive.isPending} onChange={() => toggleActive.mutate()} label={supplier.is_active ? "Désactiver" : "Activer"} />
          {supplier.is_active ? "Actif" : "Inactif"}
        </label>
        <IconButton label="Supprimer" danger disabled={remove.isPending} onClick={() => void handleDelete()}>
          <Svg d={ICON.trash} className="h-4 w-4" />
        </IconButton>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

type StatusFilter = "" | "active" | "inactive"

export default function AdminSuppliersPage() {
  const [q, setQ] = useState("")
  const [status, setStatus] = useState<StatusFilter>("")
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [editing, setEditing] = useState<(SupplierPayload & { id?: number }) | null>(null)

  const { data, isLoading, error, refetch } = useQuery({ queryKey: KEY, queryFn: suppliersApi.list, staleTime: 0 })
  const balances = useQuery({ queryKey: PAY_BALANCES_KEY, queryFn: supplierPaymentsApi.balances, staleTime: 15_000 })
  const rows = data ?? EMPTY

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    return rows.filter((s) => {
      if (status === "active" && !s.is_active) return false
      if (status === "inactive" && s.is_active) return false
      if (term === "") return true
      return [s.name, s.contact_name, s.email, s.phone, s.city, s.country, s.reference_prefix]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term))
    })
  }, [rows, q, status])

  const stats = useMemo(() => ({
    total: rows.length,
    active: rows.filter((s) => s.is_active).length,
    products: rows.reduce((n, s) => n + s.products_count, 0),
  }), [rows])

  const balanceBySupplier = useMemo(() => {
    const map = new Map<number, SupplierBalance>()
    for (const b of balances.data ?? []) map.set(b.supplier_id, b)
    return map
  }, [balances.data])

  const debtTotal = useMemo(
    () => (balances.data ?? []).reduce((sum, b) => sum + Math.max(0, b.balance), 0),
    [balances.data],
  )

  const selected = filtered.find((s) => s.id === selectedId) ?? filtered[0] ?? null
  const hasFilter = q.trim() !== "" || status !== ""
  const resetFilters = () => { setQ(""); setStatus("") }

  const kpis = [
    { label: "fournisseurs", value: stats.total },
    { label: "actifs", value: stats.active },
    { label: "produits liés", value: stats.products },
    {
      label: "reste à payer",
      value: balances.isLoading ? "…" : balances.isError ? "—" : formatPrice(debtTotal),
    },
  ]

  return (
    <div>
      <PageHeader
        title="Fournisseurs"
        count={rows.length}
        subtitle="Tes sources d'approvisionnement, leurs prix d'achat et leurs bons de commande."
        actions={
          <Button data-tour="sup-add" onClick={() => setEditing(emptyForm())}>
            <Svg d={ICON.plus} className="h-4 w-4" />
            Nouveau fournisseur
          </Button>
        }
      />

      <div data-tour="sup-stats" className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line shadow-card sm:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="bg-surface px-4 py-3.5">
            <p className="money text-xl font-extrabold">{k.value}</p>
            <p className="mt-0.5 text-xs font-medium text-muted">{k.label}</p>
          </div>
        ))}
      </div>

      {data && rows.length === 0 ? (
        <EmptyState
          message="Aucun fournisseur pour l'instant."
          description="Ajoute ton premier fournisseur pour lier tes produits à leurs sources d'approvisionnement."
          actionLabel="Nouveau fournisseur"
          onAction={() => setEditing(emptyForm())}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]">
          <div className="min-w-0">
            <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
              <div data-tour="sup-filters" className="space-y-3 border-b border-line p-3">
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted"><Svg d={ICON.search} className="h-4 w-4" /></span>
                  <input
                    type="search"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Rechercher un fournisseur…"
                    className={`${inputClass} pl-9`}
                  />
                </div>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Statut">
                  <Chip active={status === ""} onClick={() => setStatus("")}>Tous</Chip>
                  <Chip active={status === "active"} onClick={() => setStatus(status === "active" ? "" : "active")}>Actifs</Chip>
                  <Chip active={status === "inactive"} onClick={() => setStatus(status === "inactive" ? "" : "inactive")}>Inactifs</Chip>
                  {hasFilter && (
                    <button type="button" onClick={resetFilters} className="min-h-[36px] whitespace-nowrap px-2 text-sm font-semibold text-primary hover:underline">
                      Réinitialiser
                    </button>
                  )}
                </div>
              </div>

              <div data-tour="sup-cards" className="max-h-[75vh] overflow-y-auto">
                {isLoading && <div className="p-3"><ListSkeleton rows={4} /></div>}
                {error && <div className="p-3"><ErrorState error={error} onRetry={() => void refetch()} /></div>}
                {data && filtered.length === 0 && (
                  <div className="p-6 text-center text-sm text-muted">
                    {hasFilter ? "Aucun fournisseur ne correspond à ces filtres." : "Aucun fournisseur."}
                    {hasFilter && (
                      <button type="button" onClick={resetFilters} className="mt-2 block w-full font-semibold text-primary hover:underline">
                        Réinitialiser les filtres
                      </button>
                    )}
                  </div>
                )}
                {filtered.map((s) => {
                  const active = selected?.id === s.id
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-current={active}
                      onClick={() => setSelectedId(s.id)}
                      className={`flex w-full items-center gap-3 border-l-4 px-4 py-3 text-left transition ${
                        active ? "border-accent bg-page" : "border-transparent hover:bg-page/70"
                      }`}
                    >
                      <Avatar name={s.name} className="h-10 w-10 text-xs" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate font-semibold">{s.name}</span>
                          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${s.is_active ? "bg-emerald-500" : "bg-slate-400"}`} />
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted">{placeOf(s)}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted">
                        {s.products_count} produit{s.products_count > 1 ? "s" : ""}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <div className="min-w-0">
            {selected ? (
              <SupplierDetail
                supplier={selected}
                balance={balanceBySupplier.get(selected.id)}
                onEdit={() => setEditing({ ...selected })}
              />
            ) : (
              <div className="grid min-h-[320px] place-items-center rounded-2xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
                Sélectionne un fournisseur pour voir sa fiche.
              </div>
            )}
          </div>
        </div>
      )}

      <div data-tour="sup-note" className="mt-5 flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-muted">
        <Svg d={ICON.globe} className="mt-0.5 h-4 w-4 flex-none text-primary" />
        <p>
          <span className="font-semibold text-ink">Bon à savoir :</span> dans la fiche d'un produit (étape Détails), tu peux préciser la référence, le prix d'achat et le délai de chaque fournisseur. Le fournisseur « principal » sert par défaut aux réapprovisionnements.
        </p>
      </div>

      <Drawer
        open={editing !== null}
        title={editing?.id !== undefined ? "Modifier le fournisseur" : "Nouveau fournisseur"}
        onClose={() => setEditing(null)}
      >
        {editing && (
          <SupplierForm
            key={editing.id ?? "new"}
            initial={editing}
            submitLabel={editing.id !== undefined ? "Enregistrer" : "Ajouter le fournisseur"}
            onDone={() => setEditing(null)}
          />
        )}
      </Drawer>
    </div>
  )
}
