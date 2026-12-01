import Swal from "sweetalert2"
import i18n from "../i18n/i18n"
import "../styles/PaymentSuccess.css"
import { activatePlan, syncUserQuota, call, isNativeApp, getCurrentUserKey, invalidateApiCache } from "./utils"

// Plan names are stored in English on the server; the screen shows them in the chosen language
const PLAN_LABEL_KEYS = { "Starter Pack": "planGate.starter.name", "Pro Growth": "planGate.pro.name", "Business Super": "planGate.business.name" }

const tr = (key, fallback, opts) => i18n.t(key, { defaultValue: fallback, ...opts })
const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))

const loadRazorpay = () =>
  new Promise((resolve) => {
    if (window.Razorpay) return resolve(true)
    const script = document.createElement("script")
    script.src = "https://checkout.razorpay.com/v1/checkout.js"
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })

// ---- a payment that went through at Razorpay but is not confirmed by our server yet is remembered, so the person never pays twice
const PENDING_KEY = "slipzo_pending_payment"
const savePending = (pending) => {
  try { localStorage.setItem(PENDING_KEY, JSON.stringify({ ...pending, savedAt: Date.now() })) } catch (_) { /* storage can be unavailable */ }
}
// Only this payment's own note: a newer payment may have been written down in the meantime
const clearPending = (paymentId) => {
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_KEY) || "null")
    if (!raw || raw.paymentId === paymentId) localStorage.removeItem(PENDING_KEY)
  } catch (_) { /* ignore */ }
}
export const getPendingPayment = (user) => {
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_KEY) || "null")
    if (raw && raw.paymentId && (!raw.userId || raw.userId === user?.id)) return raw
  } catch (_) { /* ignore */ }
  return null
}

// The credit count as the server has it now (old prints + every pack bought), saved for every screen
async function freshQuota(userKey, quota) {
  if (quota) return syncUserQuota(quota, userKey)
  try {
    const mine = await call("/subscriptions/my", { noCache: true })
    if (mine?.quota) return syncUserQuota(mine.quota, userKey)
  } catch (_) { /* keep what is shown */ }
  return null
}

// Asks our server to confirm the payment with Razorpay and add the prints. Nothing is added unless the server says yes.
async function confirmPurchase(pending, user) {
  const { paymentId, planName, amountInRupees, printCount, planId } = pending
  const userKey = getCurrentUserKey(user)
  invalidateApiCache('/subscriptions')
  try {
    const subRes = await call("/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        plan_id: planId || undefined,
        plan_name: planName,
        amount: amountInRupees,
        prints_count: printCount,
        payment_id: paymentId,
        ...(pending.orderId ? { order_id: pending.orderId, razorpay_signature: pending.signature || "" } : {}),
        payment_status: "completed",
        user_name: user?.name || "Slipzen Member",
        user_email: user?.email || ""
      })
    })
    invalidateApiCache('/subscriptions')
    let updated = null
    if (subRes && subRes.quota) {
      updated = syncUserQuota(subRes.quota, userKey)
    }
    if (!updated) {
      updated = await freshQuota(userKey, subRes?.quota)
    }
    if (!updated) {
      updated = activatePlan(planName, printCount, userKey)
    }
    clearPending(paymentId)
    return { ok: true, subRes, updated }
  } catch (err) {
    // "already used" can mean an earlier try did go through but its answer never reached us: look before giving up
    if (err?.status === 409) {
      try {
        const mine = await call("/subscriptions/my", { noCache: true })
        if ((mine?.subscriptions || []).some((s) => s.payment_id === paymentId)) {
          let updated = null
          if (mine.quota) updated = syncUserQuota(mine.quota, userKey)
          if (!updated) updated = await freshQuota(userKey, mine.quota)
          if (!updated) updated = activatePlan(planName, printCount, userKey)
          clearPending(paymentId)
          return { ok: true, alreadyDone: true, subRes: mine, updated }
        }
        // The server has this payment saved, but not for this account: asking again can never change that
        if (err.code === "PAYMENT_USED") clearPending(paymentId)
      } catch (_) { /* fall through to the error */ }
    }
    console.warn("⚠️ Could not confirm the purchase with the server:", err)
    return { ok: false, reason: err?.message || "" }
  }
}

const successPopup = ({ paymentId, planName, printCount, validity }) => {
  const planLabel = PLAN_LABEL_KEYS[planName] ? tr(PLAN_LABEL_KEYS[planName], planName) : planName
  const prints = Number(printCount || 0).toLocaleString("en-IN")
  return Swal.fire({
    html: `
      <div class="ps-hero">
        <div class="ps-confetti" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <div class="ps-check" aria-hidden="true">
          <svg width="38" height="38" viewBox="0 0 24 24" fill="none"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </div>
        <h2 class="ps-title">${escapeHtml(tr("pay.successTitleClean", "Payment successful!"))}</h2>
        <p class="ps-sub">${escapeHtml(validity ? tr("pay.successSubTime", "Your plan is active. Happy billing!") : tr("pay.successSub", "Your prints are ready. Happy billing!"))}</p>
      </div>
      <div class="ps-body">
        <div class="ps-summary">
          <div class="ps-stat">
            <span>${escapeHtml(tr("pay.planLabel", "Plan"))}</span>
            <b>${escapeHtml(planLabel)}</b>
          </div>
          <div class="ps-stat">
            <span>${escapeHtml(validity ? tr("pay.validity", "Validity") : tr("pay.printsAdded", "Prints added"))}</span>
            <b class="ps-big">${escapeHtml(validity || `+${prints}`)}</b>
          </div>
        </div>
        <div class="ps-payid">
          <span>${escapeHtml(tr("pay.paymentIdShort", "Payment ID"))}</span>
          <code id="ps-payid-value">${escapeHtml(paymentId)}</code>
          <button type="button" class="ps-copy" id="ps-copy-btn">${escapeHtml(tr("pay.copy", "Copy"))}</button>
        </div>
        <p class="ps-note">${escapeHtml(validity ? tr("pay.keepId", "Keep the payment ID for your records.") : tr("pay.neverExpire", "Prints never expire. Keep the payment ID for your records."))}</p>
      </div>
    `,
    showConfirmButton: true,
    confirmButtonText: tr("pay.great", "Great, Let's Print!"),
    buttonsStyling: false,
    customClass: {
      container: "ps-container",
      popup: "ps-popup",
      htmlContainer: "ps-html",
      confirmButton: "ps-cta"
    },
    didOpen: (popup) => {
      const btn = popup.querySelector("#ps-copy-btn")
      if (!btn) return
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(String(paymentId || ""))
          btn.textContent = tr("pay.copied", "Copied")
        } catch (_) {
          const range = document.createRange()
          range.selectNodeContents(popup.querySelector("#ps-payid-value"))
          const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range)
        }
      })
    }
  })
}

// Payments being confirmed in this tab right now, so one payment is never asked about twice at the same time
// (a page opened twice, React running an effect twice, opening Pricing while a purchase is being confirmed)
const confirmingNow = new Set()

async function oncePerPayment(paymentId, run) {
  if (confirmingNow.has(paymentId)) return false
  confirmingNow.add(paymentId)
  try {
    return await run()
  } finally {
    confirmingNow.delete(paymentId)
  }
}

const announceQuota = (updated, user) => {
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent("slipzo-quota-update", {
    detail: { quota: updated, plan: updated, userKey: getCurrentUserKey(user) }
  }))
}

/**
 * Confirms a payment with the server, with the same "Try again" available as long as it keeps failing.
 * Resolves true once the prints were added.
 */
const confirmWithRetry = (pending, user, callbacks) =>
  oncePerPayment(pending.paymentId, () => confirmLoop(pending, user, callbacks))

async function confirmLoop(pending, user, { onActivated, onDone } = {}) {
  for (;;) {
    Swal.fire({
      title: tr("pricing.activatingPlan", "Activating your plan..."),
      allowOutsideClick: false,
      showConfirmButton: false,
      didOpen: () => Swal.showLoading()
    })
    const result = await confirmPurchase(pending, user)
    if (result.ok) {
      announceQuota(result.updated, user)
      onActivated?.(result.updated, result.subRes)
      await successPopup(pending)
      announceQuota(result.updated, user)
      onDone?.()
      return true
    }

    // The money may already have been taken, so show what happened and keep the payment ID in view
    const choice = await Swal.fire({
      title: tr("pricing.confirmFailedTitle", "We could not confirm your payment yet"),
      html: `<div style="line-height:1.6;font-size:0.95rem;color:#0C1F41">
          <p>${tr("pricing.confirmFailedText", "If money was deducted, your prints will be added once the payment is confirmed. Please keep this payment ID and contact support if they do not appear.")}</p>
          ${result.reason ? `<p style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:0.5rem 0.75rem;color:#9a3412;font-size:0.88rem">${escapeHtml(result.reason)}</p>` : ""}
          <p><strong>${tr("pay.paymentId", "Payment ID:")}</strong> <code>${escapeHtml(pending.paymentId)}</code></p>
          <p style="font-size:0.85rem;color:#475569">${tr("pay.noSecondCharge", "You do not need to pay again. Press Try again to confirm this same payment.")}</p>
        </div>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: tr("pay.tryAgain", "Try again"),
      cancelButtonText: tr("pay.close", "Close"),
      confirmButtonColor: "#0284c7",
      reverseButtons: true
    })
    if (!choice.isConfirmed) return false
  }
}

// A payment that still cannot be confirmed is mentioned once per browser session, in a corner, not on every visit
const firstNotice = (paymentId) => {
  const key = `slipzo_pending_notice_${paymentId}`
  try {
    if (sessionStorage.getItem(key)) return false
    sessionStorage.setItem(key, "1")
  } catch (_) { /* storage can be unavailable */ }
  return true
}

/**
 * Picks up a payment that was made but never confirmed (for example the server was not ready), without charging again.
 * Runs when a page opens, so it works quietly in the background: nobody pressed anything, and nothing blocks the page.
 */
export async function resumePendingPurchase({ user, onActivated, onDone }) {
  const pending = getPendingPayment(user)
  if (!pending || !user || user.staff_of) return false

  const result = await oncePerPayment(pending.paymentId, () => confirmPurchase(pending, user))
  if (!result) return false

  if (result.ok) {
    announceQuota(result.updated, user)
    onActivated?.(result.updated, result.subRes)
    // Prints that were added just now are worth a message; ones that were already there are not
    if (!result.alreadyDone && !Swal.isVisible()) await successPopup(pending)
    onDone?.()
    return true
  }

  // Forgotten (it can never be confirmed for this account), another message is open, or already mentioned
  if (getPendingPayment(user)?.paymentId !== pending.paymentId || Swal.isVisible() || !firstNotice(pending.paymentId)) return false
  const choice = await Swal.fire({
    toast: true,
    position: "bottom-end",
    icon: "warning",
    title: tr("pricing.confirmFailedTitle", "We could not confirm your payment yet"),
    html: `${escapeHtml(tr("pay.paymentId", "Payment ID:"))} <code>${escapeHtml(pending.paymentId)}</code>`,
    showConfirmButton: true,
    confirmButtonText: tr("pay.tryAgain", "Try again"),
    confirmButtonColor: "#0284c7",
    showCloseButton: true,
    timer: 15000,
    timerProgressBar: true
  })
  if (!choice.isConfirmed) return false
  return confirmWithRetry(pending, user, { onActivated, onDone })
}

// What the native payment screen reports when it fails: a JSON string, an object or an Error, depending on the platform
const readNativeError = (err) => {
  for (const candidate of [err?.code, err?.message, typeof err === "string" ? err : null, err?.error]) {
    if (!candidate) continue
    if (typeof candidate === "object") return candidate
    try {
      const parsed = JSON.parse(candidate)
      if (parsed && typeof parsed === "object") return parsed
    } catch (_) { /* not JSON */ }
  }
  return { description: err?.message || String(err || "") }
}

/**
 * Pays on the Android app with Razorpay's own native payment screen. A WebView cannot reliably run the web checkout
 * (bank pages and UPI need windows and app switches it does not handle), so the app asks the server for an order and
 * hands it to Razorpay's SDK. Returns true if the payment screen was opened, false if the web checkout should be used.
 */
async function startNativePurchase({ planId, planName, amountInRupees, printCount, validity, user, onActivated, onDone }) {
  let Checkout
  try {
    ;({ Checkout } = await import("capacitor-razorpay"))
  } catch (err) {
    console.warn("Native Razorpay plugin could not be loaded, using the web checkout:", err)
    return null // not handled: fall back
  }

  // 1. the server decides the price and opens the order
  let order
  try {
    order = await call("/subscriptions/order", {
      method: "POST",
      body: JSON.stringify({
        plan_id: planId || undefined,
        plan_name: planName,
        prints_count: printCount,
        amount: amountInRupees
      })
    })
  } catch (err) {
    // The server answered with a web page (or "not found") instead of data: it does not have the in-app payment step yet
    const serverTooOld = err?.code === "HTML_RESPONSE" || err?.status === 404
    Swal.fire({
      title: tr("pay.cannotStart", "Could not start the payment"),
      text: serverTooOld
        ? tr("pay.serverOutdated", "The Slipzen server has not been updated for in-app payments yet. Please update the server and try again.")
        : (err?.message || tr("pay.initFailed", "Failed to initialize payment gateway.")),
      icon: "error",
      confirmButtonColor: "#ef4444"
    })
    return false
  }

  // 2. Razorpay's native payment screen
  let reply
  try {
    reply = await Checkout.open({
      key: order.key_id,
      amount: String(order.amount),
      currency: order.currency || "INR",
      order_id: order.order_id,
      name: "Slipzen Print Credits",
      description: validity ? planName : `${planName} (${printCount.toLocaleString()} prints)`,
      prefill: { name: user?.name || "", email: user?.email || "", contact: user?.phone || user?.shop_phone || "" },
      theme: { color: "#0284c7" }
    })
  } catch (err) {
    if (/not implemented|unimplemented/i.test(String(err?.message || err?.code || err))) {
      console.warn("Native Razorpay plugin is not available in this build, using the web checkout:", err)
      return null
    }
    const info = readNativeError(err)
    const text = String(info.description || info.reason || "")
    // closing the payment screen is not an error worth a popup
    if (!/cancel|dismiss|back/i.test(text + " " + String(info.reason || ""))) {
      Swal.fire({
        title: tr("pay.declined", "Payment Declined"),
        text: text || tr("pay.declinedText", "Transaction failed or was declined."),
        icon: "error",
        confirmButtonColor: "#ef4444"
      })
    }
    return true
  }

  // 3. the payment went through at Razorpay: have the server confirm it and add the prints
  let paid = reply?.response ?? reply
  if (typeof paid === "string") {
    try { paid = JSON.parse(paid) } catch (_) { paid = {} }
  }
  if (!paid?.razorpay_payment_id) {
    Swal.fire({
      title: tr("pay.declined", "Payment Declined"),
      text: tr("pay.declinedText", "Transaction failed or was declined."),
      icon: "error",
      confirmButtonColor: "#ef4444"
    })
    return true
  }
  const pending = {
    paymentId: paid.razorpay_payment_id,
    orderId: paid.razorpay_order_id || order.order_id,
    signature: paid.razorpay_signature || "",
    planId: planId || null,
    planName,
    amountInRupees,
    printCount,
    ...(validity ? { validity } : {}),
    userId: user?.id || null
  }
  savePending(pending)
  await confirmWithRetry(pending, user, { onActivated, onDone })
  return true
}

/**
 * Opens Razorpay for a print pack and, once the server has confirmed the payment, adds the prints.
 * Used by the Pricing page and by the plan step shown right after sign up.
 * validity: for a plan bought for a time ("1 Month"), shown after paying instead of a number of prints.
 *
 * onActivated(plan)  - the server confirmed the payment and the prints were added
 * onDone()           - the person closed the "Payment Successful" message
 * Resolves true if the payment window was opened, false if it could not be (owner-only, no network, ...).
 */
export async function startPrintPurchase({ planId, planName, amountInRupees, printCount, validity, user, onActivated, onDone }) {
  // The server refuses plan purchases from workers, so stop before any money is taken
  if (user?.staff_of) {
    Swal.fire({
      title: tr("pricing.ownerOnlyTitle", "Only the shop owner can buy prints"),
      text: tr("pricing.ownerOnlyText", "Please ask the owner of your shop to buy more prints."),
      icon: "info",
      confirmButtonColor: "#0284c7"
    })
    return false
  }

  // In the Android app Razorpay's native payment screen is used; the web checkout below is for browsers
  if (isNativeApp) {
    const handled = await startNativePurchase({ planId, planName, amountInRupees, printCount, validity, user, onActivated, onDone })
    if (handled !== null) return handled
  }

  let razorpayKey = import.meta.env.VITE_RAZORPAY_KEY_ID || ""
  let orderId = null
  let orderAmount = amountInRupees * 100
  let orderCurrency = "INR"

  if (!razorpayKey) {
    try {
      const order = await call("/subscriptions/order", {
        method: "POST",
        body: JSON.stringify({
          plan_id: planId || undefined,
          plan_name: planName,
          prints_count: printCount,
          amount: amountInRupees
        })
      })
      if (order?.key_id) {
        razorpayKey = order.key_id
        orderId = order.order_id || null
        if (order.amount) orderAmount = order.amount
        if (order.currency) orderCurrency = order.currency
      }
    } catch {
      // Backend /order unavailable or unconfigured (e.g. local dev); fall back below
    }
  }

  if (!razorpayKey) {
    razorpayKey = "rzp_test_SIPp9QznVVM48W"
  }

  if (!razorpayKey) {
    Swal.fire({
      title: tr("pay.configError", "Payment Unavailable"),
      text: tr("pay.missingKey", "Payment gateway key is not configured."),
      icon: "error",
      confirmButtonColor: "#ef4444"
    })
    return false
  }

  const isLoaded = await loadRazorpay()
  if (!isLoaded) {
    Swal.fire({
      title: tr("pay.connectionError", "Connection Error"),
      text: tr("pay.sdkFailed", "Razorpay SDK failed to load. Please check your internet connection."),
      icon: "warning",
      confirmButtonColor: "#0284c7"
    })
    return false
  }

  const options = {
    key: razorpayKey,
    amount: orderAmount, // Amount in paise
    currency: orderCurrency,
    ...(orderId ? { order_id: orderId } : {}),
    name: "Slipzen Print Credits",
    description: validity ? planName : `${planName} (${printCount.toLocaleString()} prints)`,
    image: "/logo.png",
    prefill: {
      name: user?.name || "",
      email: user?.email || "",
      contact: user?.phone || user?.shop_phone || ""
    },
    notes: {
      plan_id: planId || "",
      plan_name: planName,
      prints: printCount
    },
    theme: {
      color: "#0284c7"
    },
    handler: async function (response) {
      console.log("💳 Razorpay Payment Success:", response.razorpay_payment_id)
      const pending = {
        paymentId: response.razorpay_payment_id || `PAY_${Date.now()}`,
        ...(response.razorpay_order_id || orderId ? {
          orderId: response.razorpay_order_id || orderId,
          signature: response.razorpay_signature || ""
        } : {}),
        planId: planId || null,
        planName,
        amountInRupees,
        printCount,
        ...(validity ? { validity } : {}),
        userId: user?.id || null
      }
      // Written down before the server is asked, so a failed or interrupted confirmation can be finished later
      savePending(pending)
      await confirmWithRetry(pending, user, { onActivated, onDone })
    },
    modal: {
      ondismiss: function () {
        console.log("Razorpay modal closed")
      }
    }
  }

  try {
    const rzp = new window.Razorpay(options)
    rzp.on("payment.failed", function (response) {
      Swal.fire({
        title: tr("pay.declined", "Payment Declined"),
        text: response.error?.description || tr("pay.declinedText", "Transaction failed or was declined."),
        icon: "error",
        confirmButtonColor: "#ef4444"
      })
    })
    rzp.open()
    return true
  } catch (err) {
    console.error("Razorpay launch error:", err)
    Swal.fire({
      title: tr("pay.error", "Razorpay Error"),
      text: err.message || tr("pay.initFailed", "Failed to initialize payment gateway."),
      icon: "error",
      confirmButtonColor: "#ef4444"
    })
    return false
  }
}
