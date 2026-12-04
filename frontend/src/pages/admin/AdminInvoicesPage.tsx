import { useEffect, useState } from "react"
import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { adminApi } from "../../api/admin"
import type { InvoiceRow, InvoiceStatus } from "../../api/admin"
import { purchaseOrdersApi, type PurchaseOrderRow, type PurchaseOrderStatus } from "../../api/purchases"
import { saveBlob } from "../../lib/download"
import { adminPaths } from "../../lib/adminPaths"

const field =
  "mt-1 min-h-[44px] w-full rounded-lg border border-line bg-surface px-3 py-2 outline-none focus:border-primary"

async function errText(e: unknown): Promise<string> {
  const d = (e as { response?: { data?: unknown } })?.response?.data
  if (d instanceof Blob) {
    try {
      const j = JSON.parse(await d.text()) as { message?: string }
      return j.message ?? "Une erreur est survenue."
    } catch {
      return "Une erreur est survenue."
    }
  }
  return (d as { message?: string } | undefined)?.message ?? "Une erreur est survenue."
}

function money(n: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(n)
  } catch {
    return `${n} ${currency}`
  }
}

function Btn({ children, onClick, disabled, kind = "ghost" }: { children: ReactNode; onClick: () => void; disabled?: boolean; kind?: "primary" | "ghost" }) {
  const cls = kind === "primary" ? "border-primary bg-primary text-white" : "border-line bg-surface text-ink hover:border-primary"
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-sm font-semibold transition disabled:opacity-50 ${cls}`}>
      {children}
    </button>
  )
}

function Kpi({ label, value, tone = "" }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="rounded-card border border-line bg-surface p-4 shadow-card">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-1 text-2xl font-extrabold ${tone}`}>{value}</p>
    </div>
  )
}

export default function AdminInvoicesPage() {
  const { i18n } = useTranslation()
  const locale = i18n.language.startsWith("en") ? "en-US" : "fr-FR"

  const [input, setInput] = useState("")
  const [q, setQ] = useState("")
  const [status, setStatus] = useState<"" | InvoiceStatus>("")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<number[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    const id = setTimeout(() => { setQ(input.trim()); setPage(1) }, 350)
    return () => clearTimeout(id)
  }, [input])

  // La selection est videe quand un filtre change (ajustement pendant le rendu)
  const filterKey = [q, status, from, to].join("|")
  const [selectedKey, setSelectedKey] = useState(filterKey)
  if (selectedKey !== filterKey) {
    setSelectedKey(filterKey)
    setSelected([])
  }

  const list = useQuery({
    queryKey: ["admin-invoices", page, q, status, from, to],
    queryFn: async () => (await adminApi.invoices(page, { q, status, from, to })).data,
    placeholderData: keepPreviousData,
    staleTime: 0,
  })

  const bons = useQuery({
    queryKey: ["admin-invoice-purchase-orders"],
    queryFn: () => purchaseOrdersApi.list({}),
    staleTime: 30_000,
  })
  const bonRows = bons.data?.data ?? []

  const rows = list.data?.data ?? []
  const s = list.data?.summary
  const allOnPage = rows.length > 0 && rows.every((r) => selected.includes(r.id))
  const tooMany = s ? s.count > s.zip_limit : false

  function toggle(id: number) {
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
  }
  function togglePage() {
    setSelected((cur) => (allOnPage ? cur.filter((id) => !rows.some((r) => r.id === id)) : [...new Set([...cur, ...rows.map((r) => r.id)])]))
  }

  async function downloadOne(r: InvoiceRow) {
    setBusy(`pdf-${r.id}`)
    setError("")
    try {
      const res = await adminApi.invoicePdf(r.id)
      saveBlob(res.data, r.filename)
    } catch (e) {
      setError(await errText(e))
    } finally {
      setBusy(null)
    }
  }

  async function downloadZip(ids: number[]) {
    setBusy("zip")
    setError("")
    try {
      const res = await adminApi.invoicesZip({ ids, q, status, from, to })
      saveBlob(res.data, `factures-${new Date().toISOString().slice(0, 10)}.zip`)
    } catch (e) {
      setError(await errText(e))
    } finally {
      setBusy(null)
    }
  }

  type CN = { id: number; number: string }
  const cns = (r: InvoiceRow): CN[] => (r as unknown as { credit_notes?: CN[] }).credit_notes ?? []
  async function downloadCredit(c: { id: number; number: string }) {
    setBusy(`cn-${c.id}`)
    setError("")
    try {
      const res = await adminApi.creditNotePdf(c.id)
      saveBlob(res.data, `${c.number}.pdf`)
    } catch (e) {
      setError(await errText(e))
    } finally {
      setBusy(null)
    }
  }

  async function downloadBon(o: PurchaseOrderRow) {
    setBusy(`bon-${o.id}`)
    setError("")
    try {
      const res = await purchaseOrdersApi.pdf(o.id)
      saveBlob(res.data, `${o.reference}.pdf`)
    } catch (e) {
      setError(await errText(e))
    } finally {
      setBusy(null)
    }
  }

  function bonTone(status: PurchaseOrderStatus): string {
    if (status === "received") return "bg-success/10 text-success"
    if (status === "cancelled" || status === "draft") return "bg-muted/10 text-muted"
    return "bg-accent/10 text-accent"
  }

  const hasFilter = Boolean(q || status || from || to)

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold sm:text-2xl">Factures et bons</h1>
        <div data-tour="iv-zip" className="flex flex-wrap gap-2">
          <Btn disabled={selected.length === 0 || busy !== null} onClick={() => void downloadZip(selected)}>
            {busy === "zip" ? "Préparation…" : `Télécharger la sélection (${selected.length})`}
          </Btn>
          <Btn kind="primary" disabled={!s || s.count === 0 || tooMany || busy !== null} onClick={() => void downloadZip([])}>
            {busy === "zip" ? "Préparation…" : `Tout télécharger en ZIP${s ? ` (${s.count})` : ""}`}
          </Btn>
        </div>
      </div>

      {s && (
        <div data-tour="iv-kpi" className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi label="Factures" value={s.count} />
          <Kpi label="Émises" value={s.issued_count} />
          <Kpi label="Annulées" value={s.cancelled_count} tone={s.cancelled_count > 0 ? "text-danger" : ""} />
          <Kpi label="Montant émis" value={money(s.issued_total, "XOF", locale)} />
        </div>
      )}

      {tooMany && s && (
        <p className="mb-3 rounded-lg bg-accent/10 px-3 py-2 text-sm">
          {s.count} factures correspondent : le ZIP est limité à {s.zip_limit}. Réduis la période, ou coche des factures et utilise « Télécharger la sélection ».
        </p>
      )}
      {error && <p role="alert" className="mb-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

      <div data-tour="iv-filters" className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-sm font-medium sm:col-span-1">Recherche
          <input type="search" value={input} onChange={(e) => setInput(e.target.value)} placeholder="N°, client, e-mail, commande" className={field} />
        </label>
        <label className="block text-sm font-medium">Statut
          <select value={status} onChange={(e) => { setStatus(e.target.value as "" | InvoiceStatus); setPage(1) }} className={field}>
            <option value="">Tous</option>
            <option value="issued">Émises</option>
            <option value="cancelled">Annulées</option>
          </select>
        </label>
        <label className="block text-sm font-medium">Du
          <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1) }} className={field} />
        </label>
        <label className="block text-sm font-medium">Au
          <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1) }} className={field} />
        </label>
      </div>
      {hasFilter && (
        <p className="mb-3 text-sm">
          <button type="button" className="font-semibold text-primary hover:underline"
            onClick={() => { setInput(""); setQ(""); setStatus(""); setFrom(""); setTo(""); setPage(1) }}>
            Réinitialiser les filtres
          </button>
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold">Factures clients</h2>
            {s && <span className="text-xs text-muted">{s.count} facture{s.count > 1 ? "s" : ""}</span>}
          </div>

          {list.isLoading && <p className="py-8 text-center text-muted">Chargement…</p>}
          {list.error && (
            <p role="alert" className="py-4 text-danger">
              Impossible de charger les factures.{" "}
              <button type="button" className="font-semibold underline" onClick={() => void list.refetch()}>Réessayer</button>
            </p>
          )}
          {list.data && rows.length === 0 && <p className="py-8 text-center text-muted">Aucune facture ne correspond.</p>}

          {rows.length > 0 && (
            <>
            <label className="mb-3 flex min-h-[44px] items-center gap-3 text-sm font-semibold">
              <input type="checkbox" className="h-5 w-5" checked={allOnPage} onChange={togglePage} />
              Sélectionner la page
            </label>
            <ul data-tour="iv-table" className="space-y-3">
              {rows.map((r) => (
                <li key={r.id} className={`rounded-card border border-line border-l-4 bg-surface p-3.5 shadow-card ${r.status === "cancelled" ? "border-l-danger" : "border-l-success"}`}>
                  <div className="flex items-start justify-between gap-3">
                    <label className="flex min-w-0 items-center gap-3">
                      <input type="checkbox" className="h-5 w-5 shrink-0" checked={selected.includes(r.id)} onChange={() => toggle(r.id)} aria-label={`Sélectionner ${r.number}`} />
                      <span className="min-w-0">
                        <span className="block truncate font-mono text-xs font-semibold">{r.number}</span>
                        <span className="block text-xs text-muted">{r.issued_at ? new Date(r.issued_at).toLocaleDateString(locale) : "—"}</span>
                      </span>
                    </label>
                    <span className={`inline-block shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.status === "cancelled" ? "bg-danger/10 text-danger" : "bg-success/10 text-success"}`}>
                      {r.status === "cancelled" ? "Annulée" : "Émise"}
                    </span>
                  </div>
                  <div className="mt-3 flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{r.customer_name ?? "—"}</p>
                      <p className="truncate text-xs text-muted">{r.customer_email ?? ""}</p>
                    </div>
                    <p className="money shrink-0 text-right font-bold">{money(r.total, r.currency, locale)}</p>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
                    {r.order_id
                      ? <Link to={`/admin/boutique/commandes?q=${r.order_id}`} className="text-sm font-semibold text-primary hover:underline">Commande #{r.order_id}</Link>
                      : <Link to={adminPaths.formation.payments} className="text-sm font-semibold text-primary hover:underline">Formation{r.course_title ? ` · ${r.course_title}` : ""}</Link>}
                    <span className="inline-flex flex-wrap items-center justify-end gap-2"><Btn disabled={busy !== null} onClick={() => void downloadOne(r)}>{busy === `pdf-${r.id}` ? "…" : "PDF"}</Btn>{cns(r).map((c) => <Btn key={c.id} disabled={busy !== null} onClick={() => void downloadCredit(c)}>{"Avoir " + c.number.slice(-6)}</Btn>)}</span>
                  </div>
                </li>
              ))}
            </ul>
            </>
          )}

          {list.data && list.data.meta.last_page > 1 && (
            <div className="mt-4 flex items-center justify-center gap-3 text-sm">
              <Btn disabled={list.data.meta.current_page <= 1} onClick={() => setPage(list.data.meta.current_page - 1)}>Précédent</Btn>
              <span className="text-muted">Page {list.data.meta.current_page} / {list.data.meta.last_page}</span>
              <Btn disabled={list.data.meta.current_page >= list.data.meta.last_page} onClick={() => setPage(list.data.meta.current_page + 1)}>Suivant</Btn>
            </div>
          )}
        </div>

        <aside data-tour="iv-bons" className="h-fit rounded-card border border-line bg-surface p-4 shadow-card xl:sticky xl:top-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Bons de commande</h2>
              <p className="text-xs text-muted">PDF des bons fournisseurs — séparé des factures clients.</p>
            </div>
            <Link to="/admin/boutique/achats" className="text-sm font-semibold text-primary hover:underline">Voir tous les bons</Link>
          </div>

          {bons.isLoading && <p className="py-6 text-center text-muted">Chargement des bons…</p>}
          {bons.data && bonRows.length === 0 && <p className="py-6 text-center text-muted">Aucun bon de commande.</p>}

          {bonRows.length > 0 && (
            <ul className="space-y-3">
              {bonRows.map((o) => (
                <li key={o.id} className="rounded-xl border border-line bg-page/50 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-semibold">{o.reference}</p>
                      <p className="truncate text-sm font-medium">{o.supplier?.name ?? "—"}</p>
                      <p className="text-xs text-muted">{o.order_date ? new Date(o.order_date).toLocaleDateString(locale) : "—"}</p>
                    </div>
                    <span className={`inline-block shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${bonTone(o.status)}`}>{o.status_label}</span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
                    <p className="money font-bold">{money(o.total_amount, "XOF", locale)}</p>
                    <span className="inline-flex items-center gap-2">
                      <Btn disabled={busy !== null} onClick={() => void downloadBon(o)}>{busy === `bon-${o.id}` ? "…" : "PDF"}</Btn>
                      <Link to={`/admin/boutique/achats/${o.id}/bon`} className="text-sm font-semibold text-primary hover:underline">Bon</Link>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  )
}




