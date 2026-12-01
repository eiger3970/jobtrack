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
// callers wait for the page to settle first; a new glide stops the one before
let run = 0
// 2026-11-30 owner: after Paste link, other glides (the open search's header) cut in - while locked, only a forced glide runs
let lockedUntil = 0
export function lockScroll(ms: number) { lockedUntil = Date.now() + ms }
export function slowScroll(el: Element | null | undefined, block: 'start' | 'center' | 'nearest' = 'start', force = false, ms = SLOW_MS) {
  if (!el) return
  if (!force && Date.now() < lockedUntil) return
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
  let from = box.scrollTop, t0 = 0, last = 0, d = 0
  const ease = (x: number) => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2
  // the clock only runs while frames are drawn: after a fill the phone is busy for up to a second, and a clock that kept running
  // made the glide skip ahead and rush the rest (2026-11-30 owner: "stutters, then scrolls quickly")
  const step = (now: number) => {
    if (me !== run) return
    if (!t0) { t0 = now; last = now; from = box.scrollTop; d = offset() }   // the distance is measured once: re-aiming every frame made it go up, then down fast on the iPhone (2026-11-30 owner)
    if (now - last > 50) t0 += now - last - 16
    last = now
    const x = Math.min(1, (now - t0) / ms)
    box.scrollTop = from + d * ease(x)
    if (x < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

// 2026-11-30 owner: "up, then down and fast" - after a fill, new boxes appear ABOVE the screen; Safari on the iPhone does not keep the view still
// (Chrome does: scroll anchoring), so everything jumped down. Until the glide starts, this keeps the given element where it is on screen.
let holdRun = 0
export function holdStill(el: Element | null | undefined, ms = 1500) {
  if (!el) return
  const box = scroller(el), top0 = el.getBoundingClientRect().top, t0 = performance.now(), me = ++holdRun
  const step = (now: number) => {
    if (me !== holdRun || run !== runAtHold || !el.isConnected) return
    const d = el.getBoundingClientRect().top - top0
    if (Math.abs(d) >= 1) box.scrollTop += d
    if (now - t0 < ms) requestAnimationFrame(step)
  }
  const runAtHold = run
  requestAnimationFrame(step)
  // 2026-11-30 owner: "still a jump after pasting" - a box drawn between two frames was painted once before the frame correction.
  // A ResizeObserver runs after layout and BEFORE paint, so a part above growing or shrinking is corrected in the same frame.
  if (typeof ResizeObserver === 'undefined') return
  const ro = new ResizeObserver(() => {
    if (me !== holdRun || run !== runAtHold || !el.isConnected || performance.now() - t0 > ms) { ro.disconnect(); return }
    const d = el.getBoundingClientRect().top - top0
    if (Math.abs(d) >= 1) box.scrollTop += d
  })
  for (let p = el.parentElement; p && p !== box.parentElement; p = p.parentElement) ro.observe(p)   // anything above the element changes the size of one of these
  setTimeout(() => ro.disconnect(), ms + 100)
}

// 2026-11-30 owner: "scrolls to just before History and bookmarks, then slows, then lands" - several scrolls fired while the opened part was
// still growing. One glide instead, started once the element has stopped moving (same place twice in a row), at most maxMs later.
let settleRun = 0
export function glideWhenSettled(get: () => Element | null | undefined, block: 'start' | 'center' | 'nearest' = 'start', force = false, maxMs = 3000) {
  const me = ++settleRun, t0 = Date.now()
  let last = NaN
  const tick = () => {
    if (me !== settleRun) return
    const el = get(), top = el ? Math.round(el.getBoundingClientRect().top) : NaN
    if (el && (top === last || Date.now() - t0 > maxMs)) { slowScroll(el, block, force); return }
    last = top
    if (Date.now() - t0 <= maxMs + 200) setTimeout(tick, 150)
  }
  setTimeout(tick, 150)
}
