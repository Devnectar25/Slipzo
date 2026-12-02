import { useEffect, useRef, useState } from "react"
import { Store, X, Upload, Trash2 } from "lucide-react"
import { call } from "../../lib/utils"
import { usePageScrollLock } from "../../hooks/usePageScrollLock"
import "../../styles/AdminSubAdmins.css"

const MAX_LOGO_BYTES = 2 * 1024 * 1024

/**
 * Super admin: edit a user's shop details (name, phone, address, GSTIN, UPI ID, bill number prefix, logo).
 * Saved through /admin/users/:id/shop, which applies the same checks as the owner's own Shop settings.
 * user: the row from the Users & Shops list. onSaved(shop) runs after a successful save.
 */
export function AdminEditShopModal({ user, getAdminHeaders, onClose, onSaved }) {
  const userId = user?.user_id || user?.id
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [form, setForm] = useState({ name: "", phone: "", address: "", gstin: "", upi_id: "", invoice_prefix: "" })
  const [shop, setShop] = useState(null)
  const [logo, setLogo] = useState({ preview: "", changed: false, value: "" }) // value: data URL, or "" to remove
  const fileRef = useRef(null)
  usePageScrollLock(true)

  useEffect(() => {
    let alive = true
    call(`/admin/users/${userId}/shop`, { headers: getAdminHeaders(), noCache: true })
      .then((s) => {
        if (!alive) return
        setShop(s)
        setForm({
          name: s?.name || "",
          phone: s?.phone || "",
          address: s?.address || "",
          gstin: s?.gstin || "",
          upi_id: s?.upi_id || "",
          invoice_prefix: s?.invoice_prefix || ""
        })
        setLogo({ preview: s?.logo_url || "", changed: false, value: "" })
      })
      .catch((err) => alive && setError(err?.detail || err?.message || "Could not load the shop"))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const pickLogo = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) return setError("Logo must be a PNG, JPG or WebP picture")
    if (file.size > MAX_LOGO_BYTES) return setError("Logo must be smaller than 2 MB")
    const reader = new FileReader()
    reader.onload = () => {
      setError("")
      setLogo({ preview: String(reader.result), changed: true, value: String(reader.result) })
    }
    reader.readAsDataURL(file)
  }

  const save = async (e) => {
    e.preventDefault()
    if (saving) return
    const name = form.name.trim()
    if (name.length < 2) return setError("Shop name must be at least 2 characters")
    const digits = form.phone.replace(/\D/g, "")
    if (form.phone.trim() && !(digits.length === 10 || (digits.length === 12 && digits.startsWith("91")))) {
      return setError("Enter a valid 10-digit mobile number")
    }
    if (form.invoice_prefix.trim() && !/^[A-Za-z0-9]{1,8}$/.test(form.invoice_prefix.trim())) {
      return setError("Bill number prefix: 1 to 8 letters or digits")
    }
    setSaving(true)
    setError("")
    try {
      const body = {
        name,
        phone: form.phone.trim(),
        address: form.address.trim(),
        gstin: form.gstin.trim().toUpperCase(),
        upi_id: form.upi_id.trim(),
        invoice_prefix: form.invoice_prefix.trim().toUpperCase(),
        invoice_format: shop?.invoice_format || undefined
      }
      if (logo.changed) body.logo_url = logo.value
      const saved = await call(`/admin/users/${userId}/shop`, {
        method: "PUT",
        headers: getAdminHeaders(),
        body: JSON.stringify(body)
      })
      onSaved?.(saved)
    } catch (err) {
      setError(err?.detail || err?.message || "Could not save the shop")
    } finally {
      setSaving(false)
    }
  }

  const title = user?.shop_name || user?.name || "Shop"

  return (
    <div
      className="sa-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="aes-title"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) onClose?.() }}
    >
      <form className="sa-modal" onSubmit={save} noValidate data-testid="admin-edit-shop">
        <div className="sa-modal-head">
          <h3 id="aes-title"><Store size={18} /> Edit shop: {title}</h3>
          <button type="button" className="sa-icon" onClick={onClose} aria-label="Close" disabled={saving}><X size={18} /></button>
        </div>

        <div className="sa-modal-body">
          {loading ? (
            <p className="sa-note">Loading shop details…</p>
          ) : !shop ? (
            <p className="sa-error" role="alert">{error || "This user has not set up a shop yet."}</p>
          ) : (
            <>
              <div className="aes-logo-row">
                <span className="aes-logo">
                  {logo.preview ? <img src={logo.preview} alt="" /> : <span>{(form.name || "?").trim().charAt(0).toUpperCase()}</span>}
                </span>
                <div className="aes-logo-actions">
                  <button type="button" className="sa-secondary" onClick={() => fileRef.current?.click()} disabled={saving}>
                    <Upload size={14} /> {logo.preview ? "Change logo" : "Add logo"}
                  </button>
                  {logo.preview && (
                    <button type="button" className="sa-secondary aes-danger" onClick={() => setLogo({ preview: "", changed: true, value: "" })} disabled={saving}>
                      <Trash2 size={14} /> Remove
                    </button>
                  )}
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pickLogo} />
                </div>
              </div>

              <label className="sa-field">
                <span>Shop name</span>
                <input value={form.name} onChange={set("name")} maxLength={100} data-testid="aes-name" />
              </label>
              <label className="sa-field">
                <span>Shop phone</span>
                <input value={form.phone} onChange={set("phone")} inputMode="tel" maxLength={15} placeholder="10-digit mobile number" data-testid="aes-phone" />
              </label>
              <label className="sa-field">
                <span>Address</span>
                <textarea value={form.address} onChange={set("address")} maxLength={300} rows={3} data-testid="aes-address" />
              </label>
              <div className="aes-two">
                <label className="sa-field">
                  <span>GSTIN</span>
                  <input value={form.gstin} onChange={set("gstin")} maxLength={15} placeholder="Optional" style={{ textTransform: "uppercase" }} data-testid="aes-gstin" />
                </label>
                <label className="sa-field">
                  <span>Bill number prefix</span>
                  <input value={form.invoice_prefix} onChange={set("invoice_prefix")} maxLength={8} placeholder="e.g. SLP" style={{ textTransform: "uppercase" }} data-testid="aes-prefix" />
                </label>
              </div>
              <label className="sa-field">
                <span>UPI ID (for the payment QR)</span>
                <input value={form.upi_id} onChange={set("upi_id")} maxLength={60} placeholder="e.g. shopname@ybl" data-testid="aes-upi" />
              </label>
              <p className="sa-note">The shop owner sees these changes the next time their app loads the shop.</p>
              {error && <p className="sa-error" role="alert">{error}</p>}
            </>
          )}
        </div>

        <div className="sa-modal-foot">
          <button type="button" className="sa-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          {shop && (
            <button type="submit" className="sa-primary" disabled={saving || loading} data-testid="aes-save">
              {saving ? "Saving…" : "Save changes"}
            </button>
          )}
        </div>
      </form>
    </div>
  )
}

export default AdminEditShopModal
