// Payment modes a shop can accept. The owner picks which ones show on bills in the Shop profile.
// Keep this list in step with Slipzo_api/src/utils/paymentModes.js.
export const PAYMENT_MODES = [
  { id: "Cash", labelKey: "bills.cash", label: "Cash" },
  { id: "UPI", labelKey: "bills.upi", label: "UPI / QR" },
  { id: "Card", labelKey: "bills.card", label: "Card" },
  { id: "Credit", labelKey: "bills.credit", label: "Credit" }
]

const IDS = PAYMENT_MODES.map((m) => m.id)
const canonical = (v) => IDS.find((id) => id.toLowerCase() === String(v || "").trim().toLowerCase()) || null

/** ["upi", "Cash"] / "Cash,UPI" / undefined -> ["Cash", "UPI"] in the standard order; nothing chosen = all modes */
export const parsePaymentModes = (value) => {
  let list = value
  if (typeof list === "string") {
    const raw = list.trim()
    if (raw.startsWith("[")) {
      try { list = JSON.parse(raw) } catch (_) { list = raw.split(",") }
    } else {
      list = raw.split(",")
    }
  }
  if (!Array.isArray(list)) return [...IDS]
  const picked = new Set(list.map(canonical).filter(Boolean))
  const ordered = IDS.filter((id) => picked.has(id))
  return ordered.length ? ordered : [...IDS]
}

/** the modes this shop takes, as { id, labelKey, label } */
export const shopPaymentModes = (shop) => {
  const ids = parsePaymentModes(shop?.payment_modes)
  return PAYMENT_MODES.filter((m) => ids.includes(m.id))
}

/** the mode a new bill starts with: the shop's default, or its first mode */
export const shopDefaultPaymentMode = (shop) => {
  const ids = parsePaymentModes(shop?.payment_modes)
  // "Split" (Split / Coupon) can be the default too, while the shop offers it
  if (/^\s*split\s*$/i.test(String(shop?.default_payment_mode || "")) && shopSplitPayment(shop)) return SPLIT_PAYMENT
  const d = canonical(shop?.default_payment_mode)
  return d && ids.includes(d) ? d : ids[0]
}

// ---------- Split payment: one bill paid several ways, e.g. ₹5,000 = ₹2,000 cash + ₹3,000 UPI ----------
// Saved on the bill as plain text in payment_mode: "Cash 2000 + UPI 3000" (Slipzo_api/src/utils/paymentModes.js
// reads the same text for the sales report). A bill paid one way keeps just the mode ("Cash").
export const SPLIT_PAYMENT = "Split"
/** the shop offers "Split / Coupon" on its bills (on unless the owner turned it off in Shop > Payment Modes) */
export const shopSplitPayment = (shop) => {
  if (shop?.split_payment !== undefined && shop?.split_payment !== null) return Boolean(Number(shop.split_payment))
  const raw = Array.isArray(shop?.payment_modes) ? shop.payment_modes.join(",") : String(shop?.payment_modes || "")
  return !/(^|[\s,"\[])nosplit($|[\s,"\]])/i.test(raw)
}

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100
// a coupon / voucher is not a shop payment mode: it only appears as a part of a split
export const COUPON = { id: "Coupon", labelKey: "bills.coupon", label: "Coupon" }
const splitMode = (v) => canonical(v) || (/^coupon$/i.test(String(v || "").trim()) ? COUPON.id : null)
const SPLIT_PART = /^\s*(Cash|UPI|Card|Credit|Coupon)\s*(?:₹|Rs\.?)?\s*([\d,]+(?:\.\d+)?)\s*$/i

/** "Cash 2000 + UPI 3000" -> [{ mode: "Cash", amount: 2000 }, { mode: "UPI", amount: 3000 }]; not a split -> null */
export const parseSplitPayment = (value) => {
  const text = String(value || "")
  if (!text.includes("+")) return null
  const parts = text.split("+").map((piece) => {
    const m = piece.match(SPLIT_PART)
    return m ? { mode: splitMode(m[1]), amount: round2(m[2].replace(/,/g, "")) } : null
  })
  return parts.length >= 2 && parts.every(Boolean) ? parts : null
}

/** [{ mode, amount }] -> "Cash 2000 + UPI 3000" (amounts of 0 left out; one part left -> just its mode) */
export const formatSplitPayment = (parts) => {
  const used = (parts || []).filter((p) => round2(p.amount) > 0)
  if (used.length === 0) return "Cash"
  if (used.length === 1) return used[0].mode
  return used.map((p) => `${p.mode} ${round2(p.amount)}`).join(" + ")
}

const rupees = (n) => { const v = round2(n); const d = v % 1 ? 2 : 0; return `₹${v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d })}` }

/** what a person reads: "Cash ₹2,000 + UPI ₹3,000", or the single mode; tr translates a mode name */
export const paymentLabel = (value, { tr = (x) => x } = {}) => {
  const parts = parseSplitPayment(value)
  if (!parts) return tr(value || "Cash")
  return parts.map((p) => `${tr(p.mode)} ${rupees(p.amount)}`).join(" + ")
}

/** does this bill's payment include the mode (a split counts for each mode in it)? */
export const paymentIncludes = (value, mode) => {
  const parts = parseSplitPayment(value)
  if (parts) return parts.some((p) => p.mode.toLowerCase() === String(mode || "").toLowerCase())
  return String(value || "Cash").toLowerCase() === String(mode || "").toLowerCase()
}
