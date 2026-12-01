// Feature switches for the whole app.
//
// PRICING_ENABLED - plans, payments and print credits.
// TEMPORARILY OFF so the website can be used without paying: no Pricing page or menu links, no "choose a plan"
// step after sign up, no plan / low-print / expiry reminders, and printing or saving a PDF never needs (or uses)
// print credits.
// To switch it back on: set VITE_PRICING_ENABLED=true in the app's .env (or on Vercel) and rebuild,
// or change the default below to true. The backend has the same switch: PRICING_ENABLED=true in Slipzo_api/.env.
export const PRICING_ENABLED = String(import.meta.env.VITE_PRICING_ENABLED ?? "false").trim().toLowerCase() === "true"
