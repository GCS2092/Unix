import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { purchaseOrdersApi } from "../../api/purchases"
import { formatPrice } from "../../lib/format"
import { usePublicShop } from "../../hooks/usePublicShop"
import { LOGO_SRC } from "../../lib/logoConfig"
import { ErrorState, LoadingState } from "../../components/States"
import Button from "../../components/Button"

function Info({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null
  return (
    <p className="text-sm leading-snug">
      <span className="text-muted">{label} : </span>
      <span className="font-medium">{value}</span>
    </p>
  )
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="break-inside-avoid rounded-lg border border-line bg-page/50 p-3 print:bg-transparent">
      <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">{title}</h3>
      <div className="space-y-0.5">{children}</div>
    </div>
  )
}

export default function AdminPurchaseOrderPrintPage() {
  const { id } = useParams()
  const { i18n } = useTranslation()
  const fr = i18n.language.startsWith("fr")
  const locale = fr ? "fr-FR" : "en-US"
  const [showReceived, setShowReceived] = useState(true)
  const shopQ = usePublicShop()
  const { data: o, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-purchase-order", id],
    queryFn: async () => purchaseOrdersApi.get(Number(id)),
  })

  if (isLoading) return <LoadingState />
  if (error || !o) return <ErrorState error={error} onRetry={() => void refetch()} />

  const shop = shopQ.data
  const company = (shop?.shop_name || shop?.legal_name || "").trim()
  const supplier = o.supplier
  const supplierPlace = [supplier?.city, supplier?.country].filter(Boolean).join(", ")
  const supplierAddress = [supplier?.address, supplierPlace].filter(Boolean).join(" — ")
  const items = o.items ?? []
  const companyLine = [shop?.legal_name && shop.legal_name !== company ? shop.legal_name : null, shop?.legal_address, shop?.legal_phone, shop?.legal_email].filter(Boolean).join("  ·  ")
  const statusTone = o.status === "received" ? "border-emerald-500/40 text-emerald-700"
    : o.status === "cancelled" ? "border-line text-muted"
    : o.status === "draft" ? "border-line text-muted"
    : "border-amber-500/50 text-amber-700"

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to="/admin/boutique/achats" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-primary hover:underline">
          {"← "}{fr ? "Achats" : "Purchases"}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          {(o.units_received ?? 0) > 0 && (
            <label className="flex min-h-[44px] items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={showReceived} onChange={(e) => setShowReceived(e.target.checked)} />
              {fr ? "Afficher les quantités reçues" : "Show received quantities"}
            </label>
          )}
          <Button onClick={() => window.print()}>{fr ? "Imprimer" : "Print"}</Button>
        </div>
      </div>

      <div id="print-area" className="overflow-hidden rounded-card border border-line bg-surface shadow-card print:rounded-none print:border-0 print:shadow-none">
        <div className="h-2 bg-primary" />
        <div className="space-y-5 p-5 sm:p-8 print:p-0 print:pt-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              {LOGO_SRC && <img src={LOGO_SRC} alt={company} className="mb-2 block h-14 w-auto max-w-[240px] object-contain" />}
              <p className="text-lg font-extrabold text-primary">{company}</p>
              <div className="mt-0.5 space-y-0.5 text-xs text-muted">
                {shop?.legal_address && <p>{shop.legal_address}</p>}
                {shop?.legal_phone && <p>{fr ? "Tél : " : "Phone: "}{shop.legal_phone}</p>}
                {shop?.legal_email && <p>{shop.legal_email}</p>}
                {shop?.opening_hours && <p>{shop.opening_hours}</p>}
              </div>
            </div>
            <div className="text-right">
              <h2 className="text-2xl font-extrabold uppercase tracking-wide text-primary">{fr ? "Bon de commande" : "Purchase order"}</h2>
              <p className="mt-1 font-mono text-base font-bold">{o.reference}</p>
              <p className="text-xs text-muted">{fr ? "Émis le " : "Issued on "}{o.order_date ? new Date(o.order_date).toLocaleDateString(locale) : ""}</p>
              {o.expected_date && <p className="text-xs text-muted">{fr ? "Livraison prévue : " : "Expected: "}{new Date(o.expected_date).toLocaleDateString(locale)}</p>}
              <p className={`mt-1 inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusTone}`}>{o.status_label}</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Block title={fr ? "Fournisseur" : "Supplier"}>
              <p className="text-base font-bold">{supplier?.name ?? "—"}</p>
              {supplier?.contact_name && <Info label={fr ? "Contact" : "Contact"} value={supplier.contact_name} />}
              <Info label={fr ? "Téléphone" : "Phone"} value={supplier?.phone} />
              <Info label="E-mail" value={supplier?.email} />
              <Info label={fr ? "Adresse" : "Address"} value={supplierAddress || null} />
            </Block>
            <Block title={fr ? "Émis par" : "Issued by"}>
              <Info label={fr ? "Référence interne" : "Internal ref."} value={o.reference} />
              <Info label={fr ? "Créé par" : "Created by"} value={o.created_by} />
              <Info label={fr ? "Date" : "Date"} value={o.created_at ? new Date(o.created_at).toLocaleDateString(locale) : null} />
            </Block>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="bg-primary text-[11px] uppercase tracking-wide text-white">
                  <th className="w-8 px-2 py-2 font-semibold">#</th>
                  <th className="px-2 py-2 font-semibold">{fr ? "Désignation" : "Description"}</th>
                  <th className="w-16 px-2 py-2 text-center font-semibold">{fr ? "Qté" : "Qty"}</th>
                  {showReceived && <th className="w-16 px-2 py-2 text-center font-semibold">{fr ? "Reçu" : "Rec'd"}</th>}
                  {showReceived && <th className="w-16 px-2 py-2 text-center font-semibold">{fr ? "Reste" : "Left"}</th>}
                  <th className="w-24 px-2 py-2 text-right font-semibold">{fr ? "Prix unit." : "Unit price"}</th>
                  <th className="w-24 px-2 py-2 text-right font-semibold">{fr ? "Total" : "Total"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.length === 0 && (
                  <tr><td colSpan={7} className="px-2 py-4 text-center text-muted">{fr ? "Aucune ligne." : "No lines."}</td></tr>
                )}
                {items.map((line, i) => (
                  <tr key={line.id} className="break-inside-avoid">
                    <td className="px-2 py-2.5 text-muted">{i + 1}</td>
                    <td className="px-2 py-2.5 font-medium">
                      {line.product_name ?? `Produit #${line.product_id}`}
                      {line.supplier_sku && <span className="ml-2 text-xs font-normal text-muted">réf. {line.supplier_sku}</span>}
                    </td>
                    <td className="px-2 py-2.5 text-center font-bold">{line.quantity_ordered}</td>
                    {showReceived && <td className="px-2 py-2.5 text-center">{line.quantity_received}</td>}
                    {showReceived && <td className="px-2 py-2.5 text-center">{line.remaining}</td>}
                    <td className="whitespace-nowrap px-2 py-2.5 text-right">{line.unit_cost === null ? "—" : formatPrice(line.unit_cost)}</td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-right font-semibold">{formatPrice(line.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="ml-auto w-full max-w-xs space-y-1 text-sm">
            <p className="flex justify-between"><span className="text-muted">{fr ? "Total HT" : "Subtotal"}</span><span>{formatPrice(o.total_amount)}</span></p>
            <p className="flex justify-between rounded bg-primary px-2 py-1.5 text-base font-bold text-white"><span>{fr ? "Montant total" : "Grand total"}</span><span>{formatPrice(o.total_amount)}</span></p>
          </div>

          {o.notes && (
            <Block title={fr ? "Notes" : "Notes"}>
              <p className="whitespace-pre-line text-sm">{o.notes}</p>
            </Block>
          )}

          {showReceived && (o.receipts?.length ?? 0) > 0 && (
            <Block title={fr ? "Réceptions" : "Receipts"}>
              <ul className="space-y-1 text-sm">
                {o.receipts!.map((r) => (
                  <li key={r.id} className="flex flex-wrap gap-x-3 text-muted">
                    <span className="font-medium text-ink">{r.created_at ? new Date(r.created_at).toLocaleDateString(locale) : ""}</span>
                    <span>{r.received_by ?? ""}</span>
                    {r.note && <span className="italic">« {r.note} »</span>}
                    <span>{r.items.reduce((s, i) => s + i.quantity, 0)} {fr ? "unité(s)" : "unit(s)"}</span>
                  </li>
                ))}
              </ul>
            </Block>
          )}

          <div className="break-inside-avoid">
            <p className="text-xs text-muted">
              {fr
                ? "Merci de confirmer la disponibilité et le délai de livraison. Toute modification doit être signalée avant expédition."
                : "Please confirm availability and delivery time. Any change must be reported before shipping."}
            </p>
            <div className="mt-2 grid break-inside-avoid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
              {[fr ? "Émis par" : "Issued by", fr ? "Bon pour accord (fournisseur)" : "Approved by (supplier)"].map((title) => (
                <div key={title} className="rounded-lg border border-line p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{title}</p>
                  <p className="mt-3 border-b border-line pb-1 text-xs text-muted">{fr ? "Nom" : "Name"} :</p>
                  <p className="mt-3 border-b border-line pb-1 text-xs text-muted">{fr ? "Date" : "Date"} :</p>
                  <p className="mt-3 h-14 text-xs text-muted">{fr ? "Signature" : "Signature"} :</p>
                </div>
              ))}
            </div>
          </div>

          <p className="border-t border-line pt-3 text-center text-[11px] text-muted">
            {companyLine || company}
          </p>
        </div>
      </div>
    </div>
  )
}
