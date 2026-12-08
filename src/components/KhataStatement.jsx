import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import Swal from "sweetalert2"
import { Download, MessageCircle, Printer, X } from "lucide-react"
import { call, money } from "../lib/utils"
import { lockPageScroll } from "../lib/scrollLock"
import { printReceiptElement, saveReceiptAsPdf, sharePdfOnWhatsApp } from "../lib/printReceipt"

// One customer's khata for a month as a statement (a "month bill"): the shop, the customer, what they owed from before,
// every credit (with the bill's items when it came from a bill) and payment, and what they owe now.
// Print it, save it as a PDF, or send a short version on WhatsApp. Styles are inline so the print / PDF copy looks
// the same as the screen.

const ink = "#0f172a"
const muted = "#64748b"
const line = "#e2e8f0"
const blue = "#0284c7"
const navy = "#1e3a8a"

const cell = { padding: "7px 8px", borderBottom: `1px solid ${line}`, verticalAlign: "top", fontSize: "12.5px" }
const num = { ...cell, textAlign: "right", whiteSpace: "nowrap" }

/** while a khata popup is open the page behind it does not scroll (the app's shared, counted lock) */
export function useLockPageScroll() {
  useEffect(() => lockPageScroll(), [])
}

const qtyText = (q) => (Number.isInteger(q) ? String(q) : String(Number(q.toFixed(3))))

export function KhataStatement({ shop, detail, monthLabel, dayLabel, onClose }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  useLockPageScroll()
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])
  const c = detail.customer
  const entries = [...(detail.entries || [])].sort((a, b) =>
    a.entry_date === b.entry_date ? String(a.created_at).localeCompare(String(b.created_at)) : a.entry_date.localeCompare(b.entry_date))
  const closing = Number(detail.closing) || 0
  const fileName = `Khata_${c.name}_${detail.month || monthLabel}`.replace(/[^a-zA-Z0-9._-]+/g, "_")

  const print = async () => {
    setBusy(true)
    try { await printReceiptElement("khata-statement", { pageWidth: "a4" }) } finally { setBusy(false) }
  }
  const pdf = async () => {
    setBusy(true)
    try { await saveReceiptAsPdf("khata-statement", { pageWidth: "a4", filename: `${fileName}.pdf` }) } finally { setBusy(false) }
  }
  // the statement goes to the customer on WhatsApp: the PDF itself on a phone, a link to it from a computer
  const whatsapp = async () => {
    const text = t("khata.stmtWaMessage",
      "Namaste {{name}}, here is your khata statement from {{shop}} for {{month}}. Balance due: {{amount}}. Thank you!",
      { name: c.name, shop: shop?.name || "", month: monthLabel, amount: money(Math.max(0, closing)) })
    const waWindow = null
    setBusy(true)
    try {
      const res = await saveReceiptAsPdf("khata-statement", { pageWidth: "a4", filename: `${fileName}.pdf`, returnBlob: true })
      if (!res?.blob) { waWindow?.close(); return }
      await sharePdfOnWhatsApp({
        blob: res.blob,
        filename: `${fileName}.pdf`,
        text,
        phone: c.phone,
        linkLabel: t("khata.stmtLinkLabel", "Statement (PDF)"),
        waWindow,
        readyTitle: t("khata.stmtReadyTitle", "Statement ready"),
        readyText: t("khata.stmtReadyText", "WhatsApp opens with the message and the link to the statement PDF. Just press send."),
        openLabel: t("khata.stmtOpenWa", "Open WhatsApp"),
        cancelLabel: t("common.cancel", "Cancel"),
        uploadPdf: async (pdf) => (await call("/khata/statement", { method: "POST", body: JSON.stringify({ pdf }) }))?.url || ""
      })
    } catch (err) {
      waWindow?.close()
      Swal.fire({ icon: "error", title: t("khata.stmtShareFailed", "Could not send the statement"), text: err?.detail || err?.message || "", confirmButtonColor: "#0284c7" })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="khata-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="khata-modal khata-stmt-modal" role="dialog" aria-modal="true">
        <div className="khata-modal-head">
          <h3>{t("khata.statement", "Month statement")}</h3>
          <button type="button" className="khata-icon-btn" onClick={onClose} aria-label={t("common.close", "Close")}><X size={17} /></button>
        </div>

        <div className="khata-stmt-actions">
          <button type="button" className="khata-stmt-btn primary" onClick={print} disabled={busy}><Printer size={16} /> {t("khata.stmtPrint", "Print")}</button>
          <button type="button" className="khata-stmt-btn" onClick={pdf} disabled={busy}><Download size={16} /> {t("khata.stmtPdf", "Download PDF")}</button>
          <button type="button" className="khata-stmt-btn wa" onClick={whatsapp} disabled={busy}><MessageCircle size={16} /> {t("khata.stmtWhatsapp", "Send on WhatsApp")}</button>
        </div>

        <div className="khata-stmt-scroll">
          <div id="khata-statement" style={{ background: "#fff", color: ink, fontFamily: "Inter, Arial, sans-serif", padding: "22px 24px", boxSizing: "border-box" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, borderBottom: `2px solid ${ink}`, paddingBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                {/* the shop's logo (its first letter when it has none) */}
                {shop?.logo_url ? (
                  <img src={shop.logo_url} alt="" crossOrigin="anonymous"
                    style={{ width: 56, height: 56, objectFit: "contain", borderRadius: 10, border: `1px solid ${line}`, background: "#fff", flexShrink: 0 }} />
                ) : (
                  <div style={{ width: 52, height: 52, borderRadius: "50%", border: `2px solid ${blue}`, color: blue, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, fontWeight: 800, flexShrink: 0 }}>
                    {(shop?.name || "?").trim().charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                <div style={{ fontSize: 20, fontWeight: 800 }}>{shop?.name || ""}</div>
                {shop?.address && <div style={{ fontSize: 12, color: muted, marginTop: 2 }}>{shop.address}</div>}
                {shop?.phone && <div style={{ fontSize: 12, color: muted }}>{t("khata.stmtTel", "Tel")}: {shop.phone}</div>}
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: blue, textTransform: "uppercase", letterSpacing: 0.5 }}>{t("khata.stmtTitle", "Khata statement")}</div>
                <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>{monthLabel}</div>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", gap: 16, margin: "12px 0 14px", fontSize: 13 }}>
              <div>
                <div style={{ color: muted, fontSize: 11, textTransform: "uppercase", fontWeight: 700 }}>{t("khata.stmtCustomer", "Customer")}</div>
                <div style={{ fontWeight: 800, fontSize: 15 }}>{c.name}</div>
                {c.phone && <div style={{ color: muted }}>+91 {c.phone}</div>}
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ color: muted, fontSize: 11, textTransform: "uppercase", fontWeight: 700 }}>{t("khata.stmtDate", "Statement date")}</div>
                <div style={{ fontWeight: 700 }}>{new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</div>
              </div>
            </div>

            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: "#f1f5f9" }}>
                  <th style={{ ...cell, textAlign: "left", fontSize: 11, color: muted, textTransform: "uppercase" }}>{t("khata.date", "Date")}</th>
                  <th style={{ ...cell, textAlign: "left", fontSize: 11, color: muted, textTransform: "uppercase" }}>{t("khata.stmtDetails", "Details")}</th>
                  <th style={{ ...num, fontSize: 11, color: muted, textTransform: "uppercase" }}>{t("khata.credit", "Credit")}</th>
                  <th style={{ ...num, fontSize: 11, color: muted, textTransform: "uppercase" }}>{t("khata.paid", "Paid")}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={cell} />
                  <td style={{ ...cell, fontWeight: 700 }}>{t("khata.opening", "From earlier")}</td>
                  <td style={num}>{Number(detail.opening) > 0 ? money(detail.opening) : ""}</td>
                  <td style={num}>{Number(detail.opening) < 0 ? money(-detail.opening) : ""}</td>
                </tr>
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td style={{ ...cell, whiteSpace: "nowrap" }}>{dayLabel(e.entry_date)}</td>
                    <td style={cell}>
                      <div style={{ fontWeight: 600 }}>
                        {e.bill?.number ? `${t("khata.stmtBill", "Bill")} #${e.bill.number}` : (e.note || (e.kind === "credit" ? t("khata.credit", "Credit") : t("khata.payment", "Payment")))}
                      </div>
                      {e.bill?.items?.length > 0 && (
                        <div style={{ color: muted, fontSize: 11.5, marginTop: 2, lineHeight: 1.45 }}>
                          {e.bill.items.map((it, i) => (
                            <div key={i}>{qtyText(it.quantity)}{it.unit ? ` ${it.unit}` : ""} × {it.name} — {money(it.amount)}</div>
                          ))}
                          {e.bill.discount > 0 && <div>{t("khata.stmtDiscount", "Discount")}: −{money(e.bill.discount)}</div>}
                        </div>
                      )}
                      {!e.bill && e.note && e.kind === "payment" && <div style={{ color: muted, fontSize: 11.5 }}>{t("khata.payment", "Payment")}</div>}
                    </td>
                    <td style={{ ...num, color: blue, fontWeight: 700 }}>{e.kind === "credit" ? money(e.amount) : ""}</td>
                    <td style={{ ...num, color: navy, fontWeight: 700 }}>{e.kind === "payment" ? money(e.amount) : ""}</td>
                  </tr>
                ))}
                <tr style={{ background: "#f8fafc" }}>
                  <td style={cell} />
                  <td style={{ ...cell, fontWeight: 800 }}>{t("khata.stmtTotal", "Total this month")}</td>
                  <td style={{ ...num, fontWeight: 800, color: blue }}>{money(detail.credit)}</td>
                  <td style={{ ...num, fontWeight: 800, color: navy }}>{money(detail.paid)}</td>
                </tr>
              </tbody>
            </table>

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
              <div style={{ minWidth: 260, border: `1.5px solid ${ink}`, borderRadius: 8, padding: "10px 14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: muted }}><span>{t("khata.opening", "From earlier")}</span><span>{money(detail.opening)}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: muted }}><span>+ {t("khata.credit", "Credit")}</span><span>{money(detail.credit)}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: muted }}><span>− {t("khata.paid", "Paid")}</span><span>{money(detail.paid)}</span></div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 16, fontWeight: 800, marginTop: 6, paddingTop: 6, borderTop: `1px solid ${line}` }}>
                  <span>{closing > 0 ? t("khata.balanceDue", "Balance due") : closing < 0 ? t("khata.advance", "Advance") : t("khata.settled", "Settled")}</span>
                  <span style={{ color: blue }}>{money(Math.abs(closing))}</span>
                </div>
              </div>
            </div>

            <div style={{ marginTop: 18, fontSize: 11.5, color: muted, textAlign: "center" }}>
              {t("khata.stmtThanks", "Thank you! Please pay the balance at your convenience.")}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
