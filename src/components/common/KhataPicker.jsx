import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { NotebookPen, Plus, Search, X } from "lucide-react"
import { call, money } from "../../lib/utils"

// New Bill, payment "Khata Book": the regular customer whose khata (monthly account) this bill goes on.
// The bill amount is added to their khata when the bill is saved (Slipzo_api billController: khata_customer_id).
// The list is kept on the device too, so a bill can be put on a khata while offline (it is sent with the bill later).

const CACHE_KEY = "slipzo_khata_customers"
const readCache = () => {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || "[]") } catch (_) { return [] }
}
const writeCache = (list) => {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(list)) } catch (_) { }
}

export function KhataPicker({ value, onChange, total, previousAmount = 0 }) {
  const { t } = useTranslation()
  const [customers, setCustomers] = useState(readCache)
  const [loading, setLoading] = useState(customers.length === 0)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [search, setSearch] = useState("")
  const [choosing, setChoosing] = useState(!value)

  useEffect(() => {
    let alive = true
    call("/khata")
      .then((res) => {
        if (!alive) return
        const list = (res?.customers || []).map((c) => ({ id: c.id, name: c.name, phone: c.phone || "", balance: Number(c.closing) || 0 }))
        setCustomers(list)
        writeCache(list)
        if (list.length === 0) setAdding(true)
      })
      .catch(() => { if (alive && readCache().length === 0) setAdding(true) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])

  useEffect(() => { if (!value?.id) setChoosing(true) }, [value?.id])

  const q = search.trim().toLowerCase()
  const qDigits = q.replace(/\D/g, "")
  const matches = useMemo(() => {
    if (!q) return customers
    return customers.filter((c) => c.name.toLowerCase().includes(q) || (qDigits.length >= 3 && String(c.phone || "").includes(qDigits)))
  }, [customers, q, qDigits])
  const choose = (c) => {
    onChange({ id: c.id, name: c.name })
    setChoosing(false)
    setSearch("")
  }
  const startAdding = () => {
    // what was typed becomes the name (or the mobile number, when digits were typed)
    if (q) {
      if (/^\+?\d[\d\s]*$/.test(search.trim())) setPhone(search.replace(/[^\d+]/g, ""))
      else setName(search.trim())
    }
    setAdding(true)
  }

  const picked = useMemo(() => customers.find((c) => c.id === value?.id) || value || null, [customers, value])
  // editing a bill already on this khata: its old amount is already in the balance
  const before = picked ? (Number(picked.balance) || 0) - (Number(previousAmount) || 0) : 0
  const after = before + (Number(total) || 0)

  const addCustomer = async () => {
    const n = name.trim()
    if (!n) { setError(t("khata.nameRequired", "Please enter the customer's name.")); return }
    setBusy(true)
    setError("")
    try {
      const c = await call("/khata/customers", { method: "POST", body: JSON.stringify({ name: n, phone: phone.trim() }) })
      const row = { id: c.id, name: c.name, phone: c.phone || "", balance: 0 }
      const list = [...customers, row].sort((a, b) => a.name.localeCompare(b.name))
      setCustomers(list)
      writeCache(list)
      onChange({ id: row.id, name: row.name })
      setChoosing(false)
      setSearch("")
      setAdding(false)
      setName("")
      setPhone("")
    } catch (err) {
      setError(err?.detail || err?.message || t("khata.addFailed", "Could not add the customer. Check the internet and try again."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="nb-khata" data-testid="bill-khata-picker">
      <div className="nb-khata-head">
        <NotebookPen size={14} />
        <span>{t("bills.khataFor", "Put this bill on the khata of")}</span>
      </div>

      {!adding && picked && !choosing && (
        <div className="nb-khata-picked" data-testid="bill-khata-picked">
          <span className="nb-khata-avatar">{(picked.name || "?").trim().charAt(0).toUpperCase()}</span>
          <span className="nb-khata-picked-name">
            <b>{picked.name}</b>
            {picked.phone && <small>{picked.phone}</small>}
          </span>
          <button type="button" className="nb-khata-change" onClick={() => setChoosing(true)}>
            {t("bills.khataChange", "Change")}
          </button>
        </div>
      )}

      {!adding && (!picked || choosing) && (
        <div className="nb-khata-search-wrap">
          <div className="nb-khata-search">
            <Search size={15} />
            <input
              value={search}
              autoFocus={choosing && Boolean(picked)}
              placeholder={t("bills.khataSearch", "Search customer by name or mobile")}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  if (matches.length === 1) choose(matches[0])
                  else if (matches.length === 0 && q) startAdding()
                }
                if (e.key === "Escape" && picked) { setChoosing(false); setSearch("") }
              }}
              data-testid="bill-khata-search"
            />
            {search && (
              <button type="button" className="nb-khata-clear" onClick={() => setSearch("")} aria-label={t("common.clear", "Clear")}>
                <X size={13} />
              </button>
            )}
          </div>
          {/* the accounts show only while searching, in a popup under the box */}
          {!q && (
            <button type="button" className="nb-khata-add-link" onClick={startAdding}>
              <Plus size={14} /> {t("bills.khataAddNew", "Add new customer")}
            </button>
          )}
          {q && (
          <div className="nb-khata-list nb-khata-popup" role="listbox">
            {loading && customers.length === 0 && <div className="nb-khata-empty">{t("common.loading", "Loading...")}</div>}
            {!loading && matches.length === 0 && (
              <div className="nb-khata-empty">{t("khata.noMatch", "No customer matches your search.")}</div>
            )}
            {matches.slice(0, 20).map((c) => (
              <button
                type="button"
                key={c.id}
                role="option"
                aria-selected={c.id === picked?.id}
                className={`nb-khata-option${c.id === picked?.id ? " active" : ""}`}
                onClick={() => choose(c)}
              >
                <span className="nb-khata-avatar">{(c.name || "?").trim().charAt(0).toUpperCase()}</span>
                <span className="nb-khata-picked-name">
                  <b>{c.name}</b>
                  {c.phone && <small>{c.phone}</small>}
                </span>
                {c.balance > 0 && <span className="nb-khata-due">{money(c.balance)}</span>}
              </button>
            ))}
            <button type="button" className="nb-khata-option nb-khata-option-new" onClick={startAdding}>
              <Plus size={15} />
              <span>{q && matches.length === 0
                ? t("bills.khataAddNamed", "Add \"{{name}}\" as a new customer", { name: search.trim() })
                : t("khata.addCustomer", "Add customer")}</span>
            </button>
          </div>
          )}
        </div>
      )}

      {adding && (
        <div className="nb-khata-new">
          <input
            className="nb-discount-input"
            placeholder={t("khata.name", "Name")}
            value={name}
            maxLength={80}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") addCustomer() }}
          />
          <input
            className="nb-discount-input"
            placeholder={t("khata.mobile", "Mobile number")}
            value={phone}
            inputMode="tel"
            maxLength={13}
            onChange={(e) => setPhone(e.target.value.replace(/[^\d+]/g, ""))}
            onKeyDown={(e) => { if (e.key === "Enter") addCustomer() }}
          />
          <div className="nb-khata-actions">
            <button type="button" className="nb-khata-add" onClick={addCustomer} disabled={busy}>
              <Plus size={14} /> {busy ? t("common.saving", "Saving...") : t("khata.addCustomer", "Add customer")}
            </button>
            {customers.length > 0 && (
              <button type="button" className="nb-khata-cancel" onClick={() => { setAdding(false); setError("") }} aria-label={t("common.cancel", "Cancel")}>
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      {error && <div className="nb-khata-error">{error}</div>}

      {picked && !adding && !choosing && (
        <div className="nb-khata-balance">
          <span>{t("bills.khataNow", "Owes now")} <b>{money(before)}</b></span>
          <span aria-hidden="true">→</span>
          <span>{t("bills.khataAfter", "After this bill")} <b className="nb-khata-after">{money(after)}</b></span>
        </div>
      )}
    </div>
  )
}
