import { useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import Swal from "sweetalert2"
import { CalendarCheck, CalendarDays, ChevronLeft, ChevronRight, Lock, RefreshCw, CheckCheck, Users } from "lucide-react"
import { call, planEntitlements, formatNumberByLang } from "../lib/utils"
import "../styles/Attendance.css"

// Plan C staff attendance for the main shop and all branches (api /salary/attendance), for the main owner.
// Day view: mark everyone for one date. Month view: the whole month as a grid (tap a day to change it).
// A month with attendance gives the Salary page its days: monthly salary loses one day's pay per absent day (half a day
// for a half day; paid leave and weekly off are paid); a daily wage is paid for present days (+ half for half days).

const STATUSES = ["present", "absent", "half", "leave", "off"]
const SHORT = { present: "P", absent: "A", half: "H", leave: "L", off: "W" }
const LABEL = { present: "Present", absent: "Absent", half: "Half day", leave: "Paid leave", off: "Weekly off" }

const pad = (n) => String(n).padStart(2, "0")
const daysInMonth = (month) => {
  const [y, m] = month.split("-").map(Number)
  return new Date(y, m, 0).getDate()
}

export function Attendance({ user, setView }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === "hi" ? "hi-IN" : i18n.language === "mr" ? "mr-IN" : "en-IN"
  const formatNum = (v) => formatNumberByLang(v, i18n.language)
  const ent = planEntitlements()
  const allowed = Boolean(ent?.salary && !ent.needs_plan && !ent.branch_of) && !user?.staff_of

  const [mode, setMode] = useState("day") // "day" | "month"
  const [month, setMonth] = useState(null)
  const [day, setDay] = useState(null) // "YYYY-MM-DD" for the day view
  const [data, setData] = useState(null)
  const [branch, setBranch] = useState("all")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const [draft, setDraft] = useState({}) // day view: { [employeeId]: status | null } not saved yet

  const load = useCallback(async (m = month) => {
    if (!allowed) return
    setLoading(true)
    try {
      const res = await call(`/salary/attendance${m ? `?month=${m}` : ""}`, { noCache: true })
      setData(res)
      setError("")
      if (!day || day.slice(0, 7) !== res.month) setDay(res.month === res.today.slice(0, 7) ? res.today : `${res.month}-${pad(daysInMonth(res.month))}`)
    } catch (err) {
      setError(err.message || t("attendance.loadFailed", "Could not load attendance."))
    } finally {
      setLoading(false)
    }
  }, [allowed, month]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [load])
  useEffect(() => { setDraft({}) }, [day, month])

  const today = data?.today || new Date().toISOString().slice(0, 10)
  const shownMonth = data?.month || month
  const shops = data?.shops || []
  const shopName = (id) => {
    const s = shops.find((x) => x.id === id)
    return s ? (s.main ? t("branches.mainShop", "Main shop") : s.name) : ""
  }
  const monthName = (key) => {
    if (!key) return ""
    const [y, m] = key.split("-").map(Number)
    return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: "long", year: "numeric" })
  }
  const dayName = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })

  const employees = useMemo(
    () => (data?.employees || []).filter((e) => branch === "all" || e.branch_id === branch).sort((a, b) => a.name.localeCompare(b.name)),
    [data, branch]
  )
  // can this employee be marked on this date? (not before joining, not after leaving, not in the future)
  const canMark = (e, d) => d <= today && d >= e.joining_date && (!e.left_date || d <= e.left_date)

  if (!allowed) {
    return (
      <div className="page attendance-page fade-in">
        <div className="att-locked">
          <Lock size={22} />
          <h2>{t("attendance.lockedTitle", "Staff attendance is part of Plan C")}</h2>
          <p>{t("attendance.lockedText", "Mark your staff's attendance every day; their salary is worked out from it.")}</p>
        </div>
      </div>
    )
  }

  const save = async (d, marks) => {
    setSaving(true)
    try {
      await call("/salary/attendance", { method: "PUT", body: JSON.stringify({ day: d, marks }) })
      await load(shownMonth)
      return true
    } catch (err) {
      Swal.fire({ icon: "error", title: t("attendance.notSaved", "Not saved"), text: err.message, confirmButtonColor: "#0284c7" })
      return false
    } finally {
      setSaving(false)
    }
  }

  // ---------------------------------------------------------------- day view
  const markOf = (e) => (e.id in draft ? draft[e.id] : (e.marks?.[day] || null))
  const dayEmployees = employees.filter((e) => day && canMark(e, day))
  const changed = Object.keys(draft).filter((id) => {
    const e = employees.find((x) => x.id === id)
    return e && (draft[id] || null) !== (e.marks?.[day] || null)
  })
  const unmarked = dayEmployees.filter((e) => !markOf(e)).length
  const shiftDay = (by) => {
    const d = new Date(`${day}T00:00:00`)
    d.setDate(d.getDate() + by)
    const next = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    if (next > today) return
    if (next.slice(0, 7) !== shownMonth) { setMonth(next.slice(0, 7)); setDay(next) } else setDay(next)
  }
  const saveDay = async () => {
    if (!changed.length) return
    const ok = await save(day, changed.map((id) => ({ employee_id: id, status: draft[id] || null })))
    if (ok) setDraft({})
  }

  // ---------------------------------------------------------------- month view
  const n = shownMonth ? daysInMonth(shownMonth) : 0
  const dates = Array.from({ length: n }, (_, i) => `${shownMonth}-${pad(i + 1)}`)
  const cycle = async (e, d) => {
    if (!canMark(e, d) || saving) return
    const current = e.marks?.[d] || null
    const next = current === null ? "present" : STATUSES[STATUSES.indexOf(current) + 1] || null
    await save(d, [{ employee_id: e.id, status: next }])
  }

  return (
    <div className="page attendance-page fade-in">
      <div className="page-intro att-intro">
        <div>
          <span className="menu-eyebrow"><CalendarCheck size={13} /> {t("attendance.eyebrow", "STAFF")}</span>
          <h1 className="menu-main-title">{t("attendance.title", "Attendance")}</h1>
          <p className="menu-sub-title">{t("attendance.subtitle", "Mark your staff every day. Their salary for the month is worked out from it.")}</p>
        </div>
        {setView && <button type="button" className="att-secondary" onClick={() => setView("salary")}>{t("attendance.toSalary", "Go to salary")}</button>}
      </div>

      <div className="att-toolbar">
        <div className="att-seg" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "day"} className={mode === "day" ? "on" : ""} onClick={() => setMode("day")}><CalendarCheck size={14} /> {t("attendance.dayView", "Day")}</button>
          <button type="button" role="tab" aria-selected={mode === "month"} className={mode === "month" ? "on" : ""} onClick={() => setMode("month")}><CalendarDays size={14} /> {t("attendance.monthView", "Month")}</button>
        </div>
        {mode === "month" && (
          <select className="att-select" value={shownMonth || ""} onChange={(e) => setMonth(e.target.value)} aria-label={t("attendance.month", "Month")}>
            {(data?.months || []).map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
        )}
        <select className="att-select" value={branch} onChange={(e) => setBranch(e.target.value)} aria-label={t("salary.branch", "Branch")}>
          <option value="all">{t("salary.allBranches", "All branches")}</option>
          {shops.map((s) => <option key={s.id} value={s.id}>{s.main ? t("branches.mainShop", "Main shop") : s.name}</option>)}
        </select>
        <button type="button" className="att-icon" onClick={() => load(shownMonth)} disabled={loading} aria-label={t("todayStats.refresh", "Refresh")}><RefreshCw size={15} className={loading ? "spin" : ""} /></button>
      </div>

      <div className="att-legend">
        {STATUSES.map((s) => <span key={s}><i className={`att-dot ${s}`}>{SHORT[s]}</i> {t(`attendance.st_${s}`, LABEL[s])}</span>)}
      </div>

      {error && <div className="att-error">{error}</div>}
      {!data && !error && <div className="att-loading">{t("common.loading", "Loading…")}</div>}

      {data && employees.length === 0 && (
        <div className="att-empty">
          <Users size={32} />
          <h3>{t("attendance.emptyTitle", "No staff for this month")}</h3>
          <p>{t("attendance.emptyText", "Add your employees on the Salary page first.")}</p>
          {setView && <button type="button" className="att-primary" onClick={() => setView("salary")}>{t("attendance.toSalary", "Go to salary")}</button>}
        </div>
      )}

      {/* ---------- one day ---------- */}
      {data && employees.length > 0 && mode === "day" && day && (
        <div className="att-card">
          <div className="att-day-head">
            <button type="button" className="att-icon" onClick={() => shiftDay(-1)} aria-label={t("attendance.prevDay", "Previous day")}><ChevronLeft size={18} /></button>
            <div className="att-day-title">
              <strong>{dayName(day)}</strong>
              <input type="date" value={day} max={today} onChange={(e) => { const v = e.target.value; if (!v || v > today) return; if (v.slice(0, 7) !== shownMonth) setMonth(v.slice(0, 7)); setDay(v) }} aria-label={t("attendance.date", "Date")} />
            </div>
            <button type="button" className="att-icon" onClick={() => shiftDay(1)} disabled={day >= today} aria-label={t("attendance.nextDay", "Next day")}><ChevronRight size={18} /></button>
          </div>
          <div className="att-day-tools">
            <span>{t("attendance.notMarked", "{{n}} not marked", { n: formatNum(unmarked) })}</span>
            <button type="button" className="att-secondary" disabled={!dayEmployees.length}
              onClick={() => setDraft((d) => { const n2 = { ...d }; dayEmployees.forEach((e) => { if (!markOf(e)) n2[e.id] = "present" }); return n2 })}>
              <CheckCheck size={15} /> {t("attendance.allPresent", "Mark the rest present")}
            </button>
          </div>
          {dayEmployees.length === 0 ? (
            <p className="att-muted">{t("attendance.nobodyThatDay", "Nobody can be marked on this date (they had not joined yet, or had left).")}</p>
          ) : (
            <ul className="att-list">
              {dayEmployees.map((e) => {
                const mk = markOf(e)
                return (
                  <li key={e.id} className={e.id in draft && (draft[e.id] || null) !== (e.marks?.[day] || null) ? "changed" : ""}>
                    <span className="att-who">
                      <b>{e.name}</b>
                      <small>{[e.role, shopName(e.branch_id)].filter(Boolean).join(" · ")}</small>
                    </span>
                    <span className="att-choices" role="radiogroup" aria-label={e.name}>
                      {STATUSES.map((s) => (
                        <button key={s} type="button" role="radio" aria-checked={mk === s} className={`att-choice ${s} ${mk === s ? "on" : ""}`}
                          title={t(`attendance.st_${s}`, LABEL[s])}
                          onClick={() => setDraft((d) => ({ ...d, [e.id]: mk === s ? null : s }))}>
                          <i>{SHORT[s]}</i><span>{t(`attendance.st_${s}`, LABEL[s])}</span>
                        </button>
                      ))}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
          <div className="att-save-bar">
            <span>{changed.length ? t("attendance.unsaved", "{{n}} changes not saved", { n: formatNum(changed.length) }) : t("attendance.allSaved", "All saved")}</span>
            <button type="button" className="att-secondary" onClick={() => setDraft({})} disabled={!changed.length || saving}>{t("common.cancel", "Cancel")}</button>
            <button type="button" className="att-primary" onClick={saveDay} disabled={!changed.length || saving}>{saving ? t("common.saving", "Saving…") : t("attendance.save", "Save attendance")}</button>
          </div>
        </div>
      )}

      {/* ---------- the month ---------- */}
      {data && employees.length > 0 && mode === "month" && (
        <div className="att-card">
          <p className="att-muted">{t("attendance.monthHelp", "Tap a day to change it: Present → Absent → Half day → Paid leave → Weekly off → empty.")}</p>
          <div className="att-grid-wrap">
            <table className="att-grid">
              <thead>
                <tr>
                  <th className="name">{t("salary.employee", "Employee")}</th>
                  {dates.map((d) => {
                    const wd = new Date(`${d}T00:00:00`).getDay()
                    return <th key={d} className={`${wd === 0 ? "sun" : ""} ${d === today ? "today" : ""}`}><span>{Number(d.slice(8))}</span><small>{new Date(`${d}T00:00:00`).toLocaleDateString(locale, { weekday: "narrow" })}</small></th>
                  })}
                  <th className="sum">P</th><th className="sum">A</th><th className="sum">H</th><th className="sum">L</th>
                  <th className="sum wide">{t("attendance.forSalary", "For salary")}</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((e) => (
                  <tr key={e.id}>
                    <td className="name"><b>{e.name}</b><small>{shopName(e.branch_id)}</small></td>
                    {dates.map((d) => {
                      const st = e.marks?.[d] || null
                      const ok = canMark(e, d)
                      return (
                        <td key={d} className={`${ok ? "" : "locked"} ${d === today ? "today" : ""}`}>
                          <button type="button" className={`att-cell ${st || ""}`} disabled={!ok || saving} onClick={() => cycle(e, d)}
                            title={`${dayName(d)}${st ? ` · ${t(`attendance.st_${st}`, LABEL[st])}` : ""}`}>
                            {st ? SHORT[st] : ""}
                          </button>
                        </td>
                      )
                    })}
                    <td className="sum">{e.summary.present}</td>
                    <td className="sum a">{e.summary.absent}</td>
                    <td className="sum">{e.summary.half}</td>
                    <td className="sum">{e.summary.leave}</td>
                    <td className="sum wide">
                      {e.summary.marked === 0 ? <span className="att-muted">—</span>
                        : e.pay_type === "daily"
                          ? (e.summary.worked_days === 1 ? t("attendance.workedDayOne", "1 day worked") : t("attendance.workedDaysShort", "{{n}} days worked", { n: formatNum(e.summary.worked_days) }))
                          : (e.summary.absent_days === 1 ? t("attendance.absentDayOne", "1 day absent") : t("attendance.absentDaysShort", "{{n}} days absent", { n: formatNum(e.summary.absent_days) }))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

export default Attendance
