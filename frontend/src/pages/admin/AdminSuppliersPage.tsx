import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link } from "react-router-dom"
import { supplierProductsApi, suppliersApi, type SupplierPayload, type SupplierProduct, type SupplierRow } from "../../api/suppliers"
import { accessoriesApi } from "../../api/accessories"
import type { Product } from "../../types"
import { formatPrice } from "../../lib/format"
import { getErrorMessage } from "../../lib/errors"
import { ALL_COUNTRIES, countryFlag, countryName, normalizePhone, parseSnPhone, sanitizePhoneInput } from "../../lib/phone"
import { toast } from "../../stores/toastStore"
import { confirmAction } from "../../stores/confirmStore"
import { EmptyState, ErrorState } from "../../components/States"
import { ListSkeleton } from "../../components/Skeleton"
import Button from "../../components/Button"
import { IconButton, PageHeader, Pill, StatCard, Switch, Svg } from "../../components/admin/ui"
import { inputClass, labelClass } from "../../components/admin/adminStyles"

const I_PLUS = "M12 5v14M5 12h14"
const I_PENCIL = "M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z"
const I_TRASH = "M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"
const I_TRUCK = "M1 6h13v11H1zM14 10h4l3 3v4h-7zM5.5 19a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.6zM17.5 19a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.6z"
const I_MAIL = "M3 6h18v12H3zM3 7l9 6 9-6"
const I_PHONE = "M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"
const I_PIN = "M12 21s-7-5.5-7-11a7 7 0 1114 0c0 5.5-7 11-7 11zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z"
const I_USER = "M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8z"
const I_CHEV = "M6 9l6 6 6-6"
const I_SEARCH = "M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3"
const I_BOX = "M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8"
const I_CHECK = "M4 12l5 5L20 6"
const I_GLOBE = "M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"
const I_LINK = "M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7"
const I_CLOCK = "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2"
const KEY = ["admin-suppliers"]
const EMPTY: SupplierRow[] = []

const AVATAR_GRADIENTS = [
  "from-primary to-primary-dark",
  "from-emerald-500 to-teal-600",
  "from-amber-500 to-orange-600",
  "from-violet-500 to-purple-600",
  "from-sky-500 to-blue-600",
  "from-rose-500 to-pink-600",
]

function avatarGradient(name: string): string {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return AVATAR_GRADIENTS[h % AVATAR_GRADIENTS.length]
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("")
}

function useRefresh() {
  const qc = useQueryClient()
  return async () => {
    await qc.invalidateQueries({ queryKey: KEY })
    await qc.invalidateQueries({ queryKey: ["admin-product-suppliers"] })
  }
}

function emptyForm(): SupplierPayload {
  return { name: "", reference_prefix: null, contact_name: null, email: null, phone: null, address: null, city: null, country: null, notes: null, is_active: true }
}

function Field({ label, children, className = "", hint }: { label: string; children: React.ReactNode; className?: string; hint?: string }) {
  return (
    <label className={`block text-sm ${className}`}>
      <span className={labelClass}>{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
}

const textInput = `${inputClass} mt-1`

interface LinkDraft {
  id: number
  slug: string
  name: string
  supplier_sku: string
  cost_price: string
  lead_time_days: string
  is_primary: boolean
}

/** Ajout optionnel de produits a la creation d'un fournisseur (liaisons pivot). */
function ProductLinkPicker({ links, onChange }: { links: LinkDraft[]; onChange: (links: LinkDraft[]) => void }) {
  const [q, setQ] = useState("")
  const [open, setOpen] = useState(false)
  const term = q.trim()
  const found = useQuery({
    queryKey: ["admin-product-search", term],
    queryFn: () => accessoriesApi.search(term),
    enabled: open && term.length > 0,
    staleTime: 15_000,
  })
  const linked = new Set(links.map((l) => l.id))
  const options = (found.data ?? []).filter((p) => !linked.has(p.id) && p.kind !== "bundle")

  function add(p: Product) {
    onChange([...links, {
      id: p.id, slug: p.slug, name: p.name,
      supplier_sku: "", cost_price: "", lead_time_days: "",
      is_primary: links.length === 0,
    }])
    setQ("")
    setOpen(false)
  }

  function patch(id: number, p: Partial<LinkDraft>) {
    onChange(links.map((l) => (l.id === id ? { ...l, ...p } : l)))
  }

  function setPrimary(id: number) {
    onChange(links.map((l) => ({ ...l, is_primary: l.id === id })))
  }

  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
        Produits fournis <span className="font-normal normal-case">(optionnel — tu pourras en ajouter plus tard)</span>
      </p>

      {links.length > 0 && (
        <ul className="mb-2 space-y-2">
          {links.map((l) => (
            <li key={l.id} className="rounded-xl border border-line bg-page/40 p-2.5">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{l.name}</span>
                <label className="flex flex-none items-center gap-1.5 text-[11px] font-semibold text-muted">
                  <input type="radio" name="new-supplier-primary" className="h-3.5 w-3.5" checked={l.is_primary} onChange={() => setPrimary(l.id)} />
                  Principal
                </label>
                <IconButton label="Retirer le produit" danger onClick={() => onChange(links.filter((x) => x.id !== l.id))}><Svg d={I_TRASH} className="h-3.5 w-3.5" /></IconButton>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <input className={inputClass} value={l.supplier_sku} maxLength={100} placeholder="Réf. fournisseur" onChange={(e) => patch(l.id, { supplier_sku: e.target.value })} />
                <input type="number" min={0} step={1} inputMode="numeric" className={inputClass} value={l.cost_price} placeholder="Prix d'achat" onChange={(e) => patch(l.id, { cost_price: e.target.value })} />
                <input type="number" min={0} max={365} step={1} inputMode="numeric" className={inputClass} value={l.lead_time_days} placeholder="Délai (j)" onChange={(e) => patch(l.id, { lead_time_days: e.target.value })} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="relative">
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted"><Svg d={I_SEARCH} className="h-4 w-4" /></span>
          <input
            type="search" value={q}
            onChange={(e) => { setQ(e.target.value); setOpen(true) }}
            onFocus={() => setOpen(true)}
            placeholder="Lier un produit… (nom)"
            className={`${inputClass} pl-9`}
          />
        </div>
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
                  <button type="button" onClick={() => add(p)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-black/5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{p.name}</span>
                      <span className="block text-xs text-muted">{formatPrice(p.price)}{p.stock !== undefined && ` · stock ${p.stock}`}</span>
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
  )
}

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

      // Creation : on attache ensuite les produits selectionnes (optionnel).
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
      className="space-y-6 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6"
      onSubmit={(e) => { e.preventDefault(); if (f.name.trim() !== "") save.mutate() }}
    >
      <div>
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Identité</p>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px]">
          <Field label="Nom du fournisseur *" hint="Comment tu l'appelles en interne (ex. « Samsung Bénin », « China Telecom »).">
            <input type="text" className={textInput} value={f.name ?? ""} maxLength={255} placeholder="ex. China Telecom, Samsung Bénin…" onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label="Préfixe" hint="Réf. des bons (BC-XXXXX-0001). Vide = auto.">
            <input
              type="text"
              className={textInput}
              value={f.reference_prefix ?? ""}
              maxLength={12}
              placeholder="ex. SAMBEN"
              onChange={(e) => set("reference_prefix", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            />
          </Field>
        </div>
      </div>

      <div className="rounded-xl border border-line/70 bg-page/30 p-4">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Contact</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Personne à contacter">
            <input type="text" className={textInput} value={f.contact_name ?? ""} maxLength={255} placeholder="ex. Awa Diop" onChange={(e) => set("contact_name", e.target.value)} />
          </Field>
          <Field label="Email">
            <input type="email" className={textInput} value={f.email ?? ""} maxLength={255} placeholder="contact@fournisseur.sn" onChange={(e) => set("email", e.target.value)} />
          </Field>
          <Field label="Téléphone">
            <input
              type="tel"
              inputMode="tel"
              className={textInput}
              value={f.phone ?? ""}
              maxLength={50}
              placeholder="+221 77 123 45 67"
              onChange={(e) => set("phone", sanitizePhoneInput(e.target.value))}
            />
            {phoneInfo && (
              <span className={`mt-1 block text-xs ${phoneInfo.valid ? "text-muted" : "text-amber-700"}`}>
                {phoneInfo.valid ? phoneInfo.display : "Numéro incomplet ou invalide — vérifie l'indicatif."}
              </span>
            )}
          </Field>
        </div>
      </div>

      <div className="rounded-xl border border-line/70 bg-page/30 p-4">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Localisation</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Adresse">
            <input type="text" className={textInput} value={f.address ?? ""} maxLength={500} placeholder="ex. Rue 10, Immeuble X" onChange={(e) => set("address", e.target.value)} />
          </Field>
          <Field label="Ville">
            <input type="text" className={textInput} value={f.city ?? ""} maxLength={120} placeholder="ex. Dakar" onChange={(e) => set("city", e.target.value)} />
          </Field>
          <Field label="Pays">
            <input
              type="text"
              className={textInput}
              value={f.country ?? ""}
              maxLength={120}
              placeholder="ex. Sénégal"
              list="supplier-countries"
              onChange={(e) => set("country", e.target.value)}
            />
            <datalist id="supplier-countries">
              {COUNTRY_OPTIONS.map((o) => (
                <option key={o.code} value={o.name}>
                  {countryFlag(o.code)} {o.name}
                </option>
              ))}
            </datalist>
          </Field>
        </div>
      </div>

      {isCreate && (
        <div className="rounded-xl border border-line/70 bg-page/30 p-4">
          <ProductLinkPicker links={links} onChange={setLinks} />
        </div>
      )}

      <div>
        <Field label="Notes" hint="Conditions, délais habituels, contact WhatsApp, MOQ…">
          <textarea rows={3} className={textInput} value={f.notes ?? ""} maxLength={5000} placeholder="ex. Paiement à 30 jours, livraison sous 2 semaines…" onChange={(e) => set("notes", e.target.value)} />
        </Field>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        <label className="flex min-h-[44px] items-center gap-3 text-sm font-medium">
          <input type="checkbox" className="h-5 w-5" checked={f.is_active ?? true} onChange={(e) => set("is_active", e.target.checked)} />
          Fournisseur actif
          <span className="text-xs font-normal text-muted">(visible lors de la liaison aux produits)</span>
        </label>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={onDone}>Annuler</Button>
          <Button type="submit" loading={save.isPending} disabled={f.name.trim() === ""}>{submitLabel}</Button>
        </div>
      </div>
    </form>
  )
}

interface ProductDraft {
  id: number
  slug: string
  name: string
  supplier_sku: string
  cost_price: string
  lead_time_days: string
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

const KIND_LABEL: Record<string, string> = { device: "Appareil", accessory: "Accessoire", bundle: "Pack" }

const COUNTRY_OPTIONS = ALL_COUNTRIES
  .map((c) => ({ code: c, name: countryName(c, "fr") }))
  .sort((a, b) => a.name.localeCompare(b.name, "fr"))

function ProductThumb({ p, size = "h-9 w-9" }: { p: Product; size?: string }) {
  return p.image_url ? (
    <img src={p.image_url} alt="" className={`${size} flex-none rounded-md border border-line object-cover`} loading="lazy" />
  ) : (
    <span className={`${size} flex-none rounded-md border border-line bg-page grid place-items-center text-muted`}><Svg d={I_BOX} className="h-4 w-4" /></span>
  )
}

function SupplierProducts({ supplier }: { supplier: SupplierRow }) {
  const [rows, setRows] = useState<ProductDraft[]>(() => supplier.products.map(toDraft))
  const [q, setQ] = useState("")
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const queryClient = useQueryClient()

  const term = q.trim()
  const found = useQuery({
    queryKey: ["admin-product-search", term],
    queryFn: () => accessoriesApi.search(term),
    enabled: open && term.length > 0,
    staleTime: 15_000,
  })
  const linked = new Set(rows.map((r) => r.id))
  const options = (found.data ?? []).filter((p) => !linked.has(p.id))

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
    if (r.lead_time_days.trim() !== "" && (!Number.isInteger(Number(r.lead_time_days)) || Number(r.lead_time_days) < 0)) return false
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
    if (!valid(r)) { setError("Prix d'achat et délai doivent être des entiers positifs (ou vides)."); return }
    void run(() => supplierProductsApi.attach(supplier.id, r.slug, payloadOf(r)))
  }
  const remove = (r: ProductDraft) => void run(() => supplierProductsApi.detach(supplier.id, r.slug))
  const setPrimary = (r: ProductDraft) => {
    if (r.is_primary) return
    setRows((rs) => rs.map((x) => ({ ...x, is_primary: x.id === r.id })))
    void run(() => supplierProductsApi.attach(supplier.id, r.slug, { ...payloadOf(r), is_primary: true }))
  }

  return (
    <div className="space-y-3" data-tour="sup-products">
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-page/50 px-4 py-5 text-center">
          <Svg d={I_LINK} className="mx-auto h-6 w-6 text-muted/60" />
          <p className="mt-2 text-sm font-medium">Aucun produit lié</p>
          <p className="text-xs text-muted">Cherche un produit ci-dessous pour le rattacher à ce fournisseur.</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} className="rounded-xl border border-line bg-page/40 p-2.5 transition hover:border-primary/30">
              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/admin/boutique/produits?q=${encodeURIComponent(r.name)}`} className="min-w-0 flex-1 truncate text-sm font-medium hover:text-primary">
                  {r.name}
                </Link>
                {r.is_primary && <Pill tone="success">Principal</Pill>}
                <label className="flex flex-none items-center gap-1.5 text-[11px] font-semibold text-muted">
                  <input type="radio" name={`sup-primary-${supplier.id}`} className="h-3.5 w-3.5" checked={r.is_primary} disabled={busy} onChange={() => setPrimary(r)} />
                  Principal
                </label>
                <IconButton label="Délier le produit" danger disabled={busy} onClick={() => remove(r)}><Svg d={I_TRASH} className="h-3.5 w-3.5" /></IconButton>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <input className={inputClass} value={r.supplier_sku} maxLength={100} placeholder="Réf. fournisseur" disabled={busy} onChange={(e) => patch(r.id, { supplier_sku: e.target.value })} />
                <input type="number" min={0} step={1} inputMode="numeric" className={inputClass} value={r.cost_price} placeholder="Prix d'achat" disabled={busy} onChange={(e) => patch(r.id, { cost_price: e.target.value })} />
                <input type="number" min={0} max={365} step={1} inputMode="numeric" className={inputClass} value={r.lead_time_days} placeholder="Délai (j)" disabled={busy} onChange={(e) => patch(r.id, { lead_time_days: e.target.value })} />
              </div>
              {r.dirty && (
                <div className="mt-2 flex justify-end">
                  <button type="button" disabled={busy} onClick={() => save(r)} className="min-h-[32px] rounded-md bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-dark disabled:opacity-50">
                    Enregistrer
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="relative">
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted"><Svg d={I_SEARCH} className="h-4 w-4" /></span>
          <input
            type="search"
            value={q}
            onChange={(e) => { setQ(e.target.value); setOpen(true) }}
            onFocus={() => setOpen(true)}
            placeholder="Lier un produit… (nom, réf.)"
            className={`${inputClass} pl-9`}
          />
        </div>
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
                  <button type="button" disabled={busy} onClick={() => { add(p); setQ(""); setOpen(false) }} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-black/5 disabled:opacity-50">
                    <ProductThumb p={p} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{p.name}</span>
                      <span className="block text-xs text-muted">
                        {KIND_LABEL[p.kind ?? ""] ?? p.kind ?? "Produit"} · {formatPrice(p.price)}
                        {p.stock !== undefined && ` · stock ${p.stock}`}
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

      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  )
}

function ContactLine({ icon, children }: { icon: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-sm text-muted">
      <Svg d={icon} className="h-3.5 w-3.5 shrink-0 text-muted/70" />
      <span className="truncate">{children}</span>
    </div>
  )
}

function SupplierCard({ supplier, expanded, onToggle }: { supplier: SupplierRow; expanded: boolean; onToggle: () => void }) {
  const [editing, setEditing] = useState(false)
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

  const place = [supplier.city, supplier.country].filter(Boolean).join(", ")
  const hasContact = Boolean(supplier.contact_name || supplier.email || supplier.phone || place)

  return (
    <li className={`group flex flex-col overflow-hidden rounded-2xl border bg-surface shadow-card transition hover:-translate-y-0.5 hover:shadow-lg ${supplier.is_active ? "border-line hover:border-primary/40" : "border-line opacity-70"}`}>
      <div className="h-1 w-full bg-gradient-to-r ${avatarGradient(supplier.name)}" />
      <div className="flex items-start gap-3 p-4 pb-3">
        <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${avatarGradient(supplier.name)} text-sm font-bold text-white shadow-sm`}>
          {initials(supplier.name)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate font-semibold">{supplier.name}</h3>
            {!supplier.is_active && <Pill tone="neutral">Inactif</Pill>}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {supplier.reference_prefix && <Pill tone="info">{supplier.reference_prefix}</Pill>}
            <Pill tone={supplier.products_count > 0 ? "info" : "neutral"}>
              <span className="inline-flex items-center gap-1"><Svg d={I_BOX} className="h-3 w-3" />{supplier.products_count} produit{supplier.products_count > 1 ? "s" : ""}</span>
            </Pill>
            {supplier.is_active && <Pill tone="success">Actif</Pill>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 opacity-70 transition group-hover:opacity-100">
          <IconButton label="Modifier" onClick={() => { setEditing((v) => !v); if (!editing) onToggle() }}><Svg d={I_PENCIL} className="h-4 w-4" /></IconButton>
          <IconButton label="Supprimer" danger disabled={remove.isPending} onClick={() => void handleDelete()}><Svg d={I_TRASH} className="h-4 w-4" /></IconButton>
        </div>
      </div>

      <div className="flex-1 space-y-1.5 px-4 pb-3">
        {supplier.contact_name && <ContactLine icon={I_USER}>{supplier.contact_name}</ContactLine>}
        {supplier.email && <ContactLine icon={I_MAIL}><a href={`mailto:${supplier.email}`} className="hover:text-primary hover:underline">{supplier.email}</a></ContactLine>}
        {supplier.phone && (() => {
          const info = parseSnPhone(supplier.phone)
          return info.valid ? (
            <ContactLine icon={I_PHONE}><a href={info.href ?? undefined} className="hover:text-primary hover:underline">{info.display}</a></ContactLine>
          ) : (
            <ContactLine icon={I_PHONE}><span className="text-amber-700" title="Numéro à corriger dans la fiche fournisseur">{info.display} (invalide)</span></ContactLine>
          )
        })()}
        {place !== "" && <ContactLine icon={I_PIN}>{place}</ContactLine>}
        {!hasContact && <p className="text-xs text-muted">Aucune coordonnée renseignée.</p>}
        {supplier.notes && <p className="line-clamp-2 border-t border-line/60 pt-2 text-xs italic text-muted">« {supplier.notes} »</p>}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line bg-page/50 px-4 py-2.5">
        <label className="flex items-center gap-2 text-xs font-semibold text-muted">
          <Switch checked={supplier.is_active} disabled={toggleActive.isPending} onChange={() => toggleActive.mutate()} label={supplier.is_active ? "Actif" : "Inactif"} />
          {supplier.is_active ? "Actif" : "Inactif"}
        </label>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-primary transition hover:gap-2 hover:underline"
        >
          <Svg d={I_LINK} className="h-3.5 w-3.5" />
          {supplier.products.length > 0 ? `Produits (${supplier.products.length})` : "Gérer les produits"}
          <Svg d={I_CHEV} className={`h-3.5 w-3.5 transition ${expanded ? "rotate-180" : ""}`} />
        </button>
      </div>

      {expanded && !editing && (
        <div className="border-t border-line bg-page/30 p-4">
          <SupplierProducts key={supplier.id} supplier={supplier} />
        </div>
      )}

      {editing && (
        <div className="border-t border-line bg-page/30 p-4 sm:p-6" data-tour="sup-form">
          <SupplierForm
            initial={{ ...supplier }}
            submitLabel="Enregistrer"
            onDone={() => { setEditing(false); void refresh() }}
          />
        </div>
      )}
    </li>
  )
}

export default function AdminSuppliersPage() {
  const [showNew, setShowNew] = useState(false)
  const [openId, setOpenId] = useState<number | null>(null)
  const [q, setQ] = useState("")
  const [status, setStatus] = useState<"" | "active" | "inactive">("")

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: KEY,
    queryFn: suppliersApi.list,
    staleTime: 0,
  })
  const rows = data ?? EMPTY

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    return rows.filter((s) => {
      if (status === "active" && !s.is_active) return false
      if (status === "inactive" && s.is_active) return false
      if (term === "") return true
      return [s.name, s.contact_name, s.email, s.phone, s.city, s.country]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term))
    })
  }, [rows, q, status])

  const stats = useMemo(() => ({
    total: rows.length,
    active: rows.filter((s) => s.is_active).length,
    inactive: rows.filter((s) => !s.is_active).length,
    products: rows.reduce((n, s) => n + s.products_count, 0),
  }), [rows])

  const hasFilter = q.trim() !== "" || status !== ""
  function resetFilters() { setQ(""); setStatus("") }

  return (
    <div>
      <PageHeader
        title="Fournisseurs"
        count={rows.length}
        subtitle="Gère tes fournisseurs et les produits qu'ils fournissent."
        actions={
          <Button data-tour="sup-add" onClick={() => setShowNew((v) => !v)}>
            <Svg d={I_PLUS} className="h-4 w-4" />
            Nouveau fournisseur
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Fournisseurs" value={stats.total} hint="au total" icon={I_TRUCK} tone="info" active={!hasFilter} onClick={resetFilters} />
        <StatCard label="Actifs" value={stats.active} hint="visibles à la liaison" icon={I_CHECK} tone="success" active={status === "active"} onClick={() => setStatus(status === "active" ? "" : "active")} />
        <StatCard label="Inactifs" value={stats.inactive} hint="masqués des choix" icon={I_CLOCK} tone="neutral" active={status === "inactive"} onClick={() => setStatus(status === "inactive" ? "" : "inactive")} />
        <StatCard label="Produits liés" value={stats.products} hint="liens produit-fournisseur" icon={I_BOX} tone="neutral" />
      </div>

      {showNew && (
        <div className="mb-5" data-tour="sup-new">
          <SupplierForm initial={emptyForm()} submitLabel="Ajouter le fournisseur" onDone={() => setShowNew(false)} />
        </div>
      )}

      {rows.length > 0 && (
        <div className="mb-4 grid gap-2 sm:grid-cols-[minmax(0,1.6fr)_1fr_auto]">
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted"><Svg d={I_SEARCH} className="h-4 w-4" /></span>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Rechercher (nom, contact, ville…)"
              className={`${inputClass} pl-9`}
            />
          </div>
          <select value={status} onChange={(e) => setStatus(e.target.value as "" | "active" | "inactive")} className={inputClass} aria-label="Statut">
            <option value="">Tous les statuts</option>
            <option value="active">Actifs</option>
            <option value="inactive">Inactifs</option>
          </select>
          {hasFilter && (
            <button type="button" onClick={resetFilters} className="min-h-[44px] whitespace-nowrap px-2 text-sm font-semibold text-primary hover:underline">
              Réinitialiser
            </button>
          )}
        </div>
      )}

      {isLoading && <ListSkeleton rows={4} />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && rows.length === 0 && !showNew && (
        <EmptyState
          message="Aucun fournisseur pour l'instant."
          description="Ajoute ton premier fournisseur pour lier les produits à leurs sources d'approvisionnement."
          actionLabel="Nouveau fournisseur"
          onAction={() => setShowNew(true)}
        />
      )}
      {data && rows.length > 0 && filtered.length === 0 && (
        <EmptyState message="Aucun fournisseur ne correspond à ces filtres." actionLabel="Réinitialiser les filtres" onAction={resetFilters} />
      )}

      {filtered.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-tour="sup-cards">
          {filtered.map((s) => (
            <SupplierCard
              key={s.id}
              supplier={s}
              expanded={openId === s.id}
              onToggle={() => setOpenId((v) => (v === s.id ? null : s.id))}
            />
          ))}
        </ul>
      )}

      <div className="mt-4 flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-xs text-muted">
        <Svg d={I_GLOBE} className="mt-0.5 h-4 w-4 flex-none text-primary" />
        <p>
          <span className="font-semibold text-ink">Astuce :</span> dans la fiche d'un produit (étape Détails), tu peux préciser la référence, le prix d'achat et le délai de chaque fournisseur. Le fournisseur « principal » est celui utilisé par défaut pour les réapprovisionnements.
        </p>
      </div>
    </div>
  )
}
