import { useSyncExternalStore } from "react"
import { useTranslation } from "react-i18next"
import { analyticsAvailable, analyticsState, subscribeAnalytics, setAnalyticsConsent } from "../lib/analytics"
import "../styles/AnalyticsConsent.css"

const useAnalytics = () => useSyncExternalStore(subscribeAnalytics, analyticsState)

function Choices({ consent }) {
  const { t } = useTranslation()
  return (
    <div className="ac-actions">
      <button type="button" className="ac-btn" aria-pressed={consent ? consent === "denied" : undefined} onClick={() => setAnalyticsConsent("denied")} data-testid="analytics-decline">
        {t("analyticsConsent.decline", "Decline")}
      </button>
      <button type="button" className="ac-btn" aria-pressed={consent ? consent === "granted" : undefined} onClick={() => setAnalyticsConsent("granted")} data-testid="analytics-allow">
        {t("analyticsConsent.allow", "Allow")}
      </button>
    </div>
  )
}

/** Asks once, on the public pages only, before Google Analytics is loaded */
export function AnalyticsConsentBanner() {
  const { t } = useTranslation()
  const { consent, page } = useAnalytics()
  if (!analyticsAvailable || consent || !page) return null
  if (page.path === "/login" || page.path === "/signup") return null // never over the form
  return (
    <section className="ac-banner" aria-label={t("analyticsConsent.title", "Analytics cookies")} data-testid="analytics-banner">
      <p>
        {t("analyticsConsent.text", "May we use Google Analytics cookies to see which pages of this website are useful? Your bills and shop data are never included.")}{" "}
        <a href="/cookie-policy">{t("legalPages.cookies", "Cookie Policy")}</a>
      </p>
      <Choices />
    </section>
  )
}

/** On the Cookie Policy page: change the answer at any time */
export function AnalyticsChoice() {
  const { t } = useTranslation()
  const { consent } = useAnalytics()
  if (!analyticsAvailable) return null
  return (
    <div className="ac-choice" data-testid="analytics-choice">
      <p>
        <strong>{t("analyticsConsent.title", "Analytics cookies")}:</strong>{" "}
        {consent === "granted" ? t("analyticsConsent.isOn", "allowed") : t("analyticsConsent.isOff", "not allowed")}
      </p>
      <Choices consent={consent || "denied"} />
    </div>
  )
}
