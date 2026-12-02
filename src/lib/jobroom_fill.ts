// 2026-10-14 owner: "auto fill or bitwarden style ... aim for most user UX". A
// bookmarklet the person clicks on Job-Room's ENTER form (job-room.ch/work-efforts):
// it reads the entry JobTrack copied to the clipboard and fills every field. It
// never presses Save - the person checks and saves (it's their declaration).
// Field ids from the owner's saved copy of the form (14.10.2026), matched by the
// stable part of the id; a field it can't find is outlined amber, the rest still fills.
import { type Application, jobRoomEntry } from './orp'

export interface FillPayload {
  jobtrack: 1
  date: string; method: string
  business: string; street: string; no: string; po: string; country: string; postal: string; city: string
  person: string; email: string; phone: string
  job: string; link: string
  rav: boolean; full: boolean; result: 'PENDING' | 'EMPLOYED' | 'REJECTED'; interview: boolean
}

export function fillPayload(a: Application): FillPayload {
  const e = jobRoomEntry(a)
  return {
    jobtrack: 1, date: e.date, method: e.method,
    business: e.business, street: e.street, no: e.streetNo, po: e.poBox, country: 'CH', postal: e.postal, city: e.city,
    person: e.contactPerson, email: e.email, phone: e.phone,
    job: e.jobTitle, link: e.link,
    rav: e.assigned, full: e.fullTime,
    result: e.result === 'Absage' ? 'REJECTED' : e.result === 'Anstellung' ? 'EMPLOYED' : 'PENDING',
    interview: e.result === 'Vorstellungsgespräch',
  }
}

// Runs inside job-room.ch. Kept as plain browser JS (no imports) - it becomes the bookmarklet.
export function fillJobRoom(d: FillPayload): Promise<string[]> {
  const missed: string[] = []
  const q = (part: string) => document.querySelector<HTMLInputElement>(`[id*="${part}"]`)
  const mark = (el: Element | null, name: string) => { missed.push(name); if (el) { (el as HTMLElement).style.outline = '3px solid #ffb000'; (el as HTMLElement).setAttribute('data-jt-miss', '1') } }
  const type = (part: string, v: string, name: string) => {
    if (!v) return
    const el = q(part)
    if (!el) { mark(null, name); return }
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    el.dispatchEvent(new Event('blur', { bubbles: true }))
  }
  const tick = (part: string, on: boolean, name: string) => {
    const el = q(part)
    if (!el) { mark(null, name); return }
    if (el.checked !== on) el.click()
  }
  const channel: Record<string, string> = { electronic: 'apply-channel.electronic', letter: 'apply-channel.mail', visit: 'apply-channel.personal', phone: 'apply-channel.phone' }

  type('date-input', d.date, 'Date')
  tick(channel[d.method] ?? channel.electronic, true, 'Wie beworben')
  type('company.name', d.business, 'Business')
  type('company.street', d.street, 'Street')
  type('house-number', d.no, 'No.')
  type('postbox-number', d.po, 'PO box')
  const country = q('company.country') as unknown as HTMLSelectElement | null
  if (country) {
    const opt = [...country.options].find(o => o.value.endsWith(d.country))
    if (opt) { country.value = opt.value; country.dispatchEvent(new Event('change', { bubbles: true })) }
  }
  type('contact-person', d.person, 'Kontaktperson')
  type('contact.email', d.email, 'Email')
  type('global.phone', d.phone, 'Phone')
  type('job-title', d.job, 'Job title')
  type('online-form-url', d.link, 'Link')
  const radio = (suffix: string, name: string) => {
    const el = document.querySelector<HTMLInputElement>(`input[type="radio"][id$="-${suffix}"]`)
    if (!el) { mark(null, name); return }
    if (!el.checked) el.click()
  }
  radio(d.rav ? 'true' : 'false', 'Zuweisung des RAV')
  radio(d.full ? 'FULLTIME' : 'PARTTIME', 'Arbeitspensum')
  radio(d.result, 'Ergebnis')
  if (d.interview) {
    // the interview tick box has no telling id - find it by its label
    const lab = [...document.querySelectorAll('label')].find(l => /Vorstellungsgespr/.test(l.textContent || ''))
    const box = lab && document.getElementById(lab.htmlFor) as HTMLInputElement | null
    if (box) { if (!box.checked) box.click() } else mark(null, 'Vorstellungsgespräch')
  }

  // 2026-11-03: Job-Room's "email or link" check ran when only one field was set and stayed red.
  // Once every field has its value, re-fire input + blur on both so the cross-field check re-runs.
  const recheck = () => ['contact.email', 'online-form-url'].forEach(part => {
    const el = q(part)
    if (el && el.value) { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })) }
  })
  recheck()
  setTimeout(recheck, 400)

  // Postal code / City is a lookup: type the postal code WITHOUT leaving the field (leaving
  // closed the suggestion list - owner's test 2026-10-14: "1820" left red), wait for the
  // list, click the matching city. No list in time -> cursor left in the field to pick by hand.
  // 2026-12-02 owner (job 23): Absage needs an Absagegrund before Save. JobTrack has no reason stored, so the
  // person picks it: mark the field amber, it goes in the 'Fix' list, and the app scrolls to it.
  const absage = () => {
    if (d.result !== 'REJECTED') return
    const lab = [...document.querySelectorAll<HTMLElement>('label, legend, span, div')]
      .find(l => l.children.length === 0 && /^\s*(Absagegrund|Motif (du|de) refus|Reason for rejection|Motivo de?l? rifiuto)\s*\*?\s*$/i.test(l.textContent || ''))
    if (!lab) return
    const box = (lab as HTMLLabelElement).htmlFor ? document.getElementById((lab as HTMLLabelElement).htmlFor) : null
    const ctl = box || lab.parentElement?.querySelector('select, ng-select, input, textarea') || lab.parentElement
    const v = ctl instanceof HTMLSelectElement || ctl instanceof HTMLInputElement ? ctl.value : (ctl?.textContent || '').replace(lab.textContent || '', '').trim()
    // 2026-12-02 owner (job 23, a text field): "enter a generic response so user doesn't have to type anything, just tap Save"
    if ((ctl instanceof HTMLInputElement || ctl instanceof HTMLTextAreaElement) && !ctl.value) {
      const l = (document.documentElement.lang || 'de').slice(0, 2)
      const why = l === 'fr' ? 'Refus reçu, aucun motif indiqué' : l === 'it' ? 'Rifiuto ricevuto, nessun motivo indicato' : l === 'en' ? 'Rejection received, no reason given' : 'Absage erhalten, kein Grund angegeben'
      const proto = ctl instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(ctl, why)
      ;['input', 'change', 'blur'].forEach(e => ctl.dispatchEvent(new Event(e, { bubbles: true })))
      return
    }
    if (!v || /bitte|choose|select|wählen|choisir/i.test(v)) mark(ctl?.closest('.form-group, div') || ctl || lab, 'Absagegrund')
  }
  return new Promise<string[]>(res => {
    const resolve = (m: string[]) => setTimeout(() => { absage(); res(m) }, 300)
    const city = q('postal-code')
    if (!city || !(d.postal || d.city)) { resolve(missed); return }
    city.focus()
    const v = d.postal || d.city
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(city, v)
    city.dispatchEvent(new Event('input', { bubbles: true }))
    city.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: v.slice(-1) }))
    let tries = 0
    const pick = () => {
      const opts = [...document.querySelectorAll<HTMLElement>('[role="option"], ngb-typeahead-window .dropdown-item, .dropdown-menu .dropdown-item')]
        .filter(o => o.offsetParent !== null)
      const want = (d.city || '').toLowerCase()
      const hit = opts.find(o => (o.textContent || '').toLowerCase().includes(want) && (!d.postal || (o.textContent || '').includes(d.postal))) ?? opts[0]
      if (hit) { hit.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); hit.click(); resolve(missed) }
      else if (++tries < 80) setTimeout(pick, 100)   // 2026-12-02 owner: speed up - look every 0.1 s (still 8 s in all)
      else { mark(city, 'Postal code / City - pick the city from the list'); city.focus(); resolve(missed) }
    }
    setTimeout(pick, 100)
  })
}

// The bookmark (2026-10-14, owner's test: the clipboard came back empty and Firefox's
// Paste prompts confused): it opens a small JobTrack window, which hands over the card
// that is open in JobTrack and closes itself. Clipboard / paste box only as a fallback.
export const FILL_KEY = 'kworld_jobtrack_fill_next'
// 2026-12-02 owner: "maximum auto for users" - the bookmark is now a tiny loader: each click fetches the latest fill
// (jr_fill.js, built from bookmarkletCode by vite.config.ts) from kworld.space, so a fill fix never needs a new bookmark.
// Job-Room sends no Content-Security-Policy (checked 2026-12-02), so the script tag loads.
export function bookmarklet(origin: string): string {
  const body = `(function(){var s=document.createElement('script');s.src='${origin}/jr_fill.js?v='+Date.now();s.onerror=function(){alert('JobTrack: the fill could not load. Check the internet connection, then click Job-Room fill again.')};document.body.appendChild(s)})()`
  return 'javascript:void(' + encodeURIComponent(body) + ')'
}

export function bookmarkletCode(origin: string): string {
  // 2026-12-02 owner: users tap the bookmark while still in JobTrack - it checks where it is first.
  // 2026-12-02 owner: ~20 s pause after the bookmark on the phone - the hand-over window never answers there, so phones skip it (paste box after 0.5 s; owner: reduce the wait)
  // 2026-12-02 owner: 2 Job-Room tabs - browsers wipe a tab's name on the cross-site AGOV login, so the bookmark names its Job-Room tab again each run
  // 2026-12-02 owner: 5 Job-Room tabs piled up (Firefox iPhone ignores tab names) - after a Save that worked (the form is gone) the Job-Room tab closes itself,
  // back to JobTrack; a Save that failed (form still there) keeps the tab open. 'Filling...' shows at once while Job-Room looks up the city.
  // Owner test: Firefox (iPhone) holds an alert behind its loading state and the page freezes - messages are drawn on the page instead (say)
  const body = `(async()=>{const say=(h,c=1)=>{let n=document.getElementById('jt-say');if(!n){n=document.createElement('div');n.id='jt-say';document.body.appendChild(n)}n.style.cssText='position:fixed;left:12px;right:12px;top:calc(16px + env(safe-area-inset-top));z-index:2147483647;background:#03020a;color:#fff;font:600 17px/1.4 -apple-system,sans-serif;padding:16px;border:2px solid #ffb000;border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.6)';n.style.pointerEvents=c?'auto':'none';n.innerHTML=h+(c?'<div style="margin-top:10px;color:#a0a0b0;font-size:14px">Tap to close</div>':'');n.onclick=()=>n.remove()};const JR='https://www.job-room.ch/dashboard/job-seeker';
if(!/(^|\\.)job-room\\.ch$/.test(location.hostname)){const w0=open(JR,'jobroom');if(!w0)location.href=JR;else say('Not Job-Room. Opened Job-Room.');return}
window.name='jobroom';if(!document.querySelector('[id*="company.name"]')){say('First tap <b>the month</b> (JobTrack 1.3 says which), then <b>+ Enter</b>, then Job-Room fill.');return}
const fill=${fillJobRoom.toString()};
const done=async d=>{say('Filling...',0);const m=await fill(d);say((m.length?'Filled. Fix '+m.join(', ')+' -> Save.':'Filled. Check -> Save.')+'<br><br><b>THEN JobTrack: tap <u>Entered in Job-Room</u></b>',0);const sv=[...document.querySelectorAll('button')].filter(b=>/^\\s*(Save|Speichern|Enregistrer|Salva)\\s*$/i.test(b.textContent||'')).pop();if(sv){sv.scrollIntoView({behavior:'smooth',block:'center'});sv.addEventListener('click',()=>{let k=0;const c=setInterval(()=>{if(!document.querySelector('[id*="company.name"]')){clearInterval(c);close()}else if(++k>40)clearInterval(c)},250)})}else scrollTo({top:document.documentElement.scrollHeight,behavior:'smooth'})};
let got=false;const on=e=>{if(e.origin!=='${origin}'||!e.data||!e.data.jobtrack||got)return;got=true;removeEventListener('message',on);done(e.data)};
addEventListener('message',on);
const ph=/iPhone|iPad|Android/.test(navigator.userAgent);const w=ph?null:open('${origin}/jobtrack_fill.html','jobtrackfill','width=360,height=200');
setTimeout(async()=>{if(got)return;if(w&&!w.closed)return;removeEventListener('message',on);try{w&&w.close()}catch(e){}
let t='';try{t=await navigator.clipboard.readText()}catch(e){}
if(!t||t.indexOf('"jobtrack"')<0)t=prompt('JobTrack: paste here ↓')||'';
if(t.indexOf('"jobtrack"')<0)return;done(JSON.parse(t))},ph?500:5000)})()`
  return body.replace(/\n/g, '')
}
