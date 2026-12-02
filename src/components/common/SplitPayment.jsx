import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import { CheckCircle2, AlertCircle, Split, Ticket } from "lucide-react"
import { formatSplitPayment, parseSplitPayment, COUPON } from "../../lib/paymentModes"
import "../../styles/SplitPayment.css"

/*
 * Split payment: one bill paid several ways (₹5,000 = ₹2,000 cash + ₹3,000 UPI).
 * The state is { amounts: { Cash: "2000", UPI: "3000" }, auto, last }:
 *   amounts  what was typed for each of the shop's modes (text, so a half-typed "20." stays as typed)
 *   auto     the mode that takes the balance: typing in one box fills the balance into it
 *   last     the mode typed in last (it takes over as the balance box when the balance box itself is typed in)
 */

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100
const asInput = (n) => (round2(n) > 0 ? String(round2(n)) : "")
const num = (v) => Number(String(v || "").replace(/,/g, "")) || 0
// the shop's modes, then a Coupon box (a coupon / voucher the customer hands in counts as part of the payment)
// quick coupon values: this share of the bill
const COUPON_PERCENTS = [10, 25]
const withCoupon =(modes) => [...(modes || []).filter((m) => m.id !== COUPON.id), COUPON]

/** a new split for a bill of `total`: everything starts in the balance box (UPI when the shop takes it) */
export function newSplit(modes, total) {
  const ids = (modes || []).map((m) => m.id).filter((id) => id !== COUPON.id)
  const auto = ids.includes("UPI") && ids[0] !== "UPI" ? "UPI" : (ids[1] || ids[0])
  const amounts = Object.fromEntries(withCoupon(modes).map((m) => [m.id, ""]))
  if (auto) amounts[auto] = asInput(total)
  return { amounts, auto, last: null }
}

/** the split of a saved bill ("Cash 2000 + UPI 3000"), shown with the shop's modes; null when it is not a split */
export function splitFromPayment(value, modes) {
  const parts = parseSplitPayment(value)
  if (!parts) return null
  const amounts = Object.fromEntries(withCoupon(modes).map((m) => [m.id, ""]))
  parts.forEach((p) => { amounts[p.mode] = asInput(p.amount) })
  return { amounts, auto: parts[parts.length - 1].mode, last: parts[0].mode }
}

/** [{ mode, amount }] of the amounts above 0 */
export const splitParts = (split) => Object.entries(split?.amounts || {})
  .map(([mode, v]) => ({ mode, amount: round2(num(v)) }))
  .filter((p) => p.amount > 0)

/** what is saved as the bill's payment_mode: "Cash 2000 + UPI 3000" (one mode used -> just that mode) */
export const splitPaymentMode = (split) => formatSplitPayment(splitParts(split))

/** { paid, diff, ok }: diff > 0 = still to assign, < 0 = more than the bill; ok when it adds up to the bill */
export function splitStatus(split, total) {
  const paid = round2(splitParts(split).reduce((s, p) => s + p.amount, 0))
  const diff = round2((Number(total) || 0) - paid)
  return { paid, diff, ok: Math.abs(diff) < 0.01 && paid > 0 }
}

/** the balance box takes whatever the other boxes leave of the total */
const withBalance = (amounts, auto, total) => {
  if (!auto) return amounts
  const others = Object.entries(amounts).reduce((s, [id, v]) => (id === auto ? s : s + num(v)), 0)
  return { ...amounts, [auto]: asInput(Math.max(0, round2(total - others))) }
}

const cleanAmount = (raw) => {
  let v = String(raw || "").replace(/[^\d.]/g, "")
  const dot = v.indexOf(".")
  if (dot !== -1) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, "").slice(0, 2)
  return v.slice(0, 10)
}

/**
 * The boxes for a split payment. modes: the shop's modes ({ id, labelKey, label }); total: the bill total;
 * value / onChange: the split state (see above). Typing in one box puts the balance in another, so a two-way split
 * is a single entry: type the cash, UPI fills itself.
 */
export function SplitPaymentEditor({ modes, total, value, onChange, money }) {
  const { t } = useTranslation()
  const split = value || newSplit(modes, total)
  // a saved split can use a mode the shop no longer offers: it keeps its box
  const base = withCoupon(modes)
  const rows = [
    ...base.filter((m) => m.id !== COUPON.id),
    ...Object.keys(split.amounts || {})
      .filter((id) => !base.some((m) => m.id === id) && num(split.amounts[id]) > 0)
      .map((id) => ({ id, label: id, labelKey: `bills.${id.toLowerCase()}` })),
    COUPON
  ]
  const fmt = money || ((n) => `₹${round2(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`)

  // the bill total changed (an item added or the discount changed): the balance box follows it
  useEffect(() => {
    if (!value) return
    const next = withBalance(value.amounts, value.auto, total)
    if (next[value.auto] !== value.amounts[value.auto]) onChange({ ...value, amounts: next })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total])

  const setAmount = (id, raw) => {
    const amounts = { ...split.amounts, [id]: cleanAmount(raw) }
    let auto = split.auto
    if (id === auto) {
      // typing in the balance box: the balance moves to the box typed in before, or to another box
      auto = split.last && split.last !== id ? split.last : (rows.find((m) => m.id !== id)?.id || null)
    }
    onChange({ amounts: withBalance(amounts, auto, total), auto, last: id })
  }

  const status = splitStatus(split, total)

  return (
    <div className="split-pay" data-testid="split-payment">
      <div className="split-pay-head">
        <Split size={14} aria-hidden="true" />
        <strong>{t("bills.splitTitle", "Split payment / Coupon")}</strong>
        <small>{t("bills.splitHint", "Type one amount, the balance fills in")}</small>
      </div>
      <div className="split-pay-rows">
        {rows.map((m) => {
          const isCoupon = m.id === COUPON.id
          const Row = isCoupon ? "div" : "label" // the coupon row holds buttons: no <label> around them
          return (
            <Row key={m.id} className={`split-pay-row ${split.auto === m.id ? "is-balance" : ""} ${isCoupon ? "is-coupon" : ""}`}>
              <span className="split-pay-mode">
                {isCoupon && <Ticket size={13} aria-hidden="true" />}
                {t(m.labelKey, m.label)}
              </span>
              <span className="split-pay-input">
                <i aria-hidden="true">₹</i>
                <input
                  type="text"
                  inputMode="decimal"
                  value={split.amounts[m.id] ?? ""}
                  placeholder="0"
                  onChange={(e) => setAmount(m.id, e.target.value)}
                  onFocus={(e) => e.target.select()}
                  aria-label={`${t(m.labelKey, m.label)} ${t("bills.amount", "amount")}`}
                  data-testid={`split-amount-${m.id}`}
                />
              </span>
              {isCoupon && (
                // a 10% / 25% coupon: that share of the bill (tap again to remove it)
                <span className="split-pay-chips">
                  {COUPON_PERCENTS.map((pct) => {
                    const value = round2((Number(total) || 0) * pct / 100)
                    const active = value > 0 && round2(num(split.amounts[m.id])) === value
                    return (
                      <button
                        key={pct}
                        type="button"
                        className={`split-pay-chip ${active ? "active" : ""}`}
                        onClick={() => setAmount(m.id, active ? "" : String(value))}
                        disabled={!(value > 0)}
                        aria-pressed={active}
                        title={t("bills.couponPct", "{{pct}}% coupon = {{amount}}", { pct, amount: fmt(value) })}
                        data-testid={`split-coupon-${pct}`}
                      >
                        {pct}%
                      </button>
                    )
                  })}
                </span>
              )}
            </Row>
          )
        })}
      </div>
      <div className={`split-pay-status ${status.ok ? "ok" : "bad"}`} role="status">
        {status.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
        {status.ok
          ? t("bills.splitOk", "{{amount}} paid in full", { amount: fmt(status.paid) })
          : status.diff > 0
            ? t("bills.splitLeft", "{{amount}} still to assign", { amount: fmt(status.diff) })
            : t("bills.splitOver", "{{amount}} more than the bill", { amount: fmt(-status.diff) })}
      </div>
    </div>
  )
}

export default SplitPaymentEditor
