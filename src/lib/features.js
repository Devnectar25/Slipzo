// Feature switches for the whole app.
//
// PRICING_ENABLED - plans, payments and print credits.
// TEMPORARILY OFF so the website can be used without paying: no Pricing page or menu links, no "choose a plan"
// step after sign up, no plan / low-print / expiry reminders, and printing or saving a PDF never needs (or uses)
// print credits.
// To switch it back on: set VITE_PRICING_ENABLED=true in the app's .env (or on Vercel) and rebuild,
// or change the default below to true. The backend has the same switch: PRICING_ENABLED=true in Slipzo_api/.env.
export const PRICING_ENABLED = String(import.meta.env.VITE_PRICING_ENABLED ?? "false").trim().toLowerCase() === "true"

// PLANS_ENABLED - the yearly plans (Plan A / B / C). A new account buys one before it can bill, and gets only what its
// plan includes (khata, stock, how far back History goes, ...). Accounts from before the plans keep working as they
// did. Print credits stay off (that is PRICING_ENABLED above). Set VITE_PLANS_ENABLED=true and rebuild; the backend
// has the same switch: PLANS_ENABLED=true in Slipzo_api/.env.
export const PLANS_ENABLED = String(import.meta.env.VITE_PLANS_ENABLED ?? "false").trim().toLowerCase() === "true"

// the Pricing page, the "choose a plan" step and plan reminders: with either kind of plans
export const PLANS_UI = PRICING_ENABLED || PLANS_ENABLED
