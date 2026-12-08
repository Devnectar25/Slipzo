// New Bill: quick, quiet feedback when a product is added. A "+1" floats up from the ADD button and fades, and the
// product's box gives one soft blue ring. (The Bill Summary row and the item count animate on their own, in CSS.)
// Nothing moves when the person asked for less motion.

const reducedMotion = () => {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches } catch (_) { return false }
}

/** @param {Element} buttonEl the ADD / + button that was pressed */
export function addedFeedback(buttonEl) {
  if (!buttonEl || reducedMotion()) return
  const r = buttonEl.getBoundingClientRect()
  if (!r.width) return

  const tag = document.createElement("span")
  tag.className = "nb-plus-one"
  tag.textContent = "+1"
  tag.style.left = `${r.left + r.width / 2}px`
  tag.style.top = `${r.top}px`
  document.body.appendChild(tag)
  setTimeout(() => tag.remove(), 700)

  const box = buttonEl.closest(".nb-item-card")
  if (box) {
    box.classList.remove("nb-added-ring")
    void box.offsetWidth // restart when added again quickly
    box.classList.add("nb-added-ring")
    setTimeout(() => box.classList.remove("nb-added-ring"), 600)
  }
}
