import { useEffect, useState } from "react"
import { getPrinterState, subscribePrinter } from "../lib/printerService"

/**
 * The shared printer's state for a screen: { mode, status, deviceName, hasCutter, lastError }.
 * mode: "bluetooth" | "cable" | "" (not chosen yet); status: "disconnected" | "connecting" | "connected" | "printing".
 * Every screen sees the same printer and connection (lib/printerService.js).
 */
export function usePrinter() {
  const [state, setState] = useState(() => getPrinterState())
  useEffect(() => subscribePrinter(setState), [])
  return state
}

export default usePrinter
