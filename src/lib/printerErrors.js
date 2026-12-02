// Explains a Bluetooth printer problem (PrinterError from printerService.js) and asks what to do next.
// Resolves "retry" | "connect" | "show_all" | "browser" | null (closed).
// The buttons that open the Bluetooth picker work because a button press counts as the person's own tap.
// The Android app prints only on the Bluetooth printer, so it never offers "Print via browser".
import Swal from "sweetalert2"
import i18n from "../i18n/i18n"
import { isNativeApp } from "./printerService"

const t = (key, fallback, values) => i18n.t(key, fallback, values)

export async function explainPrinterError(err) {
  const code = err?.code || "disconnected"
  const base = { confirmButtonColor: "#0284c7", denyButtonColor: "#64748b", cancelButtonText: t("common.close", "Close"), reverseButtons: true }
  const app = isNativeApp()
  let res
  switch (code) {
    case "bt_off":
    case "permission":
    case "location_off": {
      const copy = {
        bt_off: [t("printer.errBtOffTitle", "Bluetooth is off"), t("printer.errBtOffText", "Turn on Bluetooth on this phone, then try again.")],
        permission: [t("printer.errPermissionTitle", "Allow Bluetooth for Slipzen"), t("printer.errPermissionText", "Slipzen needs the \"Nearby devices\" permission to find your printer. Allow it when asked, or in Settings > Apps > Slipzen > Permissions.")],
        location_off: [t("printer.errLocationOffTitle", "Turn on Location"), t("printer.errLocationOffText", "On this Android version, finding Bluetooth printers needs Location to be on. Turn it on and try again.")]
      }[code]
      res = await Swal.fire({
        ...base,
        icon: "info",
        title: copy[0],
        text: copy[1],
        showCancelButton: true,
        confirmButtonText: t("printer.tryAgain", "Try again")
      })
      return res.isConfirmed ? "connect" : null
    }
    case "unsupported":
      res = await Swal.fire({
        ...base,
        icon: "info",
        title: t("printer.errUnsupportedTitle", "Bluetooth printing is not available in this browser"),
        text: t("printer.errUnsupportedText", "Use Google Chrome or Microsoft Edge on Android, Windows or Mac. Safari, iPhone / iPad and Firefox cannot connect to Bluetooth printers."),
        showCancelButton: true,
        confirmButtonText: t("printer.printViaBrowser", "Print via browser")
      })
      return res.isConfirmed ? "browser" : null
    case "insecure":
      res = await Swal.fire({
        ...base,
        icon: "info",
        title: t("printer.errInsecureTitle", "Bluetooth needs the secure address"),
        text: t("printer.errInsecureText", "Open Slipzen at its https:// address to print on a Bluetooth printer."),
        showCancelButton: true,
        confirmButtonText: t("printer.printViaBrowser", "Print via browser")
      })
      return res.isConfirmed ? "browser" : null
    case "cancelled":
    case "no_channel":
      res = await Swal.fire({
        ...base,
        icon: "question",
        title: code === "cancelled"
          ? t("printer.errCancelledTitle", "No printer chosen")
          : t("printer.errNoChannelTitle", "That device is not a printer"),
        text: t("printer.errCancelledText", "Turn the printer on and keep it close to this device, then try again. If your printer is not in the list, choose \"Show all devices\" and pick it by its name."),
        showCancelButton: true,
        showDenyButton: true,
        confirmButtonText: t("printer.showAllDevices", "Show all devices"),
        denyButtonText: t("printer.tryAgain", "Try again")
      })
      return res.isConfirmed ? "show_all" : res.isDenied ? "connect" : null
    case "write_failed":
      res = await Swal.fire({
        ...base,
        icon: "warning",
        title: t("printer.errWriteTitle", "Printing stopped part-way"),
        text: t("printer.errWriteText", "The printer lost the connection while printing. Check that it is on and has paper, then print again."),
        showCancelButton: true,
        showDenyButton: !app,
        confirmButtonText: t("printer.retry", "Retry"),
        denyButtonText: t("printer.printViaBrowser", "Print via browser")
      })
      return res.isConfirmed ? "retry" : res.isDenied ? "browser" : null
    default: // no_device, disconnected
      res = await Swal.fire({
        ...base,
        icon: "warning",
        title: t("printer.errDisconnectedTitle", "Printer not connected"),
        text: t("printer.errDisconnectedText", "Turn the Bluetooth printer on, keep it close, and connect it again."),
        showCancelButton: true,
        showDenyButton: !app,
        confirmButtonText: t("printer.connect", "Connect printer"),
        denyButtonText: t("printer.printViaBrowser", "Print via browser")
      })
      return res.isConfirmed ? "connect" : res.isDenied ? "browser" : null
  }
}
