import { useEffect, useRef, useState } from "react"
import { Store, ChevronDown, Check } from "lucide-react"

// Sign-up: the shop category picker. A field like the others; it opens a list of shop types under their main
// category (Token-Based, Inventory, POS, and any the admin adds), with their icon or picture.
// groups: [{ key, label, items: [{ id, label, icon, image, desc }] }]
export function CategoryDropdown({ groups, value, onChange, placeholder, hasError, ariaLabel }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const wrapRef = useRef(null)
  const listRef = useRef(null)
  const flat = groups.flatMap((g) => g.items)
  const selected = flat.find((c) => c.id === value) || null

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false) }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("touchstart", onDown)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("touchstart", onDown)
    }
  }, [open])

  useEffect(() => {
    if (open) setActive(Math.max(0, flat.findIndex((c) => c.id === value)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!open || active < 0) return
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" })
  }, [open, active])

  const pick = (cat) => { onChange(cat.id); setOpen(false) }
  const onKeyDown = (e) => {
    if (!open && (e.key === "Enter" || e.key === " " || e.key === "ArrowDown")) { e.preventDefault(); setOpen(true); return }
    if (!open) return
    if (e.key === "Escape") { e.preventDefault(); setOpen(false) }
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(flat.length - 1, i + 1)) }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)) }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (flat[active]) pick(flat[active]) }
    else if (e.key === "Tab") setOpen(false)
  }

  const icon = (cat, cls) => cat.image
    ? <img src={cat.image} alt="" className={`${cls} is-img`} />
    : <span className={cls}>{cat.icon || "🏪"}</span>

  let idx = -1
  return (
    <div className={`auth-dd ${open ? "open" : ""}`} ref={wrapRef}>
      <button
        type="button"
        className={`auth-dd-field ${hasError ? "input-error" : ""} ${selected ? "" : "is-empty"}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        data-field="category"
        data-testid="auth-category-select"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKeyDown}
      >
        {selected ? icon(selected, "auth-dd-ico") : <Store size={17} className="auth-dd-store" />}
        <span className="auth-dd-value">{selected ? selected.label : placeholder}</span>
        <ChevronDown size={17} className="auth-dd-chev" aria-hidden="true" />
      </button>

      {open && (
        <div className="auth-dd-menu" role="listbox" ref={listRef} aria-label={ariaLabel}>
          {groups.map((g) => (
            <div key={g.key || "all"} className="auth-dd-group" role="group" aria-label={g.label || undefined}>
              {g.label && <div className="auth-dd-group-label">{g.label}</div>}
              {g.items.map((cat) => {
                idx += 1
                const i = idx
                const isSel = cat.id === value
                return (
                  <button
                    type="button"
                    key={cat.id}
                    role="option"
                    aria-selected={isSel}
                    data-idx={i}
                    data-testid={`auth-cat-${cat.id}`}
                    className={`auth-dd-option ${isSel ? "selected" : ""} ${i === active ? "active" : ""}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(cat)}
                  >
                    {icon(cat, "auth-dd-ico")}
                    <span className="auth-dd-text">
                      <span className="auth-dd-name">{cat.label}</span>
                      {cat.desc && <span className="auth-dd-desc">{cat.desc}</span>}
                    </span>
                    {isSel && <Check size={16} className="auth-dd-check" />}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
