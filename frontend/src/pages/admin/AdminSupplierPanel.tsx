import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react"
import { Link } from "react-router-dom"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { productSuppliersApi, suppliersApi, type ProductSupplierRow, type SupplierRow } from "../../api/suppliers"
import { formatPrice } from "../../lib/format"
import { getErrorMessage } from "../../lib/errors"
import { parseSnPhone } from "../../lib/phone"
import { toast } from "../../stores/toastStore"
import { inputClass } from "../../components/admin/adminStyles"
import { IconButton, Pill, Svg } from "../../components/admin/ui"
import { Avatar, InlineEmpty } from "../../components/admin/purchasingUi"
import { ICON } from "../../components/admin/purchasingShared"
import type { Product } from "../../types"

/* ------------------------------------------------------------------ */
/* Constantes & types                                                  */
/* ------------------------------------------------------------------ */

const MAX_SKU = 100
const MAX_COST = 1_000_000_000
const MAX_LEAD_DAYS = 365

const ghostBtn =
  "min-h-[44px] rounded-lg border border-line bg-surface px-4 text-sm font-semibold transition hover:bg-black/5 active:scale-95 disabled:opacity-40"

type FieldName = "supplier_sku" | "cost_price" | "lead_time_days"
type FieldErrors = Partial<Record<FieldName, string>>

interface Draft {
  id: number
  supplier_sku: string
  cost_price: string
  lead_time_days: string
  is_primary: boolean
}

// Le type SupplierRow peut (ou non) exposer des coordonnées : on les lit de façon optionnelle.
type SupplierWithContact = SupplierRow & { phone?: string | null; email?: string | null }

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function toDraft(r: ProductSupplierRow): Draft {
  return {
    id: r.id,
    supplier_sku: r.supplier_sku ?? "",
    cost_price: r.cost_price === null ? "" : String(r.cost_price),
    lead_time_days: r.lead_time_days === null ? "" : String(r.lead_time_days),
    is_primary: r.is_primary,
  }
}

/** Entier positif uniquement : retire tout ce qui n'est pas un chiffre (collage "12 500" → "12500"). */
const digitsOnly = (v: string) => v.replace(/\D/g, "").replace(/^0+(?=\d)/, "")

function validate(r: Draft): FieldErrors {
  const errors: FieldErrors = {}

  const sku = r.supplier_sku.trim()
  if (sku.length > MAX_SKU) errors.supplier_sku = `${MAX_SKU} caractères maximum.`
  else if (sku.includes("<") || sku.includes(">") || [...sku].some((c) => c.charCodeAt(0) < 32)) {
    errors.supplier_sku = "Caractères non autorisés (< > ou caractères de contrôle)."
  }

  if (r.cost_price !== "") {
    const n = Number(r.cost_price)
    if (!Number.isSafeInteger(n) || n < 0 || n > MAX_COST) errors.cost_price = "Saisis un entier entre 0 et 1 000 000 000."
  }

  if (r.lead_time_days !== "") {
    const n = Number(r.lead_time_days)
    if (!Number.isInteger(n) || n < 0 || n > MAX_LEAD_DAYS) errors.lead_time_days = `Saisis un nombre de jours entre 0 et ${MAX_LEAD_DAYS}.`
  }

  return errors
}

/* ------------------------------------------------------------------ */
/* Champ de formulaire réutilisable                                    */
/* ------------------------------------------------------------------ */

interface FieldProps {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  onBlur: () => void
  onEnter: () => void
  error?: string
  hint?: string
  placeholder?: string
  numeric?: boolean
  maxLength?: number
  disabled?: boolean
}

function Field({ id, label, value, onChange, onBlur, onEnter, error, hint, placeholder, numeric, maxLength, disabled }: FieldProps) {
  const descId = `${id}-desc`
  const message = error ?? hint

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    // Ce panneau est embarqué dans une autre page : Entrée ne doit pas soumettre un <form> parent.
    if (e.key === "Enter") {
      e.preventDefault()
      onEnter()
    }
  }

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-xs font-medium text-muted">
        {label}
      </label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        inputMode={numeric ? "numeric" : undefined}
        enterKeyHint="done"
        className={`${inputClass} mt-1 ${error ? "border-danger" : ""}`}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? descId : undefined}
        onChange={(e) => onChange(numeric ? digitsOnly(e.target.value) : e.target.value)}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
      />
      {message && (
        <p id={descId} className={`mt-1 text-xs ${error ? "text-danger" : "text-muted"}`}>
          {message}
        </p>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Coordonnées du fournisseur (lecture seule, numéro vérifié)          */
/* ------------------------------------------------------------------ */

function placeOf(s?: Pick<SupplierWithContact, "address" | "city" | "country">): string {
  if (!s) return "—"
  return [s.city, s.country].filter(Boolean).join(", ") || s.address || "—"
}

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

/* ------------------------------------------------------------------ */
/* Éditeur                                                             */
/* ------------------------------------------------------------------ */

function Editor({ product, initial, suppliers }: { product: Product; initial: ProductSupplierRow[]; suppliers: SupplierRow[] }) {
  const uid = useId()
  const queryClient = useQueryClient()
  const containerRef = useRef<HTMLDivElement>(null)
  const focusAfterRender = useRef<string | null>(null)

  const [base, setBase] = useState<Draft[]>(() => initial.map(toDraft))
  const [rows, setRows] = useState<Draft[]>(base)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [touched, setTouched] = useState<Record<string, true>>({})
  const [attempted, setAttempted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dirty = useMemo(() => JSON.stringify(rows) !== JSON.stringify(base), [rows, base])
  const errors = useMemo(() => Object.fromEntries(rows.map((r) => [r.id, validate(r)])) as Record<number, FieldErrors>, [rows])

  const linkedIds = new Set(rows.map((r) => r.id))
  const candidates = suppliers.filter((s) => !linkedIds.has(s.id))
  const supplierOf = (id: number) => suppliers.find((s) => s.id === id) as SupplierWithContact | undefined
  const selected = rows.find((r) => r.id === selectedId) ?? rows[0] ?? null
  const baseOf = new Map(base.map((r) => [r.id, r]))
  const rowDirty = (r: Draft) => JSON.stringify(r) !== JSON.stringify(baseOf.get(r.id))

  // Prévient avant de quitter la page avec des modifications non enregistrées.
  useEffect(() => {
    if (!dirty) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ""
    }
    window.addEventListener("beforeunload", handler)
    return () => window.removeEventListener("beforeunload", handler)
  }, [dirty])

  // Place le focus sur le champ demandé après un rendu (ex. nouveau fournisseur ajouté).
  useEffect(() => {
    if (focusAfterRender.current) {
      document.getElementById(focusAfterRender.current)?.focus()
      focusAfterRender.current = null
    }
  }, [rows, selectedId])

  const fieldId = (id: number, f: string) => `${uid}-${id}-${f}`
  const touch = (id: number, f: FieldName) => setTouched((t) => ({ ...t, [`${id}:${f}`]: true }))
  const visibleError = (r: Draft, f: FieldName) => (attempted || touched[`${r.id}:${f}`] ? errors[r.id]?.[f] : undefined)

  function patch(id: number, p: Partial<Draft>) {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)))
  }

  function addSupplier(id: number) {
    setSelectedId(id)
    focusAfterRender.current = fieldId(id, "supplier_sku")
    setRows((rs) => [...rs, { id, supplier_sku: "", cost_price: "", lead_time_days: "", is_primary: rs.length === 0 }])
  }

  function remove(id: number) {
    if (selectedId === id) setSelectedId(null)
    setRows((rs) => {
      const next = rs.filter((r) => r.id !== id)
      // Si le principal est retiré, le premier restant le devient (sans muter l'état).
      if (next.length > 0 && !next.some((r) => r.is_primary)) {
        return next.map((r, i) => (i === 0 ? { ...r, is_primary: true } : r))
      }
      return next
    })
  }

  function setPrimary(id: number) {
    setRows((rs) => rs.map((r) => ({ ...r, is_primary: r.id === id })))
  }

  function reset() {
    setRows(base)
    setSelectedId(null)
    setTouched({})
    setAttempted(false)
    setError(null)
  }

  async function save() {
    if (saving || !dirty) return
    setAttempted(true)

    const bad = rows.find((r) => Object.keys(errors[r.id] ?? {}).length > 0)
    if (bad) {
      const field = (["supplier_sku", "cost_price", "lead_time_days"] as FieldName[]).find((f) => errors[bad.id]?.[f])
      setSelectedId(bad.id)
      if (field) focusAfterRender.current = fieldId(bad.id, field)
      setError("Corrige les champs signalés avant d'enregistrer.")
      setTimeout(() => containerRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0)
      return
    }

    setSaving(true)
    setError(null)
    try {
      const saved = await productSuppliersApi.save(
        product.slug,
        rows.map((r) => ({
          id: r.id,
          supplier_sku: r.supplier_sku.trim() === "" ? null : r.supplier_sku.trim(),
          cost_price: r.cost_price === "" ? null : Number(r.cost_price),
          lead_time_days: r.lead_time_days === "" ? null : Number(r.lead_time_days),
          is_primary: r.is_primary,
        })),
      )
      const drafts = saved.map(toDraft)
      setBase(drafts)
      setRows(drafts)
      setTouched({})
      setAttempted(false)
      queryClient.setQueryData(["admin-product-suppliers", product.slug], saved)
      await queryClient.invalidateQueries({ queryKey: ["admin-suppliers"] })
      toast.success("Fournisseurs enregistrés.")
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  // Prix d'achat le plus bas parmi les lignes valides.
  const cheapest = rows
    .filter((r) => r.cost_price !== "" && !errors[r.id]?.cost_price)
    .reduce<{ id: number; cost: number } | null>((best, r) => {
      const cost = Number(r.cost_price)
      return best === null || cost < best.cost ? { id: r.id, cost } : best
    }, null)

  const selectedSupplier = selected ? supplierOf(selected.id) : undefined
  const selectedPhone = selectedSupplier?.phone ? parseSnPhone(selectedSupplier.phone) : null
  const selectedPhoneValue = selectedPhone?.display || selectedSupplier?.phone?.trim() || ""
  const selectedPhoneHref = selectedPhone?.valid ? (selectedPhone.href ?? undefined) : undefined
  const selectedEmail = selectedSupplier?.email?.trim() || ""
  const selectedContact = selectedSupplier?.contact_name?.trim() || ""
  const selectedPlace = placeOf(selectedSupplier)
  const selectedCostError = selected ? visibleError(selected, "cost_price") : undefined
  const selectedCostHint = selected && selected.cost_price !== "" && !errors[selected.id]?.cost_price ? formatPrice(Number(selected.cost_price)) : undefined
  const hasRowError = (r: Draft) => attempted && Object.keys(errors[r.id] ?? {}).length > 0

  return (
    <div ref={containerRef} className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="grid gap-0 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)]">
        <div className="border-b border-line sm:border-b-0 sm:border-r">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <p className="text-sm font-bold">Fournisseurs liés</p>
            <span className="rounded-full bg-page px-2 py-0.5 text-xs font-semibold text-muted">{rows.length}</span>
          </div>
          <div className="max-h-[280px] overflow-y-auto p-2">
            {rows.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted">Aucun fournisseur lié à ce produit.</p>}
            {rows.map((r) => {
              const supplier = supplierOf(r.id)
              const active = selected?.id === r.id
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedId(r.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border-l-4 px-3 py-2.5 text-left transition ${active ? "border-accent bg-page" : "border-transparent hover:bg-page/70"}`}
                >
                  <Avatar name={supplier?.name ?? `Fournisseur #${r.id}`} className="h-10 w-10 text-xs" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold">{supplier?.name ?? `Fournisseur #${r.id}`}</span>
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${supplier?.is_active ? "bg-emerald-500" : "bg-slate-400"}`} />
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted">{placeOf(supplier)}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    {r.is_primary && <Pill tone="success">Principal</Pill>}
                    {rowDirty(r) && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title="Modifications non enregistrées" />}
                    {hasRowError(r) && <span className="h-1.5 w-1.5 rounded-full bg-danger" title="Champ à corriger" />}
                    <span className="text-xs text-muted">{r.cost_price !== "" ? formatPrice(Number(r.cost_price)) : r.lead_time_days !== "" ? `${r.lead_time_days} j` : ""}</span>
                  </span>
                </button>
              )
            })}
          </div>
          <div className="border-t border-line p-3">
            <select
              className={`${inputClass} w-full`}
              value=""
              disabled={saving || candidates.length === 0}
              onChange={(e) => {
                if (e.target.value !== "") addSupplier(Number(e.target.value))
              }}
              aria-label="Ajouter un fournisseur"
            >
              <option value="">{candidates.length === 0 ? "Tous les fournisseurs sont déjà liés" : "Ajouter un fournisseur…"}</option>
              {candidates.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.is_active ? "" : " (inactif)"}
                </option>
              ))}
            </select>
            {suppliers.length === 0 && (
              <Link to="/admin/boutique/fournisseurs" className="mt-2 inline-block text-sm font-semibold text-primary hover:underline">
                Créer un fournisseur
              </Link>
            )}
          </div>
        </div>

        <div className="min-w-0 @container">
          {selected ? (
            <div className="flex h-full flex-col">
              <div className="flex flex-wrap items-start gap-4 border-b border-line p-4">
                <Avatar name={selectedSupplier?.name ?? `Fournisseur #${selected.id}`} className="h-14 w-14 text-lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-lg font-bold">{selectedSupplier?.name ?? `Fournisseur #${selected.id}`}</h3>
                    {selectedSupplier && !selectedSupplier.is_active && <Pill tone="neutral">Inactif</Pill>}
                    {cheapest?.id === selected.id && rows.length > 1 && <Pill tone="info">Moins cher</Pill>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selected.is_primary ? (
                    <Pill tone="success">Principal</Pill>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setPrimary(selected.id)}
                      className="min-h-[32px] rounded-full border border-line px-2.5 text-xs font-semibold text-muted transition hover:border-primary/40 hover:text-primary disabled:opacity-50"
                    >
                      Définir principal
                    </button>
                  )}
                  <IconButton label="Retirer ce fournisseur" danger disabled={saving} onClick={() => remove(selected.id)}>
                    <Svg d={ICON.trash} className="h-4 w-4" />
                  </IconButton>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-px border-b border-line bg-line">
                <ContactCell label="Contact">{selectedContact}</ContactCell>
                <ContactCell label="Téléphone" href={selectedPhoneHref}>{selectedPhoneValue}</ContactCell>
                <ContactCell label="E-mail" href={selectedEmail ? `mailto:${selectedEmail}` : undefined}>{selectedEmail}</ContactCell>
                <ContactCell label="Localisation">{selectedPlace}</ContactCell>
              </div>

              <div className="flex-1 space-y-5 p-4">
                <section>
                  <h3 className="text-base font-bold">Lien produit</h3>
                  <p className="mb-3 mt-0.5 text-xs text-muted">Référence, prix d'achat et délai utilisés pour ce produit.</p>
                  <div className="grid gap-3 @sm:grid-cols-3">
                    <Field
                      id={fieldId(selected.id, "supplier_sku")}
                      label="Référence fournisseur"
                      value={selected.supplier_sku}
                      maxLength={MAX_SKU}
                      placeholder="ex. REF-2024-AB"
                      disabled={saving}
                      error={visibleError(selected, "supplier_sku")}
                      onChange={(v) => patch(selected.id, { supplier_sku: v })}
                      onBlur={() => {
                        touch(selected.id, "supplier_sku")
                        patch(selected.id, { supplier_sku: selected.supplier_sku.trim() })
                      }}
                      onEnter={() => void save()}
                    />
                    <Field
                      id={fieldId(selected.id, "cost_price")}
                      label="Prix d'achat (FCFA)"
                      value={selected.cost_price}
                      numeric
                      maxLength={10}
                      placeholder="—"
                      disabled={saving}
                      error={selectedCostError}
                      hint={selectedCostHint}
                      onChange={(v) => patch(selected.id, { cost_price: v })}
                      onBlur={() => touch(selected.id, "cost_price")}
                      onEnter={() => void save()}
                    />
                    <Field
                      id={fieldId(selected.id, "lead_time_days")}
                      label="Délai de livraison (jours)"
                      value={selected.lead_time_days}
                      numeric
                      maxLength={3}
                      placeholder="—"
                      disabled={saving}
                      error={visibleError(selected, "lead_time_days")}
                      onChange={(v) => patch(selected.id, { lead_time_days: v })}
                      onBlur={() => touch(selected.id, "lead_time_days")}
                      onEnter={() => void save()}
                    />
                  </div>
                </section>
                {cheapest && (
                  <p className="text-xs text-muted">
                    Prix d'achat le plus bas : <span className="font-semibold text-text">{formatPrice(cheapest.cost)}</span>
                    {supplierOf(cheapest.id)?.name ? ` chez ${supplierOf(cheapest.id)?.name}` : ""}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <InlineEmpty icon={ICON.link} title="Aucun fournisseur lié" text="Choisis un fournisseur dans la liste de gauche." />
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="border-t border-line bg-danger/5 px-4 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-page/50 px-4 py-3">
        <span aria-live="polite" className="text-xs text-muted">
          {dirty && !saving ? "Modifications non enregistrées" : ""}
        </span>
        <span className="inline-flex flex-wrap items-center gap-2">
          {dirty && (
            <button type="button" className={ghostBtn} disabled={saving} onClick={reset}>
              Annuler les modifications
            </button>
          )}
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || !dirty}
            className="min-h-[44px] rounded-lg bg-primary px-5 text-sm font-semibold text-white transition active:scale-95 disabled:opacity-50"
          >
            {saving ? "Enregistrement…" : "Enregistrer les fournisseurs"}
          </button>
        </span>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Panneau (point d'entrée)                                            */
/* ------------------------------------------------------------------ */

export default function AdminSupplierPanel({ product }: { product: Product }) {
  const current = useQuery({
    queryKey: ["admin-product-suppliers", product.slug],
    queryFn: () => productSuppliersApi.list(product.slug),
  })
  const all = useQuery({ queryKey: ["admin-suppliers"], queryFn: suppliersApi.list, staleTime: 30_000 })

  if (current.isLoading || all.isLoading) {
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Chargement des fournisseurs">
        <div className="h-24 animate-pulse rounded-lg bg-black/5" />
        <div className="h-10 max-w-xs animate-pulse rounded-lg bg-black/5" />
      </div>
    )
  }

  // Ne jamais afficher un éditeur vide en cas d'erreur : un enregistrement effacerait les liens existants.
  if (current.isError || all.isError) {
    return (
      <div role="alert" className="space-y-2 rounded-lg border border-danger/40 bg-danger/5 p-3 text-sm">
        <p className="text-danger">{getErrorMessage(current.error ?? all.error)}</p>
        <button
          type="button"
          className={ghostBtn}
          onClick={() => {
            if (current.isError) void current.refetch()
            if (all.isError) void all.refetch()
          }}
        >
          Réessayer
        </button>
      </div>
    )
  }

  return <Editor key={product.slug} product={product} initial={current.data ?? []} suppliers={all.data ?? []} />
}