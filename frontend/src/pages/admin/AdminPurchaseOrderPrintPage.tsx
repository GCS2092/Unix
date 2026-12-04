import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { purchaseOrdersApi } from "../../api/purchases"
import { formatPrice } from "../../lib/format"
import { LOGO_SRC } from "../../lib/logoConfig"
import { ErrorState, LoadingState } from "../../components/States"
import Button from "../../components/Button"
import { Svg } from "../../components/admin/ui"
import { ICON } from "../../components/admin/purchasingShared"
import { buttonClass } from "../../components/buttonStyles"
import { getErrorMessage } from "../../lib/errors"
import { saveBlob } from "../../lib/download"
import { toast } from "../../stores/toastStore"

/* Force l'impression des fonds colorés (sinon les navigateurs les suppriment) */
const KEEP_COLORS = "[print-color-adjust:exact] [-webkit-print-color-adjust:exact]"

function Info({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null
  return (
    <p className="text-sm leading-snug">
      <span className="text-muted">{label} : </span>
      <span className="font-medium">{value}</span>
    </p>
  )
}

function Party({ title, children, tour }: { title: string; children: React.ReactNode; tour?: string }) {
  return (
    <div data-tour={tour} className="break-inside-avoid rounded-lg border border-line p-3.5">
      <h3 className="mb-2 text-xs font-bold text-primary">{title}</h3>
      <div className="space-y-0.5">{children}</div>
    </div>
  )
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="text-sm font-semibold">{value}</dd>
    </div>
  )
}

export default function AdminPurchaseOrderPrintPage() {
  const { id } = useParams()
  const { i18n } = useTranslation()
  const fr = i18n.language.startsWith("fr")
  const locale = fr ? "fr-FR" : "en-US"
  const [showReceived, setShowReceived] = useState(true)
  const [busy, setBusy] = useState<"pdf" | "copy" | null>(null)
  const { data: o, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-purchase-order", id],
    queryFn: async () => purchaseOrdersApi.get(Number(id)),
  })

  if (isLoading) return <LoadingState />
  if (error || !o) return <ErrorState error={error} onRetry={() => void refetch()} />

  const date = (d?: string | null) => (d ? new Date(d).toLocaleDateString(locale, { day: "2-digit", month: "long", year: "numeric" }) : "")
  const seller = o.seller
  const company = (seller?.name || seller?.legal_name || "").trim()
  const supplier = o.supplier
  const supplierPlace = [supplier?.city, supplier?.country].filter(Boolean).join(", ")
  const supplierAddress = [supplier?.address, supplierPlace].filter(Boolean).join(" — ")
  const items = o.items ?? []
  const totalUnits = items.reduce((s, l) => s + l.quantity_ordered, 0)
  const companyLine = [
    seller?.legal_name && seller.legal_name !== company ? seller.legal_name : null,
    seller?.address,
    seller?.phone,
    seller?.email,
    seller?.ninea ? `NINEA : ${seller.ninea}` : null,
    seller?.rccm ? `RCCM : ${seller.rccm}` : null,
  ].filter(Boolean).join("  ·  ")
  const statusTone = o.status === "received" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700"
    : o.status === "cancelled" || o.status === "draft" ? "border-line bg-page text-muted"
    : "border-amber-500/40 bg-amber-500/10 text-amber-700"
  const cols = showReceived ? 7 : 5

  const supplierPhone = (supplier?.phone ?? "").replace(/\D/g, "").replace(/^00/, "")
  const hasEmail = Boolean(supplier?.email)
  const hasPhone = supplierPhone.length >= 8
  const orderDateLabel = date(o.order_date)
  const message = fr
    ? `Bonjour${supplier?.contact_name ? ` ${supplier.contact_name}` : ""}, voici notre bon de commande ${o.reference}${orderDateLabel ? ` du ${orderDateLabel}` : ""} : ${items.length} article(s), total ${formatPrice(o.total_amount)}. Merci de confirmer la disponibilité et le délai de livraison.`
    : `Hello${supplier?.contact_name ? ` ${supplier.contact_name}` : ""}, here is our purchase order ${o.reference}${orderDateLabel ? ` dated ${orderDateLabel}` : ""}: ${items.length} item(s), total ${formatPrice(o.total_amount)}. Please confirm availability and delivery time.`
  const mailto = supplier?.email
    ? `mailto:${supplier.email}?subject=${encodeURIComponent(fr ? `Bon de commande ${o.reference}` : `Purchase order ${o.reference}`)}&body=${encodeURIComponent(message)}`
    : null
  const wa = hasPhone ? `https://wa.me/${supplierPhone}?text=${encodeURIComponent(message)}` : null

  async function downloadPdf() {
    if (busy || !o) return
    setBusy("pdf")
    try {
      const res = await purchaseOrdersApi.pdf(Number(id))
      saveBlob(res.data, `${o.reference}.pdf`)
      toast.success(fr ? "PDF téléchargé." : "PDF downloaded.")
    } catch (e) {
      toast.error(getErrorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  async function copyMessage() {
    if (busy) return
    setBusy("copy")
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(message)
      } else {
        const ta = document.createElement("textarea")
        ta.value = message
        ta.setAttribute("readonly", "")
        ta.style.position = "fixed"
        ta.style.opacity = "0"
        document.body.appendChild(ta)
        ta.select()
        document.execCommand("copy")
        document.body.removeChild(ta)
      }
      toast.success(fr ? "Message copié." : "Message copied.")
    } catch {
      toast.error(fr ? "Copie impossible." : "Copy failed.")
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      {/* Barre d'outils (masquée à l'impression) */}
      <div data-tour="po-print-toolbar" className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to="/admin/boutique/achats" className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <Svg d={ICON.back} className="h-4 w-4" />{fr ? "Retour aux achats" : "Back to purchases"}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          {(o.units_received ?? 0) > 0 && (
            <label className="flex min-h-[44px] items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={showReceived} onChange={(e) => setShowReceived(e.target.checked)} />
              {fr ? "Afficher les quantités reçues" : "Show received quantities"}
            </label>
          )}
          <Button onClick={() => window.print()}><Svg d={ICON.print} className="h-4 w-4" />{fr ? "Imprimer" : "Print"}</Button>
        </div>
      </div>

      {/* Envoi : PDF + messages pré-remplis (masqué à l'impression) */}
      <div data-tour="po-send" className="mb-4 rounded-card border border-line bg-surface p-4 shadow-card print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold">{fr ? "Envoyer le bon" : "Send the order"}</h2>
            <p className="text-xs text-muted">{fr ? "PDF, e-mail ou WhatsApp : le message part pré-rempli avec la référence et le total." : "PDF, email or WhatsApp: the message is pre-filled with the reference and total."}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" loading={busy === "pdf"} onClick={() => void downloadPdf()}>
              <Svg d={ICON.file} className="h-4 w-4" />{fr ? "Télécharger PDF" : "Download PDF"}
            </Button>
            <a href={mailto ?? undefined} aria-disabled={!mailto} title={mailto ? undefined : (fr ? "Aucun e-mail fournisseur" : "No supplier email")}
              className={buttonClass({ variant: "secondary", size: "sm", className: !mailto ? "pointer-events-none opacity-50" : "" })}>
              <Svg d={ICON.mail} className="h-4 w-4" />{fr ? "E-mail" : "Email"}
            </a>
            <a href={wa ?? undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!wa} title={wa ? undefined : (fr ? "Aucun téléphone fournisseur" : "No supplier phone")}
              className={buttonClass({ variant: "secondary", size: "sm", className: !wa ? "pointer-events-none opacity-50" : "" })}>
              <Svg d={ICON.phone} className="h-4 w-4" />WhatsApp
            </a>
            <Button variant="ghost" size="sm" loading={busy === "copy"} onClick={() => void copyMessage()}>
              <Svg d={ICON.link} className="h-4 w-4" />{fr ? "Copier le message" : "Copy message"}
            </Button>
          </div>
        </div>
        {!hasEmail && !hasPhone && (
          <p className="mt-2 text-xs text-muted">{fr ? "Aucune coordonnée fournisseur : ajoutez e-mail ou téléphone dans la fiche fournisseur pour activer les envois." : "No supplier contact: add an email or phone in the supplier record to enable sending."}</p>
        )}
      </div>

      <div id="print-area" className="overflow-hidden rounded-card border border-line bg-surface shadow-card-lg print:rounded-none print:border-0 print:shadow-none">
        <div className={`h-2 bg-accent ${KEEP_COLORS}`} />

        <div className="space-y-6 p-5 sm:p-8 print:p-0 print:pt-4">
          {/* En-tête : société à gauche, identité du bon à droite */}
          <header data-tour="po-print-header" className="flex flex-wrap items-start justify-between gap-5">
            <div className="min-w-0">
              {LOGO_SRC && <img src={LOGO_SRC} alt={company} className="mb-2 block h-14 w-auto max-w-[240px] object-contain" />}
              <p className="text-lg font-extrabold">{company}</p>
              <div className="mt-0.5 space-y-0.5 text-xs text-muted">
                {seller?.address && <p>{seller.address}</p>}
                {seller?.phone && <p>{fr ? "Tél : " : "Phone: "}{seller.phone}</p>}
                {seller?.email && <p>{seller.email}</p>}
                {seller?.opening_hours && <p>{seller.opening_hours}</p>}
                {seller?.ninea && <p>NINEA : {seller.ninea}</p>}
                {seller?.rccm && <p>RCCM : {seller.rccm}</p>}
              </div>
            </div>
            <div className="text-right">
              <h2 className="text-3xl font-extrabold leading-none text-primary">{fr ? "Bon de commande" : "Purchase order"}</h2>
              <p className="mt-2 font-mono text-lg font-bold">{o.reference}</p>
              <span className={`mt-2 inline-block rounded-full border px-3 py-0.5 text-xs font-semibold ${statusTone} ${KEEP_COLORS}`}>{o.status_label}</span>
            </div>
          </header>

          {/* Dates clés */}
          <dl className={`grid grid-cols-2 gap-4 rounded-lg bg-page px-4 py-3 sm:grid-cols-4 print:bg-transparent print:px-0 ${KEEP_COLORS}`}>
            <Meta label={fr ? "Date d'émission" : "Issue date"} value={date(o.order_date) || "—"} />
            <Meta label={fr ? "Livraison prévue" : "Expected delivery"} value={date(o.expected_date) || "—"} />
            <Meta label={fr ? "Établi par" : "Prepared by"} value={o.created_by ?? "—"} />
            <Meta label={fr ? "Articles" : "Items"} value={`${items.length} · ${totalUnits} ${fr ? "unités" : "units"}`} />
          </dl>

          {/* Parties */}
          <div data-tour="po-print-parties" className="grid gap-3 sm:grid-cols-2">
            <Party title={fr ? "Fournisseur" : "Supplier"}>
              <p className="text-base font-bold">{supplier?.name ?? "—"}</p>
              <Info label={fr ? "Contact" : "Contact"} value={supplier?.contact_name} />
              <Info label={fr ? "Téléphone" : "Phone"} value={supplier?.phone} />
              <Info label="E-mail" value={supplier?.email} />
              <Info label={fr ? "Adresse" : "Address"} value={supplierAddress || null} />
            </Party>
            <Party title={fr ? "Livrer à" : "Deliver to"}>
              <p className="text-base font-bold">{company || "—"}</p>
              <Info label={fr ? "Adresse" : "Address"} value={seller?.address} />
              <Info label={fr ? "Téléphone" : "Phone"} value={seller?.phone} />
              <Info label="E-mail" value={seller?.email} />
            </Party>
          </div>

          {/* Lignes */}
          <div data-tour="po-print-lines" className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className={`bg-primary text-xs text-white ${KEEP_COLORS}`}>
                  <th className="w-8 rounded-tl-lg px-2.5 py-2.5 font-semibold">#</th>
                  <th className="px-2.5 py-2.5 font-semibold">{fr ? "Désignation" : "Description"}</th>
                  <th className="w-16 px-2.5 py-2.5 text-center font-semibold">{fr ? "Qté" : "Qty"}</th>
                  {showReceived && <th className="w-16 px-2.5 py-2.5 text-center font-semibold">{fr ? "Reçu" : "Rec'd"}</th>}
                  {showReceived && <th className="w-16 px-2.5 py-2.5 text-center font-semibold">{fr ? "Reste" : "Left"}</th>}
                  <th className="w-28 px-2.5 py-2.5 text-right font-semibold">{fr ? "Prix unitaire" : "Unit price"}</th>
                  <th className="w-28 rounded-tr-lg px-2.5 py-2.5 text-right font-semibold">{fr ? "Total" : "Total"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.length === 0 && (
                  <tr><td colSpan={cols} className="px-2.5 py-5 text-center text-muted">{fr ? "Aucune ligne." : "No lines."}</td></tr>
                )}
                {items.map((line, i) => (
                  <tr key={line.id} className={`break-inside-avoid ${i % 2 === 1 ? "bg-page/60 print:bg-transparent" : ""}`}>
                    <td className="px-2.5 py-3 text-muted">{i + 1}</td>
                    <td className="px-2.5 py-3">
                      <span className="font-semibold">{line.product_name ?? `${fr ? "Produit" : "Product"} #${line.product_id}`}</span>
                      {line.supplier_sku && <span className="block font-mono text-xs text-muted">{fr ? "Réf. " : "Ref. "}{line.supplier_sku}</span>}
                    </td>
                    <td className="px-2.5 py-3 text-center font-bold">{line.quantity_ordered}</td>
                    {showReceived && <td className="px-2.5 py-3 text-center">{line.quantity_received}</td>}
                    {showReceived && <td className="px-2.5 py-3 text-center">{line.remaining}</td>}
                    <td className="whitespace-nowrap px-2.5 py-3 text-right">{line.unit_cost === null ? "—" : formatPrice(line.unit_cost)}</td>
                    <td className="whitespace-nowrap px-2.5 py-3 text-right font-semibold">{formatPrice(line.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Total */}
          <div data-tour="po-print-total" className="break-inside-avoid ml-auto w-full max-w-xs">
            <div className={`flex items-center justify-between rounded-lg bg-primary px-4 py-3 text-white ${KEEP_COLORS}`}>
              <span className="text-sm font-semibold">{fr ? "Montant total" : "Grand total"}</span>
              <span className="money text-xl font-extrabold">{formatPrice(o.total_amount)}</span>
            </div>
          </div>

          {o.notes && (
            <Party title="Notes">
              <p className="whitespace-pre-line text-sm">{o.notes}</p>
            </Party>
          )}

          {showReceived && (o.receipts?.length ?? 0) > 0 && (
            <Party tour="po-print-receipts" title={fr ? "Réceptions" : "Receipts"}>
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
            </Party>
          )}

          {/* Conditions et signatures */}
          <section data-tour="po-print-signatures" className="break-inside-avoid">
            <p className="text-xs text-muted">
              {fr
                ? "Merci de confirmer la disponibilité et le délai de livraison. Toute modification doit être signalée avant expédition."
                : "Please confirm availability and delivery time. Any change must be reported before shipping."}
            </p>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[fr ? "Établi par" : "Prepared by", fr ? "Bon pour accord (fournisseur)" : "Approved by (supplier)"].map((title) => (
                <div key={title} className="rounded-lg border border-line p-3.5">
                  <p className="text-xs font-bold text-primary">{title}</p>
                  <p className="mt-4 border-b border-dashed border-line pb-1 text-xs text-muted">{fr ? "Nom" : "Name"} :</p>
                  <p className="mt-4 border-b border-dashed border-line pb-1 text-xs text-muted">{fr ? "Date" : "Date"} :</p>
                  <p className="mt-4 h-16 text-xs text-muted">{fr ? "Signature et cachet" : "Signature and stamp"} :</p>
                </div>
              ))}
            </div>
          </section>

          <footer className="border-t border-line pt-3 text-center text-[11px] text-muted">
            <div>{seller?.footer || (fr ? "Merci de confirmer la disponibilité et le délai de livraison." : "Please confirm availability and delivery time.")}</div>
            <div className="mt-1">{companyLine || company}</div>
          </footer>
        </div>
      </div>
    </div>
  )
}
