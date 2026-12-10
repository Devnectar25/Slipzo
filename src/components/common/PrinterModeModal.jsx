import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { AlertTriangle, Bluetooth, BluetoothConnected, Cable, CheckCircle2, Printer, RefreshCw, Sparkles } from "lucide-react"
import {
  needsPrinterModeQuestion,
  setPrinterMode,
  bluetoothSupported,
  secureContext,
  getPrinterState,
  connectPrinter,
  printerConnected,
  findUsbPrinter,
  isNativeApp,
  reconnectSavedPrinter
} from "../../lib/printerService"
import { usePrinter } from "../../hooks/usePrinter"
import "../../styles/Printer.css"

/**
 * At the start of every new session: "Bluetooth printer or cable printer?"
 * Step "choose": pick Bluetooth 58 mm thermal printer (thermal-printer.js) or Cable / USB printer.
 * Step "connecting": stays visible cleanly underneath the browser's Bluetooth pair popup with guided steps.
 * Step "connected": confirms the paired printer name (e.g. PSF588) before entering the workspace.
 * Step "issue": explains why pairing didn't finish (unsupported, HTTPS needed, cancelled) with direct actions.
 * In the Android app only the Bluetooth printer is offered (no Cable / USB), the printer list is the app's own,
 * and once a printer was chosen the app reconnects to it on start instead of asking.
 */
export function PrinterModeModal({ user, defer = false }) {
  const { t } = useTranslation()
  const printerState = usePrinter()
  const [open, setOpen] = useState(false)
  // "choose" | "connecting" | "connected" | "issue" | Cable / USB check: "usb-checking" | "usb-found" | "usb-missing"
  const [step, setStep] = useState("choose")
  const [usbResult, setUsbResult] = useState(null) // { status: "found" | "not_found" | "unsupported", name }
  const [issueCode, setIssueCode] = useState("")
  const [pairedName, setPairedName] = useState("")
  const dialogRef = useRef(null)
  const closeTimerRef = useRef(null)

  useEffect(() => {
    if (user?.id && isNativeApp() && !needsPrinterModeQuestion()) reconnectSavedPrinter()
    if (user?.id && !defer && needsPrinterModeQuestion()) {
      setStep("choose")
      setIssueCode("")
      setOpen(true)
    } else if (!user?.id || defer) {
      setOpen(false)
    }
  }, [user?.id, defer])

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const el = dialogRef.current
    if (!el) return undefined
    if (open) {
      if (!el.open && typeof el.showModal === "function") {
        el.showModal()
      }
    } else if (el.open && typeof el.close === "function") {
      el.close()
    }
    return () => {
      if (el.open && typeof el.close === "function") el.close()
    }
  }, [open])

  if (!open) return null
  const app = isNativeApp() // Android app: Bluetooth printer only
  const last = getPrinterState().mode
  const hasSecure = secureContext()
  const supported = bluetoothSupported() && hasSecure

  const startPairing = async ({ showAllDevices = false } = {}) => {
    setPrinterMode("bluetooth")
    if (printerConnected()) {
      setPairedName(printerState.deviceName || "Printer")
      setStep("connected")
      closeTimerRef.current = setTimeout(() => setOpen(false), 950)
      return
    }
    setStep("connecting")
    setIssueCode("")
    try {
      // Must run directly from the user's button tap so Chrome allows the device chooser
      const name = await connectPrinter({ showAllDevices })
      setPairedName(name || "Printer")
      setStep("connected")
      closeTimerRef.current = setTimeout(() => setOpen(false), 1100)
    } catch (err) {
      setIssueCode(err?.code || (!hasSecure ? "insecure" : !bluetoothSupported() ? "unsupported" : "cancelled"))
      setStep("issue")
    }
  }

  // Cable / USB: first look for a USB printer (straight from this tap, so Chrome's USB picker may open)
  const pickCable = async () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    setStep("usb-checking")
    const result = await findUsbPrinter()
    setUsbResult(result)
    setStep(result.status === "found" ? "usb-found" : "usb-missing")
  }

  // print through the print window with the cable / USB printer
  const useCable = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    setPrinterMode("cable")
    setOpen(false)
  }

  const finishLater = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    setPrinterMode("bluetooth")
    setOpen(false)
  }

  const skipSetup = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    setPrinterMode(last || "cable")
    setOpen(false)
  }

  const issueCopy = {
    insecure: {
      title: t("printer.errInsecureTitle", "HTTPS address required"),
      text: t("printer.errInsecureText", "Open BillQT on https:// or http://localhost in Chrome/Edge to pair a Bluetooth printer.")
    },
    unsupported: {
      title: t("printer.errUnsupportedTitle", "Use Chrome or Edge for Bluetooth"),
      text: t("printer.errUnsupportedText", "Safari, iPhone/iPad, and Firefox do not support Web Bluetooth. Switch to Chrome/Edge or use Cable / browser print.")
    },
    no_channel: {
      title: t("printer.errNoChannelTitle", "Selected device is not a printer"),
      text: t("printer.errCancelledText", "Turn your thermal printer on, keep it close, and pick your printer (e.g. PSF588). If hidden, tap Show all devices.")
    },
    bt_off: {
      title: t("printer.errBtOffTitle", "Bluetooth is off"),
      text: t("printer.errBtOffText", "Turn on Bluetooth on this phone, then try again.")
    },
    permission: {
      title: t("printer.errPermissionTitle", "Allow Bluetooth for BillQT"),
      text: t("printer.errPermissionText", "BillQT needs the \"Nearby devices\" permission to find your printer. Allow it when asked, or in Settings > Apps > BillQT > Permissions.")
    },
    location_off: {
      title: t("printer.errLocationOffTitle", "Turn on Location"),
      text: t("printer.errLocationOffText", "On this Android version, finding Bluetooth printers needs Location to be on. Turn it on and try again.")
    },
    cancelled: {
      title: t("printer.errCancelledTitle", "No printer paired yet"),
      text: t("printer.errCancelledText", "Turn the printer on and try again. If it wasn't listed, tap \"Show all devices\" or connect later from the Bill screen.")
    }
  }[issueCode] || {
    title: t("printer.errDisconnectedTitle", "Could not connect right now"),
    text: t("printer.errCancelledText", "Make sure the thermal printer is powered on and within range, then try again.")
  }

  return (
    <dialog
      ref={dialogRef}
      className="prn-dialog"
      aria-labelledby="prn-modal-title"
      data-testid="printer-mode-modal"
      onCancel={(e) => {
        e.preventDefault()
        skipSetup()
      }}
    >
      <div className="prn-modal">
        {step === "choose" && (
          <>
            <div className="prn-modal-hero">
              <div className="prn-modal-brand">
                <img src="/logo.png" alt="BillQT" className="prn-modal-logo" />
                <span className="prn-modal-pill">
                  <Sparkles size={11} /> {t("printer.sessionSetup", "Session Setup")}
                </span>
              </div>
              <div className="prn-modal-icon">
                <Printer size={24} />
              </div>
              <h1 id="prn-modal-title">
                {app ? t("printer.appAskTitle", "Connect your Bluetooth printer") : t("printer.askTitle", "Which printer are you using today?")}
              </h1>
              <p>
                {app
                  ? t("printer.appAskText", "Turn on the printer and this phone's Bluetooth. BillQT remembers the printer and connects to it next time.")
                  : t("printer.askText", "Bills will automatically route to your chosen printer. You can switch any time from the header.")}
              </p>
            </div>

            <div className="prn-modal-body">
              <button
                type="button"
                autoFocus={last !== "cable"}
                className={`prn-choice bt ${last === "bluetooth" ? "last" : ""}`}
                onClick={() => startPairing()}
                data-testid="printer-pick-bluetooth"
              >
                <span className="prn-choice-icon bt"><Bluetooth size={22} /></span>
                <span className="prn-choice-text">
                  <span className="prn-choice-head">
                    <strong>{t("printer.bluetoothPrinter", "Bluetooth Printer")}</strong>
                    <span className="prn-badge-size">58 mm</span>
                  </span>
                  <small>
                    {app
                      ? t("printer.appBluetoothSub", "Bills print straight away, with no print screen.")
                      : !hasSecure
                      ? t("printer.needsHttps", "Requires https:// or http://localhost in Chrome/Edge.")
                      : supported
                        ? t("printer.bluetoothPrinterSub", "Direct thermal print with zero print popup. Uses Web Bluetooth.")
                        : t("printer.bluetoothNotHere", "Requires Chrome or Edge on Android, Windows or Mac.")}
                  </small>
                </span>
                {!app && last === "bluetooth" && <span className="prn-choice-last">{t("printer.lastTime", "Last used")}</span>}
              </button>

              {!app && <button
                type="button"
                autoFocus={last === "cable"}
                className={`prn-choice cable ${last === "cable" ? "last" : ""}`}
                onClick={pickCable}
                data-testid="printer-pick-cable"
              >
                <span className="prn-choice-icon cable"><Cable size={22} /></span>
                <span className="prn-choice-text">
                  <span className="prn-choice-head">
                    <strong>{t("printer.cablePrinter", "Cable / USB Printer")}</strong>
                    <span className="prn-badge-size subtle">58 / 80 / A4</span>
                  </span>
                  <small>{t("printer.cablePrinterSub", "USB, LAN, or system printer using the standard print preview.")}</small>
                </span>
                {last === "cable" && <span className="prn-choice-last">{t("printer.lastTime", "Last used")}</span>}
              </button>}

              <button
                type="button"
                className="prn-skip-btn"
                onClick={skipSetup}
                data-testid="printer-skip-btn"
              >
                {t("common.skip", "Skip for now")}
              </button>
            </div>
          </>
        )}

        {step === "connecting" && (
          <div className="prn-modal-state">
            <div className="prn-radar" aria-hidden="true">
              <span className="prn-radar-ring" />
              <span className="prn-radar-ring delay" />
              <span className="prn-radar-core"><Bluetooth size={26} /></span>
            </div>
            <h1 id="prn-modal-title">{t("printer.pairingTitle", "Select Your Printer")}</h1>
            <p className="prn-state-sub">
              {app
                ? t("printer.appPairingGuide", "In the list that opens, tap your 2-inch printer (for example PSF588).")
                : t("printer.pairingGuide", "In Chrome's popup at the top, pick your 2-inch printer (for example PSF588) and tap Pair.")}
            </p>
            <div className="prn-steps-card">
              <div><span>1</span>{t("printer.stepPower", "Make sure your 58 mm printer is turned ON")}</div>
              <div><span>2</span>{app ? t("printer.appStepPick", "Tap its name in the list") : t("printer.stepPick", "Select its name in Chrome's device list")}</div>
              <div><span>3</span>{app ? t("printer.appStepDone", "Your bills now print directly") : t("printer.stepPair", "Tap Pair — your next bills will print directly")}</div>
            </div>
            <div className="prn-state-actions">
              <button type="button" className="prn-btn ghost full" onClick={finishLater}>
                {t("printer.connectLater", "Skip pairing for now (connect on Bill)")}
              </button>
            </div>
          </div>
        )}

        {step === "connected" && (
          <div className="prn-modal-state">
            <div className="prn-connected-badge">
              <CheckCircle2 size={32} />
            </div>
            <h1 id="prn-modal-title">{t("printer.readyTitle", "Printer Connected!")}</h1>
            <p className="prn-state-sub">
              <span className="prn-device-pill">
                <BluetoothConnected size={14} /> {pairedName || printerState.deviceName}
              </span>
            </p>
            <p className="prn-state-hint">
              {t("printer.readyHint", "2-inch (58 mm) direct Bluetooth thermal printing is ready for this session.")}
            </p>
            <div className="prn-state-actions">
              <button type="button" className="prn-btn full" onClick={() => setOpen(false)} data-testid="printer-done-btn">
                {t("printer.startBilling", "Continue to BillQT")}
              </button>
            </div>
          </div>
        )}

        {step === "usb-checking" && (
          <div className="prn-modal-state" data-testid="usb-check-checking">
            <div className="prn-radar" aria-hidden="true">
              <span className="prn-radar-ring" />
              <span className="prn-radar-ring delay" />
              <span className="prn-radar-core"><Cable size={26} /></span>
            </div>
            <h1 id="prn-modal-title">{t("printer.usbCheckingTitle", "Looking for your USB printer")}</h1>
            <p className="prn-state-sub">
              {t("printer.usbCheckingText", "If Chrome opens a list of USB devices, pick your printer and tap Connect.")}
            </p>
          </div>
        )}

        {step === "usb-found" && (
          <div className="prn-modal-state" data-testid="usb-check-found">
            <div className="prn-connected-badge">
              <CheckCircle2 size={32} />
            </div>
            <h1 id="prn-modal-title">{t("printer.usbFoundTitle", "USB printer found")}</h1>
            <p className="prn-state-sub">
              <span className="prn-device-pill"><Cable size={14} /> {usbResult?.name || "USB printer"}</span>
            </p>
            <p className="prn-state-hint">
              {t("printer.usbFoundHint", "Bills will print through the print window on this printer.")}
            </p>
            <div className="prn-state-actions">
              <button type="button" className="prn-btn full" onClick={useCable} data-testid="usb-continue">
                {t("printer.startBilling", "Continue to BillQT")}
              </button>
            </div>
          </div>
        )}

        {step === "usb-missing" && (
          <div className="prn-modal-state" data-testid="usb-check-missing">
            <div className="prn-issue-badge">
              <AlertTriangle size={26} />
            </div>
            <h1 id="prn-modal-title">
              {usbResult?.status === "unsupported"
                ? t("printer.usbCantCheckTitle", "This browser can't check for USB printers")
                : t("printer.usbNotFoundTitle", "No USB printer found")}
            </h1>
            <p className="prn-state-sub">
              {usbResult?.status === "unsupported"
                ? t("printer.usbCantCheckText", "Checking works in Chrome or Edge on a computer. A cable printer can still print through the print window.")
                : t("printer.usbNotFoundText", "Check that the printer is switched on and its USB cable is plugged in. On Windows, a printer with its driver installed may not show here even when it prints fine.")}
            </p>
            <div className="prn-state-actions">
              {usbResult?.status !== "unsupported" && (
                <button type="button" className="prn-btn full" onClick={pickCable} data-testid="usb-check-again">
                  <RefreshCw size={14} /> {t("printer.checkAgain", "Check again")}
                </button>
              )}
              <button type="button" className={`prn-btn ${usbResult?.status === "unsupported" ? "" : "ghost"} full`} onClick={useCable} data-testid="usb-use-anyway">
                <Cable size={14} /> {t("printer.useAnyway", "Use it anyway")}
              </button>
              {supported && (
                <button type="button" className="prn-btn subtle full" onClick={() => startPairing()} data-testid="usb-use-bluetooth">
                  <Bluetooth size={14} /> {t("printer.useBluetoothInstead", "Use Bluetooth printer instead")}
                </button>
              )}
            </div>
          </div>
        )}

        {step === "issue" && (
          <div className="prn-modal-state">
            <div className="prn-issue-badge">
              <Bluetooth size={26} />
            </div>
            <h1 id="prn-modal-title">{issueCopy.title}</h1>
            <p className="prn-state-sub">{issueCopy.text}</p>
            <div className="prn-state-actions">
              {supported && (
                <>
                  <button type="button" className="prn-btn full" onClick={() => startPairing({ showAllDevices: true })} data-testid="printer-show-all-btn">
                    <Bluetooth size={15} /> {t("printer.showAllDevices", "Show all Bluetooth devices")}
                  </button>
                  <button type="button" className="prn-btn ghost full" onClick={() => startPairing()} data-testid="printer-retry-pair-btn">
                    <RefreshCw size={14} /> {t("printer.tryAgain", "Try again")}
                  </button>
                </>
              )}
              {supported && (
                <button type="button" className="prn-btn ghost full" onClick={finishLater}>
                  {t("printer.connectLater", "Continue & connect later when printing")}
                </button>
              )}
              {!app && (
                <button type="button" className={`prn-btn ${supported ? "subtle" : ""} full`} onClick={pickCable} data-testid="printer-fallback-cable-btn">
                  <Cable size={14} /> {t("printer.useCableInstead", "Use Cable / Browser print instead")}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </dialog>
  )
}

export default PrinterModeModal
