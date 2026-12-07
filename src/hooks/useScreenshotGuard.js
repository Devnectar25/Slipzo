import { useCallback, useEffect, useRef, useState } from "react"
import { registerPlugin } from "@capacitor/core"
import { isNativeApp } from "../lib/utils"

let screenSecurityPlugin = null
function getScreenSecurity() {
  if (typeof window === "undefined" || !isNativeApp) return null
  if (screenSecurityPlugin) return screenSecurityPlugin
  const cap = window.Capacitor
  if (cap?.isPluginAvailable && !cap.isPluginAvailable("ScreenSecurity")) return null
  screenSecurityPlugin = cap?.Plugins?.ScreenSecurity || registerPlugin("ScreenSecurity")
  return screenSecurityPlugin
}

/**
 * Protects sensitive bill/receipt preview screens against capture:
 * - Android native app: toggles WindowManager FLAG_SECURE (OS-level block on screenshots, recording, recents).
 * - Web browsers: intercepts screenshot/copy/print/save keystrokes, clears clipboard on PrintScreen,
 *   blurs content on focus loss (e.g. external snipping tools), and blocks context menu / selection / image drag.
 */
export function useScreenshotGuard(active, { allowBlur = true, onAttempt } = {}) {
  const [shielded, setShielded] = useState(false) // false | "blur" | "capture"
  const allowBlurRef = useRef(allowBlur)
  const onAttemptRef = useRef(onAttempt)
  const captureTimerRef = useRef(null)
  const shieldedRef = useRef(false)
  const lastNotifyRef = useRef(0)

  useEffect(() => {
    allowBlurRef.current = allowBlur
    if (!allowBlur && shieldedRef.current === "blur") {
      shieldedRef.current = false
      setShielded(false)
    }
  }, [allowBlur])

  useEffect(() => {
    onAttemptRef.current = onAttempt
  }, [onAttempt])

  const notifyAttempt = useCallback(() => {
    const now = Date.now()
    if (now - lastNotifyRef.current < 1500) return
    lastNotifyRef.current = now
    if (typeof onAttemptRef.current === "function") {
      try {
        onAttemptRef.current()
      } catch {
        // Ignore callback failure
      }
    }
  }, [])

  const triggerCaptureShield = useCallback((durationMs = 2400) => {
    if (captureTimerRef.current) clearTimeout(captureTimerRef.current)
    shieldedRef.current = "capture"
    setShielded("capture")
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText("").catch(() => {})
    }
    notifyAttempt()
    captureTimerRef.current = setTimeout(() => {
      captureTimerRef.current = null
      const blurred = typeof document !== "undefined" && (!document.hasFocus() || document.hidden) && allowBlurRef.current
      const next = blurred ? "blur" : false
      shieldedRef.current = next
      setShielded(next)
    }, durationMs)
  }, [notifyAttempt])

  const dismissShield = useCallback(() => {
    if (captureTimerRef.current) {
      clearTimeout(captureTimerRef.current)
      captureTimerRef.current = null
    }
    shieldedRef.current = false
    setShielded(false)
  }, [])

  // Android native FLAG_SECURE enforcement
  useEffect(() => {
    const plugin = getScreenSecurity()
    if (!plugin?.setProtected) return undefined
    plugin.setProtected({ enabled: Boolean(active) }).catch(() => {})
    return () => {
      plugin.setProtected({ enabled: false }).catch(() => {})
    }
  }, [active])

  // Web capture deterrents
  useEffect(() => {
    if (!active || typeof window === "undefined" || typeof document === "undefined") {
      shieldedRef.current = false
      setShielded(false)
      return undefined
    }

    const onKeyEvent = (e) => {
      const key = String(e.key || "")
      const lower = key.toLowerCase()
      const mod = e.ctrlKey || e.metaKey

      const isPrintScreen = key === "PrintScreen" || e.code === "PrintScreen"
      const isCaptureCombo = mod && e.shiftKey && (lower === "s" || key === "3" || key === "4" || key === "5" || key === "6")
      const isBlockedAction = mod && !e.altKey && (lower === "s" || lower === "p" || lower === "c" || lower === "u")

      if (isPrintScreen || isCaptureCombo) {
        e.preventDefault()
        e.stopPropagation()
        triggerCaptureShield()
        return
      }
      if (isBlockedAction) {
        e.preventDefault()
        e.stopPropagation()
        notifyAttempt()
      }
    }

    const onBlur = () => {
      if (!allowBlurRef.current || shieldedRef.current === "capture") return
      shieldedRef.current = "blur"
      setShielded("blur")
    }

    const onFocus = () => {
      if (shieldedRef.current === "blur") {
        shieldedRef.current = false
        setShielded(false)
      }
    }

    const onVisibility = () => {
      if (document.hidden) onBlur()
      else if (document.hasFocus()) onFocus()
    }

    window.addEventListener("keydown", onKeyEvent, true)
    window.addEventListener("keyup", onKeyEvent, true)
    window.addEventListener("blur", onBlur)
    window.addEventListener("focus", onFocus)
    document.addEventListener("visibilitychange", onVisibility)

    return () => {
      if (captureTimerRef.current) {
        clearTimeout(captureTimerRef.current)
        captureTimerRef.current = null
      }
      window.removeEventListener("keydown", onKeyEvent, true)
      window.removeEventListener("keyup", onKeyEvent, true)
      window.removeEventListener("blur", onBlur)
      window.removeEventListener("focus", onFocus)
      document.removeEventListener("visibilitychange", onVisibility)
      shieldedRef.current = false
      setShielded(false)
    }
  }, [active, notifyAttempt, triggerCaptureShield])

  const guardProps = active
    ? {
        onContextMenu: (e) => {
          e.preventDefault()
          notifyAttempt()
        },
        onCopy: (e) => {
          e.preventDefault()
          notifyAttempt()
        },
        onCut: (e) => e.preventDefault(),
        onDragStart: (e) => e.preventDefault()
      }
    : {}

  return { shielded, dismissShield, guardProps }
}

export default useScreenshotGuard
