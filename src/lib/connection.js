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

/** a request could not reach the server (no network) */
export function markOffline() {
  if (!online) return
  online = false
  announce()
  startProbing()
}

export function setConnectionProbe(fn) { probeFn = fn }

/** ask the server now whether it can be reached (true / false) */
export async function checkConnection() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) { markOffline(); return false }
  if (!probeFn) return online
  try {
    await probeFn()
    markOnline()
    return true
  } catch (_) {
    markOffline()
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
