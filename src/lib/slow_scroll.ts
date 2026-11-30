// 2026-11-30 owner: "make the scrolling slower for humans to watch, it's jumpscare too fast" - the browser's smooth scroll
// can't be slowed, so this one moves the nearest scrolling box (the Job-Room panel or the page) over SLOW_MS, easing in and out
export const SLOW_MS = 1100
const scroller = (el: Element): Element => {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p
  }
  return document.scrollingElement || document.documentElement
}
export function slowScroll(el: Element | null | undefined, block: 'start' | 'center' | 'nearest' = 'start') {
  if (!el) return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { el.scrollIntoView({ block }); return }
  const box = scroller(el)
  const page = box === document.scrollingElement || box === document.documentElement
  const top = page ? 0 : box.getBoundingClientRect().top
  const view = page ? window.innerHeight : box.clientHeight
  const r = el.getBoundingClientRect()
  let d = r.top - top - (block === 'start' ? parseFloat(getComputedStyle(el).scrollMarginTop) || 0 : 0)   // keep the small gap above (scroll-margin-top)
  if (block === 'center') d -= (view - r.height) / 2
  if (block === 'nearest') { if (r.top >= top && r.bottom <= top + view) return; d = r.top < top ? d : r.bottom - (top + view) }
  const from = box.scrollTop, t0 = performance.now()
  const ease = (x: number) => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2
  const step = (now: number) => { const x = Math.min(1, (now - t0) / SLOW_MS); box.scrollTop = from + d * ease(x); if (x < 1) requestAnimationFrame(step) }
  requestAnimationFrame(step)
}
