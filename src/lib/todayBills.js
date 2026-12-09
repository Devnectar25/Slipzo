// Bill lists: Home's Recent Bills shows today's bills only, counted from the shop's local midnight. History shows as far
// back as the shop's yearly plan allows (Plan A today, Plan B this month, Plan C this financial year; lib/utils.js
// historyWindow), and today for everyone else.
import { historyWindow } from "./utils"


export const localMidnight = () => {
  const m = new Date()
  m.setHours(0, 0, 0, 0)
  return m
}

// Milliseconds until the next local midnight, for lists that should start again when the day changes
export const msUntilMidnight = () => localMidnight().getTime() + 24 * 60 * 60 * 1000 - Date.now()

export const filterToday = (list) => {
  if (!Array.isArray(list)) return []
  const cutoff = localMidnight().getTime()
  return list.filter((b) => b && b.created_at && new Date(b.created_at).getTime() >= cutoff)
}

// days_limit=1 keeps an older server (one that does not know `from` yet) close to today; lists are also trimmed with
// filterToday on the phone.
export const todayBillsUrl = ({ isSaved, page = 1, limit = 10 }) =>
  `/bills?page=${page}&limit=${limit}&days_limit=1&from=${encodeURIComponent(localMidnight().toISOString())}&is_saved=${isSaved ? "true" : "false"}`

// ---------- History (the shop's plan decides how far back) ----------

// the start of the list History shows first (today; Plan B this month; Plan C the plan year)
export const historyFrom = () => historyWindow().from

export const filterHistory = (list, from = historyFrom(), to = null) => {
  if (!Array.isArray(list)) return []
  const start = new Date(from).getTime()
  const end = to ? new Date(to).getTime() : Infinity
  return list.filter((b) => {
    const at = b && b.created_at ? new Date(b.created_at).getTime() : NaN
    return at >= start && at < end
  })
}

// from / to: one month of the plan year (History's month chips); without them, the list shown first.
// days_limit: for an older server that does not know `from` (it is ignored when `from` is used)
export const historyBillsUrl = ({ isSaved, page = 1, limit = 10, from = historyFrom(), to = null }) => {
  const start = new Date(from)
  const days = Math.max(1, Math.ceil((Date.now() - start.getTime()) / 86400000))
  return `/bills?page=${page}&limit=${limit}&days_limit=${days}&from=${encodeURIComponent(start.toISOString())}`
    + `${to ? `&to=${encodeURIComponent(new Date(to).toISOString())}` : ""}&is_saved=${isSaved ? "true" : "false"}`
}
