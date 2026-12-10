import { useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { IndianRupee, ReceiptText, Calculator, Trophy, BarChart3, CalendarDays, RefreshCw, Wallet, TrendingUp } from "lucide-react"
import { call, money, planEntitlements, formatNumberByLang, isNativeApp } from "../lib/utils"
import { useDbTranslation } from "../lib/translator"
import "../styles/TodayAnalytics.css"
import "../styles/MonthAnalytics.css"

// The dashboard's month analysis for the yearly plans (api GET /bills/analytics/month): the month's sales, bills,
// average bill and best day, sales day by day, top items, payment modes, and the monthly revenue of the plan year (each
// month as one total). Plan A sees this month (its earlier months as totals only); Plan B / C pick any month of the plan
// year. Plan C can also look at 3 months, 6 months or the full plan year at once (api GET /bills/analytics/period).
// Shown only to shops with one of these plans; the API checks the same.

const RANGES = [["1m", "1 month"], ["3m", "3 months"], ["6m", "6 months"], ["year", "Full year"]]

export function MonthAnalytics({ user }) {
  const { t, i18n } = useTranslation()
  const { tDb } = useDbTranslation()
  const ent = planEntitlements()
  const enabled = Boolean(ent && ent.tier !== "legacy" && !ent.needs_plan && ent.analytics && ent.analytics !== "day")
  const locale = i18n.language === "hi" ? "hi-IN" : i18n.language === "mr" ? "mr-IN" : "en-IN"
  const formatNum = (v) => formatNumberByLang(v, i18n.language)
  const [month, setMonth] = useState(null) // null: this month
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [hoverDay, setHoverDay] = useState(null)
  // Plan C: "year" | "6m" | "3m" | "1m" (1m: the month view below)
  const hasRanges = Boolean(enabled && ent?.analytics_ranges)
  const [range, setRange] = useState(() => (hasRanges ? "year" : "1m"))
  const [period, setPeriod] = useState(null)
  const [hoverMonth, setHoverMonth] = useState(null)
  const isPeriod = hasRanges && range !== "1m"

  const load = useCallback(async () => {
    if (!enabled || !user) return
    setLoading(true)
    try {
      if (isPeriod) {
        const res = await call(`/bills/analytics/period?range=${range}`, { noCache: true })
        setPeriod(res)
      } else {
        setData(await call(`/bills/analytics/month${month ? `?month=${month}` : ""}`, { noCache: true }))
      }
      setError("")
    } catch (err) {
      setError(err.message || t("monthStats.loadFailed", "Could not load the month's analysis."))
    } finally {
      setLoading(false)
    }
  }, [enabled, user, month, range]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [load])

  const monthName = (key, long = true) => {
    if (!key) return ""
    const [y, m] = key.split("-").map(Number)
    return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: long ? "long" : "short", year: "numeric" })
  }
  const dayName = (date, withWeekday = false) => {
    const [y, m, d] = date.split("-").map(Number)
    return new Date(y, m - 1, d).toLocaleDateString(locale, withWeekday ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short" })
  }
  const shortMoney = (n) => {
    const v = Number(n) || 0
    if (v >= 100000) return `₹${formatNum((v / 100000).toFixed(v >= 1000000 ? 0 : 1))}L`
    if (v >= 1000) return `₹${formatNum((v / 1000).toFixed(v >= 10000 ? 0 : 1))}k`
    return `₹${formatNum(Math.round(v))}`
  }

  const days = data?.days || []
  const maxDay = useMemo(() => Math.max(0, ...days.map((d) => d.total)), [days])
  const rollup = data?.rollup || []
  const maxMonth = useMemo(() => Math.max(0, ...rollup.map((m) => m.total)), [rollup])
  const topItems = (data?.top_items || []).slice(0, 5)
  const topMax = Math.max(0, ...topItems.map((it) => Number(it.amount || 0)))
  const modes = data?.payment_modes || []
  const modesTotal = modes.reduce((a, m) => a + Number(m.total || 0), 0)
  const allowed = data?.allowed_months || []
  const shownMonth = data?.month || month
  const billsText = (n) => t("monthStats.billsCount", "{{n}} bills", { n: formatNum(n), count: n })

  // ---------- Plan C: several months at once ----------
  const periodView = () => {
    const pMonths = period.months || []
    const pMax = Math.max(0, ...pMonths.map((m) => m.total))
    const pTop = (period.top_items || []).slice(0, 5)
    const pTopMax = Math.max(0, ...pTop.map((it) => Number(it.amount || 0)))
    const pModes = period.payment_modes || []
    const pModesTotal = pModes.reduce((a, m) => a + Number(m.total || 0), 0)
    const perMonth = period.active_months ? (period.total_sales || 0) / period.active_months : 0
    return (
      <>
        <div className="ta-kpis">
          <div className="ta-kpi ta-kpi-hero">
            <div className="ta-kpi-top">
              <span className="ta-kpi-icon"><IndianRupee size={18} /></span>
              <span className="ta-kpi-label">{t(`monthStats.salesRange_${range}`, range === "year" ? "Sales this plan year" : range === "6m" ? "Sales in 6 months" : "Sales in 3 months")}</span>
            </div>
            <strong className="ta-kpi-value">{money(period.total_sales || 0)}</strong>
            <span className="ta-kpi-sub">{t("monthStats.perMonth", "{{v}} a month on average", { v: money(perMonth) })}</span>
          </div>
          <div className="ta-kpi tint-indigo">
            <div className="ta-kpi-top">
              <span className="ta-kpi-icon"><ReceiptText size={18} /></span>
              <span className="ta-kpi-label">{t("todayStats.bills", "Bills")}</span>
            </div>
            <strong className="ta-kpi-value">{formatNum(period.bill_count || 0)}</strong>
            <span className="ta-kpi-sub">{t("monthStats.itemsSold", "{{n}} items sold", { n: formatNum(Number(period.items_sold || 0)) })}</span>
          </div>
          <div className="ta-kpi tint-teal">
            <div className="ta-kpi-top">
              <span className="ta-kpi-icon"><Calculator size={18} /></span>
              <span className="ta-kpi-label">{t("todayStats.avgBill", "Average bill")}</span>
            </div>
            <strong className="ta-kpi-value">{money(period.avg_bill || 0)}</strong>
            <span className="ta-kpi-sub">{t("monthStats.monthsWithSales", "{{n}} months with sales", { n: formatNum(period.active_months || 0) })}</span>
          </div>
          <div className="ta-kpi tint-amber">
            <div className="ta-kpi-top">
              <span className="ta-kpi-icon"><TrendingUp size={18} /></span>
              <span className="ta-kpi-label">{t("monthStats.bestMonth", "Best month")}</span>
            </div>
            <strong className="ta-kpi-value">{period.best_month ? money(period.best_month.total) : "—"}</strong>
            <span className="ta-kpi-sub">{period.best_month ? `${monthName(period.best_month.month)} · ${billsText(period.best_month.count)}` : t("monthStats.noSalesRange", "No sales in this period")}</span>
          </div>
        </div>

        <div className="ta-grid">
          <div className="ta-card ta-card-chart">
            <div className="ta-card-head">
              <div>
                <h3 className="ta-card-title"><BarChart3 size={16} /> {t("monthStats.byMonth", "Sales by month")}</h3>
                <p className="ta-card-sub">{t("monthStats.byMonthSub", "Tap a month to see it day by day")}</p>
              </div>
              <span className="ta-card-total">{money(period.total_sales || 0)}</span>
            </div>
            {pMax > 0 ? (
              <div className="ma-chart" onMouseLeave={() => setHoverMonth(null)}>
                <div className="ma-yaxis" aria-hidden="true"><span>{shortMoney(pMax)}</span><span>{shortMoney(pMax / 2)}</span><span>₹0</span></div>
                <div className="ma-plot">
                  <div className="ma-bars wide" role="img" aria-label={t("monthStats.byMonth", "Sales by month")}>
                    {pMonths.map((m) => {
                      const best = period.best_month && m.month === period.best_month.month
                      return (
                        <div key={m.month} className={`ma-bar-col ${best ? "best" : ""} ${hoverMonth === m.month ? "hover" : ""}`}
                          onMouseEnter={() => setHoverMonth(m.month)}
                          onClick={() => { setMonth(m.month); setRange("1m") }}>
                          <div className="ma-bar-track">
                            {m.total > 0 && <div className="ma-bar" style={{ height: `${Math.max(3, (m.total / pMax) * 100)}%` }} />}
                          </div>
                          {hoverMonth === m.month && (
                            <div className="ma-tip" role="tooltip">
                              <strong>{monthName(m.month)}</strong>
                              <span>{money(m.total)}</span>
                              <em>{billsText(m.count)}</em>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                  <div className="ma-xaxis wide" aria-hidden="true">
                    {pMonths.map((m) => <span key={m.month}>{monthName(m.month, false).split(" ")[0]}</span>)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="ta-empty">{t("monthStats.emptyRange", "Bills you make will show up here, month by month.")}</div>
            )}
            {pModes.length > 0 && (
              <div className="ma-modes">
                {pModes.map((m) => (
                  <span key={m.mode} className="ma-mode">
                    <Wallet size={13} /> {tDb(m.mode)} <b>{money(m.total)}</b>
                    <i>{pModesTotal > 0 ? `${formatNum(Math.round((m.total / pModesTotal) * 100))}%` : ""}</i>
                  </span>
                ))}
              </div>
            )}
          </div>

          {!isNativeApp && (
          <div className="ta-card">
            <div className="ta-card-head">
              <div>
                <h3 className="ta-card-title"><Trophy size={16} /> {t("todayStats.topItems", "Top items")}</h3>
                <p className="ta-card-sub">{t("monthStats.topItemsRange", "Best sellers in this period")}</p>
              </div>
            </div>
            {pTop.length > 0 ? (
              <ol className="ta-rank">
                {pTop.map((it, i) => (
                  <li key={`${it.name}-${i}`} className={`ta-rank-row ${i === 0 ? "first" : ""}`}>
                    <span className="ta-rank-no">{formatNum(i + 1)}</span>
                    <div className="ta-rank-main">
                      <div className="ta-rank-line">
                        <span className="ta-rank-name" title={tDb(it.name)}>{tDb(it.name)}</span>
                        <span className="ta-rank-amt">{money(it.amount)}</span>
                      </div>
                      <div className="ta-rank-bar"><i style={{ width: `${pTopMax > 0 ? Math.max(3, (Number(it.amount) / pTopMax) * 100) : 0}%` }} /></div>
                      <div className="ta-rank-meta"><span>{t("todayStats.qtySold", "{{n}} sold", { n: Number(it.qty || 0) })}</span></div>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="ta-empty">{t("monthStats.emptyTopItems", "Your best-selling items this month will show here.")}</div>
            )}
          </div>
          )}
        </div>
      </>
    )
  }

  if (!enabled || !user) return null

  return (
    <section className="ta-full ma-wrap" aria-label={t("monthStats.title", "Monthly analysis")}>
      <div className="ta-head">
        <div className="ta-head-text">
          <h2 className="ta-title">{hasRanges ? t("monthStats.titleRanges", "Sales analysis") : t("monthStats.title", "Monthly analysis")}</h2>
          <span className="ta-date">{isPeriod && period ? `${monthName(period.months?.[0]?.month)} – ${monthName(period.months?.[period.months.length - 1]?.month)}` : monthName(shownMonth)}</span>
          {ent?.plan_name && <span className="ta-reset"><CalendarDays size={12} /> {ent.plan_name}</span>}
        </div>
        <div className="ma-head-actions">
          {hasRanges && (
            <select className="ma-month-select ma-range-select" value={range} onChange={(e) => setRange(e.target.value)} aria-label={t("monthStats.range", "Period")}>
              {RANGES.map(([id, label]) => (
                <option key={id} value={id}>{t(`monthStats.range_${id}`, label)}</option>
              ))}
            </select>
          )}
          {!isPeriod && allowed.length > 1 && (
            <select className="ma-month-select" value={shownMonth || ""} onChange={(e) => setMonth(e.target.value)} aria-label={t("monthStats.pickMonth", "Pick a month")}>
              {[...allowed].reverse().map((k) => <option key={k} value={k}>{monthName(k)}</option>)}
            </select>
          )}
          <button type="button" className="ma-refresh" onClick={load} disabled={loading} aria-label={t("todayStats.refresh", "Refresh")}>
            <RefreshCw size={15} className={loading ? "spin" : ""} />
          </button>
        </div>
      </div>

      {error && <div className="ma-error">{error}</div>}
      {!(isPeriod ? period : data) && !error && <div className="ma-loading">{t("common.loading", "Loading…")}</div>}

      {isPeriod && period && periodView()}

      {!isPeriod && data && (
        <>
          <div className="ta-kpis">
            <div className="ta-kpi ta-kpi-hero">
              <div className="ta-kpi-top">
                <span className="ta-kpi-icon"><IndianRupee size={18} /></span>
                <span className="ta-kpi-label">{t("monthStats.sales", "This month's sales")}</span>
              </div>
              <strong className="ta-kpi-value">{money(data.total_sales || 0)}</strong>
              <span className="ta-kpi-sub">{t("monthStats.activeDays", "{{n}} days with sales", { n: formatNum(data.active_days || 0) })}</span>
            </div>
            <div className="ta-kpi tint-indigo">
              <div className="ta-kpi-top">
                <span className="ta-kpi-icon"><ReceiptText size={18} /></span>
                <span className="ta-kpi-label">{t("todayStats.bills", "Bills")}</span>
              </div>
              <strong className="ta-kpi-value">{formatNum(data.bill_count || 0)}</strong>
              <span className="ta-kpi-sub">{t("monthStats.perDay", "{{n}} a day on average", { n: formatNum(data.active_days ? Math.round((data.bill_count / data.active_days) * 10) / 10 : 0) })}</span>
            </div>
            <div className="ta-kpi tint-teal">
              <div className="ta-kpi-top">
                <span className="ta-kpi-icon"><Calculator size={18} /></span>
                <span className="ta-kpi-label">{t("todayStats.avgBill", "Average bill")}</span>
              </div>
              <strong className="ta-kpi-value">{money(data.avg_bill || 0)}</strong>
              <span className="ta-kpi-sub">{t("monthStats.itemsSold", "{{n}} items sold", { n: formatNum(Number(data.items_sold || 0)) })}</span>
            </div>
            <div className="ta-kpi tint-amber">
              <div className="ta-kpi-top">
                <span className="ta-kpi-icon"><TrendingUp size={18} /></span>
                <span className="ta-kpi-label">{t("monthStats.bestDay", "Best day")}</span>
              </div>
              <strong className="ta-kpi-value">{data.best_day ? money(data.best_day.total) : "—"}</strong>
              <span className="ta-kpi-sub">{data.best_day ? `${dayName(data.best_day.date, true)} · ${billsText(data.best_day.count)}` : t("monthStats.noSales", "No sales yet this month")}</span>
            </div>
          </div>

          <div className="ta-grid">
            {/* sales day by day */}
            <div className="ta-card ta-card-chart">
              <div className="ta-card-head">
                <div>
                  <h3 className="ta-card-title"><BarChart3 size={16} /> {t("monthStats.byDay", "Sales by day")}</h3>
                  <p className="ta-card-sub">{monthName(shownMonth)}</p>
                </div>
                <span className="ta-card-total">{money(data.total_sales || 0)}</span>
              </div>
              {maxDay > 0 ? (
                <div className="ma-chart" onMouseLeave={() => setHoverDay(null)}>
                  <div className="ma-yaxis" aria-hidden="true"><span>{shortMoney(maxDay)}</span><span>{shortMoney(maxDay / 2)}</span><span>₹0</span></div>
                  <div className="ma-plot">
                    <div className="ma-bars" role="img" aria-label={t("monthStats.byDay", "Sales by day")}>
                      {days.map((d) => {
                        const best = data.best_day && d.date === data.best_day.date
                        return (
                          <div key={d.date} className={`ma-bar-col ${best ? "best" : ""} ${hoverDay === d.date ? "hover" : ""}`}
                            onMouseEnter={() => setHoverDay(d.date)} onClick={() => setHoverDay(hoverDay === d.date ? null : d.date)}>
                            <div className="ma-bar-track">
                              {d.total > 0 && <div className="ma-bar" style={{ height: `${Math.max(3, (d.total / maxDay) * 100)}%` }} />}
                            </div>
                            {hoverDay === d.date && (
                              <div className="ma-tip" role="tooltip">
                                <strong>{dayName(d.date, true)}</strong>
                                <span>{money(d.total)}</span>
                                <em>{billsText(d.count)}</em>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                    <div className="ma-xaxis" aria-hidden="true">
                      {days.map((d, i) => (
                        <span key={d.date}>{i === 0 || (i + 1) % 5 === 0 || i === days.length - 1 ? formatNum(Number(d.date.slice(8))) : ""}</span>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="ta-empty">{t("monthStats.emptyChart", "Bills you make this month will show up here, day by day.")}</div>
              )}
              {modes.length > 0 && (
                <div className="ma-modes">
                  {modes.map((m) => (
                    <span key={m.mode} className="ma-mode">
                      <Wallet size={13} /> {tDb(m.mode)} <b>{money(m.total)}</b>
                      <i>{modesTotal > 0 ? `${formatNum(Math.round((m.total / modesTotal) * 100))}%` : ""}</i>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* best sellers of the month */}
            {!isNativeApp && (
            <div className="ta-card">
              <div className="ta-card-head">
                <div>
                  <h3 className="ta-card-title"><Trophy size={16} /> {t("todayStats.topItems", "Top items")}</h3>
                  <p className="ta-card-sub">{t("monthStats.topItemsSub", "Best sellers this month")}</p>
                </div>
              </div>
              {topItems.length > 0 ? (
                <ol className="ta-rank">
                  {topItems.map((it, i) => (
                    <li key={`${it.name}-${i}`} className={`ta-rank-row ${i === 0 ? "first" : ""}`}>
                      <span className="ta-rank-no">{formatNum(i + 1)}</span>
                      <div className="ta-rank-main">
                        <div className="ta-rank-line">
                          <span className="ta-rank-name" title={tDb(it.name)}>{tDb(it.name)}</span>
                          <span className="ta-rank-amt">{money(it.amount)}</span>
                        </div>
                        <div className="ta-rank-bar"><i style={{ width: `${topMax > 0 ? Math.max(3, (Number(it.amount) / topMax) * 100) : 0}%` }} /></div>
                        <div className="ta-rank-meta"><span>{t("todayStats.qtySold", "{{n}} sold", { n: Number(it.qty || 0) })}</span></div>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="ta-empty">{t("monthStats.emptyTopItems", "Your best-selling items this month will show here.")}</div>
              )}
            </div>
            )}
          </div>

          {/* monthly revenue: each month of the plan year as one total */}
          {rollup.length > 0 && (
            <div className="ta-card ma-rollup">
              <div className="ta-card-head">
                <div>
                  <h3 className="ta-card-title"><CalendarDays size={16} /> {t("monthStats.rollup", "Monthly revenue")}</h3>
                  <p className="ta-card-sub">{t("monthStats.rollupSub", "Each month of your plan year as one total")}</p>
                </div>
                <span className="ta-card-total">{money(rollup.reduce((a, m) => a + m.total, 0))}</span>
              </div>
              <ul className="ma-rollup-list">
                {[...rollup].reverse().map((m) => (
                  <li key={m.month} className={m.month === shownMonth ? "on" : ""}>
                    <span className="ma-rollup-month">{monthName(m.month)}</span>
                    <span className="ma-rollup-bar"><i style={{ width: `${maxMonth > 0 ? Math.max(m.total > 0 ? 3 : 0, (m.total / maxMonth) * 100) : 0}%` }} /></span>
                    <span className="ma-rollup-total">{money(m.total)}</span>
                    <span className="ma-rollup-count">{billsText(m.count)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  )
}

export default MonthAnalytics
