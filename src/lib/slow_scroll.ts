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
// 2026-11-30 owner: "a scroll that stutters, then scrolls quickly" - the page changes height during the glide (parts above close after a fill),
// so the glide re-aims at the element every frame instead of a distance measured once; a new glide stops the one before
let run = 0
export function slowScroll(el: Element | null | undefined, block: 'start' | 'center' | 'nearest' = 'start') {
  if (!el) return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { el.scrollIntoView({ block }); return }
  const box = scroller(el)
  const page = box === document.scrollingElement || box === document.documentElement
  const gap = block === 'start' ? parseFloat(getComputedStyle(el).scrollMarginTop) || 0 : 0   // keep the small gap above (scroll-margin-top)
  const offset = () => {   // how far the box must scroll from where it is now
    const top = page ? 0 : box.getBoundingClientRect().top
    const view = page ? window.innerHeight : box.clientHeight
    const r = el.getBoundingClientRect()
    if (block === 'center') return r.top - top - (view - r.height) / 2
    if (block === 'nearest') return r.top >= top && r.bottom <= top + view ? 0 : r.top < top ? r.top - top : r.bottom - (top + view)
    return r.top - top - gap
  }
  if (block === 'nearest' && !offset()) return
  const me = ++run
  let from = box.scrollTop, t0 = 0, last = 0
  const ease = (x: number) => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2
  // the clock only runs while frames are drawn: after a fill the phone is busy for up to a second, and a clock that kept running
  // made the glide skip ahead and rush the rest (2026-11-30 owner: "stutters, then scrolls quickly")
  const step = (now: number) => {
    if (me !== run) return
    if (!t0) { t0 = now; last = now; from = box.scrollTop }
    if (now - last > 50) t0 += now - last - 16
    last = now
    const x = Math.min(1, (now - t0) / SLOW_MS)
    const target = box.scrollTop + offset()   // where the element is now, layout shifts included
    box.scrollTop = from + (target - from) * ease(x)
    if (x < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
