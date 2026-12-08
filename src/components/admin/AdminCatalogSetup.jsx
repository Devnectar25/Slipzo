import { useCallback, useEffect, useMemo, useState } from "react"
import { Plus, RefreshCw, Edit2, Trash2, ArrowUp, ArrowDown, X, Search, Layers, Store, Tag, Package, Info } from "lucide-react"
import Swal from "sweetalert2"
import { call, money } from "../../lib/utils"
import { lockPageScroll } from "../../lib/scrollLock"

// Admin: the dynamic catalog (Slipzo_api docs/multi-business-architecture.md).
//   Main categories (Token-Based, Inventory, POS) → shop types (what a shop picks at sign-up) → menu groups,
//   and products that are dedicated to some shop types or common to every shop type of their main category.
// API: /api/admin/catalog-v2/* (routes/catalogV2Routes.js).

const API = "/admin/catalog-v2"
const blue = "#0284c7"
const ink = "#0C1F41"
const muted = "#74788A"
const line = "#bae6fd"

const box = { background: "#fff", border: `1px solid ${line}`, borderRadius: 12 }
const btn = (primary) => ({
  display: "inline-flex", alignItems: "center", gap: 6, padding: "0.45rem 0.85rem", borderRadius: 8, fontWeight: 600,
  fontSize: "0.82rem", cursor: "pointer", border: primary ? "none" : `1px solid ${line}`,
  background: primary ? blue : "#fff", color: primary ? "#fff" : "#0369a1"
})
const iconBtn = { background: "none", border: "none", cursor: "pointer", color: "#0369a1", padding: 4, display: "inline-flex" }
const input = { width: "100%", padding: "0.5rem 0.65rem", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: "0.88rem", boxSizing: "border-box" }
const label = { display: "block", fontSize: "0.75rem", fontWeight: 700, color: "#475569", margin: "0.6rem 0 0.25rem" }
const FEATURES = [
  { key: "inventory", label: "Inventory (stock, barcodes)" },
  { key: "tables", label: "Table billing" },
  { key: "khata", label: "Khata (monthly accounts)" },
  { key: "token", label: "Token numbers" }
]

const errorText = (err, fallback) => err?.detail || err?.message || fallback
const fail = (err, fallback) => Swal.fire({ title: "Not saved", text: errorText(err, fallback), icon: "error", confirmButtonColor: blue })
const fileToDataUrl = (file) => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(r.result)
  r.onerror = reject
  r.readAsDataURL(file)
})

function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => lockPageScroll(), []) // the shared, counted page lock (lib/scrollLock.js)
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", zIndex: 1200, display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", overscrollBehavior: "contain" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ ...box, width: wide ? 720 : 520, maxWidth: "100%", maxHeight: "88vh", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.85rem 1.1rem", borderBottom: "1px solid #f1f5f9" }}>
          <h4 style={{ margin: 0, fontSize: "1rem", fontWeight: 800, color: ink }}>{title}</h4>
          <button type="button" onClick={onClose} style={iconBtn} aria-label="Close"><X size={18} /></button>
        </div>
        <div style={{ padding: "0.4rem 1.1rem 1rem", overflowY: "auto", flex: 1 }}>{children}</div>
        {footer && <div style={{ padding: "0.75rem 1.1rem", borderTop: "1px solid #f1f5f9", display: "flex", justifyContent: "flex-end", gap: 8 }}>{footer}</div>}
      </div>
    </div>
  )
}

function I18nFields({ value, onChange, field = "Name" }) {
  const v = value || {}
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
      <div>
        <span style={label}>{field} in Hindi</span>
        <input style={input} value={v.hi || ""} onChange={(e) => onChange({ ...v, hi: e.target.value })} />
      </div>
      <div>
        <span style={label}>{field} in Marathi</span>
        <input style={input} value={v.mr || ""} onChange={(e) => onChange({ ...v, mr: e.target.value })} />
      </div>
    </div>
  )
}

function Toggle({ checked, onChange, children }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.85rem", color: "#334155", margin: "0.3rem 0", cursor: "pointer" }}>
      <input type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  )
}

function ImageField({ value, onChange }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      {value
        ? <img src={value} alt="" style={{ width: 52, height: 52, borderRadius: 10, objectFit: "cover", border: `1px solid ${line}` }} />
        : <div style={{ width: 52, height: 52, borderRadius: 10, background: "#f0f9ff", border: `1px dashed ${line}` }} />}
      <label style={{ ...btn(false), position: "relative" }}>
        Choose picture
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }}
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            if (f.size > 4 * 1024 * 1024) { Swal.fire("Picture too large", "Use a picture under 4 MB.", "warning"); return }
            onChange(await fileToDataUrl(f))
          }}
        />
      </label>
      {value && <button type="button" style={btn(false)} onClick={() => onChange("")}>Remove</button>}
    </div>
  )
}

// ---------------------------------------------------------------- editors

function CategoryEditor({ category, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    name: category?.name || "", code: category?.code || "", icon: category?.icon || "", description: category?.description || "",
    name_i18n: category?.name_i18n || {}, sort_order: category?.sort_order ?? 0, is_active: category ? category.is_active : true,
    defaults: category?.defaults || { inventory: false, tables: false, khata: false, token: false }
  }))
  const [busy, setBusy] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const save = async () => {
    setBusy(true)
    try {
      await call(category ? `${API}/categories/${category.id}` : `${API}/categories`, { method: category ? "PUT" : "POST", body: JSON.stringify(form) })
      onSaved()
    } catch (err) { fail(err, "Could not save the category") } finally { setBusy(false) }
  }
  return (
    <Modal title={category ? `Edit ${category.name}` : "Add main category"} onClose={onClose}
      footer={<><button type="button" style={btn(false)} onClick={onClose}>Cancel</button><button type="button" style={btn(true)} onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      <span style={label}>Name</span>
      <input style={input} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Services" autoFocus />
      {!category && (<><span style={label}>Code (optional, made from the name)</span><input style={input} value={form.code} onChange={(e) => set({ code: e.target.value })} placeholder="services" /></>)}
      <I18nFields value={form.name_i18n} onChange={(name_i18n) => set({ name_i18n })} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div><span style={label}>Icon (emoji)</span><input style={input} value={form.icon} onChange={(e) => set({ icon: e.target.value })} /></div>
        <div><span style={label}>Order</span><input style={input} type="number" value={form.sort_order} onChange={(e) => set({ sort_order: e.target.value })} /></div>
      </div>
      <span style={label}>Features a new shop type of this category starts with</span>
      {FEATURES.map((f) => (
        <Toggle key={f.key} checked={form.defaults[f.key]} onChange={(v) => set({ defaults: { ...form.defaults, [f.key]: v } })}>{f.label}</Toggle>
      ))}
      <span style={label}>Status</span>
      <Toggle checked={form.is_active} onChange={(v) => set({ is_active: v })}>Active (switched off: its shop types are not offered at sign-up)</Toggle>
    </Modal>
  )
}

function ShopTypeEditor({ shopType, categories, categoryId, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    name: shopType?.name || "", code: shopType?.code || "", icon: shopType?.icon || "", image_url: shopType?.image_url || "",
    description: shopType?.description || "", name_i18n: shopType?.name_i18n || {}, description_i18n: shopType?.description_i18n || {},
    sort_order: shopType?.sort_order ?? 0, is_active: shopType ? shopType.is_active : true,
    show_at_signup: shopType ? shopType.show_at_signup : true, business_category_id: shopType?.business_category_id || categoryId,
    features: shopType?.features || null
  }))
  const [busy, setBusy] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const category = categories.find((c) => c.id === form.business_category_id)
  const features = form.features || category?.defaults || {}
  const save = async () => {
    setBusy(true)
    try {
      const body = { ...form, features }
      if (shopType && body.image_url === shopType.image_url) delete body.image_url // unchanged: not uploaded again
      await call(shopType ? `${API}/shop-types/${shopType.id}` : `${API}/shop-types`, { method: shopType ? "PUT" : "POST", body: JSON.stringify(body) })
      onSaved()
    } catch (err) { fail(err, "Could not save the shop type") } finally { setBusy(false) }
  }
  return (
    <Modal title={shopType ? `Edit ${shopType.name}` : "Add shop type"} onClose={onClose}
      footer={<><button type="button" style={btn(false)} onClick={onClose}>Cancel</button><button type="button" style={btn(true)} onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      <span style={label}>Main category</span>
      <select style={input} value={form.business_category_id} disabled={Boolean(shopType)} onChange={(e) => set({ business_category_id: e.target.value, features: null })}>
        {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
      </select>
      <span style={label}>Name</span>
      <input style={input} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Tea Shop" autoFocus />
      {!shopType && (<><span style={label}>Code (optional, made from the name; cannot change later)</span><input style={input} value={form.code} onChange={(e) => set({ code: e.target.value })} placeholder="tea_shop" /></>)}
      <I18nFields value={form.name_i18n} onChange={(name_i18n) => set({ name_i18n })} />
      <span style={label}>Description (shown at sign-up)</span>
      <input style={input} value={form.description} onChange={(e) => set({ description: e.target.value })} />
      <I18nFields field="Description" value={form.description_i18n} onChange={(description_i18n) => set({ description_i18n })} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div><span style={label}>Icon (emoji)</span><input style={input} value={form.icon} onChange={(e) => set({ icon: e.target.value })} /></div>
        <div><span style={label}>Order</span><input style={input} type="number" value={form.sort_order} onChange={(e) => set({ sort_order: e.target.value })} /></div>
      </div>
      <span style={label}>Picture (instead of the icon)</span>
      <ImageField value={form.image_url} onChange={(image_url) => set({ image_url })} />
      <span style={label}>Features</span>
      {FEATURES.map((f) => (
        <Toggle key={f.key} checked={features[f.key]} onChange={(v) => set({ features: { ...features, [f.key]: v } })}>{f.label}</Toggle>
      ))}
      <span style={label}>Status</span>
      <Toggle checked={form.is_active} onChange={(v) => set({ is_active: v })}>Active (switched off: hidden from sign-up and the catalog; its shops keep working)</Toggle>
      <Toggle checked={form.show_at_signup} onChange={(v) => set({ show_at_signup: v })}>Offered at sign-up</Toggle>
    </Modal>
  )
}

function GroupEditor({ group, shopType, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    name: group?.name || "", icon: group?.icon || "", keywords: (group?.keywords || []).join(", "), name_i18n: group?.name_i18n || {},
    sort_order: group?.sort_order ?? 0, match_order: group?.match_order ?? 0, is_fallback: group?.is_fallback || false,
    is_active: group ? group.is_active !== false : true
  }))
  const [busy, setBusy] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const save = async () => {
    setBusy(true)
    try {
      const body = { ...form, shop_type_id: shopType.id }
      await call(group ? `${API}/groups/${group.id}` : `${API}/groups`, { method: group ? "PUT" : "POST", body: JSON.stringify(body) })
      onSaved()
    } catch (err) { fail(err, "Could not save the group") } finally { setBusy(false) }
  }
  return (
    <Modal title={group ? `Edit group: ${group.name}` : `Add group to ${shopType.name}`} onClose={onClose}
      footer={<><button type="button" style={btn(false)} onClick={onClose}>Cancel</button><button type="button" style={btn(true)} onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      <span style={label}>Name</span>
      <input style={input} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Tea & Coffee" autoFocus />
      <I18nFields value={form.name_i18n} onChange={(name_i18n) => set({ name_i18n })} />
      <span style={label}>Words that put a product in this group (comma separated, matched in its category or name)</span>
      <textarea style={{ ...input, minHeight: 70 }} value={form.keywords} onChange={(e) => set({ keywords: e.target.value })} placeholder="tea, chai, coffee" />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <div><span style={label}>Icon (emoji)</span><input style={input} value={form.icon} onChange={(e) => set({ icon: e.target.value })} /></div>
        <div><span style={label}>Chip order</span><input style={input} type="number" value={form.sort_order} onChange={(e) => set({ sort_order: e.target.value })} /></div>
        <div><span style={label}>Matching order</span><input style={input} type="number" value={form.match_order} onChange={(e) => set({ match_order: e.target.value })} /></div>
      </div>
      <Toggle checked={form.is_fallback} onChange={(v) => set({ is_fallback: v })}>Catch-all (products that match no group go here)</Toggle>
      <Toggle checked={form.is_active} onChange={(v) => set({ is_active: v })}>Active</Toggle>
    </Modal>
  )
}

function ProductEditor({ product, category, shopTypes, presetShopTypeId, onClose, onSaved }) {
  const groups = useMemo(() => shopTypes.flatMap((st) => (st.groups || []).map((g) => ({ ...g, shopTypeName: st.name }))), [shopTypes])
  const [form, setForm] = useState(() => ({
    name: product?.name || "", price: product?.price ?? "", category: product?.category || "General", description: product?.description || "",
    barcode: product?.barcode || "", image_url: product?.image_url || "", scope: product?.scope || "dedicated",
    product_group_id: product?.product_group_id || "", unit: product?.unit || "", gst_rate: product?.gst_rate ?? "",
    is_active: product ? product.is_active : true, name_i18n: product?.name_i18n || {},
    shop_type_ids: product ? (product.assignments || []).map((a) => a.shop_type_id) : (presetShopTypeId ? [presetShopTypeId] : [])
  }))
  const [busy, setBusy] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const toggleType = (id) => set({ shop_type_ids: form.shop_type_ids.includes(id) ? form.shop_type_ids.filter((x) => x !== id) : [...form.shop_type_ids, id] })
  const save = async () => {
    setBusy(true)
    try {
      const body = { ...form, business_category_id: category.id }
      if (product && body.image_url === product.image_url) delete body.image_url
      if (body.product_group_id === "") body.product_group_id = product ? null : undefined
      await call(product ? `${API}/products/${product.id}` : `${API}/products`, { method: product ? "PUT" : "POST", body: JSON.stringify(body) })
      onSaved()
    } catch (err) { fail(err, "Could not save the product") } finally { setBusy(false) }
  }
  return (
    <Modal wide title={product ? `Edit ${product.name}` : `Add product to ${category.name}`} onClose={onClose}
      footer={<><button type="button" style={btn(false)} onClick={onClose}>Cancel</button><button type="button" style={btn(true)} onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8 }}>
        <div><span style={label}>Name</span><input style={input} value={form.name} onChange={(e) => set({ name: e.target.value })} autoFocus /></div>
        <div><span style={label}>Base price (₹)</span><input style={input} type="number" min="0" step="0.01" value={form.price} onChange={(e) => set({ price: e.target.value })} /></div>
      </div>
      <I18nFields value={form.name_i18n} onChange={(name_i18n) => set({ name_i18n })} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div><span style={label}>Category text</span><input style={input} value={form.category} onChange={(e) => set({ category: e.target.value })} /></div>
        <div>
          <span style={label}>Menu group</span>
          <select style={input} value={form.product_group_id || ""} onChange={(e) => set({ product_group_id: e.target.value })}>
            <option value="">Placed by its name</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.icon} {g.name} ({g.shopTypeName})</option>)}
          </select>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <div><span style={label}>Barcode</span><input style={input} value={form.barcode} onChange={(e) => set({ barcode: e.target.value })} /></div>
        <div><span style={label}>Unit (kg, l…; empty = pieces)</span><input style={input} value={form.unit} onChange={(e) => set({ unit: e.target.value })} /></div>
        <div><span style={label}>GST %</span><input style={input} type="number" min="0" max="28" value={form.gst_rate} onChange={(e) => set({ gst_rate: e.target.value })} /></div>
      </div>
      <span style={label}>Description</span>
      <input style={input} value={form.description} onChange={(e) => set({ description: e.target.value })} />
      <span style={label}>Picture</span>
      <ImageField value={form.image_url} onChange={(image_url) => set({ image_url })} />

      <span style={label}>Who sees it</span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {[["dedicated", "Only the shop types I tick (shown first)"], ["common", `Every ${category.name} shop type (shown after their own products)`]].map(([v, text]) => (
          <label key={v} style={{ ...btn(form.scope === v), cursor: "pointer" }}>
            <input type="radio" name="scope" checked={form.scope === v} onChange={() => set({ scope: v })} style={{ display: "none" }} />
            {text}
          </label>
        ))}
      </div>
      <span style={label}>{form.scope === "dedicated" ? "Shop types" : "Also pin it first for (optional)"}</span>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {shopTypes.map((st) => (
          <label key={st.id} style={{ ...btn(form.shop_type_ids.includes(st.id)), cursor: "pointer" }}>
            <input type="checkbox" checked={form.shop_type_ids.includes(st.id)} onChange={() => toggleType(st.id)} style={{ display: "none" }} />
            {st.icon} {st.name}
          </label>
        ))}
      </div>
      <Toggle checked={form.is_active} onChange={(v) => set({ is_active: v })}>Shown in the catalog</Toggle>
    </Modal>
  )
}

// ---------------------------------------------------------------- products of one shop type / category

function ProductsPanel({ category, shopType, onChanged }) {
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [search, setSearch] = useState("")
  const [scope, setScope] = useState("all")
  const [loading, setLoading] = useState(false)
  const [editing, setEditing] = useState(null) // product | "new"

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const q = new URLSearchParams({ category_id: category.id, scope, search, page: String(page), limit: "40" })
      if (shopType) q.set("shop_type_id", shopType.id)
      const res = await call(`${API}/products?${q}`, { noCache: true })
      setItems(res.items || [])
      setTotal(res.total || 0)
      setPages(res.pages || 1)
    } catch (err) { fail(err, "Could not load products") } finally { setLoading(false) }
  }, [category.id, shopType, scope, search, page])

  useEffect(() => { const id = setTimeout(load, search ? 300 : 0); return () => clearTimeout(id) }, [load, search])
  useEffect(() => { setPage(1) }, [category.id, shopType?.id, scope, search])

  const dedicatedHere = (p) => shopType && (p.assignments || []).some((a) => a.shop_type_id === shopType.id)
  const ownList = items.filter(dedicatedHere)

  // moves a dedicated product up or down in this shop type's list (the whole order is saved)
  const move = async (p, dir) => {
    const ids = ownList.map((x) => x.id)
    const i = ids.indexOf(p.id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    // products on later pages keep their place after these
    try {
      const all = await call(`${API}/products?${new URLSearchParams({ shop_type_id: shopType.id, scope: "all", limit: "200" })}`, { noCache: true })
      const rest = (all.items || []).filter((x) => (x.assignments || []).some((a) => a.shop_type_id === shopType.id) && !ids.includes(x.id)).map((x) => x.id)
      await call(`${API}/shop-types/${shopType.id}/products`, { method: "PUT", body: JSON.stringify({ product_ids: [...ids, ...rest] }) })
      load()
    } catch (err) { fail(err, "Could not change the order") }
  }

  const remove = async (p) => {
    const ok = await Swal.fire({
      title: `Delete "${p.name}"?`,
      text: p.shops_using ? `${p.shops_using} shop${p.shops_using === 1 ? " has" : "s have"} it in their menu: it is hidden from the catalog and stays in their menus.` : "It leaves the catalog.",
      icon: "warning", showCancelButton: true, confirmButtonText: "Delete", confirmButtonColor: "#dc2626", reverseButtons: true
    })
    if (!ok.isConfirmed) return
    try { await call(`${API}/products/${p.id}`, { method: "DELETE" }); load(); onChanged() } catch (err) { fail(err, "Could not delete") }
  }

  return (
    <div style={{ ...box, padding: "0.9rem" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <div style={{ position: "relative", flex: "1 1 220px" }}>
          <Search size={14} style={{ position: "absolute", left: 9, top: 11, color: muted }} />
          <input style={{ ...input, paddingLeft: 28 }} placeholder="Search products" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select style={{ ...input, width: "auto" }} value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">All</option>
          <option value="dedicated">Dedicated</option>
          <option value="common">Common</option>
        </select>
        <button type="button" style={btn(true)} onClick={() => setEditing("new")}><Plus size={14} /> Add product</button>
      </div>
      <div style={{ fontSize: "0.78rem", color: muted, marginBottom: 6 }}>
        {loading ? "Loading…" : `${total} product${total === 1 ? "" : "s"}${shopType ? ` that ${shopType.name} shops see: their own first, then the common ones` : ` in ${category.name}`}`}
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
          <thead>
            <tr style={{ background: "#f0f9ff", color: "#475569", textAlign: "left" }}>
              <th style={{ padding: 8 }}>Product</th><th style={{ padding: 8 }}>Price</th><th style={{ padding: 8 }}>Who sees it</th><th style={{ padding: 8 }}>Status</th><th style={{ padding: 8, width: 130 }} />
            </tr>
          </thead>
          <tbody>
            {items.map((p) => {
              const own = dedicatedHere(p)
              const idx = ownList.indexOf(p)
              return (
                <tr key={p.id} style={{ borderBottom: "1px solid #f0f9ff" }}>
                  <td style={{ padding: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      {p.image_url ? <img src={p.image_url} alt="" style={{ width: 34, height: 34, borderRadius: 6, objectFit: "cover" }} /> : <div style={{ width: 34, height: 34, borderRadius: 6, background: "#f0f9ff" }} />}
                      <div>
                        <div style={{ fontWeight: 700, color: ink }}>{p.name}</div>
                        <div style={{ fontSize: "0.72rem", color: muted }}>{p.category}{p.barcode ? ` · ${p.barcode}` : ""}</div>
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: 8 }}>{money(p.price)}</td>
                  <td style={{ padding: 8, fontSize: "0.78rem" }}>
                    {p.scope === "common"
                      ? <span style={{ color: "#1e3a8a", fontWeight: 700 }}>Every {category.name} shop{p.assignments?.length ? ` (pinned: ${p.assignments.map((a) => a.name).join(", ")})` : ""}</span>
                      : (p.assignments || []).map((a) => a.name).join(", ") || <span style={{ color: "#dc2626" }}>No shop type</span>}
                  </td>
                  <td style={{ padding: 8 }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 700, padding: "2px 8px", borderRadius: 10, background: p.is_active ? "#e0f2fe" : "#f1f5f9", color: p.is_active ? blue : muted }}>
                      {p.is_active ? "Shown" : "Hidden"}
                    </span>
                  </td>
                  <td style={{ padding: 8, whiteSpace: "nowrap", textAlign: "right" }}>
                    {own && <>
                      <button type="button" style={iconBtn} title="Move up" disabled={idx <= 0} onClick={() => move(p, -1)}><ArrowUp size={15} /></button>
                      <button type="button" style={iconBtn} title="Move down" disabled={idx < 0 || idx >= ownList.length - 1} onClick={() => move(p, 1)}><ArrowDown size={15} /></button>
                    </>}
                    <button type="button" style={iconBtn} title="Edit" onClick={() => setEditing(p)}><Edit2 size={15} /></button>
                    <button type="button" style={{ ...iconBtn, color: "#dc2626" }} title="Delete" onClick={() => remove(p)}><Trash2 size={15} /></button>
                  </td>
                </tr>
              )
            })}
            {!loading && items.length === 0 && (
              <tr><td colSpan={5} style={{ padding: "1.5rem", textAlign: "center", color: muted }}>No products here yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 8, marginTop: 8, fontSize: "0.8rem", color: muted }}>
          <button type="button" style={btn(false)} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          Page {page} of {pages}
          <button type="button" style={btn(false)} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
      {editing && (
        <ProductEditor
          product={editing === "new" ? null : editing}
          category={category}
          shopTypes={category.shop_types}
          presetShopTypeId={shopType?.id}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); onChanged() }}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------- the page

export function AdminCatalogSetup() {
  const [data, setData] = useState(null)
  const [enabled, setEnabled] = useState(false)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(null) // { categoryId, shopTypeId|null }
  const [tab, setTab] = useState("products") // products | groups
  const [editor, setEditor] = useState(null) // { kind, item, ... }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await call(`${API}/overview`, { noCache: true })
      setData(res.categories || [])
      setEnabled(Boolean(res.enabled))
      setError("")
      setSelected((s) => s || (res.categories?.[0] ? { categoryId: res.categories[0].id, shopTypeId: res.categories[0].shop_types?.[0]?.id || null } : null))
    } catch (err) {
      setError(errorText(err, "Could not load the catalog setup"))
    } finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])

  const category = data?.find((c) => c.id === selected?.categoryId) || null
  const shopType = category?.shop_types.find((t) => t.id === selected?.shopTypeId) || null

  const removeShopType = async (st) => {
    const ok = await Swal.fire({ title: `Delete ${st.name}?`, text: "Only possible when no shop uses it.", icon: "warning", showCancelButton: true, confirmButtonText: "Delete", confirmButtonColor: "#dc2626", reverseButtons: true })
    if (!ok.isConfirmed) return
    try { await call(`${API}/shop-types/${st.id}`, { method: "DELETE" }); setSelected({ categoryId: category.id, shopTypeId: null }); load() } catch (err) { fail(err, "Could not delete") }
  }
  const removeGroup = async (g) => {
    const ok = await Swal.fire({ title: `Delete group ${g.name}?`, text: "Its products are then placed by their names.", icon: "warning", showCancelButton: true, confirmButtonText: "Delete", confirmButtonColor: "#dc2626", reverseButtons: true })
    if (!ok.isConfirmed) return
    try { await call(`${API}/groups/${g.id}`, { method: "DELETE" }); load() } catch (err) { fail(err, "Could not delete") }
  }

  if (loading && !data) return <div style={{ padding: "2rem", color: muted }}>Loading catalog setup…</div>
  if (error) {
    return (
      <div style={{ ...box, padding: "1.25rem", display: "flex", gap: 10, alignItems: "flex-start" }}>
        <Info size={18} color={blue} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <div style={{ fontWeight: 800, color: ink }}>Catalog setup is not available yet</div>
          <div style={{ fontSize: "0.85rem", color: muted, marginTop: 4 }}>{error}</div>
          <button type="button" style={{ ...btn(false), marginTop: 10 }} onClick={load}><RefreshCw size={14} /> Try again</button>
        </div>
      </div>
    )
  }

  return (
    <div>
      {!enabled && (
        <div style={{ ...box, background: "#fffbeb", borderColor: "#fde68a", padding: "0.7rem 0.9rem", fontSize: "0.82rem", color: "#92400e", marginBottom: 12, display: "flex", gap: 8 }}>
          <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>Shops still see the old catalog: the API has <b>CATALOG_V2</b> off. You can set things up here now; edits to existing products are also copied to the old catalog. New shop types, groups and common products appear for shops once it is switched on.</span>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(220px, 280px) 1fr", gap: 14, alignItems: "start" }}>
        {/* categories and shop types */}
        <div style={{ ...box, padding: "0.75rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <b style={{ color: ink, fontSize: "0.9rem" }}><Layers size={15} style={{ verticalAlign: -2 }} /> Main categories</b>
            <button type="button" style={iconBtn} title="Refresh" onClick={load}><RefreshCw size={15} className={loading ? "spin" : ""} /></button>
          </div>
          {data.map((c) => (
            <div key={c.id} style={{ marginBottom: 10 }}>
              <div
                onClick={() => setSelected({ categoryId: c.id, shopTypeId: null })}
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.45rem 0.55rem", borderRadius: 8, cursor: "pointer", background: selected?.categoryId === c.id && !selected?.shopTypeId ? "#e0f2fe" : "#f8fafc", opacity: c.is_active ? 1 : 0.55 }}
              >
                <span style={{ fontWeight: 800, color: "#0369a1", fontSize: "0.85rem" }}>{c.icon} {c.name}</span>
                <span style={{ display: "flex", alignItems: "center", gap: 2 }}>
                  <span style={{ fontSize: "0.7rem", color: muted }}>{c.common_products} common</span>
                  <button type="button" style={iconBtn} title="Edit category" onClick={(e) => { e.stopPropagation(); setEditor({ kind: "category", item: c }) }}><Edit2 size={13} /></button>
                </span>
              </div>
              {c.shop_types.map((st) => (
                <div
                  key={st.id}
                  onClick={() => setSelected({ categoryId: c.id, shopTypeId: st.id })}
                  style={{ display: "flex", alignItems: "center", gap: 8, padding: "0.4rem 0.55rem 0.4rem 1rem", borderRadius: 8, cursor: "pointer", background: selected?.shopTypeId === st.id ? "#e0f2fe" : "transparent", opacity: st.is_active ? 1 : 0.5 }}
                >
                  {st.image_url ? <img src={st.image_url} alt="" style={{ width: 22, height: 22, borderRadius: 5, objectFit: "cover" }} /> : <span>{st.icon || "🏪"}</span>}
                  <span style={{ flex: 1, minWidth: 0, fontSize: "0.84rem", color: ink, fontWeight: 600 }}>{st.name}</span>
                  <span style={{ fontSize: "0.7rem", color: muted }} title="shops · own products">{st.shops} · {st.dedicated_products}</span>
                </div>
              ))}
              <button type="button" style={{ ...iconBtn, fontSize: "0.78rem", marginLeft: "0.8rem", gap: 4 }} onClick={() => setEditor({ kind: "shopType", item: null, categoryId: c.id })}>
                <Plus size={13} /> Add shop type
              </button>
            </div>
          ))}
          <button type="button" style={{ ...btn(false), width: "100%", justifyContent: "center" }} onClick={() => setEditor({ kind: "category", item: null })}>
            <Plus size={14} /> Add main category
          </button>
        </div>

        {/* the selected category or shop type */}
        <div>
          {category && (
            <div style={{ ...box, padding: "0.85rem 1rem", marginBottom: 12, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              {shopType?.image_url ? <img src={shopType.image_url} alt="" style={{ width: 44, height: 44, borderRadius: 10, objectFit: "cover" }} /> : <span style={{ fontSize: "1.8rem" }}>{shopType ? shopType.icon || "🏪" : category.icon}</span>}
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ fontWeight: 800, color: ink, fontSize: "1.05rem" }}>
                  {shopType ? shopType.name : `${category.name}: every shop type`}
                  {shopType && !shopType.is_active && <span style={{ marginLeft: 8, fontSize: "0.7rem", color: muted }}>(switched off)</span>}
                </div>
                <div style={{ fontSize: "0.78rem", color: muted, marginTop: 2 }}>
                  {shopType
                    ? <>{category.name} · code <code>{shopType.code}</code> · {shopType.shops} shop{shopType.shops === 1 ? "" : "s"} · {FEATURES.filter((f) => shopType.features[f.key]).map((f) => f.label.split(" (")[0]).join(", ") || "no extra features"}{shopType.show_at_signup ? "" : " · not offered at sign-up"}</>
                    : "Products here can be common (every shop type of this category) or dedicated to chosen shop types."}
                </div>
              </div>
              {shopType && <>
                <button type="button" style={btn(false)} onClick={() => setEditor({ kind: "shopType", item: shopType })}><Edit2 size={14} /> Edit</button>
                <button type="button" style={{ ...btn(false), color: "#dc2626" }} onClick={() => removeShopType(shopType)}><Trash2 size={14} /> Delete</button>
              </>}
            </div>
          )}

          {shopType && (
            <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
              <button type="button" style={btn(tab === "products")} onClick={() => setTab("products")}><Package size={14} /> Products</button>
              <button type="button" style={btn(tab === "groups")} onClick={() => setTab("groups")}><Tag size={14} /> Menu groups ({shopType.groups.length})</button>
            </div>
          )}

          {category && (!shopType || tab === "products") && (
            <ProductsPanel key={`${category.id}-${shopType?.id || "all"}`} category={category} shopType={shopType} onChanged={load} />
          )}

          {shopType && tab === "groups" && (
            <div style={{ ...box, padding: "0.9rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 8 }}>
                <span style={{ fontSize: "0.8rem", color: muted }}>The filter chips on this shop type's Menu and New Bill. A product goes to the first group (by matching order) whose words match its category or name.</span>
                <button type="button" style={{ ...btn(true), whiteSpace: "nowrap", flexShrink: 0 }} onClick={() => setEditor({ kind: "group", item: null })}><Plus size={14} /> Add group</button>
              </div>
              {shopType.groups.map((g) => (
                <div key={g.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "0.55rem 0.4rem", borderBottom: "1px solid #f0f9ff", opacity: g.is_active ? 1 : 0.5 }}>
                  <span style={{ fontSize: "1.2rem" }}>{g.icon}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: ink, fontSize: "0.88rem" }}>
                      {g.name}
                      {g.is_fallback && <span style={{ marginLeft: 6, fontSize: "0.68rem", background: "#eef2ff", color: "#1e3a8a", padding: "1px 7px", borderRadius: 10 }}>catch-all</span>}
                    </div>
                    <div style={{ fontSize: "0.72rem", color: muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {(g.keywords || []).join(", ") || "no words"}
                    </div>
                  </div>
                  <span style={{ fontSize: "0.7rem", color: muted }}>chip {g.sort_order} · match {g.match_order}</span>
                  <button type="button" style={iconBtn} onClick={() => setEditor({ kind: "group", item: g })}><Edit2 size={14} /></button>
                  {!g.is_fallback && <button type="button" style={{ ...iconBtn, color: "#dc2626" }} onClick={() => removeGroup(g)}><Trash2 size={14} /></button>}
                </div>
              ))}
            </div>
          )}

          {!category && <div style={{ ...box, padding: "2rem", textAlign: "center", color: muted }}><Store size={20} /> Pick a main category or shop type.</div>}
        </div>
      </div>

      {editor?.kind === "category" && (
        <CategoryEditor category={editor.item} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); load() }} />
      )}
      {editor?.kind === "shopType" && (
        <ShopTypeEditor
          shopType={editor.item}
          categories={data}
          categoryId={editor.categoryId || category?.id}
          onClose={() => setEditor(null)}
          onSaved={() => { setEditor(null); load() }}
        />
      )}
      {editor?.kind === "group" && shopType && (
        <GroupEditor group={editor.item} shopType={shopType} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); load() }} />
      )}
    </div>
  )
}
