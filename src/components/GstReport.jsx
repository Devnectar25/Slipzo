import { useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Landmark, Download, FileSpreadsheet, RefreshCw, Lock } from "lucide-react"
import { call, money, planEntitlements } from "../lib/utils"
import { saveReceiptAsPdf } from "../lib/printReceipt"
import "../styles/GstReport.css"

// GST report for the yearly plans (api GET /bills/gst-report): taxable value, CGST, SGST and GST in total and by rate,
// month by month (whole year) and bill by bill. Plan B: last month (the month just ended, the one GST is filed for).
// Plan C: any month of the plan year, or the whole year. Download as Excel (a CSV file Excel opens) or PDF.
// GST is worked out from each bill's items (their GST rates; a bill discount is spread over its items).
// Styles of the sheet are inline so the PDF looks the same as the screen.

const ink = "#0f172a"
const muted = "#64748b"
const line = "#e2e8f0"
const th = { padding: "7px 8px", fontSize: "11px", fontWeight: 800, color: muted, textAlign: "right", borderBottom: `2px solid ${line}`, whiteSpace: "nowrap" }
const td = { padding: "7px 8px", fontSize: "12.5px", color: ink, textAlign: "right", borderBottom: `1px solid ${line}`, whiteSpace: "nowrap" }
const left = { textAlign: "left" }
const bold = { fontWeight: 800 }

const num = (n) => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2)

export function GstReport({ user }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === "hi" ? "hi-IN" : i18n.language === "mr" ? "mr-IN" : "en-IN"
  const ent = planEntitlements()
  const canSee = Boolean(ent && ent.gst_report && !ent.needs_plan)
  const canYear = Boolean(ent?.gst_year)
  const [pick, setPick] = useState(canYear ? "year" : null) // "year" | "YYYY-MM" | null (the plan's default month)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!canSee || !user) return
    setLoading(true)
    try {
      const q = pick === "year" ? "?range=year" : pick ? `?month=${pick}` : ""
      setData(await call(`/bills/gst-report${q}`, { noCache: true }))
      setError("")
    } catch (err) {
      setError(err.message || t("gst.loadFailed", "Could not load the GST report."))
    } finally {
      setLoading(false)
    }
  }, [canSee, user, pick]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [load])

  const monthName = (key, long = true) => {
    if (!key) return ""
    const [y, m] = key.split("-").map(Number)
    return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: long ? "long" : "short", year: "numeric" })
  }
  const dateText = (iso) => new Date(iso).toLocaleDateString(locale, { day: "2-digit", month: "short", year: "numeric" })

  if (!canSee) {
    return (
      <div className="page gst-page fade-in">
        <div className="gst-locked">
          <Lock size={22} />
          <h2>{t("gst.lockedTitle", "GST report is part of Plan B and Plan C")}</h2>
          <p>{t("gst.lockedText", "Upgrade your plan to see your GST month by month and download it for your accountant.")}</p>
        </div>
      </div>
    )
  }

  const months = data?.allowed_months || ent?.gst_months || []
  const isYear = data?.period === "year"
  const periodLabel = isYear
    ? `${monthName(months[0])} – ${monthName(months[months.length - 1])}`
    : monthName(data?.month)
  const s = data?.summary || {}
  // the whole year: every month of the plan year, also those without bills
  const monthRows = isYear
    ? months.map((k) => (data?.months || []).find((m) => m.month === k) || { month: k, bills: 0, gst_bills: 0, sales: 0, taxable: 0, cgst: 0, sgst: 0, gst: 0 })
    : []
  const fileBase = `gst-report-${isYear ? `${months[0]}-to-${months[months.length - 1]}` : data?.month || ""}`

  // Excel: a CSV file (Excel opens it as it is); UTF-8 with a BOM so ₹ and names in Hindi / Marathi show right
  const downloadExcel = () => {
    if (!data) return
    const q = (v) => {
      const text = String(v ?? "")
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
    }
    const rows = []
    rows.push(["GST report", periodLabel])
    rows.push(["Shop", data.shop?.name || ""])
    if (data.shop?.gstin) rows.push(["GSTIN", data.shop.gstin])
    rows.push([])
    rows.push(["Summary"])
    rows.push(["Bills", "Bills with GST", "Sales (incl. GST)", "Taxable value", "CGST", "SGST", "Total GST"])
    rows.push([s.bills, s.gst_bills, num(s.sales), num(s.taxable), num(s.cgst), num(s.sgst), num(s.gst)])
    rows.push([])
    rows.push(["By GST rate"])
    rows.push(["Rate %", "Taxable value", "CGST", "SGST", "Total GST"])
    for (const r of data.by_rate || []) rows.push([r.rate, num(r.taxable), num(r.cgst), num(r.sgst), num(r.gst)])
    if (isYear) {
      rows.push([])
      rows.push(["By month"])
      rows.push(["Month", "Bills", "Sales (incl. GST)", "Taxable value", "CGST", "SGST", "Total GST"])
      for (const m of monthRows) rows.push([monthName(m.month), m.bills, num(m.sales), num(m.taxable), num(m.cgst), num(m.sgst), num(m.gst)])
    }
    rows.push([])
    rows.push(["Bills with GST"])
    rows.push(["Date", "Bill no.", "Customer", "GST rates %", "Taxable value", "CGST", "SGST", "Total GST", "Bill total"])
    for (const b of data.bills || []) rows.push([dateText(b.date), b.number, b.customer, (b.rates || []).join(" / "), num(b.taxable), num(b.cgst), num(b.sgst), num(b.gst), num(b.total)])
    const csv = "﻿" + rows.map((r) => r.map(q).join(",")).join("\r\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `${fileBase}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  const downloadPdf = async () => {
    setBusy(true)
    try { await saveReceiptAsPdf("gst-report-sheet", { pageWidth: "a4", filename: `${fileBase}.pdf` }) } finally { setBusy(false) }
  }

  return (
    <div className="page gst-page fade-in">
      <div className="page-intro">
        <div>
          <span className="menu-eyebrow"><Landmark size={13} /> {t("gst.eyebrow", "TAX")}</span>
          <h1 className="menu-main-title">{t("gst.title", "GST report")}</h1>
          <p className="menu-sub-title">
            {canYear
              ? t("gst.subtitleYear", "Your GST for the whole plan year, or month by month.")
              : t("gst.subtitleLast", "Your GST for last month, ready for filing.")}
          </p>
        </div>
      </div>

      <div className="gst-toolbar">
        {canYear ? (
          <div className="gst-periods" role="tablist" aria-label={t("gst.period", "Period")}>
            <button type="button" role="tab" aria-selected={pick === "year"} className={pick === "year" ? "on" : ""} onClick={() => setPick("year")}>
              {t("gst.wholeYear", "Whole year")}
            </button>
            {[...months].reverse().map((k) => (
              <button key={k} type="button" role="tab" aria-selected={pick === k} className={pick === k ? "on" : ""} onClick={() => setPick(k)}>
                {monthName(k, false)}
              </button>
            ))}
          </div>
        ) : (
          <span className="gst-period-fixed">{monthName(data?.month || months[0])}</span>
        )}
        <div className="gst-actions">
          <button type="button" className="gst-btn" onClick={load} disabled={loading} aria-label={t("todayStats.refresh", "Refresh")}>
            <RefreshCw size={15} className={loading ? "spin" : ""} />
          </button>
          {data?.can_download && (
            <>
              <button type="button" className="gst-btn text" onClick={downloadExcel} disabled={!data}>
                <FileSpreadsheet size={15} /> Excel
              </button>
              <button type="button" className="gst-btn text primary" onClick={downloadPdf} disabled={!data || busy}>
                <Download size={15} /> {busy ? t("gst.saving", "Saving…") : "PDF"}
              </button>
            </>
          )}
        </div>
      </div>

      {error && <div className="gst-error">{error}</div>}
      {!data && !error && <div className="gst-loading">{t("common.loading", "Loading…")}</div>}

      {data && (
        <div className="gst-sheet-wrap">
          <div id="gst-report-sheet" style={{ background: "#fff", color: ink, padding: "4px 2px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800 }}>{data.shop?.name || ""}</div>
                {data.shop?.address && <div style={{ fontSize: 12, color: muted }}>{data.shop.address}</div>}
                {data.shop?.gstin && <div style={{ fontSize: 12, color: muted }}>GSTIN: <b style={{ color: ink }}>{data.shop.gstin}</b></div>}
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 15, fontWeight: 800 }}>{t("gst.title", "GST report")}</div>
                <div style={{ fontSize: 12, color: muted }}>{periodLabel}</div>
              </div>
            </div>

            <div className="gst-kpis">
              {[
                [t("gst.taxable", "Taxable value"), s.taxable],
                [t("gst.cgst", "CGST"), s.cgst],
                [t("gst.sgst", "SGST"), s.sgst],
                [t("gst.totalGst", "Total GST"), s.gst, true]
              ].map(([label, v, hero]) => (
                <div key={label} className={`gst-kpi ${hero ? "hero" : ""}`} style={{ border: `1px solid ${line}`, borderRadius: 12, padding: "10px 12px" }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: muted }}>{label}</div>
                  <div style={{ fontSize: 19, fontWeight: 900, color: hero ? "#0369a1" : ink }}>{money(v || 0)}</div>
                </div>
              ))}
            </div>
            <p style={{ fontSize: 12, color: muted, margin: "8px 0 14px" }}>
              {t("gst.summaryLine", "{{gst}} of {{bills}} bills had GST · sales including GST {{sales}}", { gst: s.gst_bills || 0, bills: s.bills || 0, sales: money(s.sales || 0) })}
            </p>

            <h3 style={{ fontSize: 14, margin: "6px 0" }}>{t("gst.byRate", "By GST rate")}</h3>
            {(data.by_rate || []).length === 0 ? (
              <p style={{ fontSize: 12.5, color: muted }}>{t("gst.noGst", "No bills with GST in this period. Set GST rates on your items to see them here.")}</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <th style={{ ...th, ...left }}>{t("gst.rate", "GST rate")}</th>
                      <th style={th}>{t("gst.taxable", "Taxable value")}</th>
                      <th style={th}>{t("gst.cgst", "CGST")}</th>
                      <th style={th}>{t("gst.sgst", "SGST")}</th>
                      <th style={th}>{t("gst.totalGst", "Total GST")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.by_rate.map((r) => (
                      <tr key={r.rate}>
                        <td style={{ ...td, ...left, ...bold }}>{r.rate}% <span style={{ color: muted, fontWeight: 500 }}>({r.rate / 2}% + {r.rate / 2}%)</span></td>
                        <td style={td}>{money(r.taxable)}</td>
                        <td style={td}>{money(r.cgst)}</td>
                        <td style={td}>{money(r.sgst)}</td>
                        <td style={{ ...td, ...bold }}>{money(r.gst)}</td>
                      </tr>
                    ))}
                    <tr>
                      <td style={{ ...td, ...left, ...bold }}>{t("gst.total", "Total")}</td>
                      <td style={{ ...td, ...bold }}>{money(s.taxable)}</td>
                      <td style={{ ...td, ...bold }}>{money(s.cgst)}</td>
                      <td style={{ ...td, ...bold }}>{money(s.sgst)}</td>
                      <td style={{ ...td, ...bold }}>{money(s.gst)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {isYear && (
              <>
                <h3 style={{ fontSize: 14, margin: "18px 0 6px" }}>{t("gst.byMonth", "By month")}</h3>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr>
                        <th style={{ ...th, ...left }}>{t("gst.month", "Month")}</th>
                        <th style={th}>{t("gst.bills", "Bills")}</th>
                        <th style={th}>{t("gst.taxable", "Taxable value")}</th>
                        <th style={th}>{t("gst.cgst", "CGST")}</th>
                        <th style={th}>{t("gst.sgst", "SGST")}</th>
                        <th style={th}>{t("gst.totalGst", "Total GST")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {monthRows.map((m) => (
                        <tr key={m.month} className="gst-click" onClick={() => setPick(m.month)}>
                          <td style={{ ...td, ...left, ...bold }}>{monthName(m.month)}</td>
                          <td style={td}>{m.bills}</td>
                          <td style={td}>{money(m.taxable)}</td>
                          <td style={td}>{money(m.cgst)}</td>
                          <td style={td}>{money(m.sgst)}</td>
                          <td style={{ ...td, ...bold }}>{money(m.gst)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            <h3 style={{ fontSize: 14, margin: "18px 0 6px" }}>{t("gst.billsWithGst", "Bills with GST")} ({(data.bills || []).length})</h3>
            {(data.bills || []).length === 0 ? (
              <p style={{ fontSize: 12.5, color: muted }}>{t("gst.noBills", "No bills with GST in this period.")}</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <th style={{ ...th, ...left }}>{t("gst.date", "Date")}</th>
                      <th style={{ ...th, ...left }}>{t("gst.billNo", "Bill no.")}</th>
                      <th style={{ ...th, ...left }}>{t("gst.customer", "Customer")}</th>
                      <th style={th}>{t("gst.rates", "Rates")}</th>
                      <th style={th}>{t("gst.taxable", "Taxable value")}</th>
                      <th style={th}>{t("gst.cgst", "CGST")}</th>
                      <th style={th}>{t("gst.sgst", "SGST")}</th>
                      <th style={th}>{t("gst.billTotal", "Bill total")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.bills.map((b) => (
                      <tr key={b.id}>
                        <td style={{ ...td, ...left }}>{dateText(b.date)}</td>
                        <td style={{ ...td, ...left }}>{b.number}</td>
                        <td style={{ ...td, ...left, color: b.customer ? ink : muted }}>{b.customer || "—"}</td>
                        <td style={td}>{(b.rates || []).map((r) => `${r}%`).join(", ")}</td>
                        <td style={td}>{money(b.taxable)}</td>
                        <td style={td}>{money(b.cgst)}</td>
                        <td style={td}>{money(b.sgst)}</td>
                        <td style={{ ...td, ...bold }}>{money(b.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default GstReport
