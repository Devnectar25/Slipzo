import { Fragment, useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import Swal from "sweetalert2"
import {
  Wallet, Plus, Pencil, Lock, RefreshCw, IndianRupee, ChevronDown, ChevronRight, Trash2, FileText, Download, Printer,
  HandCoins, Users, X, CircleCheck, CalendarCheck
} from "lucide-react"
import { call, money, planEntitlements, formatNumberByLang } from "../lib/utils"
import { lockPageScroll } from "../lib/scrollLock"
import { printReceiptElement, saveReceiptAsPdf } from "../lib/printReceipt"
import "../styles/Salary.css"

// Plan C staff salaries for the main shop and all its branches (api /salary), for the main owner.
// Each month: every employee's days (absent days for a monthly salary, days worked for a daily wage), what they earned,
// advances, bonus, deductions, salary paid and what is still due; totals for all shops and for each branch; payslips.
// The checks here are the same as the API's (routes/salaryRoutes.js), so most mistakes are shown before saving.

const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} .,&'()\-/]*$/u
// a person's name and role: letters (any script), spaces and . ' - only, no digits
const PERSON_RE = /^[\p{L}][\p{L}\p{M} .'-]*$/u
const letterCount = (v) => (String(v).match(/\p{L}/gu) || []).length
const MIN_PAY = { monthly: 500, daily: 50 }
const MAX_PAY = { monthly: 1000000, daily: 100000 }
const cleanMobile = (v) => {
  let d = String(v || "").replace(/\D/g, "")
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2)
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1)
  return d
}
const isRealDate = (d) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return false
  const [y, m, day] = d.split("-").map(Number)
  const x = new Date(Date.UTC(y, m - 1, day))
  return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === day
}
const twoDecimals = (n) => Math.round(n * 100) === n * 100

const KIND_LABELS = { salary: "Salary paid", advance: "Advance", bonus: "Bonus", deduction: "Deduction" }
const MODE_LABELS = { cash: "Cash", upi: "UPI", bank: "Bank transfer", cheque: "Cheque" }

export function Salary({ user, setView }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === "hi" ? "hi-IN" : i18n.language === "mr" ? "mr-IN" : "en-IN"
  const formatNum = (v) => formatNumberByLang(v, i18n.language)
  const ent = planEntitlements()
  const allowed = Boolean(ent?.salary && !ent.needs_plan && !ent.branch_of) && !user?.staff_of

  const [month, setMonth] = useState(null)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [branch, setBranch] = useState("all")
  const [showLeft, setShowLeft] = useState(false)
  const [open, setOpen] = useState(null) // employee whose entries are shown
  const [empForm, setEmpForm] = useState(null) // { id?, ...fields }
  const [entryForm, setEntryForm] = useState(null) // { employee, kind, amount, date, mode, note }
  const [slip, setSlip] = useState(null) // employee row for the payslip
  const [daysDraft, setDaysDraft] = useState({}) // { [employeeId]: "2" } while typing
  const [saving, setSaving] = useState(false)
  const [touched, setTouched] = useState({})
  const [serverError, setServerError] = useState(null) // { field, detail }

  const load = useCallback(async () => {
    if (!allowed) return
    setLoading(true)
    try {
      const res = await call(`/salary${month ? `?month=${month}` : ""}`, { noCache: true })
      setData(res)
      setDaysDraft({})
      setError("")
    } catch (err) {
      setError(err.message || t("salary.loadFailed", "Could not load salaries."))
    } finally {
      setLoading(false)
    }
  }, [allowed, month]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [load])
  useEffect(() => ((empForm || entryForm || slip) ? lockPageScroll() : undefined), [empForm, entryForm, slip])

  const shops = data?.shops || []
  const shopName = (id) => {
    const s = shops.find((x) => x.id === id)
    return s ? (s.main ? t("branches.mainShop", "Main shop") : s.name) : "—"
  }
  const monthName = (key, long = true) => {
    if (!key) return ""
    const [y, m] = key.split("-").map(Number)
    return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: long ? "long" : "short", year: "numeric" })
  }
  const dateText = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }) : "")
  const today = data?.today || new Date().toISOString().slice(0, 10)
  const shownMonth = data?.month || month

  const rows = useMemo(() => {
    const list = data?.employees || []
    return list
      .filter((e) => branch === "all" || e.branch_id === branch)
      .filter((e) => showLeft || e.status !== "left" || e.paid > 0 || e.due > 0.009)
      .sort((a, b) => (b.due - a.due) || a.name.localeCompare(b.name))
  }, [data, branch, showLeft])
  const totals = useMemo(() => {
    const t0 = { employees: 0, earned: 0, bonus: 0, deduction: 0, advance: 0, paid: 0, due: 0 }
    for (const r of rows) {
      t0.employees += 1
      for (const k of ["earned", "bonus", "deduction", "advance", "paid"]) t0[k] += r[k]
      t0.due += Math.max(0, r.due)
    }
    return t0
  }, [rows])

  if (!allowed) {
    return (
      <div className="page salary-page fade-in">
        <div className="sal-locked">
          <Lock size={22} />
          <h2>{ent?.branch_of ? t("salary.fromMain", "Salaries are managed from the main shop") : t("salary.lockedTitle", "Staff salary is part of Plan C")}</h2>
          <p>{ent?.branch_of
            ? t("salary.fromMainText", "Switch back to your main shop to manage the salaries of all branches.")
            : t("salary.lockedText", "Keep every employee's salary, advances and payments for all your branches in one place.")}</p>
        </div>
      </div>
    )
  }

  // ---------------------------------------------------------------- employee form

  const empProblems = (f) => {
    const out = {}
    const name = String(f.name || "").trim().replace(/\s+/g, " ")
    if (!name) out.name = t("salary.errNameRequired", "Please enter the employee's name.")
    else if (name.length < 2 || letterCount(name) < 2) out.name = t("salary.errName", "The name must have at least 2 letters.")
    else if (name.length > 60) out.name = t("salary.errNameLong", "Keep the name within 60 characters.")
    else if (!PERSON_RE.test(name)) out.name = t("salary.errNamePerson", "Use letters and spaces only (no numbers or symbols).")

    const p = cleanMobile(f.phone)
    if (!String(f.phone || "").trim()) out.phone = t("salary.errPhoneRequired", "Please enter the employee's mobile number.")
    else if (p.length !== 10) out.phone = t("salary.errPhoneLength", "Enter a 10-digit mobile number ({{n}} digits now).", { n: p.length })
    else if (!/^[6-9]/.test(p)) out.phone = t("salary.errPhoneStart", "An Indian mobile number starts with 6, 7, 8 or 9.")
    else if (/^(\d)\1{9}$/.test(p) || p === "9876543210" || p === "1234567890") out.phone = t("salary.errPhoneFake", "Please enter a real mobile number.")
    else if ((data?.employees || []).some((e) => e.id !== f.id && e.phone === p && e.status === "active")) out.phone = t("salary.errPhoneTaken", "An active employee already has this mobile number.")

    const role = String(f.role || "").trim().replace(/\s+/g, " ")
    if (!role) out.role = t("salary.errRoleRequired", "Please enter the role (e.g. Cashier, Cook, Helper).")
    else if (role.length < 2 || letterCount(role) < 2) out.role = t("salary.errRoleShort", "The role must have at least 2 letters.")
    else if (role.length > 40) out.role = t("salary.errRole", "Keep the role within 40 characters.")
    else if (!PERSON_RE.test(role)) out.role = t("salary.errRoleChars", "Use letters and spaces only in the role.")

    if (!shops.some((s) => s.id === f.branch_id)) out.branch_id = t("salary.errBranch", "Choose the shop or branch.")

    const amount = Number(f.amount)
    const min = MIN_PAY[f.pay_type] || 1
    const max = MAX_PAY[f.pay_type] || 1000000
    if (String(f.amount).trim() === "" || !Number.isFinite(amount) || amount <= 0) out.amount = f.pay_type === "daily" ? t("salary.errWage", "Please enter the daily wage.") : t("salary.errSalary", "Please enter the monthly salary.")
    else if (amount < min) out.amount = f.pay_type === "daily" ? t("salary.errWageMin", "The daily wage should be at least {{min}}.", { min: money(min) }) : t("salary.errSalaryMin", "The monthly salary should be at least {{min}}.", { min: money(min) })
    else if (amount > max) out.amount = t("salary.errAmountMax", "The amount can be at most {{max}}.", { max: money(max) })
    else if (!twoDecimals(amount)) out.amount = t("salary.errDecimals", "Use at most 2 decimals.")

    const oldest = `${Number(today.slice(0, 4)) - 40}${today.slice(4)}`
    if (!isRealDate(f.joining_date)) out.joining_date = t("salary.errJoining", "Please choose the joining date.")
    else if (f.joining_date > today) out.joining_date = t("salary.errJoiningFuture", "The joining date cannot be in the future.")
    else if (f.joining_date < oldest) out.joining_date = t("salary.errJoiningOld", "The joining date is too far back (at most 40 years).")
    if (f.status === "left") {
      if (!isRealDate(f.left_date)) out.left_date = t("salary.errLeft", "Please choose the last working day.")
      else if (f.left_date < f.joining_date) out.left_date = t("salary.errLeftBefore", "The last working day cannot be before the joining date.")
      else if (f.left_date > today) out.left_date = t("salary.errLeftFuture", "The last working day cannot be in the future.")
    }
    if (String(f.note || "").length > 200) out.note = t("salary.errNote", "Keep the note within 200 characters.")
    return out
  }

  const openEmp = (e = null) => {
    setTouched({})
    setServerError(null)
    setEmpForm(e
      ? { id: e.id, name: e.name, phone: e.phone, role: e.role, branch_id: e.branch_id, pay_type: e.pay_type, amount: String(e.amount), joining_date: e.joining_date, status: e.status, left_date: e.left_date || "", note: e.note }
      : { name: "", phone: "", role: "", branch_id: branch !== "all" ? branch : "main", pay_type: "monthly", amount: "", joining_date: today, status: "active", left_date: "", note: "" })
  }

  const saveEmp = async (ev) => {
    ev?.preventDefault()
    if (saving || !empForm) return
    const found = empProblems(empForm)
    if (Object.keys(found).length) {
      setTouched({ all: true })
      document.getElementById(`sal-emp-${Object.keys(found)[0]}`)?.focus()
      return
    }
    setSaving(true)
    setServerError(null)
    try {
      const body = { ...empForm, name: empForm.name.trim().replace(/\s+/g, " "), phone: cleanMobile(empForm.phone), amount: Number(empForm.amount) }
      await call(empForm.id ? `/salary/employees/${empForm.id}` : "/salary/employees", { method: empForm.id ? "PUT" : "POST", body: JSON.stringify(body) })
      setEmpForm(null)
      load()
    } catch (err) {
      setServerError({ field: err.data?.field, detail: err.message })
    } finally {
      setSaving(false)
    }
  }

  const removeEmp = async (e) => {
    const ok = await Swal.fire({
      icon: "warning",
      title: t("salary.removeTitle", "Remove {{name}}?", { name: e.name }),
      text: t("salary.removeText", "Only possible when no salary or advance was recorded. Otherwise mark them as Left."),
      showCancelButton: true,
      confirmButtonText: t("salary.remove", "Remove"),
      confirmButtonColor: "#dc2626",
      reverseButtons: true
    })
    if (!ok.isConfirmed) return
    try {
      await call(`/salary/employees/${e.id}`, { method: "DELETE" })
      setEmpForm(null)
      load()
    } catch (err) {
      Swal.fire({ icon: "info", title: t("salary.keptTitle", "Kept"), text: err.message, confirmButtonColor: "#0284c7" })
    }
  }

  // ---------------------------------------------------------------- days of the month

  const daysField = (e) => (e.pay_type === "daily" ? "worked_days" : "absent_days")
  const daysProblem = (e, raw) => {
    if (String(raw).trim() === "") return null
    const v = Number(raw)
    if (!Number.isFinite(v) || v < 0) return t("salary.errDaysNeg", "Enter 0 or more days.")
    if (Math.round(v * 2) / 2 !== v) return t("salary.errDaysHalf", "Use whole or half days.")
    if (v > e.days_with_shop) return t("salary.errDaysMax", "At most {{n}} days.", { n: e.days_with_shop })
    return null
  }
  const saveDays = async (e) => {
    const raw = daysDraft[e.id]
    if (raw === undefined) return
    const v = String(raw).trim() === "" ? 0 : Number(raw)
    if (daysProblem(e, raw) || v === e[daysField(e)]) {
      if (!daysProblem(e, raw)) setDaysDraft((d) => { const n = { ...d }; delete n[e.id]; return n })
      return
    }
    try {
      await call(`/salary/employees/${e.id}/days`, { method: "PUT", body: JSON.stringify({ month: shownMonth, [daysField(e)]: v }) })
      load()
    } catch (err) {
      Swal.fire({ icon: "error", title: t("salary.notSaved", "Not saved"), text: err.message, confirmButtonColor: "#0284c7" })
    }
  }

  // ---------------------------------------------------------------- money given / held back

  const openEntry = (e, kind) => {
    setTouched({})
    setServerError(null)
    const due = Math.max(0, e.due)
    const inMonth = shownMonth === today.slice(0, 7) ? today : (`${shownMonth}-${String(e.days_in_month).padStart(2, "0")}` > today ? today : `${shownMonth}-${String(e.days_in_month).padStart(2, "0")}`)
    setEntryForm({ employee: e, kind, amount: kind === "salary" && due > 0 ? String(Math.round(due * 100) / 100) : "", date: inMonth < e.joining_date ? e.joining_date : inMonth, mode: "cash", note: "" })
  }
  const entryProblems = (f) => {
    const out = {}
    const amount = Number(f.amount)
    if (String(f.amount).trim() === "" || !Number.isFinite(amount) || amount <= 0) out.amount = t("salary.errEntryAmount", "Please enter an amount more than 0.")
    else if (amount > 1000000) out.amount = t("salary.errAmountMax", "The amount can be at most {{max}}.", { max: money(1000000) })
    else if (!twoDecimals(amount)) out.amount = t("salary.errDecimals", "Use at most 2 decimals.")
    if (!isRealDate(f.date)) out.date = t("salary.errDate", "Please choose a valid date.")
    else if (f.date > today) out.date = t("salary.errDateFuture", "The date cannot be in the future.")
    else if (f.date < f.employee.joining_date) out.date = t("salary.errDateBefore", "The date cannot be before the employee joined.")
    if (String(f.note || "").length > 120) out.note = t("salary.errEntryNote", "Keep the note within 120 characters.")
    return out
  }
  const saveEntry = async (ev) => {
    ev?.preventDefault()
    if (saving || !entryForm) return
    const found = entryProblems(entryForm)
    if (Object.keys(found).length) {
      setTouched({ all: true })
      document.getElementById(`sal-entry-${Object.keys(found)[0]}`)?.focus()
      return
    }
    const amount = Number(entryForm.amount)
    const due = Math.max(0, entryForm.employee.due)
    if (entryForm.kind === "salary" && amount > due + 0.009) {
      const go = await Swal.fire({
        icon: "question",
        title: t("salary.morThanDueTitle", "Pay more than the due amount?"),
        text: t("salary.moreThanDue", "{{name}} is owed {{due}} for {{month}}. Paying {{amount}} pays {{extra}} extra.", { name: entryForm.employee.name, due: money(due), month: monthName(shownMonth), amount: money(amount), extra: money(amount - due) }),
        showCancelButton: true,
        confirmButtonText: t("salary.payAnyway", "Pay anyway"),
        confirmButtonColor: "#0284c7",
        reverseButtons: true
      })
      if (!go.isConfirmed) return
    }
    setSaving(true)
    setServerError(null)
    try {
      await call(`/salary/employees/${entryForm.employee.id}/entries`, {
        method: "POST",
        body: JSON.stringify({ month: shownMonth, kind: entryForm.kind, amount, date: entryForm.date, mode: entryForm.mode, note: entryForm.note.trim() })
      })
      setEntryForm(null)
      load()
    } catch (err) {
      setServerError({ field: err.data?.field, detail: err.message })
    } finally {
      setSaving(false)
    }
  }
  const deleteEntry = async (entry) => {
    const ok = await Swal.fire({
      icon: "warning",
      title: t("salary.deleteEntry", "Delete this entry?"),
      text: `${t(`salary.kind_${entry.kind}`, KIND_LABELS[entry.kind])} · ${money(entry.amount)} · ${dateText(entry.entry_date)}`,
      showCancelButton: true,
      confirmButtonText: t("salary.delete", "Delete"),
      confirmButtonColor: "#dc2626",
      reverseButtons: true
    })
    if (!ok.isConfirmed) return
    try {
      await call(`/salary/entries/${entry.id}`, { method: "DELETE" })
      load()
    } catch (err) {
      Swal.fire({ icon: "error", title: t("salary.notSaved", "Not saved"), text: err.message, confirmButtonColor: "#0284c7" })
    }
  }

  const empErr = empForm ? { ...empProblems(empForm), ...(serverError?.field ? { [serverError.field]: serverError.detail } : {}) } : {}
  const entErr = entryForm ? { ...entryProblems(entryForm), ...(serverError?.field ? { [serverError.field]: serverError.detail } : {}) } : {}
  const show = (errs, k) => (touched.all || touched[k] || serverError?.field === k) && errs[k]
  const touch = (k) => () => setTouched((x) => ({ ...x, [k]: true }))
  const payText = (e) => (e.pay_type === "daily" ? t("salary.perDay", "{{a}} / day", { a: money(e.amount) }) : t("salary.perMonth", "{{a}} / month", { a: money(e.amount) }))
  const stateText = { paid: t("salary.statePaid", "Paid"), part: t("salary.statePart", "Part paid"), unpaid: t("salary.stateUnpaid", "Not paid") }

  return (
    <div className="page salary-page fade-in">
      <div className="page-intro sal-intro">
        <div>
          <span className="menu-eyebrow"><Wallet size={13} /> {t("salary.eyebrow", "PLAN C")}</span>
          <h1 className="menu-main-title">{t("salary.title", "Staff salary")}</h1>
          <p className="menu-sub-title">{t("salary.subtitle", "Salaries, advances and payments of your staff in every branch.")}</p>
        </div>
        <div className="sal-intro-actions">
          {setView && <button type="button" className="sal-secondary" onClick={() => setView("attendance")}><CalendarCheck size={15} /> {t("salary.toAttendance", "Attendance")}</button>}
          <button type="button" className="sal-primary" onClick={() => openEmp()}><Plus size={16} /> {t("salary.addEmployee", "Add employee")}</button>
        </div>
      </div>

      <div className="sal-toolbar">
        <select className="sal-select" value={shownMonth || ""} onChange={(e) => setMonth(e.target.value)} aria-label={t("salary.month", "Month")}>
          {(data?.months || []).map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
        </select>
        <select className="sal-select" value={branch} onChange={(e) => setBranch(e.target.value)} aria-label={t("salary.branch", "Branch")}>
          <option value="all">{t("salary.allBranches", "All branches")}</option>
          {shops.map((s) => <option key={s.id} value={s.id}>{s.main ? t("branches.mainShop", "Main shop") : s.name}</option>)}
        </select>
        <label className="sal-check"><input type="checkbox" checked={showLeft} onChange={(e) => setShowLeft(e.target.checked)} /> {t("salary.showLeft", "Show employees who left")}</label>
        <button type="button" className="sal-icon-btn" onClick={load} disabled={loading} aria-label={t("todayStats.refresh", "Refresh")}><RefreshCw size={15} className={loading ? "spin" : ""} /></button>
      </div>

      {error && <div className="sal-error">{error}</div>}
      {!data && !error && <div className="sal-loading">{t("common.loading", "Loading…")}</div>}

      {data && (
        <>
          <div className="sal-kpis">
            <div className="sal-kpi"><span>{t("salary.kpiPayroll", "Salary for {{month}}", { month: monthName(shownMonth, false) })}</span><b>{money(totals.earned + totals.bonus - totals.deduction)}</b><small>{t("salary.kpiEmployees", "{{n}} employees", { n: formatNum(totals.employees) })}</small></div>
            <div className="sal-kpi"><span>{t("salary.kpiAdvance", "Advances")}</span><b>{money(totals.advance)}</b></div>
            <div className="sal-kpi good"><span>{t("salary.kpiPaid", "Paid")}</span><b>{money(totals.paid)}</b></div>
            <div className={`sal-kpi ${totals.due > 0.009 ? "due" : "good"}`}><span>{t("salary.kpiDue", "Still to pay")}</span><b>{money(totals.due)}</b></div>
          </div>

          {branch === "all" && shops.length > 1 && (
            <div className="sal-branches">
              {shops.map((s) => {
                const b = data.by_branch?.[s.id]
                return (
                  <button key={s.id} type="button" className="sal-branch" onClick={() => setBranch(s.id)}>
                    <strong>{s.main ? t("branches.mainShop", "Main shop") : s.name}</strong>
                    <span>{t("salary.kpiEmployees", "{{n}} employees", { n: formatNum(b?.employees || 0) })}</span>
                    <span>{t("salary.branchLine", "Salary {{s}} · due {{d}}", { s: money((b?.earned || 0) + (b?.bonus || 0) - (b?.deduction || 0)), d: money(b?.due || 0) })}</span>
                  </button>
                )
              })}
            </div>
          )}

          {rows.length === 0 ? (
            <div className="sal-empty">
              <Users size={34} />
              <h3>{t("salary.emptyTitle", "No employees for this month")}</h3>
              <p>{t("salary.emptyText", "Add your staff with their salary or daily wage. Their salary is worked out every month.")}</p>
              <button type="button" className="sal-primary" onClick={() => openEmp()}><Plus size={16} /> {t("salary.addEmployee", "Add employee")}</button>
            </div>
          ) : (
            <div className="sal-table-wrap">
              <table className="sal-table">
                <thead>
                  <tr>
                    <th className="l">{t("salary.employee", "Employee")}</th>
                    <th className="l">{t("salary.pay", "Pay")}</th>
                    <th>{t("salary.days", "Days")}</th>
                    <th>{t("salary.earned", "Earned")}</th>
                    <th>{t("salary.bonusDed", "Bonus / cut")}</th>
                    <th>{t("salary.advance", "Advance")}</th>
                    <th>{t("salary.paid", "Paid")}</th>
                    <th>{t("salary.due", "Due")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => {
                    const field = daysField(e)
                    const draft = daysDraft[e.id]
                    const dErr = draft !== undefined ? daysProblem(e, draft) : null
                    return (
                      <Fragment key={e.id}>
                        <tr className={e.status === "left" ? "left" : ""}>
                          <td className="l">
                            <button type="button" className="sal-name" onClick={() => setOpen(open === e.id ? null : e.id)}>
                              {open === e.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                              <span>
                                <b>{e.name}</b>
                                <small>{[e.role, shopName(e.branch_id), e.status === "left" ? t("salary.left", "Left") : ""].filter(Boolean).join(" · ")}</small>
                              </span>
                            </button>
                          </td>
                          <td className="l"><span className="sal-pay">{payText(e)}</span>{e.days_with_shop < e.days_in_month && <small className="sal-sub">{t("salary.withDays", "{{n}} of {{m}} days", { n: e.days_with_shop, m: e.days_in_month })}</small>}</td>
                          <td>
                            {e.from_attendance ? (
                              <div className="sal-days from-att" title={t("salary.fromAttendanceHint", "From attendance: P {{p}} · A {{a}} · H {{h}} · L {{l}}", { p: e.attendance.present, a: e.attendance.absent, h: e.attendance.half, l: e.attendance.leave })}>
                                <b>{e[field]}</b>
                                <small>{field === "worked_days" ? t("salary.worked", "worked") : t("salary.absent", "absent")}</small>
                                <em>{t("salary.fromAttendance", "from attendance")}</em>
                              </div>
                            ) : (
                            <div className="sal-days">
                              <input
                                className={dErr ? "invalid" : ""}
                                inputMode="decimal"
                                value={draft !== undefined ? draft : String(e[field])}
                                onChange={(ev) => setDaysDraft((d) => ({ ...d, [e.id]: ev.target.value.replace(/[^\d.]/g, "") }))}
                                onBlur={() => saveDays(e)}
                                onKeyDown={(ev) => { if (ev.key === "Enter") ev.currentTarget.blur() }}
                                aria-label={field === "worked_days" ? t("salary.workedDays", "Days worked") : t("salary.absentDays", "Absent days")}
                                title={dErr || ""}
                              />
                              <small>{field === "worked_days" ? t("salary.worked", "worked") : t("salary.absent", "absent")}</small>
                            </div>
                            )}
                            {!e.from_attendance && dErr && <span className="sal-days-err">{dErr}</span>}
                          </td>
                          <td>{money(e.earned)}</td>
                          <td>{e.bonus || e.deduction ? <>{e.bonus ? <span className="plus">+{money(e.bonus)}</span> : null}{e.deduction ? <span className="minus"> −{money(e.deduction)}</span> : null}</> : "—"}</td>
                          <td>{e.advance ? money(e.advance) : "—"}</td>
                          <td>{e.paid ? money(e.paid) : "—"}</td>
                          <td><b className={e.due > 0.009 ? "due" : "clear"}>{money(Math.abs(e.due))}{e.due < -0.009 ? ` ${t("salary.extra", "extra")}` : ""}</b><small className={`sal-state ${e.state}`}>{stateText[e.state]}</small></td>
                          <td className="sal-actions">
                            <button type="button" className="sal-pay-btn" onClick={() => openEntry(e, "salary")} disabled={e.due <= 0.009}><IndianRupee size={13} /> {t("salary.payNow", "Pay")}</button>
                            <button type="button" className="sal-icon-btn" title={t("salary.giveAdvance", "Advance / bonus / cut")} onClick={() => openEntry(e, "advance")}><HandCoins size={15} /></button>
                            <button type="button" className="sal-icon-btn" title={t("salary.payslip", "Payslip")} onClick={() => setSlip(e)}><FileText size={15} /></button>
                            <button type="button" className="sal-icon-btn" title={t("salary.edit", "Edit")} onClick={() => openEmp(e)}><Pencil size={14} /></button>
                          </td>
                        </tr>
                        {open === e.id && (
                          <tr className="sal-entries-row">
                            <td colSpan={9}>
                              {e.entries.length === 0 ? (
                                <span className="sal-muted">{t("salary.noEntries", "Nothing paid or given in {{month}} yet.", { month: monthName(shownMonth) })}</span>
                              ) : (
                                <ul className="sal-entries">
                                  {e.entries.map((x) => (
                                    <li key={x.id}>
                                      <span className={`sal-kind ${x.kind}`}>{t(`salary.kind_${x.kind}`, KIND_LABELS[x.kind])}</span>
                                      <b>{money(x.amount)}</b>
                                      <span>{dateText(x.entry_date)} · {t(`salary.mode_${x.mode}`, MODE_LABELS[x.mode] || x.mode)}{x.note ? ` · ${x.note}` : ""}</span>
                                      <button type="button" className="sal-icon-btn danger" onClick={() => deleteEntry(x)} aria-label={t("salary.delete", "Delete")}><Trash2 size={14} /></button>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                  <tr className="total">
                    <td className="l" colSpan={3}><b>{t("salary.total", "Total")}</b></td>
                    <td><b>{money(totals.earned)}</b></td>
                    <td><b>{totals.bonus || totals.deduction ? `+${money(totals.bonus)} −${money(totals.deduction)}` : "—"}</b></td>
                    <td><b>{money(totals.advance)}</b></td>
                    <td><b>{money(totals.paid)}</b></td>
                    <td><b className={totals.due > 0.009 ? "due" : "clear"}>{money(totals.due)}</b></td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          <p className="sal-help">
            {t("salary.help2", "Monthly salary: the salary for the days the employee was with you that month, less one day's pay for each absent day (half for a half day). Daily wage: the day rate × days worked. When attendance is marked for a month, the days come from it. Due = earned + bonus − cut − advance − paid.")}
          </p>
        </>
      )}

      {/* add / edit employee */}
      {empForm && (
        <div className="sal-modal-back" onClick={() => !saving && setEmpForm(null)}>
          <form className="sal-modal" onClick={(e) => e.stopPropagation()} onSubmit={saveEmp} noValidate>
            <div className="sal-modal-head">
              <h3>{empForm.id ? t("salary.editEmployee", "Edit employee") : t("salary.addEmployee", "Add employee")}</h3>
              <button type="button" className="sal-icon-btn" onClick={() => setEmpForm(null)} aria-label={t("common.close", "Close")}><X size={18} /></button>
            </div>
            <div className="sal-modal-body">
              <label htmlFor="sal-emp-name">{t("salary.name", "Name")} *</label>
              <input id="sal-emp-name" className={show(empErr, "name") ? "invalid" : ""} value={empForm.name} maxLength={60} autoFocus
                onChange={(e) => setEmpForm((f) => ({ ...f, name: e.target.value.replace(/\s{2,}/g, " ") }))} onBlur={touch("name")} placeholder={t("salary.namePh", "e.g. Ravi Patil")} aria-invalid={Boolean(show(empErr, "name"))} />
              {show(empErr, "name") && <span className="sal-field-error">{empErr.name}</span>}

              <div className="sal-two">
                <div>
                  <label htmlFor="sal-emp-phone">{t("salary.phone", "Mobile number")} *</label>
                  <div className={`sal-phone ${show(empErr, "phone") ? "invalid" : !empErr.phone ? "valid" : ""}`}>
                    <span>+91</span>
                    <input id="sal-emp-phone" value={empForm.phone} inputMode="numeric" autoComplete="tel-national" maxLength={10}
                      onChange={(e) => setEmpForm((f) => ({ ...f, phone: cleanMobile(e.target.value).slice(0, 10) }))}
                      onPaste={(e) => { e.preventDefault(); const v = cleanMobile(e.clipboardData.getData("text")).slice(0, 10); setEmpForm((f) => ({ ...f, phone: v })) }}
                      onBlur={touch("phone")} placeholder="98XXXXXXXX" aria-invalid={Boolean(show(empErr, "phone"))} />
                    {!empErr.phone && <CircleCheck size={17} className="sal-ok" aria-hidden="true" />}
                  </div>
                  {show(empErr, "phone") && <span className="sal-field-error">{empErr.phone}</span>}
                </div>
                <div>
                  <label htmlFor="sal-emp-role">{t("salary.role", "Role")} *</label>
                  <input id="sal-emp-role" className={show(empErr, "role") ? "invalid" : ""} value={empForm.role} maxLength={40}
                    onChange={(e) => setEmpForm((f) => ({ ...f, role: e.target.value.replace(/\s{2,}/g, " ") }))} onBlur={touch("role")} placeholder={t("salary.rolePh", "Cashier, cook, helper…")} aria-invalid={Boolean(show(empErr, "role"))} />
                  {show(empErr, "role") && <span className="sal-field-error">{empErr.role}</span>}
                </div>
              </div>

              <label htmlFor="sal-emp-branch_id">{t("salary.worksAt", "Works at")} *</label>
              <select id="sal-emp-branch_id" className={show(empErr, "branch_id") ? "invalid" : ""} value={empForm.branch_id} onChange={(e) => setEmpForm((f) => ({ ...f, branch_id: e.target.value }))}>
                {shops.map((s) => <option key={s.id} value={s.id}>{s.main ? t("branches.mainShop", "Main shop") : s.name}</option>)}
              </select>
              {show(empErr, "branch_id") && <span className="sal-field-error">{empErr.branch_id}</span>}

              <label>{t("salary.payType", "Pay")} *</label>
              <div className="sal-seg" role="radiogroup">
                {[["monthly", t("salary.monthly", "Monthly salary")], ["daily", t("salary.daily", "Daily wage")]].map(([id, label]) => (
                  <button key={id} type="button" role="radio" aria-checked={empForm.pay_type === id} className={empForm.pay_type === id ? "on" : ""} onClick={() => setEmpForm((f) => ({ ...f, pay_type: id }))}>{label}</button>
                ))}
              </div>

              <div className="sal-two">
                <div>
                  <label htmlFor="sal-emp-amount">{empForm.pay_type === "daily" ? t("salary.wagePerDay", "Wage per day (₹)") : t("salary.salaryPerMonth", "Salary per month (₹)")} *</label>
                  <input id="sal-emp-amount" className={show(empErr, "amount") ? "invalid" : ""} value={empForm.amount} inputMode="decimal"
                    onChange={(e) => {
                      const v = e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").replace(/^(\d*\.\d{0,2}).*$/, "$1").slice(0, 10)
                      setEmpForm((f) => ({ ...f, amount: v }))
                    }} onBlur={touch("amount")} placeholder={empForm.pay_type === "daily" ? "500" : "12000"} aria-invalid={Boolean(show(empErr, "amount"))} />
                  {show(empErr, "amount")
                    ? <span className="sal-field-error">{empErr.amount}</span>
                    : <span className="sal-field-hint">{t("salary.amountRange", "{{min}} – {{max}}", { min: money(MIN_PAY[empForm.pay_type]), max: money(MAX_PAY[empForm.pay_type]) })}</span>}
                </div>
                <div>
                  <label htmlFor="sal-emp-joining_date">{t("salary.joined", "Joining date")} *</label>
                  <input id="sal-emp-joining_date" type="date" className={show(empErr, "joining_date") ? "invalid" : ""} value={empForm.joining_date} max={today} min={`${Number(today.slice(0, 4)) - 40}${today.slice(4)}`}
                    onChange={(e) => setEmpForm((f) => ({ ...f, joining_date: e.target.value }))} onBlur={touch("joining_date")} />
                  {show(empErr, "joining_date") && <span className="sal-field-error">{empErr.joining_date}</span>}
                </div>
              </div>

              {empForm.id && (
                <>
                  <label>{t("salary.status", "Status")}</label>
                  <div className="sal-seg" role="radiogroup">
                    {[["active", t("salary.working", "Working")], ["left", t("salary.left", "Left")]].map(([id, label]) => (
                      <button key={id} type="button" role="radio" aria-checked={empForm.status === id} className={empForm.status === id ? "on" : ""} onClick={() => setEmpForm((f) => ({ ...f, status: id, left_date: id === "left" ? (f.left_date || today) : "" }))}>{label}</button>
                    ))}
                  </div>
                  {empForm.status === "left" && (
                    <>
                      <label htmlFor="sal-emp-left_date">{t("salary.lastDay", "Last working day")} *</label>
                      <input id="sal-emp-left_date" type="date" className={show(empErr, "left_date") ? "invalid" : ""} value={empForm.left_date} min={empForm.joining_date} max={today}
                        onChange={(e) => setEmpForm((f) => ({ ...f, left_date: e.target.value }))} onBlur={touch("left_date")} />
                      {show(empErr, "left_date") && <span className="sal-field-error">{empErr.left_date}</span>}
                    </>
                  )}
                </>
              )}

              <label htmlFor="sal-emp-note">{t("salary.note", "Note")} <span className="sal-count">{empForm.note.length}/200</span></label>
              <input id="sal-emp-note" className={show(empErr, "note") ? "invalid" : ""} value={empForm.note} maxLength={200} onChange={(e) => setEmpForm((f) => ({ ...f, note: e.target.value }))} onBlur={touch("note")} placeholder={t("salary.notePh", "Optional, e.g. works evening shift")} />
              {show(empErr, "note") && <span className="sal-field-error">{empErr.note}</span>}
              {serverError && !serverError.field && <div className="sal-error">{serverError.detail}</div>}
            </div>
            <div className="sal-modal-actions">
              {empForm.id && <button type="button" className="sal-danger" onClick={() => removeEmp(empForm)} disabled={saving}><Trash2 size={14} /> {t("salary.remove", "Remove")}</button>}
              <button type="button" className="sal-secondary" onClick={() => setEmpForm(null)} disabled={saving}>{t("common.cancel", "Cancel")}</button>
              <button type="submit" className="sal-primary" disabled={saving}>{saving ? t("common.saving", "Saving…") : t("common.save", "Save")}</button>
            </div>
          </form>
        </div>
      )}

      {/* pay salary / advance / bonus / cut */}
      {entryForm && (
        <div className="sal-modal-back" onClick={() => !saving && setEntryForm(null)}>
          <form className="sal-modal small" onClick={(e) => e.stopPropagation()} onSubmit={saveEntry} noValidate>
            <div className="sal-modal-head">
              <h3>{entryForm.employee.name} · {monthName(shownMonth)}</h3>
              <button type="button" className="sal-icon-btn" onClick={() => setEntryForm(null)} aria-label={t("common.close", "Close")}><X size={18} /></button>
            </div>
            <div className="sal-modal-body">
              <div className="sal-due-line">
                <span>{t("salary.earned", "Earned")} <b>{money(entryForm.employee.earned)}</b></span>
                <span>{t("salary.due", "Due")} <b className={entryForm.employee.due > 0.009 ? "due" : "clear"}>{money(Math.max(0, entryForm.employee.due))}</b></span>
              </div>
              <label>{t("salary.what", "What")}</label>
              <div className="sal-seg four" role="radiogroup">
                {["salary", "advance", "bonus", "deduction"].map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={entryForm.kind === k} className={entryForm.kind === k ? "on" : ""}
                    onClick={() => setEntryForm((f) => ({ ...f, kind: k, amount: k === "salary" && f.employee.due > 0 ? String(Math.round(f.employee.due * 100) / 100) : (f.kind === "salary" ? "" : f.amount) }))}>
                    {t(`salary.kind_${k}`, KIND_LABELS[k])}
                  </button>
                ))}
              </div>
              <div className="sal-two">
                <div>
                  <label htmlFor="sal-entry-amount">{t("salary.amount", "Amount (₹)")} *</label>
                  <input id="sal-entry-amount" className={show(entErr, "amount") ? "invalid" : ""} value={entryForm.amount} inputMode="decimal" autoFocus
                    onChange={(e) => setEntryForm((f) => ({ ...f, amount: e.target.value.replace(/[^\d.]/g, "") }))} onBlur={touch("amount")} />
                  {show(entErr, "amount") && <span className="sal-field-error">{entErr.amount}</span>}
                </div>
                <div>
                  <label htmlFor="sal-entry-date">{t("salary.date", "Date")} *</label>
                  <input id="sal-entry-date" type="date" className={show(entErr, "date") ? "invalid" : ""} value={entryForm.date} min={entryForm.employee.joining_date} max={today}
                    onChange={(e) => setEntryForm((f) => ({ ...f, date: e.target.value }))} onBlur={touch("date")} />
                  {show(entErr, "date") && <span className="sal-field-error">{entErr.date}</span>}
                </div>
              </div>
              {(entryForm.kind === "salary" || entryForm.kind === "advance" || entryForm.kind === "bonus") && (
                <>
                  <label htmlFor="sal-entry-mode">{t("salary.paidBy", "Paid by")}</label>
                  <select id="sal-entry-mode" value={entryForm.mode} onChange={(e) => setEntryForm((f) => ({ ...f, mode: e.target.value }))}>
                    {Object.entries(MODE_LABELS).map(([k, v]) => <option key={k} value={k}>{t(`salary.mode_${k}`, v)}</option>)}
                  </select>
                </>
              )}
              <label htmlFor="sal-entry-note">{t("salary.note", "Note")}</label>
              <input id="sal-entry-note" className={show(entErr, "note") ? "invalid" : ""} value={entryForm.note} maxLength={120} onChange={(e) => setEntryForm((f) => ({ ...f, note: e.target.value }))} onBlur={touch("note")}
                placeholder={entryForm.kind === "deduction" ? t("salary.cutPh", "e.g. broken glass") : ""} />
              {show(entErr, "note") && <span className="sal-field-error">{entErr.note}</span>}
              {serverError && !serverError.field && <div className="sal-error">{serverError.detail}</div>}
            </div>
            <div className="sal-modal-actions">
              <button type="button" className="sal-secondary" onClick={() => setEntryForm(null)} disabled={saving}>{t("common.cancel", "Cancel")}</button>
              <button type="submit" className="sal-primary" disabled={saving}><CircleCheck size={15} /> {saving ? t("common.saving", "Saving…") : t("common.save", "Save")}</button>
            </div>
          </form>
        </div>
      )}

      {/* payslip */}
      {slip && (
        <div className="sal-modal-back" onClick={() => setSlip(null)}>
          <div className="sal-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="sal-modal-head">
              <h3>{t("salary.payslip", "Payslip")}</h3>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className="sal-icon-btn" onClick={() => printReceiptElement("sal-payslip", { pageWidth: "a4" })} aria-label={t("khata.print", "Print")}><Printer size={16} /></button>
                <button type="button" className="sal-icon-btn" onClick={() => saveReceiptAsPdf("sal-payslip", { pageWidth: "a4", filename: `payslip-${slip.name.replace(/\s+/g, "-")}-${shownMonth}.pdf` })} aria-label="PDF"><Download size={16} /></button>
                <button type="button" className="sal-icon-btn" onClick={() => setSlip(null)} aria-label={t("common.close", "Close")}><X size={18} /></button>
              </div>
            </div>
            <div className="sal-modal-body">
              <div id="sal-payslip" style={{ background: "#fff", color: "#0f172a", padding: 16, fontSize: 13 }}>
                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "2px solid #0f172a", paddingBottom: 8, marginBottom: 10 }}>
                  <div><div style={{ fontSize: 16, fontWeight: 800 }}>{shops.find((s) => s.main)?.name || ""}</div><div style={{ color: "#64748b" }}>{shopName(slip.branch_id)}</div></div>
                  <div style={{ textAlign: "right" }}><div style={{ fontSize: 15, fontWeight: 800 }}>{t("salary.payslip", "Payslip")}</div><div style={{ color: "#64748b" }}>{monthName(shownMonth)}</div></div>
                </div>
                <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 10 }}>
                  <tbody>
                    {[
                      [t("salary.name", "Name"), slip.name],
                      [t("salary.role", "Role"), slip.role || "—"],
                      [t("salary.phone", "Mobile number"), slip.phone ? `+91 ${slip.phone}` : "—"],
                      [t("salary.joined", "Joining date"), dateText(slip.joining_date)],
                      [t("salary.pay", "Pay"), payText(slip)],
                      [slip.pay_type === "daily" ? t("salary.workedDays", "Days worked") : t("salary.absentDays", "Absent days"), String(slip.pay_type === "daily" ? slip.worked_days : slip.absent_days)]
                    ].map(([k, v]) => (
                      <tr key={k}><td style={{ padding: "4px 0", color: "#64748b", width: "40%" }}>{k}</td><td style={{ padding: "4px 0", fontWeight: 700 }}>{v}</td></tr>
                    ))}
                  </tbody>
                </table>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <tbody>
                    {[
                      [t("salary.earned", "Earned"), slip.earned, ""],
                      [t("salary.kind_bonus", "Bonus"), slip.bonus, "+"],
                      [t("salary.kind_deduction", "Deduction"), slip.deduction, "−"],
                      [t("salary.kind_advance", "Advance"), slip.advance, "−"],
                      [t("salary.kind_salary", "Salary paid"), slip.paid, "−"]
                    ].map(([k, v, sign]) => (
                      <tr key={k}><td style={{ padding: "6px 0", borderBottom: "1px solid #e2e8f0" }}>{k}</td><td style={{ padding: "6px 0", borderBottom: "1px solid #e2e8f0", textAlign: "right" }}>{sign}{money(v)}</td></tr>
                    ))}
                    <tr><td style={{ padding: "8px 0", fontWeight: 800 }}>{slip.due < -0.009 ? t("salary.paidExtra", "Paid extra") : t("salary.due", "Due")}</td><td style={{ padding: "8px 0", textAlign: "right", fontWeight: 800 }}>{money(Math.abs(slip.due))}</td></tr>
                  </tbody>
                </table>
                {slip.entries.length > 0 && (
                  <>
                    <div style={{ fontWeight: 800, margin: "12px 0 4px" }}>{t("salary.payments", "Payments in the month")}</div>
                    {slip.entries.map((x) => (
                      <div key={x.id} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", color: "#334155" }}>
                        <span>{dateText(x.entry_date)} · {t(`salary.kind_${x.kind}`, KIND_LABELS[x.kind])} · {t(`salary.mode_${x.mode}`, MODE_LABELS[x.mode] || x.mode)}{x.note ? ` · ${x.note}` : ""}</span>
                        <span>{money(x.amount)}</span>
                      </div>
                    ))}
                  </>
                )}
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 40, color: "#64748b" }}>
                  <span>{t("salary.signEmployee", "Employee signature")}</span>
                  <span>{t("salary.signOwner", "Owner signature")}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Salary
