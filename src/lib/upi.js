// UPI payment QR codes. Any UPI app (GPay, PhonePe, Paytm, BHIM…) can scan the link below,
// fill in the shop's UPI ID and the exact bill amount, and pay. No payment gateway is involved.
// Keep the UPI ID check in step with Slipzo_api/src/utils/paymentModes.js.

const UPI_RE = /^[a-z0-9._-]{2,256}@[a-z][a-z0-9.-]{1,63}$/

/** " Shop@OKAXIS " -> "shop@okaxis" */
export const normalizeUpiId = (value) => String(value ?? "").trim().toLowerCase()

export const isValidUpiId = (value) => UPI_RE.test(normalizeUpiId(value))

/**
 * What is wrong with a UPI ID, as [translation key, English text], or null when it is fine (or empty).
 * typing: the person is still typing, so an unfinished ID (no "@" yet, nothing after it) is not called wrong yet.
 */
export const upiIdProblem = (value, { typing = false } = {}) => {
  const v = normalizeUpiId(value)
  if (!v) return null
  if (/\s/.test(String(value ?? "").trim())) return ["upi.errSpaces", "A UPI ID has no spaces"]
  const at = (v.match(/@/g) || []).length
  if (at > 1) return ["upi.errTwoAt", "A UPI ID has only one @"]
  const [name, bank = ""] = v.split("@")
  if (/[^a-z0-9._-]/.test(name)) return ["upi.errNameChars", "Before the @ use only letters, numbers, dot ( . ), dash ( - ) or underscore ( _ )"]
  if (at === 0) return typing ? null : ["upi.errNoAt", "Add the @ part of your UPI ID, for example 9876543210@ybl"]
  if (name.length < 2) return ["upi.errNameShort", "Enter your name or number before the @"]
  if (name.length > 64) return ["upi.errNameLong", "The part before the @ is too long"]
  if (!bank) return typing ? null : ["upi.errNoBank", "Add your UPI app's handle after the @, for example @ybl, @okaxis or @paytm"]
  if (!/^[a-z]/.test(bank) || /[^a-z0-9.-]/.test(bank)) return ["upi.errBank", "After the @ use only letters, like @ybl, @okaxis or @paytm"]
  if (bank.length < 2) return typing ? null : ["upi.errBank", "After the @ use only letters, like @ybl, @okaxis or @paytm"]
  if (bank.length > 64) return ["upi.errBank", "After the @ use only letters, like @ybl, @okaxis or @paytm"]
  return UPI_RE.test(v) ? null : ["upi.errInvalid", "Please enter a valid UPI ID, for example yourname@okaxis"]
}

/**
 * upi://pay link for a QR code.
 * amount: the exact amount to pay (rupees); left out when 0, then the customer types it.
 * note: shown to the customer in their UPI app, e.g. "Bill SLP-1004".
 */
export const buildUpiLink = ({ upiId, payeeName, amount, note }) => {
  const params = new URLSearchParams()
  params.set("pa", normalizeUpiId(upiId))
  if (payeeName) params.set("pn", String(payeeName).trim().slice(0, 50))
  const amt = Math.round((Number(amount) || 0) * 100) / 100
  if (amt > 0) params.set("am", amt.toFixed(2))
  params.set("cu", "INR")
  if (note) params.set("tn", String(note).trim().slice(0, 50))
  // URLSearchParams writes spaces as "+" (some UPI apps show it literally) and "@" as "%40" (some apps then reject the UPI ID)
  return `upi://pay?${params.toString().replace(/\+/g, "%20").replace(/%40/g, "@")}`
}
