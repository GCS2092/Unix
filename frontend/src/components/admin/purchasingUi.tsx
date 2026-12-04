import { useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { accessoriesApi } from "../../api/accessories"
import type { Product } from "../../types"
import { formatPrice } from "../../lib/format"
import { Svg, Thumb, type Tone } from "./ui"
import { inputClass, labelClass } from "./adminStyles"
import { ICON, gradientFor, initialsOf } from "./purchasingShared"

/* Champ avec libellé et aide */
export function Field({ label, children, hint, className = "" }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`block text-sm ${className}`}>
      <span className={labelClass}>{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
}

/* Bloc de formulaire avec icône : structure l'information en sections claires */
export function FormSection({ icon, title, hint, children }: { icon: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-line/80 bg-page/40 p-4">
      <header className="mb-3 flex items-center gap-2.5">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary"><Svg d={icon} className="h-4 w-4" /></span>
        <div className="min-w-0">
          <h3 className="text-sm font-bold leading-tight">{title}</h3>
          {hint && <p className="text-xs text-muted">{hint}</p>}
        </div>
      </header>
      {children}
    </section>
  )
}

/* Barre de progression (réception, paiement) */
const BAR: Record<Tone, string> = {
  neutral: "bg-slate-400",
  success: "bg-emerald-500",
  warn: "bg-amber-500",
  danger: "bg-danger",
  info: "bg-primary",
}

export function ProgressBar({ value, tone = "info", className = "" }: { value: number; tone?: Tone; className?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-line ${className}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full transition-all ${BAR[tone]}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

/* Zone vide à l'intérieur d'un formulaire */
export function InlineEmpty({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-surface/60 px-4 py-6 text-center">
      <span className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-primary/10 text-primary"><Svg d={icon} className="h-5 w-5" /></span>
      <p className="mt-2 text-sm font-semibold">{title}</p>
      <p className="text-xs text-muted">{text}</p>
    </div>
  )
}

/* Recherche de produit avec liste déroulante (utilisée par fournisseurs et bons de commande) */
export function ProductSearch({
  onPick, exclude, placeholder = "Chercher un produit…", disabled = false, showKind = false,
}: {
  onPick: (p: Product) => void
  exclude: Set<number>
  placeholder?: string
  disabled?: boolean
  showKind?: boolean
}) {
  const [q, setQ] = useState("")
  const [open, setOpen] = useState(false)
  const term = q.trim()
  const found = useQuery({
    queryKey: ["admin-product-search", term],
    queryFn: () => accessoriesApi.search(term),
    enabled: open && term.length > 0,
    staleTime: 15_000,
  })
  const options = (found.data ?? []).filter((p) => !exclude.has(p.id) && p.kind !== "bundle")

  function pick(p: Product) {
    onPick(p)
    setQ("")
    setOpen(false)
  }

  return (
    <div>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted"><Svg d={ICON.search} className="h-4 w-4" /></span>
        <input
          type="search"
          value={q}
          disabled={disabled}
          onChange={(e) => { setQ(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          className={`${inputClass} pl-9`}
        />
      </div>
      {open && term.length > 0 && (
        <>
          <button type="button" aria-label="Fermer" className="fixed inset-0 z-10 cursor-default" onClick={() => setOpen(false)} />
          <ul className="relative z-20 mt-2 max-h-64 w-full overflow-auto rounded-xl border border-line bg-surface shadow-card-lg">
            {found.isLoading && <li className="p-3 text-sm text-muted">Recherche…</li>}
            {found.isError && <li className="p-3 text-sm text-danger">Recherche impossible. Réessaie dans un instant.</li>}
            {!found.isLoading && !found.isError && options.length === 0 && (
              <li className="p-3 text-sm text-muted">Aucun produit trouvé pour « {term} ».</li>
            )}
            {options.slice(0, 12).map((p) => (
              <li key={p.id}>
                <button type="button" disabled={disabled} onClick={() => pick(p)} className="flex w-full items-center gap-3 px-3 py-2 text-left transition hover:bg-page disabled:opacity-50">
                  <Thumb src={p.image_url} className="h-10 w-10" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.name}</span>
                    <span className="block text-xs text-muted">
                      {showKind && p.kind ? `${KIND_LABEL[p.kind] ?? p.kind} · ` : ""}{formatPrice(p.price)}
                      {p.stock !== undefined && ` · ${p.stock} en stock`}
                    </span>
                  </span>
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Svg d={ICON.plus} className="h-4 w-4" /></span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

const KIND_LABEL: Record<string, string> = { device: "Appareil", accessory: "Accessoire", bundle: "Pack" }

export function Avatar({ name, className = "h-11 w-11 text-sm" }: { name: string; className?: string }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-xl bg-gradient-to-br ${gradientFor(name)} font-bold text-white shadow-sm ${className}`}>
      {initialsOf(name)}
    </span>
  )
}