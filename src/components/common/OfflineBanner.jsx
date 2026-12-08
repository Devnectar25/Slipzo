import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { WifiOff, CloudUpload, CheckCircle2, AlertTriangle, RefreshCw } from "lucide-react"
import { isOnline, onConnectionChange, checkConnection } from "../../lib/connection"
import { offlineBillCounts, sendOfflineBills } from "../../lib/offlineBills"
import "../../styles/OfflineBanner.css"

/**
 * The connection notice: "You're offline" (bills are kept on this device), "Sending N bills" once the connection is
 * back, "N bills saved" when they are on the server, and bills the server refused with a Try again button.
 */
const OFFLINE_NOTICE_MS = 6000

const hasLogin = () => { try { return Boolean(localStorage.getItem("slipzo_token")) } catch (_) { return false } }

export function OfflineBanner() {
  const { t } = useTranslation()
  const signedIn = hasLogin()
  const [online, setOnline] = useState(isOnline())
  const [counts, setCounts] = useState(() => offlineBillCounts())
  const [justSent, setJustSent] = useState(0)
  const [retrying, setRetrying] = useState(false)
  const sentTimer = useRef(null)
  // "You're offline" shows for a few seconds, then hides; it shows again when the connection drops again or a bill is
  // kept on this device
  const [offlineVisible, setOfflineVisible] = useState(true)
  const offlineTimer = useRef(null)
  useEffect(() => {
    clearTimeout(offlineTimer.current)
    if (online) return
    setOfflineVisible(true)
    offlineTimer.current = setTimeout(() => setOfflineVisible(false), OFFLINE_NOTICE_MS)
    return () => clearTimeout(offlineTimer.current)
  }, [online, counts.waiting])

  useEffect(() => {
    const offConn = onConnectionChange((on) => {
      setOnline(on)
      setCounts(offlineBillCounts())
    })
    const onBills = (e) => {
      const d = e.detail || {}
      setCounts({ waiting: d.waiting ?? 0, failed: d.failed ?? 0 })
      if (d.sent) {
        setJustSent(d.sent)
        clearTimeout(sentTimer.current)
        sentTimer.current = setTimeout(() => setJustSent(0), 5000)
      }
    }
    window.addEventListener("slipzo-offline-bills", onBills)
    // another account signed in, or bills were added in another tab
    const onStorage = (e) => { if (e.key === "slipzo_offline_bills") setCounts(offlineBillCounts()) }
    window.addEventListener("storage", onStorage)
    return () => {
      offConn()
      window.removeEventListener("slipzo-offline-bills", onBills)
      window.removeEventListener("storage", onStorage)
      clearTimeout(sentTimer.current)
    }
  }, [])

  const retry = async () => {
    setRetrying(true)
    try {
      if (await checkConnection()) await sendOfflineBills({ retryFailed: true })
    } finally {
      setRetrying(false)
    }
  }

  let kind = null
  if (!online) kind = offlineVisible || retrying ? "offline" : null
  else if (signedIn && counts.failed > 0) kind = "failed"
  else if (signedIn && counts.waiting > 0) kind = "sending"
  else if (signedIn && justSent > 0) kind = "sent"
  if (!kind) return null

  return (
    <div className={`offline-banner is-${kind}`} role="status" aria-live="polite" data-testid="offline-banner">
      {kind === "offline" && (
        <>
          <WifiOff size={16} aria-hidden="true" />
          <span>
            <strong>{t("offline.title", "You're offline")}</strong>
            {signedIn
              ? (counts.waiting > 0
                ? t("offline.waiting", "{{n}} bill(s) saved on this device. They are sent when you're back online.", { n: counts.waiting })
                : t("offline.hint", "You can keep billing. Bills are saved on this device and sent when you're back online."))
              : t("offline.hintPublic", "Some pages need the internet.")}
          </span>
          <button type="button" className="offline-banner-btn" onClick={retry} disabled={retrying} aria-label={t("offline.check", "Check again")}>
            <RefreshCw size={14} className={retrying ? "spin" : ""} />
          </button>
        </>
      )}
      {kind === "sending" && (
        <>
          <CloudUpload size={16} aria-hidden="true" />
          <span><strong>{t("offline.backOnline", "Back online")}</strong>{t("offline.sending", "Saving {{n}} offline bill(s)…", { n: counts.waiting })}</span>
        </>
      )}
      {kind === "sent" && (
        <>
          <CheckCircle2 size={16} aria-hidden="true" />
          <span><strong>{t("offline.backOnline", "Back online")}</strong>{t("offline.sent", "{{n}} offline bill(s) saved.", { n: justSent })}</span>
        </>
      )}
      {kind === "failed" && (
        <>
          <AlertTriangle size={16} aria-hidden="true" />
          <span><strong>{t("offline.failedTitle", "Not saved")}</strong>{t("offline.failed", "{{n}} offline bill(s) could not be saved.", { n: counts.failed })}</span>
          <button type="button" className="offline-banner-btn text" onClick={retry} disabled={retrying}>
            {retrying ? t("offline.trying", "Trying…") : t("offline.tryAgain", "Try again")}
          </button>
        </>
      )}
    </div>
  )
}

export default OfflineBanner
