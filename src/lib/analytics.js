// Google Analytics 4 (gtag.js, no Tag Manager) for the public website pages.
//
// - Asks first: Google's script is loaded, and its cookies set, only after the visitor allows it
//   (components/AnalyticsConsent.jsx; the Cookie Policy page can change the answer).
// - Public pages only: App.jsx names the page with setAnalyticsPage, or null in the signed-in app and the admin panel.
//   Nothing is sent while it is null. Never in the Android / iOS app.
// - Only on the real website, so development and preview sites do not count as visits.
// - The script comes from a file, not an inline snippet: the Content-Security-Policy in vercel.json blocks inline scripts.
import { isNativeApp } from "./utils"

export const GA_ID = "G-54L5XKQMHG"
const HOSTS = ["www.billqt.com", "billqt.com"]
const CONSENT_KEY = "billqt_analytics_consent" // "granted" | "denied"
const DISABLE_FLAG = `ga-disable-${GA_ID}`     // Google's own off switch
const CAMPAIGN = /^(utm_[a-z_]+|gclid|gbraid|wbraid)$/i

export const analyticsAvailable = typeof window !== "undefined" && !isNativeApp && HOSTS.includes(window.location.hostname)

const readConsent = () => {
  try {
    const v = localStorage.getItem(CONSENT_KEY)
    return v === "granted" || v === "denied" ? v : ""
  } catch { return "" }
}

let state = { consent: analyticsAvailable ? readConsent() : "", page: null }
const listeners = new Set()
export const analyticsState = () => state
export const subscribeAnalytics = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }
const setState = (patch) => { state = { ...state, ...patch }; listeners.forEach((fn) => fn()) }

let loaded = false     // the script was asked for
let ready = false      // it has started, and pages can be counted
let sentPath = null     // the page last counted: the same page is never counted twice in a row
let lastLocation = ""

// Google's snippet pushes `arguments` (not an array); gtag.js needs it that way
function gtag() { window.dataLayer.push(arguments) }

function load() {
  if (loaded) return
  loaded = true
  window.dataLayer = window.dataLayer || []
  gtag("consent", "default", {
    analytics_storage: "granted", // only reached after the visitor allowed it
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied"
  })
  gtag("js", new Date())
  gtag("config", GA_ID, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false })
  const script = document.createElement("script")
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`
  // Page views are sent by update() below, once per page and without the address's query. Google's script also counts
  // them by itself, which would double every one:
  // - one as it starts, whatever send_page_view says: the off switch stays on until then (see update)
  // - one per address change ("Page changes based on browser history events" in the GA4 property): dropped here
  // Its form events (log in, sign up, contact) are dropped too: they carry the full address with the query.
  script.onload = () => {
    const push = window.dataLayer.push
    window.dataLayer.push = function (...items) {
      const keep = items.filter((item) => !/^gtm\.(historyChange|form)/.test(item?.event || ""))
      return keep.length ? push.apply(window.dataLayer, keep) : true
    }
    setTimeout(() => { ready = true; update() }, 300) // its own first page view is made just after this event
  }
  document.head.appendChild(script)
}

function update() {
  if (!analyticsAvailable) return
  const on = state.consent === "granted" && Boolean(state.page)
  window[DISABLE_FLAG] = !on || !ready
  if (!on) { sentPath = null; return }
  load()
  if (!ready) return // called again when the script has started
  if (sentPath === state.page.path) return
  sentPath = state.page.path

  // The address without its query (it can hold private values), except the campaign tags Analytics needs
  const url = new URL(state.page.path, window.location.origin)
  new URLSearchParams(window.location.search).forEach((v, k) => { if (CAMPAIGN.test(k)) url.searchParams.set(k, v) })
  const page = { page_location: url.href, page_title: state.page.title, page_referrer: lastLocation || document.referrer.split(/[?#]/)[0] }
  lastLocation = url.href
  gtag("set", page) // also for Google's automatic events (scroll, outbound click...)
  gtag("event", "page_view", page)
}

/** The public page on screen ({ path, title }), or null where nothing may be measured */
export function setAnalyticsPage(page) {
  if (!analyticsAvailable) return
  setState({ page })
  update()
}

/** The visitor's answer: "granted" or "denied". Denying also removes the cookies Google had set. */
export function setAnalyticsConsent(consent) {
  try { localStorage.setItem(CONSENT_KEY, consent) } catch { /* asked again next time */ }
  setState({ consent })
  if (loaded) gtag("consent", "update", { analytics_storage: consent })
  update()
  if (consent !== "denied") return
  const domains = ["", window.location.hostname, window.location.hostname.replace(/^www\./, "")]
  document.cookie.split(";").map((c) => c.split("=")[0].trim()).filter((name) => /^_ga/.test(name)).forEach((name) => {
    domains.forEach((d) => { document.cookie = `${name}=; Max-Age=0; path=/${d ? `; domain=${d}` : ""}` })
  })
}
