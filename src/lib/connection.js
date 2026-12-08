// Is the server reachable? The phone's own "offline" flag, plus what the requests to the server found: a phone can
// show Wi-Fi with no internet behind it. While offline the server is asked now and then (a small health check)
// so the app knows the moment the connection is back.
//
// Listen with onConnectionChange(fn) or the "slipzo-connection" window event ({ detail: { online } }).

let online = typeof navigator === "undefined" ? true : navigator.onLine !== false
let probeTimer = null
let probeFn = null // set by utils.js (it knows the server's address); avoids an import loop

export const isOnline = () => online

const announce = () => {
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent("slipzo-connection", { detail: { online } }))
}

export function onConnectionChange(fn) {
  if (typeof window === "undefined") return () => {}
  const handler = (e) => fn(Boolean(e.detail?.online))
  window.addEventListener("slipzo-connection", handler)
  return () => window.removeEventListener("slipzo-connection", handler)
}

/** a request reached the server */
export function markOnline() {
  if (online) return
  online = true
  stopProbing()
  announce()
}

// The Android app (same test as isNativeApp in utils.js; not imported from there to avoid an import loop)
const inNativeApp = () => typeof window !== "undefined" && (
  Boolean(window.Capacitor?.isNativePlatform?.()) ||
  window.location.protocol === "capacitor:" ||
  (window.location.protocol === "http:" && window.location.hostname === "localhost" && !window.location.port)
)

// Website only: can this device reach the site it was opened from? That address is never blocked by CORS or the
// Content-Security-Policy, so it tells "no internet" apart from "the API refused or blocked this site". The ?t=
// query makes the service worker (sw.js) leave it to the network.
async function siteReachable() {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null
  const timer = setTimeout(() => controller?.abort(), 6000)
  try {
    await fetch(`/manifest.json?t=${Date.now()}`, { method: "HEAD", cache: "no-store", signal: controller?.signal })
    return true
  } catch (_) {
    return false
  } finally {
    clearTimeout(timer)
  }
}

function goOffline() {
  if (!online) return
  online = false
  announce()
  startProbing()
}

let verifying = null
/**
 * A request got no answer. In the app that means no connection. On the website it may also be the browser blocking the
 * API (CORS, Content-Security-Policy) or the API being down while the internet works: then the person is not told they
 * are offline (they would stay "offline" for good, as the health check is blocked the same way); the request fails
 * with its own error instead.
 */
export function markOffline() {
  if (!online) return
  if (typeof navigator !== "undefined" && navigator.onLine === false) return goOffline()
  if (inNativeApp()) return goOffline()
  if (verifying) return
  verifying = siteReachable()
    .then((ok) => {
      if (ok) console.warn("The API could not be reached but the internet works: check the API address, its CORS list (FRONTEND_URL) and the Content-Security-Policy connect-src.")
      else goOffline()
    })
    .finally(() => { verifying = null })
}

export function setConnectionProbe(fn) { probeFn = fn }

/** ask the server now whether it can be reached (true / false) */
export async function checkConnection() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) { goOffline(); return false }
  // website: online means the internet works (a blocked or failing API shows its own errors, not "offline")
  if (!inNativeApp()) {
    if (await siteReachable()) { markOnline(); return true }
    goOffline()
    return false
  }
  if (!probeFn) return online
  try {
    await probeFn()
    markOnline()
    return true
  } catch (_) {
    goOffline()
    return false
  }
}

function startProbing() {
  if (probeTimer || typeof window === "undefined") return
  let delay = 5000
  const tick = async () => {
    probeTimer = null
    if (online) return
    if (await checkConnection()) return
    delay = Math.min(delay * 1.5, 30000) // 5 s, then less often, at most every 30 s
    probeTimer = setTimeout(tick, delay)
  }
  probeTimer = setTimeout(tick, delay)
}

function stopProbing() {
  if (probeTimer) clearTimeout(probeTimer)
  probeTimer = null
}

if (typeof window !== "undefined") {
  window.addEventListener("offline", () => markOffline())
  // the phone says it is back: make sure the server answers before saying so
  window.addEventListener("online", () => { checkConnection() })
  // back to the app after a while: check again straight away
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !online) checkConnection()
  })
  if (!online) startProbing()
}
