import { Fragment, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { ChevronDown, ChevronRight, Download, Printer } from "lucide-react"
import { call, money } from "../lib/utils"
import { printReceiptElement, saveReceiptAsPdf } from "../lib/printReceipt"

// Plan C's whole-year khata (api GET /khata/year): the plan year (it starts on the day the account was registered)
// month by month. First the shop's months (opening, given on credit, received, closing; a month opens it), then every
// customer with the year's totals; a customer opens to their own month-by-month account. Print or save as a PDF, as a
// backup of the year. Styles are inline so the print / PDF copy looks the same as the screen.

const line = "#e2e8f0"
const ink = "#0f172a"
const muted = "#64748b"
const th = { padding: "8px", fontSize: "11.5px", fontWeight: 800, color: muted, textAlign: "right", borderBottom: `2px solid ${line}`, whiteSpace: "nowrap" }
const td = { padding: "8px", fontSize: "13px", color: ink, textAlign: "right", borderBottom: `1px solid ${line}`, whiteSpace: "nowrap" }
const first = { textAlign: "left" }

export function KhataYear({ locale, onOpenMonth }) {
  const { t } = useTranslation()
  const [data, setData] = useState(null)
  const [error, setError] = useState("")
  const [open, setOpen] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    call("/khata/year", { noCache: true })
      .then((d) => { if (alive) setData(d) })
      .catch((err) => { if (alive) setError(err.message || t("khata.loadFailed", "Could not load the khata.")) })
    return () => { alive = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const monthName = (key, long = false) => {
    const [y, m] = key.split("-").map(Number)
    return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: long ? "long" : "short", year: "numeric" })
  }

  if (error) return <div className="khata-empty">{error}</div>
  if (!data) return <div className="khata-empty">{t("common.loading", "Loading…")}</div>

  const months = data.months || []
  const range = months.length ? `${monthName(months[0], true)} – ${monthName(months[months.length - 1], true)}` : ""
  const fileName = `khata-year-${months[0] || ""}-${months[months.length - 1] || ""}`
  const customers = [...(data.customers || [])].sort((a, b) => (b.closing - a.closing) || a.name.localeCompare(b.name))
  const head = (
    <tr>
      <th style={{ ...th, ...first }}>{t("khata.month", "Month")}</th>
      <th style={th}>{t("khata.opening", "Opening")}</th>
      <th style={th}>{t("khata.creditThisMonth", "Given on credit")}</th>
      <th style={th}>{t("khata.receivedThisMonth", "Received")}</th>
      <th style={th}>{t("khata.closing", "Closing")}</th>
    </tr>
  )

  const run = async (fn) => {
    setBusy(true)
    try { await fn() } finally { setBusy(false) }
  }

  return (
    <div className="khata-year">
      <div className="khata-year-actions">
        <span>{range}</span>
        <button type="button" className="khata-month-today" disabled={busy} onClick={() => run(() => printReceiptElement("khata-year-sheet", { pageWidth: "a4" }))}>
          <Printer size={14} /> {t("khata.print", "Print")}
        </button>
        <button type="button" className="khata-month-today" disabled={busy} onClick={() => run(() => saveReceiptAsPdf("khata-year-sheet", { pageWidth: "a4", filename: `${fileName}.pdf` }))}>
          <Download size={14} /> PDF
        </button>
      </div>

      <div id="khata-year-sheet" style={{ background: "#fff", color: ink, fontFamily: "inherit" }}>
        <h3 style={{ margin: "4px 0 2px", fontSize: "15px" }}>{t("khata.yearTitle", "Khata for the year")}</h3>
        <p style={{ margin: "0 0 10px", fontSize: "12px", color: muted }}>{range}</p>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>{head}</thead>
            <tbody>
              {months.map((k) => {
                const m = data.month_totals?.[k] || {}
                return (
                  <tr key={k} className="khata-year-row" onClick={() => onOpenMonth?.(k)} title={t("khata.openMonth", "Open this month")}>
                    <td style={{ ...td, ...first, fontWeight: 700 }}>{monthName(k, true)}</td>
                    <td style={td}>{money(m.opening || 0)}</td>
                    <td style={td}>{money(m.credit || 0)}</td>
                    <td style={td}>{money(m.paid || 0)}</td>
                    <td style={{ ...td, fontWeight: 700 }}>{money(m.closing || 0)}</td>
                  </tr>
                )
              })}
              <tr>
                <td style={{ ...td, ...first, fontWeight: 800 }}>{t("khata.yearTotal", "Year")}</td>
                <td style={{ ...td, fontWeight: 800 }}>{money(data.totals?.opening || 0)}</td>
                <td style={{ ...td, fontWeight: 800 }}>{money(data.totals?.credit || 0)}</td>
                <td style={{ ...td, fontWeight: 800 }}>{money(data.totals?.paid || 0)}</td>
                <td style={{ ...td, fontWeight: 800 }}>{money(data.totals?.closing || 0)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3 style={{ margin: "18px 0 6px", fontSize: "15px" }}>{t("khata.customersYear", "Customers")}</h3>
        {customers.length === 0 ? (
          <p style={{ fontSize: "13px", color: muted }}>{t("khata.emptyTitle", "No khata customers yet")}</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ ...th, ...first }}>{t("khata.customer", "Customer")}</th>
                  <th style={th}>{t("khata.opening", "Opening")}</th>
                  <th style={th}>{t("khata.creditThisMonth", "Given on credit")}</th>
                  <th style={th}>{t("khata.receivedThisMonth", "Received")}</th>
                  <th style={th}>{t("khata.closing", "Closing")}</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <Fragment key={c.id}>
                    <tr className="khata-year-row" onClick={() => setOpen(open === c.id ? null : c.id)}>
                      <td style={{ ...td, ...first, fontWeight: 700 }}>
                        <span className="khata-year-chev">{open === c.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</span>
                        {c.name}
                      </td>
                      <td style={td}>{money(c.opening)}</td>
                      <td style={td}>{money(c.credit)}</td>
                      <td style={td}>{money(c.paid)}</td>
                      <td style={{ ...td, fontWeight: 700, color: c.closing > 0 ? "#b91c1c" : c.closing < 0 ? "#15803d" : ink }}>{money(c.closing)}</td>
                    </tr>
                    {open === c.id && months.map((k) => {
                      const m = c.months?.[k] || {}
                      return (
                        <tr key={`${c.id}-${k}`} style={{ background: "#f8fafc" }}>
                          <td style={{ ...td, ...first, paddingLeft: "28px", color: muted }}>{monthName(k)}</td>
                          <td style={{ ...td, color: muted }}>{money(m.opening || 0)}</td>
                          <td style={{ ...td, color: muted }}>{money(m.credit || 0)}</td>
                          <td style={{ ...td, color: muted }}>{money(m.paid || 0)}</td>
                          <td style={{ ...td, color: muted }}>{money(m.closing || 0)}</td>
                        </tr>
                      )
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

export default KhataYear
