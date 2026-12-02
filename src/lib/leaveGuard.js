// "You have unsaved changes": a page with unsaved edits (Shop profile) sets a guard; leaving the page
// (menu links, the back button) asks it first. One guard at a time: the page on screen.

let guard = null

/** guard(proceed): ask, then call proceed() to leave (or not, to stay). Returns the function that removes it. */
export function setLeaveGuard(fn) {
  guard = fn
  return () => { if (guard === fn) guard = null }
}

export const hasLeaveGuard = () => Boolean(guard)

/** leave now when nothing is unsaved, otherwise once the page's guard says so */
export function confirmLeave(proceed) {
  if (!guard) return proceed()
  guard(proceed)
}
