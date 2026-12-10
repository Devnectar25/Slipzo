import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useTranslation } from "react-i18next"
import { Bluetooth, BluetoothConnected, BluetoothSearching, Cable, Printer, Loader2, ChevronDown, X } from "lucide-react"
import { usePrinter } from "../../hooks/usePrinter"
import {
  setPrinterMode, connectPrinter, disconnectPrinter, bluetoothSupported, secureContext, printerHasDevice,
  usbSupported, connectedUsbPrinters, watchUsbPrinters, findUsbPrinter, isNativeApp
} from "../../lib/printerService"
import { explainPrinterError } from "../../lib/printerErrors"
import { usePageScrollLock } from "../../hooks/usePageScrollLock"
import "../../styles/Printer.css"

/**
 * The USB printer plugged in right now (Cable mode): its name, or "" when none is detected.
 * Updates when a USB device is plugged in or out. refresh() looks again.
 */
export function useUsbPrinter(active = true) {
  const [name, setName] = useState("")
  const [checked, setChecked] = useState(false)
  const refresh = async () => {
    const list = await connectedUsbPrinters()
    setName(list[0] || "")
    setChecked(true)
  }
  useEffect(() => {
    if (!active) return undefined
    refresh()
    return watchUsbPrinters(() => { refresh() })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])
  return { name, checked, refresh }
}

/**
 * Keeps an opened popover fully on screen (12px from each edge): it opens under its button, and when the button
 * sits near the middle or left of a phone header the popover would otherwise run off the edge.
 */
function useKeepOnScreen(open, disabled = false) {
  const popRef = useRef(null)
  useLayoutEffect(() => {
    const el = popRef.current
    if (!open || !el || disabled) {
      if (el) el.style.transform = ""
      return undefined
    }
    const place = () => {
      el.style.transform = ""
      const r = el.getBoundingClientRect()
      const vw = document.documentElement.clientWidth || window.innerWidth
      const margin = 12
      let dx = 0
      if (r.right > vw - margin) dx = vw - margin - r.right
      if (r.left + dx < margin) dx = margin - r.left
      if (dx) el.style.transform = `translateX(${Math.round(dx)}px)`
    }
    place()
    window.addEventListener("resize", place)
    return () => window.removeEventListener("resize", place)
  }, [open, disabled])
  return popRef
}

function useIsMobileViewport() {
  const [mobile, setMobile] = useState(() =>
    typeof window !== "undefined" && window.matchMedia?.("(max-width: 768px)")?.matches
  )
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined
    const mq = window.matchMedia("(max-width: 768px)")
    const onChange = () => setMobile(mq.matches)
    onChange()
    mq.addEventListener?.("change", onChange)
    return () => mq.removeEventListener?.("change", onChange)
  }, [])
  return mobile
}

/**
 * The printer panel opened from a header button. On desktop it drops down under the button; on mobile or in the
 * native app it opens centered over a dimmed page (tap outside or X to close).
 */
function PrinterPopover({ popRef, onClose, centered }) {
  const { t } = useTranslation()
  usePageScrollLock(centered) // the page behind the centred window stays still
  if (centered && typeof document !== "undefined") {
    return createPortal(
      <div className="prn-pop-overlay" onClick={onClose} data-testid="printer-pop-overlay">
        <div
          className="prn-pop prn-pop-center"
          ref={popRef}
          role="dialog"
          aria-modal="true"
          aria-label={t("printer.printer", "Printer")}
          onClick={(e) => e.stopPropagation()}
        >
          <button type="button" className="prn-pop-close" onClick={onClose} aria-label={t("common.close", "Close")}>
            <X size={16} />
          </button>
          <PrinterPanel />
        </div>
      </div>,
      document.body
    )
  }
  return (
    <div className="prn-pop" ref={popRef} aria-label={t("printer.printer", "Printer")}>
      <PrinterPanel />
    </div>
  )
}

/** Connects from a button press (the browser only shows the Bluetooth picker after a tap) and explains problems */
export async function connectWithHelp(opts = {}) {
  const { fallbackToCableOnBrowserChoice = false, ...connectOpts } = opts
  try {
    await connectPrinter(connectOpts)
    return "connected"
  } catch (err) {
    const action = await explainPrinterError(err)
    if (action === "show_all") return connectWithHelp({ showAllDevices: true, fallbackToCableOnBrowserChoice })
    if (action === "connect") return connectWithHelp({ fallbackToCableOnBrowserChoice })
    if (action === "browser" && fallbackToCableOnBrowserChoice) {
      setPrinterMode("cable")
      return "browser"
    }
    return false
  }
}

/** Green / grey / blue dot with the connection in words */
export function PrinterStatusText({ state }) {
  const { t } = useTranslation()
  if (state.mode !== "bluetooth") {
    return <span className="prn-status cable"><Cable size={14} /> {t("printer.cableShort", "Cable / USB printer")}</span>
  }
  const label = {
    connected: state.deviceName || t("printer.connected", "Connected"),
    printing: t("printer.printing", "Printing…"),
    connecting: t("printer.connecting", "Connecting…")
  }[state.status] || t("printer.disconnected", "Disconnected")
  return (
    <span className={`prn-status ${state.status}`} data-testid="printer-status-text">
      <i className="prn-dot" aria-hidden="true" /> {label}
    </span>
  )
}

/**
 * How this device prints: Bluetooth printer (connect / disconnect, cutter) or cable printer (browser print window).
 * compact: the small version on the bill screen.
 */
export function PrinterPanel({ compact = false }) {
  const { t } = useTranslation()
  const state = usePrinter()
  const bt = state.mode === "bluetooth"
  const busy = state.status === "connecting" || state.status === "printing"
  const connected = state.status === "connected" || state.status === "printing"
  const hasSecure = secureContext()
  const hasBt = bluetoothSupported()
  const usb = useUsbPrinter(!bt)
  const [findingUsb, setFindingUsb] = useState(false)
  // "Find printer": Chrome's USB list opens (printers only); the chosen one is shown from then on
  const findUsb = async () => {
    setFindingUsb(true)
    try { await findUsbPrinter() } finally {
      setFindingUsb(false)
      usb.refresh()
    }
  }

  const app = isNativeApp() // the Android app prints only on a Bluetooth printer: no Bluetooth / Cable switch

  return (
    <div className={`prn-panel ${compact ? "compact" : ""}`} data-testid="printer-panel">
      <div className="prn-row">
        <span className="prn-label"><Printer size={14} /> {app ? t("printer.bluetoothPrinter", "Bluetooth Printer") : t("printer.printer", "Printer")}</span>
        {!app && <div className="prn-seg" role="radiogroup" aria-label={t("printer.printer", "Printer")}>
          <button type="button" role="radio" aria-checked={bt} className={bt ? "active" : ""} onClick={() => setPrinterMode("bluetooth")} data-testid="printer-mode-bluetooth">
            <Bluetooth size={13} /> {t("printer.bluetooth", "Bluetooth")}
          </button>
          <button type="button" role="radio" aria-checked={!bt} className={!bt ? "active" : ""} onClick={() => setPrinterMode("cable")} data-testid="printer-mode-cable">
            <Cable size={13} /> {t("printer.cable", "Cable")}
          </button>
        </div>}
      </div>

      {/* Cable: the USB printer that is plugged in */}
      {!bt && (
        !usbSupported() ? (
          <p className="prn-note">{t("printer.usbNoCheckHere", "Bills print through the print window. This browser can't show which USB printer is connected (Chrome or Edge on a computer can).")}</p>
        ) : (
          <div className="prn-row">
            {usb.name ? (
              <span className="prn-status connected" data-testid="usb-printer-name">
                <i className="prn-dot" aria-hidden="true" /> {usb.name}
              </span>
            ) : (
              <span className="prn-status disconnected" data-testid="usb-printer-none">
                <i className="prn-dot" aria-hidden="true" /> {usb.checked ? t("printer.usbNone", "No USB printer detected") : t("printer.usbLooking", "Checking…")}
              </span>
            )}
            {!usb.name && (
              <button type="button" className="prn-btn" onClick={findUsb} disabled={findingUsb} data-testid="usb-find-printer">
                {findingUsb ? <Loader2 size={14} className="prn-spin" /> : <Cable size={14} />}
                {t("printer.findUsb", "Find printer")}
              </button>
            )}
          </div>
        )
      )}

      {bt && (
        <>
          {!hasSecure ? (
            <p className="prn-note warn">{t("printer.needsHttps", "Bluetooth printing needs https:// or http://localhost.")}</p>
          ) : !hasBt ? (
            <p className="prn-note warn">{t("printer.noBluetoothHere", "This browser cannot use Bluetooth printers. Open BillQT in Chrome or Edge, or switch to Cable to print through the print window.")}</p>
          ) : (
            <div className="prn-row">
              <PrinterStatusText state={state} />
              {connected ? (
                <button type="button" className="prn-btn ghost" onClick={() => disconnectPrinter()} disabled={busy} data-testid="printer-disconnect">
                  {t("printer.disconnect", "Disconnect")}
                </button>
              ) : (
                <button type="button" className="prn-btn" onClick={() => connectWithHelp()} disabled={busy} data-testid="printer-connect">
                  {state.status === "connecting" ? <Loader2 size={14} className="prn-spin" /> : <BluetoothSearching size={14} />}
                  {printerHasDevice() ? t("printer.reconnect", "Reconnect") : t("printer.connect", "Connect Printer")}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

/** Compact billing-page header control: live status indicator + direct Connect Printer button + popover */
export function PrinterHeaderControl() {
  const { t } = useTranslation()
  const state = usePrinter()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const isMobile = useIsMobileViewport()
  const centered = isNativeApp() || isMobile
  const popRef = useKeepOnScreen(open, centered)

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target) && !popRef.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("touchstart", onDown, { passive: true })
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("touchstart", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  const bt = state.mode === "bluetooth"
  const busy = state.status === "connecting" || state.status === "printing"
  const connected = state.status === "connected" || state.status === "printing"
  const usb = useUsbPrinter(!bt)

  return (
    <div className="prn-header-wrap" ref={ref} data-testid="printer-header-control">
      <div className="prn-header-bar">
        <button
          type="button"
          className={`prn-header-pill ${bt ? state.status : "cable"}`}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          title={t("printer.printerSettings", "Printer settings")}
          data-testid="printer-header-status"
        >
          {bt ? <i className="prn-dot" aria-hidden="true" /> : <Cable size={14} />}
          <span className="prn-header-label">
            {!bt
              ? (usb.name || t("printer.cableShort", "Cable printer"))
              : connected
                ? (state.deviceName || t("printer.connected", "Connected"))
                : state.status === "connecting"
                  ? t("printer.connecting", "Connecting…")
                  : t("printer.disconnected", "Disconnected")}
          </span>
          <ChevronDown size={14} />
        </button>
        {bt && !connected && (
          <button
            type="button"
            className="prn-btn"
            onClick={() => connectWithHelp()}
            disabled={busy}
            data-testid="bill-header-connect-printer"
          >
            {state.status === "connecting" ? <Loader2 size={14} className="prn-spin" /> : <BluetoothSearching size={14} />}
            <span>{printerHasDevice() ? t("printer.reconnect", "Reconnect") : t("printer.connect", "Connect Printer")}</span>
          </button>
        )}
      </div>
      {open && <PrinterPopover popRef={popRef} onClose={() => setOpen(false)} centered={centered} />}
    </div>
  )
}

/** Header chip: printer status at a glance; opens the printer panel */
export function PrinterChip() {
  const { t } = useTranslation()
  const state = usePrinter()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const isMobile = useIsMobileViewport()
  const centered = isNativeApp() || isMobile
  const popRef = useKeepOnScreen(open, centered)

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target) && !popRef.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("touchstart", onDown, { passive: true })
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("touchstart", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  const usb = useUsbPrinter(state.mode && state.mode !== "bluetooth")
  if (!state.mode) return null
  const bt = state.mode === "bluetooth"
  const connected = state.status === "connected" || state.status === "printing"
  const Icon = !bt ? Cable : connected ? BluetoothConnected : Bluetooth
  return (
    <div className="prn-chip-wrap" ref={ref}>
      <button
        type="button"
        className={`prn-chip ${bt ? (connected ? "on" : "off") : "cable"}`}
        onClick={() => setOpen((v) => !v)}
        title={bt ? (connected ? `${t("printer.connectedTo", "Connected to")} ${state.deviceName}` : t("printer.disconnected", "Disconnected")) : (usb.name ? `${t("printer.connectedTo", "Connected to")} ${usb.name}` : t("printer.cableShort", "Cable / USB printer"))}
        aria-label={t("printer.printer", "Printer")}
        aria-expanded={open}
        data-testid="printer-chip"
      >
        <Icon size={18} />
        {bt && <i className="prn-chip-dot" aria-hidden="true" />}
      </button>
      {open && <PrinterPopover popRef={popRef} onClose={() => setOpen(false)} centered={centered} />}
    </div>
  )
}

export default PrinterPanel
