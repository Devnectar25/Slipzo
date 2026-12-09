import { useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import Swal from "sweetalert2"
import { Building2, Plus, ArrowRightLeft, Pencil, Store, MapPin, Phone, Lock, RefreshCw, Check, Users, UserCog, X } from "lucide-react"
import { call, money, planEntitlements, activeBranch, switchBranch, formatNumberByLang } from "../lib/utils"
import "../styles/TodayAnalytics.css"
import "../styles/MonthAnalytics.css"
import "../styles/Branches.css"
import { StaffAccessCard } from "./StaffAccessCard"
import { lockPageScroll } from "../lib/scrollLock"

// Plan C branches, for the main owner (api /branches). Every branch is a shop of its own: its menu, stock, bills,
// khata, templates, staff and bill numbers are kept apart. The owner switches into a branch to work in it (lib/utils.js
// switchBranch), and sees here every branch's sales side by side and the total of all of them.

// what a branch may be called and reached at (the API checks the same, routes/branchRoutes.js)
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} .,&'()\-/#]*$/u
export const cleanMobile = (v) => {
  let d = String(v || "").replace(/\D/g, "")
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2)
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1)
  return d
}

const RANGES = [["today", "Today"], ["month", "This month"], ["3m", "3 months"], ["6m", "6 months"], ["year", "Full year"]]

export function Branches({ user }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === "hi" ? "hi-IN" : i18n.language === "mr" ? "mr-IN" : "en-IN"
  const formatNum = (v) => formatNumberByLang(v, i18n.language)
  const ent = planEntitlements()
  const allowed = Boolean(ent?.multi_branch && !ent.needs_plan && !ent.branch_of) && !user?.staff_of
  const current = activeBranch()
  const [list, setList] = useState(null)
  const [range, setRange] = useState("month")
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [form, setForm] = useState(null) // { name, address, phone }
  const [saving, setSaving] = useState(false)
  const [touched, setTouched] = useState({}) // fields left once (their errors show from then on)
  // staff of every shop: { [shopId]: [member] }, and the shop whose staff is being managed (a popup)
  const [staff, setStaff] = useState({})
  const [staffOf, setStaffOf] = useState(null) // { id, name }

  const loadList = useCallback(async () => {
    try {
      setList(await call("/branches", { noCache: true }))
      setError("")
    } catch (err) {
      setError(err.message || t("branches.loadFailed", "Could not load your branches."))
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const loadStats = useCallback(async () => {
    setLoading(true)
    try {
      setStats(await call(`/branches/analytics?range=${range}`, { noCache: true }))
    } catch (err) {
      setError(err.message || t("branches.loadFailed", "Could not load your branches."))
    } finally {
      setLoading(false)
    }
  }, [range]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (allowed) loadList() }, [allowed, loadList])

  // each shop's staff, asked of that shop (header X-Billqt-Branch; "main": the main shop)
  const loadStaff = useCallback(async (shopIds) => {
    const entries = await Promise.all(shopIds.map(async (id) => {
      try {
        const rows = await call(`/shop/staff?branch=${encodeURIComponent(id)}`, { noCache: true, headers: { "X-Billqt-Branch": id } })
        return [id, Array.isArray(rows) ? rows : []]
      } catch (_) {
        return [id, null]
      }
    }))
    setStaff(Object.fromEntries(entries))
  }, [])
  useEffect(() => {
    if (list) loadStaff(["main", ...(list.branches || []).map((b) => b.id)])
  }, [list, loadStaff])
  // the staff popup: the page behind it does not scroll
  useEffect(() => (staffOf ? lockPageScroll() : undefined), [staffOf])
  const closeStaff = () => {
    setStaffOf(null)
    if (list) loadStaff(["main", ...(list.branches || []).map((b) => b.id)])
  }
  useEffect(() => { if (allowed) loadStats() }, [allowed, loadStats])

  if (!allowed) {
    return (
      <div className="page branches-page fade-in">
        <div className="br-locked">
          <Lock size={22} />
          <h2>{ent?.branch_of ? t("branches.fromMain", "Branches are managed from the main shop") : t("branches.lockedTitle", "Branches are part of Plan C")}</h2>
          <p>{ent?.branch_of
            ? t("branches.fromMainText", "Switch back to your main shop to add branches and see all branches together.")
            : t("branches.lockedText", "Run more than one shop from one account: each branch with its own menu, stock, bills and staff, and all of their sales in one place.")}</p>
        </div>
      </div>
    )
  }

  // the form's problems, one per field (null: fine)
  const problems = (f) => {
    const out = {}
    const name = String(f?.name || "").trim().replace(/\s+/g, " ")
    const taken = [t("branches.mainShop", "Main shop"), "main", "main shop", list?.main?.name || "", ...(list?.branches || []).map((b) => b.name)]
      .map((x) => String(x).trim().toLowerCase()).filter(Boolean)
    if (!name) out.name = t("branches.errNameRequired", "Please enter the branch name.")
    else if (name.length < 2) out.name = t("branches.errNameShort", "The name must have at least 2 characters.")
    else if (name.length > 40) out.name = t("branches.errNameLong", "Keep the name within 40 characters.")
    else if (!NAME_RE.test(name)) out.name = t("branches.errNameChars", "Use letters, numbers, spaces and . , & ' ( ) - / # only.")
    else if (taken.includes(name.toLowerCase())) out.name = t("branches.errNameTaken", "You already have a branch with this name.")

    const address = String(f?.address || "").trim()
    if (!address) out.address = t("branches.errAddressRequired", "Please enter the branch address. It is printed on the branch's bills.")
    else if (address.length < 10) out.address = t("branches.errAddressShort", "Please enter the full address (at least 10 characters).")
    else if (address.length > 200) out.address = t("branches.errAddressLong", "Keep the address within 200 characters.")

    const raw = String(f?.phone || "").trim()
    const phone = cleanMobile(raw)
    if (!raw) out.phone = t("branches.errPhoneRequired", "Please enter the branch's mobile number.")
    else if (phone.length !== 10) out.phone = t("branches.errPhoneLength", "Enter a 10-digit mobile number.")
    else if (!/^[6-9]/.test(phone)) out.phone = t("branches.errPhoneStart", "An Indian mobile number starts with 6, 7, 8 or 9.")
    else if (/^(\d)\1{9}$/.test(phone)) out.phone = t("branches.errPhoneFake", "Please enter a real mobile number.")
    return out
  }
  const errors = form ? problems(form) : {}
  const showError = (k) => (touched[k] || touched.all) && errors[k]

  const create = async (e) => {
    e?.preventDefault()
    if (saving || !form) return
    const found = problems(form)
    if (Object.keys(found).length) {
      setTouched((x) => ({ ...x, all: true }))
      const first = ["name", "address", "phone"].find((k) => found[k])
      document.getElementById(`br-field-${first}`)?.focus()
      return
    }
    setSaving(true)
    try {
      const b = await call("/branches", { method: "POST", body: JSON.stringify({ name: form.name.trim().replace(/\s+/g, " "), address: form.address.trim(), phone: cleanMobile(form.phone) }) })
      setForm(null)
      await loadList()
      loadStats()
      const go = await Swal.fire({
        icon: "success",
        title: t("branches.created", "Branch {{name}} is ready", { name: b.name }),
        text: t("branches.createdText", "It has its own menu, stock, bills and staff. Open it to add its items."),
        showCancelButton: true,
        confirmButtonText: t("branches.openNow", "Open this branch"),
        cancelButtonText: t("branches.later", "Later"),
        confirmButtonColor: "#0284c7",
        reverseButtons: true
      })
      if (go.isConfirmed) switchBranch(b)
    } catch (err) {
      Swal.fire({ icon: "error", title: t("branches.notSaved", "Not saved"), text: err.message, confirmButtonColor: "#0284c7" })
    } finally {
      setSaving(false)
    }
  }
  const openForm = () => { setTouched({}); setForm({ name: "", address: "", phone: "" }) }

  const rename = async (b) => {
    const res = await Swal.fire({
      title: t("branches.rename", "Rename branch"),
      input: "text",
      inputValue: b.name,
      showCancelButton: true,
      confirmButtonText: t("common.save", "Save"),
      confirmButtonColor: "#0284c7",
      reverseButtons: true,
      inputAttributes: { maxlength: "40" },
      // the same name rules as a new branch, against the other branches' names
      inputValidator: (v) => {
        const others = { ...list, branches: (list?.branches || []).filter((x) => x.id !== b.id) }
        const name = String(v || "").trim().replace(/\s+/g, " ")
        const taken = ["main", "main shop", t("branches.mainShop", "Main shop").toLowerCase(), ...others.branches.map((x) => x.name.toLowerCase())]
        if (!name) return t("branches.errNameRequired", "Please enter the branch name.")
        if (name.length < 2) return t("branches.errNameShort", "The name must have at least 2 characters.")
        if (name.length > 40) return t("branches.errNameLong", "Keep the name within 40 characters.")
        if (!NAME_RE.test(name)) return t("branches.errNameChars", "Use letters, numbers, spaces and . , & ' ( ) - / # only.")
        if (taken.includes(name.toLowerCase())) return t("branches.errNameTaken", "You already have a branch with this name.")
        return undefined
      }
    })
    if (!res.isConfirmed) return
    try {
      await call(`/branches/${b.id}`, { method: "PUT", body: JSON.stringify({ name: String(res.value).trim() }) })
      if (current?.id === b.id) switchBranch({ id: b.id, name: String(res.value).trim() })
      else { loadList(); loadStats() }
    } catch (err) {
      Swal.fire({ icon: "error", title: t("branches.notSaved", "Not saved"), text: err.message, confirmButtonColor: "#0284c7" })
    }
  }

  const branches = list?.branches || []
  const rows = stats?.branches || []
  const maxSales = Math.max(0, ...rows.map((r) => r.sales))
  const monthName = (key) => {
    const [y, m] = key.split("-").map(Number)
    return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: "short" })
  }
  const months = stats?.months || []
  const shops = [
    { id: "main", name: list?.main?.name || t("branches.main", "Main shop"), shop: list?.main?.shop, main: true },
    ...branches.map((b) => ({ ...b, main: false }))
  ]
  const isHere = (s) => (s.main ? !current : current?.id === s.id)

  return (
    <div className="page branches-page fade-in">
      <div className="page-intro br-intro">
        <div>
          <span className="menu-eyebrow"><Building2 size={13} /> {t("branches.eyebrow", "PLAN C")}</span>
          <h1 className="menu-main-title">{t("branches.title", "Branches")}</h1>
          <p className="menu-sub-title">{t("branches.subtitle", "Every branch has its own menu, stock, bills, khata and staff. Their sales come together here.")}</p>
        </div>
        <button type="button" className="br-primary" onClick={openForm} disabled={branches.length >= (list?.max || 20)}>
          <Plus size={16} /> {t("branches.add", "Add branch")}
        </button>
      </div>

      {error && <div className="br-error">{error}</div>}

      {/* the shops */}
      <div className="br-shops">
        {shops.map((s) => (
          <div key={s.id} className={`br-shop ${isHere(s) ? "here" : ""}`}>
            <div className="br-shop-top">
              <span className="br-shop-icon">{s.main ? <Store size={18} /> : <Building2 size={18} />}</span>
              <div className="br-shop-text">
                <strong>{s.main ? t("branches.mainShop", "Main shop") : s.name}</strong>
                <small>{s.shop?.name || s.name}</small>
              </div>
              {!s.main && (
                <button type="button" className="br-icon" title={t("branches.rename", "Rename branch")} onClick={() => rename(s)}><Pencil size={14} /></button>
              )}
            </div>
            {s.shop?.address && <p className="br-shop-line"><MapPin size={13} /> {s.shop.address}</p>}
            {s.shop?.phone && <p className="br-shop-line"><Phone size={13} /> {s.shop.phone}</p>}
            {isHere(s) ? (
              <span className="br-here"><Check size={14} /> {t("branches.workingHere", "You are working here")}</span>
            ) : (
              <button type="button" className="br-switch" onClick={() => switchBranch(s.main ? null : s)}>
                <ArrowRightLeft size={14} /> {t("branches.open", "Open")}
              </button>
            )}
          </div>
        ))}
      </div>

      {/* all branches together */}
      <section className="ta-full ma-wrap br-stats">
        <div className="ta-head">
          <div className="ta-head-text">
            <h2 className="ta-title">{t("branches.allSales", "All branches")}</h2>
            <span className="ta-date">{t(`branches.range_${range}`, RANGES.find((r) => r[0] === range)?.[1])}</span>
          </div>
          <div className="ma-head-actions">
            <select className="ma-month-select ma-range-select" value={range} onChange={(e) => setRange(e.target.value)} aria-label={t("monthStats.range", "Period")}>
              {RANGES.map(([id, label]) => (
                <option key={id} value={id}>{t(`branches.range_${id}`, label)}</option>
              ))}
            </select>
            <button type="button" className="ma-refresh" onClick={loadStats} disabled={loading} aria-label={t("todayStats.refresh", "Refresh")}>
              <RefreshCw size={15} className={loading ? "spin" : ""} />
            </button>
          </div>
        </div>

        {stats && (
          <>
            <div className="ta-kpis">
              <div className="ta-kpi ta-kpi-hero">
                <div className="ta-kpi-top"><span className="ta-kpi-label">{t("branches.totalSales", "Total sales")}</span></div>
                <strong className="ta-kpi-value">{money(stats.total.sales)}</strong>
                <span className="ta-kpi-sub">{t("branches.acrossN", "across {{n}} shops", { n: formatNum(rows.length) })}</span>
              </div>
              <div className="ta-kpi tint-indigo">
                <div className="ta-kpi-top"><span className="ta-kpi-label">{t("todayStats.bills", "Bills")}</span></div>
                <strong className="ta-kpi-value">{formatNum(stats.total.bills)}</strong>
              </div>
              <div className="ta-kpi tint-teal">
                <div className="ta-kpi-top"><span className="ta-kpi-label">{t("todayStats.avgBill", "Average bill")}</span></div>
                <strong className="ta-kpi-value">{money(stats.total.avg_bill)}</strong>
              </div>
              <div className="ta-kpi tint-amber">
                <div className="ta-kpi-top"><span className="ta-kpi-label">{t("branches.topBranch", "Top branch")}</span></div>
                <strong className="ta-kpi-value br-kpi-name">{rows.length && maxSales > 0 ? (() => { const top = rows.find((r) => r.sales === maxSales); return top?.main ? t("branches.mainShop", "Main shop") : top?.name })() : "—"}</strong>
                <span className="ta-kpi-sub">{maxSales > 0 ? money(maxSales) : ""}</span>
              </div>
            </div>

            <div className="ta-card">
              <div className="ta-card-head">
                <div>
                  <h3 className="ta-card-title">{t("branches.byBranch", "Sales by branch")}</h3>
                  <p className="ta-card-sub">{t("branches.byBranchSub", "Each branch's share of the total")}</p>
                </div>
                <span className="ta-card-total">{money(stats.total.sales)}</span>
              </div>
              <div className="br-table-wrap">
                <table className="br-table">
                  <thead>
                    <tr>
                      <th className="l">{t("branches.branch", "Branch")}</th>
                      <th className="bar" />
                      <th>{t("branches.sales", "Sales")}</th>
                      <th>{t("todayStats.bills", "Bills")}</th>
                      <th>{t("todayStats.avgBill", "Average bill")}</th>
                      {months.length > 1 && months.map((k) => <th key={k}>{monthName(k)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td className="l"><b>{r.main ? t("branches.mainShop", "Main shop") : r.name}</b></td>
                        <td className="bar"><div className="br-bar-cell"><span className="br-bar"><i style={{ width: `${maxSales > 0 ? Math.max(r.sales > 0 ? 3 : 0, (r.sales / maxSales) * 100) : 0}%` }} /></span><em>{formatNum(r.share)}%</em></div></td>
                        <td><b>{money(r.sales)}</b></td>
                        <td>{formatNum(r.bills)}</td>
                        <td>{money(r.avg_bill)}</td>
                        {months.length > 1 && months.map((k) => <td key={k}>{money(r.months?.[k] || 0)}</td>)}
                      </tr>
                    ))}
                    <tr className="total">
                      <td className="l"><b>{t("branches.total", "Total")}</b></td>
                      <td className="bar" />
                      <td><b>{money(stats.total.sales)}</b></td>
                      <td><b>{formatNum(stats.total.bills)}</b></td>
                      <td><b>{money(stats.total.avg_bill)}</b></td>
                      {months.length > 1 && months.map((k) => <td key={k}><b>{money(stats.month_totals?.[k] || 0)}</b></td>)}
                    </tr>
                  </tbody>
                </table>
              </div>
              {(stats.total.payment_modes || []).length > 0 && (
                <div className="ma-modes">
                  {stats.total.payment_modes.map((m) => (
                    <span key={m.mode} className="ma-mode">{m.mode} <b>{money(m.total)}</b></span>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
        {!stats && !error && <div className="ma-loading">{t("common.loading", "Loading…")}</div>}
      </section>

      {/* staff, branch by branch */}
      <section className="br-staff">
        <div className="br-staff-head">
          <div>
            <h2><Users size={18} /> {t("branches.staffTitle", "Staff by branch")}</h2>
            <p>{t("branches.staffSub", "Each branch has its own staff. A worker added to a branch signs in with their own mobile number and works only in that branch.")}</p>
          </div>
          <span className="br-staff-total">
            {t("branches.staffTotal", "{{n}} active", { n: formatNum(Object.values(staff).flat().filter((m) => m && m.status === "active").length) })}
          </span>
        </div>
        <div className="br-staff-grid">
          {shops.map((s) => {
            const members = staff[s.id]
            const active = (members || []).filter((m) => m.status === "active")
            const pending = (members || []).filter((m) => m.status === "pending")
            return (
              <div key={s.id} className="br-staff-card">
                <div className="br-staff-card-top">
                  <span className="br-shop-icon">{s.main ? <Store size={16} /> : <Building2 size={16} />}</span>
                  <div className="br-shop-text">
                    <strong>{s.main ? t("branches.mainShop", "Main shop") : s.name}</strong>
                    <small>
                      {members === undefined ? t("common.loading", "Loading…")
                        : members === null ? t("branches.staffLoadFailed", "Could not load")
                        : t("branches.staffCount", "{{a}} active · {{p}} invited", { a: formatNum(active.length), p: formatNum(pending.length) })}
                    </small>
                  </div>
                </div>
                {members && members.filter((m) => m.status !== "revoked").length > 0 ? (
                  <ul className="br-staff-list">
                    {members.filter((m) => m.status !== "revoked").slice(0, 5).map((m) => (
                      <li key={m.id}>
                        <span className="br-staff-avatar">{String(m.name || m.phone || "?").trim().charAt(0).toUpperCase()}</span>
                        <span className="br-staff-who">
                          <b>{m.name || t("branches.staffNoName", "Worker")}</b>
                          <small>{m.phone ? `+91 ${m.phone}` : m.email}</small>
                        </span>
                        <em className={m.status === "active" ? "on" : ""}>{m.status === "active" ? t("branches.staffActive", "Active") : t("branches.staffInvited", "Invited")}</em>
                      </li>
                    ))}
                    {members.filter((m) => m.status !== "revoked").length > 5 && (
                      <li className="more">{t("branches.staffMore", "+{{n}} more", { n: members.filter((m) => m.status !== "revoked").length - 5 })}</li>
                    )}
                  </ul>
                ) : members ? (
                  <p className="br-staff-empty">{t("branches.staffNone", "No staff yet.")}</p>
                ) : null}
                <button type="button" className="br-switch" onClick={() => setStaffOf({ id: s.id, name: s.main ? t("branches.mainShop", "Main shop") : s.name })}>
                  <UserCog size={14} /> {t("branches.manageStaff", "Manage staff")}
                </button>
              </div>
            )
          })}
        </div>
      </section>

      {staffOf && (
        <div className="br-modal-back" onClick={closeStaff}>
          <div className="br-staff-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t("branches.staffOf", "Staff of {{name}}", { name: staffOf.name })}>
            <div className="br-staff-modal-head">
              <h3><Users size={17} /> {t("branches.staffOf", "Staff of {{name}}", { name: staffOf.name })}</h3>
              <button type="button" className="br-icon" onClick={closeStaff} aria-label={t("common.close", "Close")}><X size={18} /></button>
            </div>
            {/* shop-page: the staff card's own styles (ShopProfile.css) apply inside it */}
            <div className="br-staff-modal-body shop-page">
              <StaffAccessCard key={staffOf.id} user={user} branchId={staffOf.id} branchName={staffOf.name} />
            </div>
          </div>
        </div>
      )}

      {form && (
        <div className="br-modal-back" onClick={() => !saving && setForm(null)}>
          <form className="br-modal" onClick={(e) => e.stopPropagation()} onSubmit={create}>
            <h3>{t("branches.add", "Add branch")}</h3>
            <p>{t("branches.addHelp", "The branch gets a shop of its own with your shop's settings (shop type, GST, bill style). Its menu, stock, bills and staff start empty.")}</p>
            <label htmlFor="br-field-name">{t("branches.name", "Branch name")} *</label>
            <input id="br-field-name" className={showError("name") ? "invalid" : ""} value={form.name} autoFocus maxLength={40}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} onBlur={() => setTouched((x) => ({ ...x, name: true }))}
              placeholder={t("branches.namePh", "e.g. Kothrud")} aria-invalid={Boolean(showError("name"))} aria-describedby="br-err-name" />
            {showError("name") && <span id="br-err-name" className="br-field-error">{errors.name}</span>}

            <label htmlFor="br-field-address">{t("branches.address", "Address")} *</label>
            <input id="br-field-address" className={showError("address") ? "invalid" : ""} value={form.address} maxLength={200}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} onBlur={() => setTouched((x) => ({ ...x, address: true }))}
              placeholder={t("branches.addressPh", "Branch address (printed on its bills)")} aria-invalid={Boolean(showError("address"))} aria-describedby="br-err-address" />
            {showError("address") && <span id="br-err-address" className="br-field-error">{errors.address}</span>}

            <label htmlFor="br-field-phone">{t("branches.phone", "Mobile number")} *</label>
            <div className={`br-phone ${showError("phone") ? "invalid" : ""}`}>
              <span>+91</span>
              <input id="br-field-phone" value={form.phone} inputMode="numeric" maxLength={14}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value.replace(/[^\d+ ]/g, "") }))} onBlur={() => setTouched((x) => ({ ...x, phone: true }))}
                placeholder="98XXXXXXXX" aria-invalid={Boolean(showError("phone"))} aria-describedby="br-err-phone" />
            </div>
            {showError("phone") && <span id="br-err-phone" className="br-field-error">{errors.phone}</span>}

            <div className="br-modal-actions">
              <button type="button" className="br-secondary" onClick={() => setForm(null)} disabled={saving}>{t("common.cancel", "Cancel")}</button>
              <button type="submit" className="br-primary" disabled={saving}>{saving ? t("common.saving", "Saving…") : t("branches.create", "Create branch")}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

export default Branches
