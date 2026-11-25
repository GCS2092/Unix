import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react"
import { Link } from "react-router-dom"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { productSuppliersApi, suppliersApi, type ProductSupplierRow, type SupplierRow } from "../../api/suppliers"
import { formatPrice } from "../../lib/format"
import { getErrorMessage } from "../../lib/errors"
import { parseSnPhone } from "../../lib/phone"
import { toast } from "../../stores/toastStore"
import { inputClass } from "../../components/admin/adminStyles"
import type { Product } from "../../types"

/* ------------------------------------------------------------------ */
/* Constantes & types                                                  */
/* ------------------------------------------------------------------ */

const MAX_SKU = 100
const MAX_COST = 1_000_000_000
const MAX_LEAD_DAYS = 365

const miniBtn =
  "grid h-9 w-9 flex-none place-items-center rounded-md border border-line bg-surface text-sm transition hover:bg-black/5 active:scale-95 disabled:opacity-30"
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

function SupplierContact({ supplier }: { supplier?: SupplierWithContact }) {
  const phone = supplier?.phone ? parseSnPhone(supplier.phone) : null
  const email = supplier?.email?.trim() || null
  if (!phone && !email) return null

  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
      {phone &&
        (phone.valid ? (
          <a href={phone.href ?? undefined} className="font-medium text-primary hover:underline">
            {phone.display}
          </a>
        ) : (
          <span className="text-danger" title="Numéro à corriger dans la fiche fournisseur">
            {phone.display} (numéro invalide)
          </span>
        ))}
      {email && (
        <a href={`mailto:${email}`} className="truncate font-medium text-primary hover:underline">
          {email}
        </a>
      )}
    </p>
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
  const [touched, setTouched] = useState<Record<string, true>>({})
  const [attempted, setAttempted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dirty = useMemo(() => JSON.stringify(rows) !== JSON.stringify(base), [rows, base])
  const errors = useMemo(() => Object.fromEntries(rows.map((r) => [r.id, validate(r)])) as Record<number, FieldErrors>, [rows])

  const linkedIds = new Set(rows.map((r) => r.id))
  const candidates = suppliers.filter((s) => !linkedIds.has(s.id))
  const supplierOf = (id: number) => suppliers.find((s) => s.id === id) as SupplierWithContact | undefined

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
  }, [rows])

  const fieldId = (id: number, f: string) => `${uid}-${id}-${f}`
  const touch = (id: number, f: FieldName) => setTouched((t) => ({ ...t, [`${id}:${f}`]: true }))
  const visibleError = (r: Draft, f: FieldName) => (attempted || touched[`${r.id}:${f}`] ? errors[r.id]?.[f] : undefined)

  function patch(id: number, p: Partial<Draft>) {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)))
  }

  function addSupplier(id: number) {
    focusAfterRender.current = fieldId(id, "supplier_sku")
    setRows((rs) => [...rs, { id, supplier_sku: "", cost_price: "", lead_time_days: "", is_primary: rs.length === 0 }])
  }

  function remove(id: number) {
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
    setTouched({})
    setAttempted(false)
    setError(null)
  }

  async function save() {
    if (saving || !dirty) return
    setAttempted(true)

    if (rows.some((r) => Object.keys(errors[r.id] ?? {}).length > 0)) {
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

  return (
    <div ref={containerRef} className="space-y-3">
      {rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line px-4 py-5 text-sm text-muted">
          Aucun fournisseur associé à ce produit. Ajoute-en un avec la liste ci-dessous.
        </div>
      ) : (
        <ul className="space-y-2" role="radiogroup" aria-label="Fournisseur principal">
          {rows.map((r) => {
            const supplier = supplierOf(r.id)
            const costError = visibleError(r, "cost_price")
            const costHint = r.cost_price !== "" && !errors[r.id]?.cost_price ? formatPrice(Number(r.cost_price)) : undefined

            return (
              <li
                key={r.id}
                className={`space-y-3 rounded-lg border bg-surface p-3 ${r.is_primary ? "border-primary/60" : "border-line"}`}
              >
                <div className="flex flex-wrap items-start gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                      <span className="truncate">{supplier?.name ?? `Fournisseur #${r.id}`}</span>
                      {supplier && !supplier.is_active && (
                        <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-muted">Inactif</span>
                      )}
                      {cheapest?.id === r.id && rows.length > 1 && (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">Moins cher</span>
                      )}
                    </p>
                    <SupplierContact supplier={supplier} />
                  </div>

                  <label className="flex min-h-[36px] flex-none cursor-pointer items-center gap-1.5 text-xs font-semibold">
                    <input
                      type="radio"
                      name={`${uid}-primary`}
                      className="h-4 w-4"
                      checked={r.is_primary}
                      disabled={saving}
                      onChange={() => setPrimary(r.id)}
                    />
                    Principal
                  </label>
                  <button
                    type="button"
                    className={miniBtn}
                    disabled={saving}
                    onClick={() => remove(r.id)}
                    aria-label={`Retirer ${supplier?.name ?? `le fournisseur #${r.id}`}`}
                  >
                    ✕
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Field
                    id={fieldId(r.id, "supplier_sku")}
                    label="Référence fournisseur"
                    value={r.supplier_sku}
                    maxLength={MAX_SKU}
                    placeholder="ex. REF-2024-AB"
                    disabled={saving}
                    error={visibleError(r, "supplier_sku")}
                    onChange={(v) => patch(r.id, { supplier_sku: v })}
                    onBlur={() => {
                      touch(r.id, "supplier_sku")
                      patch(r.id, { supplier_sku: r.supplier_sku.trim() })
                    }}
                    onEnter={() => void save()}
                  />
                  <Field
                    id={fieldId(r.id, "cost_price")}
                    label="Prix d'achat (FCFA)"
                    value={r.cost_price}
                    numeric
                    maxLength={10}
                    placeholder="—"
                    disabled={saving}
                    error={costError}
                    hint={costHint}
                    onChange={(v) => patch(r.id, { cost_price: v })}
                    onBlur={() => touch(r.id, "cost_price")}
                    onEnter={() => void save()}
                  />
                  <Field
                    id={fieldId(r.id, "lead_time_days")}
                    label="Délai de livraison (jours)"
                    value={r.lead_time_days}
                    numeric
                    maxLength={3}
                    placeholder="—"
                    disabled={saving}
                    error={visibleError(r, "lead_time_days")}
                    onChange={(v) => patch(r.id, { lead_time_days: v })}
                    onBlur={() => touch(r.id, "lead_time_days")}
                    onEnter={() => void save()}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <select
          className={`${inputClass} max-w-xs flex-1`}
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
          <Link to="/admin/boutique/fournisseurs" className="text-sm font-semibold text-primary hover:underline">
            Créer un fournisseur
          </Link>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !dirty}
          className="min-h-[44px] rounded-lg bg-primary px-5 text-sm font-semibold text-white transition active:scale-95 disabled:opacity-50"
        >
          {saving ? "Enregistrement…" : "Enregistrer les fournisseurs"}
        </button>
        {dirty && (
          <button type="button" className={ghostBtn} disabled={saving} onClick={reset}>
            Annuler les modifications
          </button>
        )}
        <span aria-live="polite" className="text-xs text-muted">
          {dirty && !saving ? "Modifications non enregistrées" : ""}
        </span>
      </div>

      {cheapest && (
        <p className="text-xs text-muted">
          Prix d'achat le plus bas : <span className="font-semibold text-text">{formatPrice(cheapest.cost)}</span>
          {supplierOf(cheapest.id)?.name ? ` chez ${supplierOf(cheapest.id)?.name}` : ""}
        </p>
      )}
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