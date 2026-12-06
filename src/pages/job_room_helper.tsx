import { slowScroll } from '../lib/slow_scroll'
import FillRate from './fill_rate'
import FindDetails, { MissingDetailsKey, MailAppBtns, phoneLike, mailName, SegSteps, TapCount } from './find_details'
import { prefetchQuick, quickResult, onQuickDone, quickHit, quickPatch, quickProgress } from '../lib/ai_find'
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { swissDate, type Application, JR_METHOD, jobRoomEntry, jobRoomMissing, looksWrong } from '../lib/orp'
import { fillPayload, FILL_KEY, bookmarklet } from '../lib/jobroom_fill'
import { rememberSeen, newlyFilled } from '../lib/jr_seen'
import { useProKey, buyPro } from '../lib/pro'
import { isApp, isAndroid } from '../lib/platform'
import JobTrackReport from '../components/jobtrack_report'
import { inAppFill, openJobRoomFill } from '../lib/jr_inapp'
import { PRO_KEY, PRO_USD, PRO_SCOPE } from './job_track_pro'
import { useWrongJobLinks, jrAdId } from '../lib/jr_check'
import { lastSyncAt } from './job_track_sync'

// 2026-10-14: the date Job-Room's ENTER form was last checked against these fields
const FORM_CHECKED = '14.10.2026'

// anonymous random id of this browser, only used to count the one free auto fill
function deviceId(): string {
  try {
    let d = localStorage.getItem('kworld_jobtrack_device')
    if (!d) { d = crypto.randomUUID(); localStorage.setItem('kworld_jobtrack_device', d) }
    return d
  } catch { return '' }
}

// 2026-10-14 owner: "build a proper complex product, with super simple user
// UX ... as many details as possible to reduce kafkaesque bureaucracy push
// back". One application at a time, laid out exactly like Job-Room's ENTER
// form (same questions, same order, Job-Room's own words), a Copy button on
// every value, gaps fillable right here, and a big "Entered" button that
// moves on. Progress is saved on each application (jobroomDone).

type Patch = Partial<Application>

// Job-Room shows these questions in German even in English mode (owner's paste 2026-10-14)
const Q = {
  when: 'Wann haben Sie sich beworben?',
  how: 'Wie haben Sie sich beworben?',
  where: 'Wo haben Sie sich beworben?',
  job: 'Auf welche Stelle haben Sie sich beworben?',
  rav: 'Erfolgte die Bewerbung aufgrund einer Zuweisung des RAV?',
  rate: 'Für welches Arbeitspensum haben Sie sich beworben?',
  result: 'Wie lautet das Ergebnis Ihrer Bewerbung?',
}

const ICON_CHECK = <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" /></svg>

// remembers the selected job while the panel swaps to the set-up window and back (resets on page reload)
let KEEP: { id: number; picked: boolean; visited?: boolean } | null = null
export function resetJobRoomSelection() { KEEP = null }

type JobRoomHelperProps = {
  allApps?: Application[]; rows: Application[]; monthLabel: string; onUpdate: (id: number, patch: Patch) => void; t: (k: string) => string; onSetup?: () => void; cleanupOnly?: boolean; mobile?: boolean; manual?: boolean; fillChoice?: ReactNode; fillNext?: (glow: boolean) => ReactNode; fillReady?: boolean
}

export default function JobRoomHelper(props: JobRoomHelperProps) {
  // Keep hook order stable when changing between empty and populated months.
  if (!props.rows.length) return <p className="orp-empty-period" role="status">{props.t('jr.emptyPeriod')}</p>
  return <JobRoomHelperContent {...props} />
}

function JobRoomHelperContent({ rows, allApps, monthLabel, onUpdate, t, onSetup, cleanupOnly = false, mobile = false, manual = false, fillChoice, fillNext, fillReady = true }: JobRoomHelperProps) {
  rows.forEach(r => rememberSeen(r.id, jobRoomEntry(r)))   // 2026-11-19: the before-picture, to mark what gets filled now
  const firstMissing = rows.findIndex(a => !a.jobroomDone && jobRoomMissing(jobRoomEntry(a)).length > 0)
  const firstAmber = rows.findIndex(a => !a.jobroomDone && jobRoomMissing(jobRoomEntry(a)).length === 0)
  const nextSquare = firstMissing >= 0 ? firstMissing : firstAmber
  const firstOpen = Math.max(0, nextSquare)
  const keptAt = !cleanupOnly && KEEP ? rows.findIndex(r => r.id === KEEP!.id) : -1
  const [i, setI] = useState(keptAt >= 0 ? keptAt : firstOpen)
  // After choosing a job, guide the user through 3.2, then 3.3.
  const [picked, setPicked] = useState(keptAt >= 0 && KEEP!.picked)
  // the Job-Room link in 3.3 has been tapped: 3.3 stops glowing and the Entered button glows next
  const [visited, setVisited] = useState(keptAt >= 0 && !!KEEP!.visited)
  const [copied, setCopied] = useState('')
  const done = rows.filter(a => a.jobroomDone).length
  // which field is being edited (pencil): its value becomes a text box with the text in it
  const [editKey, setEditKey] = useState('')
  const idx = Math.min(i, rows.length - 1)
  const a = rows[idx]
  const storedEntry = jobRoomEntry(a)
  const [aiPreview, setAiPreview] = useState<{ id: number; patch: Patch } | null>(null)
  // 2026-11-17 owner (2): "Fill all" - every find from the background search in one list, ticked; one tap fills the empty fields
  const [, setQuickTick] = useState(0)
  useEffect(() => onQuickDone(() => setQuickTick(n => n + 1)), [])
  const [skip, setSkip] = useState<number[]>([])
  const finds = rows.map((r, n) => ({ r, n, miss: !r.jobroomDone && jobRoomMissing(jobRoomEntry(r)).length > 0 })).filter(x => x.miss).map(x => {
    const q = quickResult(x.r.company, x.r.role); const hit = quickHit(q, t)
    const patch = hit ? quickPatch(x.r, hit.fields) : {}
    // 2026-11-19 owner: square 8 (EPFL) listed as found with only the main phone number - a find counts only when it fills something Job-Room still needs
    const helps = hit && jobRoomMissing(jobRoomEntry({ ...x.r, ...patch } as Application)).length < jobRoomMissing(jobRoomEntry(x.r)).length
    return { ...x, q, hit: helps ? hit : null, patch }
  }).filter(x => x.q)
  const fillable = finds.filter(f => f.hit && !skip.includes(f.r.id))
  // 2026-11-17 owner: "scrolling down 35 long list to see what has a tick ... perhaps a tick in the top 35 boxes" - squares with a Batch find carry a green tick
  const foundIds = fillable.map(f => f.r.id)
  // 2026-11-20 owner: show the Batch search working - spinner + count while it runs, a tick flashes for each new find
  const prog = quickProgress()
  const [flash, setFlash] = useState(false)
  const lastFound = useRef(fillable.length)
  useEffect(() => {
    if (fillable.length > lastFound.current) { setFlash(true); const id = setTimeout(() => setFlash(false), 1200); lastFound.current = fillable.length; return () => clearTimeout(id) }
    lastFound.current = fillable.length
  }, [fillable.length])
  const wrongLinks = useWrongJobLinks(rows.filter(r => !r.jobroomDone))   // 2026-11-19: filled Job-Room links that belong to another job
  const wrongN = rows.map((r, n) => wrongLinks.has(r.id) ? n : -1).filter(n => n >= 0)
  const syncedToday = new Date(lastSyncAt()).toDateString() === new Date().toDateString()
  // 2026-11-17 owner: the option popping in a second later distracted from 3.1 - it is there from the start, "searching" until every red square has its answer
  const redCount = rows.filter(r => !r.jobroomDone && jobRoomMissing(jobRoomEntry(r)).length > 0).length
  // a red job without a company name is never searched - it must not keep Batch search 'searching' (2026-11-30 owner: it never finished)
  const redNamed = rows.filter(r => !r.jobroomDone && r.company && jobRoomMissing(jobRoomEntry(r)).length > 0).length
  // a pasted email goes into Email, a pasted address starting with http into the job link; anything else is left alone
  const pasteFound = (r: Application, v: string) => {
    const mail = v.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)
    if (mail) onUpdate(r.id, { email: mail[0] } as Patch)
    else if (/^https?:\/\//i.test(v)) onUpdate(r.id, { link: v, linkFrom: 'user' } as Patch)
  }
  const fillAll = () => { for (const f of fillable) onUpdate(f.r.id, f.patch as Patch); setSkip([]) }
  // 2026-11-17 owner: "FOUND FOR YOU is missed as it is showing under the squares further up" - it is now a search option above Email search
  const fillAllBox = <div className="jr-fillall">
        {finds.some(f => f.hit) && <p className="jr-fillall-h">{t('jr.fillAllH')}</p>}
        {/* 2026-11-17 owner: "Fill all is too hidden with the long list" - the button sits on top, under the heading */}
        {fillable.length > 0 && <button type="button" className="btn btn-glow jr-fillall-btn jt-guidance-glow" onClick={fillAll}>{t('jr.fillAllBtn').replace('{n}', String(fillable.length))}</button>}
        {fillable.length > 0 && <p className="jr-fillall-note">{t('jr.fillAllNote')}</p>}
        {finds.map(f => <div key={f.r.id} className="jr-fillall-row">
          <span className="jr-fillall-n">{f.n + 1}</span>
          <span className="jr-fillall-t"><b>{f.r.company}{f.r.role ? ' - ' + f.r.role : ''}</b>
            {f.hit ? <><span className="jr-fillall-src">{f.hit.from === 'jobroom' ? 'Job-Room:' : t('jr.fillAllSite')}</span> {/* 2026-11-17 owner: "I see no grey text after Job-Room:" - the link and phone were filled but not listed; every field that gets filled is shown */}{[f.patch.email, [[f.patch.street, f.patch.streetNo].filter(Boolean).join(' '), [f.patch.postal, f.patch.city].filter(Boolean).join(' ')].filter(Boolean).join(', '), f.patch.contactPerson, f.patch.phone, f.patch.link ? t('jr.fillAllLink') : ''].filter(Boolean).join(' · ')}</>
              : <>
                {/* 2026-11-17 owner: email stays manual - but from this one list: search links per job + paste the found email or link here */}
                <span className="jr-fillall-none">{t('jr.fillAllNone')}</span>
                {phoneLike() ? <MailAppBtns company={mailName(f.r.company)} t={t} compact /> : <span className="jr-fillall-mail">
                  <a className="fd-lnk" href={`https://mail.proton.me/u/0/all-mail#keyword=${encodeURIComponent(mailName(f.r.company))}`} target="_blank" rel="noopener noreferrer">{t('jr.mailProton')}</a>
                  <a className="fd-lnk" href={`https://mail.google.com/mail/u/0/#search/${encodeURIComponent(mailName(f.r.company))}`} target="_blank" rel="noopener noreferrer">{t('jr.mailGmail')}</a>
                </span>}
                <input className="jr-fillall-paste" type="text" inputMode="email" placeholder={t('jr.fillAllPaste')} aria-label={t('jr.fillAllPaste') + ' - ' + f.r.company}
                  onPaste={x => { const v = x.clipboardData.getData('text').trim(); if (v) { x.preventDefault(); x.currentTarget.value = v; pasteFound(f.r, v) } }}
                  onKeyDown={x => { if (x.key === 'Enter') pasteFound(f.r, x.currentTarget.value.trim()) }} />
              </>}</span>
          {/* 2026-11-20 owner: the key's circled tick; iPhone kept a square checkbox, so the box is hidden and a circle drawn */}{f.hit && <label className="jr-tickwrap"><input type="checkbox" className="jr-fillall-cb" aria-label={f.r.company} checked={!skip.includes(f.r.id)} onChange={x => setSkip(s => x.target.checked ? s.filter(id => id !== f.r.id) : [...s, f.r.id])} /><span className="jr-tickdot" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span></label>}
        </div>)}
      </div>
  // 2026-11-17 owner: search every red square in the background (Job-Room + company website, free) when the panel opens
  // 2026-11-30 owner: also when a square turns red later (Batch search never finished) - already searched ones are skipped
  const redKey = rows.filter(r => !r.jobroomDone && jobRoomMissing(jobRoomEntry(r)).length > 0).map(r => r.id).join(',')
  useEffect(() => {
    const red = rows.filter(r => !r.jobroomDone && jobRoomMissing(jobRoomEntry(r)).length > 0)
    void prefetchQuick(red.map(r => ({ company: r.company, role: r.role, place: [r.postal, r.city].filter(Boolean).join(' ') })), isApp())
  }, [redKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const previewFields = aiPreview?.id === a.id ? Object.fromEntries(Object.entries(aiPreview.patch).filter(([key]) => !(a as unknown as Record<string, unknown>)[key])) : {}
  const e = jobRoomEntry({ ...a, ...previewFields })
  const newKeys: string[] = newlyFilled(a.id, storedEntry)
  const missing = jobRoomMissing(storedEntry)
  // the card on screen is what Job-Room fill (on Job-Room) picks up
  // 2026-10-19 owner: auto fill is the paid tier (US$5 once), 1 free job as a trial; the fill window checks the trial on the server
  const { pro: webPro } = useProKey(PRO_KEY, 'jobtrack-pro-')
  const pro = webPro   // 2026-11-28 owner: the app is free + in-app purchases, Pro comes from a bought key like on the web
  const allEntered = rows.every(r => !!r.jobroomDone)
  const readyForForm = missing.length === 0 || allEntered
  const enteringForm = !cleanupOnly && readyForForm && fillReady
  // Next was tapped: step 3.3 is now the thing to do, so put it at the top of the panel (the blank room below it lets it reach the top)
  const wasFill = useRef(false)   // false on mount too: the Auto route comes back from the setup step with the fill already ready
  useEffect(() => {
    if (!wasFill.current && fillReady && readyForForm && !cleanupOnly && !mobile) {
      // content above 3.3 can still grow (a late AI result), so keep it pinned to the top for a few seconds unless the person scrolls
      const body = document.querySelector('.orp-body')
      let tick: ReturnType<typeof setInterval> | undefined
      const stop = () => { clearInterval(tick); for (const ev of ['wheel', 'touchstart', 'mousedown', 'keydown']) body?.removeEventListener(ev, stop) }
      setTimeout(() => {
        slowScroll(document.getElementById('jr-step3'), 'start', false, 600)   // 2026-12-02 owner: 3.1 -> 3.3 still slow
        if (!body) return
        for (const ev of ['wheel', 'touchstart', 'mousedown', 'keydown']) body.addEventListener(ev, stop, { once: true })
        let n = 0
        tick = setInterval(() => {
          const el = document.getElementById('jr-step3')
          if (!el || ++n > 20) return stop()
          if (Math.abs(el.getBoundingClientRect().top - body.getBoundingClientRect().top) > 12) el.scrollIntoView({ behavior: 'auto', block: 'start' })
        }, 500)
      }, 150)
    }
    wasFill.current = fillReady
  }, [fillReady]) // eslint-disable-line react-hooks/exhaustive-deps
  // the card just became complete (e.g. "Use this address"): the next action is the Auto/Manual choice below, so bring it into view
  const tappedIn32 = useRef(false)   // 2026-11-09 owner: a card the auto-search completes by itself must stay at 1.2 on the phone - only a tap inside 1.2 (e.g. Use this address) moves on to 1.3
  const wasReady = useRef({ id: a.id, ready: readyForForm })   // same card only: picking another job must not jump to the choice
  useEffect(() => {
    const justFilled = Date.now() - ((window as unknown as { __jrHold?: number }).__jrHold ?? 0) < 15000   // 2026-11-19 owner: after Fill the form copy stays in view to study
    if (!justFilled && wasReady.current.id === a.id && !wasReady.current.ready && readyForForm && !cleanupOnly && (mobile ? tappedIn32.current : !fillReady)) setTimeout(() => slowScroll((mobile ? document.getElementById('jr-step3') : document.querySelector('.orp-entry-choice')), 'start', false, 600), 150)   // phone: no choice, the next step is 3.3 itself
    wasReady.current = { id: a.id, ready: readyForForm }
  }, [readyForForm, a.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const hasGap = (r: Application) => !r.jobroomDone && jobRoomMissing(jobRoomEntry(r)).length > 0   // red squares only, so the count matches what the user sees
  const hasMissingDetails = missing.length > 0 || [storedEntry.street, storedEntry.postal, storedEntry.city, storedEntry.contactPerson, storedEntry.email, storedEntry.phone, storedEntry.link].some(value => !value)
  const [s32Seen, setS32Seen] = useState(false)
  const glow32 = picked && !s32Seen && !visited
  const glow33 = !visited   // 3.3 only renders once the job is ready: glow until the Job-Room link is tapped
  try { localStorage.setItem(FILL_KEY, JSON.stringify({ ...fillPayload(a), pro, card: String(a.id), device: deviceId() })) } catch { /* private mode */ }

  // the date is shown DD.MM.YYYY but stored YYYY-MM-DD; a date that doesn't parse is ignored
  function save(field: keyof Application, v: string) {
    if (field === 'date') {
      const m = v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
      if (!m) return
      v = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
    }
    if ((field === 'company' || field === 'role') && !v) return
    onUpdate(a.id, (field === 'link' ? { link: v, linkFrom: 'user' } : { [field]: v }) as Patch)
  }

  async function copy(key: string, value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(key); setTimeout(() => setCopied(''), 1200) } catch { /* no clipboard */ }
  }

  // a text value: shown with Copy; empty -> an input right here (amber if Job-Room needs it)
  const Val = ({ k, label, field, value, required = false }: { k: string; label: string; field?: keyof Application; value: string; required?: boolean }) => (
    <div data-k={field} className={'jr-row' + (!value && required ? ' jr-need' : '') + (field && looksWrong(field, value) ? ' jr-odd' : '') + (value && field && newKeys.includes(field) ? ' jr-new' : '')}>
      <span className="jr-label">{label}{value && field && newKeys.includes(field) && <span className="jr-new-tag">{t('jr.newTag')}</span>}{field && looksWrong(field, value) && <span className="jr-odd-tag">{t('jr.odd')}</span>}</span>
      {value && field && editKey === k
        ? <input className="jr-input" autoFocus defaultValue={value}
            onKeyDown={ev => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur() }}
            onBlur={ev => { save(field, ev.target.value.trim()); setEditKey('') }} />
        : value
        // 2026-10-14 owner: tap the text itself to edit - no pencil step
        ? <span className={'jr-value' + (field ? ' jr-tapedit' : '')} role={field ? 'button' : undefined} tabIndex={field ? 0 : undefined}
            onClick={field ? () => setEditKey(k) : undefined} onKeyDown={field ? ev => { if (ev.key === 'Enter') setEditKey(k) } : undefined}>{value}</span>
        : field
          ? <input className="jr-input" placeholder={required ? t('jr.needed') : t('jr.optional')} defaultValue=""
              onBlur={ev => { const v = ev.target.value.trim(); if (v) save(field, v) }} />
          : <span className="jr-value jr-empty">-</span>}
      {value && editKey !== k && <span className="jr-acts">
        <button type="button" className="jr-copy" onClick={() => copy(k, value)}>{copied === k ? ICON_CHECK : t('orp.copy')}</button>
        {/* 2026-10-14 owner: a quick delete as well as edit */}
        {field && !['date', 'company', 'role'].includes(field) && <button type="button" className="jr-del" aria-label={t('action.delete')} title={t('action.delete')} onClick={() => onUpdate(a.id, (field === 'link' ? { link: '', linkFrom: undefined } : { [field]: '' }) as Patch)}>
          <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" /></svg></button>}
      </span>}
    </div>
  )
  // a choice in Job-Room: the option to tick, highlighted (nothing to copy)
  const Pick = ({ label, options, chosen }: { label: string; options: string[]; chosen: string }) => (
    <div className="jr-row">
      <span className="jr-label">{label}</span>
      <span className="jr-picks">{options.map(o => <span key={o} className={'jr-pick' + (o === chosen ? ' on' : '')}>{o === chosen && ICON_CHECK}{o}</span>)}</span>
    </div>
  )

  // 2026-10-15 owner: coming back from Job-Room, fold up the job's details so "Entered in Job-Room" is right there (no scrolling)
  // leaving this tab/window after picking a job = off to Job-Room by whatever route (link, own tab, other window)
  useEffect(() => {
    const away = () => { if (picked && !a.jobroomDone) { setVisited(true); if (KEEP) KEEP.visited = true } }
    // 2026-12-06 owner: "couldn't find Entered in Job-Room and had to scroll down" - back from Job-Room = scroll to it
    const vis = () => { if (document.visibilityState === 'hidden') away(); else if (picked && !a.jobroomDone) toEntered() }
    document.addEventListener('visibilitychange', vis); window.addEventListener('blur', away)
    return () => { document.removeEventListener('visibilitychange', vis); window.removeEventListener('blur', away) }
  })
  // 2026-10-15 owner: when everything Job-Room needs is there (the ticks), the details start folded
  const completeAt = (n: number) => (rows[n] ? jobRoomMissing(jobRoomEntry(rows[n])).length === 0 : false)
  const [lastOk, setLastOk] = useState<string | null>(null)  // '' = never, null = not loaded / offline
  useEffect(() => { fetch('/api/fill-ok?country=CH').then(r => r.json()).then(d => setLastOk(typeof d.last === 'string' ? d.last : null)).catch(() => setLastOk(null)) }, [])
  const [folded, setFolded] = useState(() => completeAt(firstOpen))
  const showAiPreview = useCallback((id: number, patch: Patch) => { setAiPreview({ id, patch }); setFolded(false); setS32Seen(true) }, [])
  function chooseJob(n: number) {
    if (!rows[n]) return
    KEEP = { id: rows[n].id, picked: true }
    tappedIn32.current = false; setI(n); setPicked(true); setVisited(false); setFolded(completeAt(n)); setS32Seen(false)
    // no gaps: the next action is the Auto/Manual choice or 3.3, so go there; otherwise 3.2
    if (completeAt(n) && !rows[n].jobroomDone) setTimeout(() => slowScroll((document.querySelector('.orp-entry-choice') || document.getElementById('jr-step3') || document.getElementById('jr-step2')), 'start', false, 600), 200)
    else requestAnimationFrame(() => slowScroll(document.getElementById('jr-step2'), 'start', false, 600))
  }
  // 2026-11-03 owner: coming back from Job-Room must not change the view - no fold, no scroll

  const incompleteNow = missing.length > 0
  function entered() {
    fetch('/api/fill-ok', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ country: 'CH' }) }).catch(() => {})
    setPicked(false); setVisited(false)
    KEEP = null
    onUpdate(a.id, { jobroomDone: new Date().toISOString().slice(0, 10) })
    try { localStorage.removeItem('kworld_jobtrack_fill_handed') } catch { /* private mode */ }   // 2026-12-02: the next job may be filled now
    const next = rows.findIndex((r, n) => n > idx && !r.jobroomDone)
    setI(next >= 0 ? next : idx)
    setFolded(completeAt(next >= 0 ? next : idx))
    // 2026-12-02 owner: after Entered, back up to 3.1 so the next amber job is the next tap (staying at 3.3 looked like the same job again)
    setTimeout(() => slowScroll(document.getElementById('jr-step1'), 'start', true, 600), 200)
  }

  return (
    <div className="jr">
      {/* 2026-10-14 owner: 3 steps in the order you do them - 1 pick here, 2 fill gaps here, 3 Job-Room */}
      <div className="jr-head">
      {!cleanupOnly && <EaseCompare t={t} here={isApp() ? 'app' : mobile ? 'web' : 'pc'} open={!rows.some(r => r.jobroomDone)} />}
      <p id="jr-step1" className="jr-step"><b className="jts-num">{mobile ? '1.1.' : cleanupOnly ? '1.' : '3.1.'}</b> <b>{t(mobile ? 'jr.phoneChoose' : 'jr.here')}</b></p>
      </div>
      {/* 2026-11-19 owner: "the code should take care of most of it" - a device that has not synced today says so; one tap opens sync */}
      {!syncedToday && <button type="button" className="jr-syncnote jt-guidance-glow" onClick={() => window.dispatchEvent(new Event('jt-open-sync'))}>{t('jr.syncFirst')}</button>}
      {wrongN.length > 0 && <button type="button" className="jr-wrongnote" onClick={() => chooseJob(wrongN[0])}>{t('jr.wrongLinks').replace('{list}', wrongN.map(n => n + 1).join(', '))}</button>}
      <p className="jr-legend">
        <span className="jr-leg"><span className="jr-lg done" />{t('jr.leg.done')}</span>
        <span className="jr-leg"><span className="jr-lg todo" />{t('jr.leg.todo')}</span>
        <span className="jr-leg"><span className="jr-lg need" />{t('jr.leg.need')}</span>
        {/* 2026-11-19 owner (phone): the squares jumped down when this line appeared - its place is kept from the start, it only fades in */}
        {/* 2026-11-19 owner: "How will the user know to open Batch search to tap Fill all?" - the found line is the button: it opens Batch search */}
        {prog.running && prog.total > 0
          ? <span className="jr-leg jr-leg-found on jr-leg-busy" role="status">{flash ? <span key="tick" className="jr-lg-found jr-lg-flash">✓</span> : <span className="jr-busy-spin" aria-hidden="true" />}{t('jr.leg.searching').replace('{done}', String(prog.done)).replace('{total}', String(prog.total))}{fillable.length > 0 && <b className="jr-busy-n">{t('jr.leg.soFar').replace('{n}', String(fillable.length))}</b>}</span>
          : <>{fillable.length > 0
          ? <button type="button" className="jr-leg jr-leg-found on jr-leg-go jt-guidance-glow" onClick={() => window.dispatchEvent(new Event('jr-open-batch'))}><span className="jr-lg-found">✓</span>{t('jr.leg.foundGo').replace('{n}', String(fillable.length))}</button>
          : <span className={'jr-leg jr-leg-found' + (foundIds.length > 0 ? ' on' : '')} aria-hidden={foundIds.length === 0}><span className="jr-lg-found">✓</span>{t('jr.leg.found')}</span>}</>}
      </p>
      <div className="jr-dots" role="tablist">
        <svg className="jr-tapme" viewBox="0 0 24 24" width="26" height="26" role="img" aria-label={t('jr.flow2')}><path fill="#00ff41" d="M9 11.24V7.5C9 6.12 10.12 5 11.5 5S14 6.12 14 7.5v3.74c1.21-.81 2-2.18 2-3.74C16 5.01 13.99 3 11.5 3S7 5.01 7 7.5c0 1.56.79 2.93 2 3.74zm9.84 4.63l-4.54-2.26c-.17-.07-.35-.11-.54-.11H13v-6c0-.83-.67-1.5-1.5-1.5S10 6.67 10 7.5v10.74l-3.43-.72c-.08-.01-.15-.03-.24-.03-.31 0-.59.13-.79.33l-.79.8 4.94 4.94c.27.27.65.44 1.06.44h6.79c.75 0 1.33-.55 1.44-1.28l.69-5.1c.01-.07.02-.13.02-.2 0-.62-.38-1.16-.91-1.38z" /></svg>
        {rows.map((r, n) => (
          <button key={r.id} type="button" role="tab" aria-selected={n === idx} aria-label={`${n + 1}. ${r.company}`} title={`${n + 1}. ${r.company} - ${swissDate(r.date)}`}
            className={'jr-dot' + (!picked && nextSquare >= 0 && n === nextSquare ? ' glow jt-guidance-glow' : '') + (r.jobroomDone ? ' done' : '') + (jobRoomMissing(jobRoomEntry(r)).length ? ' need' : '') + (wrongLinks.has(r.id) ? ' wrong' : '')}
            onClick={() => chooseJob(n)}>{n + 1}{wrongLinks.has(r.id) && <span className="jr-dot-wrong" aria-label={t('jr.wrongTag')}>!</span>}{foundIds.includes(r.id) && <span className="jr-dot-found" aria-label={t('jr.leg.found')}>✓</span>}</button>
        ))}
      </div>

      <div key={`${a.id}-${idx}`} id="jr-step2" hidden={allEntered} className={'jr-step2' + (glow32 ? ' jr-glow jt-guidance-glow' : '')} onClick={() => { tappedIn32.current = true; setS32Seen(true) }}><b className="jts-num">{mobile ? '1.2.' : cleanupOnly ? '2.' : '3.2.'}</b> <b>{t('jr.appliedTo')}</b> {a.company}{a.role ? ' - ' + a.role : ''}{a.jobroomDone && <span className="jr-done-tag">{ICON_CHECK}{t('jr.doneTag')}</span>}
        {/* 2026-11-19: a filled Job-Room link that is another job's ad - said here at 3.2, never inside the folded form copy */}
        {wrongLinks.has(a.id) && <div className="jr-wrongrow" role="alert"><span className="jr-odd-tag">{t('jr.wrongTag')}</span>
          <span>{t('jr.wrongAd')} <b>{wrongLinks.get(a.id)}</b></span>
          {/* 2026-11-20 owner: wrong-link squares red + 'It's the right job' when the title check is wrong */}
          <span className="jr-wrongbtns"><button type="button" className="btn btn-glow fd-btn" onClick={() => save('link', '')}>{t('jr.wrongRemove')}</button>
          <button type="button" className="btn fd-btn jr-rightjob" onClick={() => save('linkOk', jrAdId(a.link))}>{t('jr.rightJob')}</button></span></div>}
        {/* 2026-10-14 owner: "there shouldn't be any empty fields" - fill gaps from the ad, or look them up in one tap */}
        {hasMissingDetails
          ? <FindDetails batch={redCount ? { count: finds.filter(f => f.hit).length, done: finds.length >= redNamed || (prog.total > 0 && !prog.running), node: fillAllBox } : undefined} mobile={mobile} autoSearch={picked && !a.jobroomDone && !allEntered} key={`${a.id}-${idx}`} a={a} e={storedEntry} live={e} onPreview={showAiPreview} allApps={allApps} onUpdate={onUpdate} t={t} requiredMissing={missing.length > 0} />
          : <p className="jr-nogaps">{ICON_CHECK}{t('jr.nogaps')}</p>}
      </div>
      <div hidden={allEntered}>
        <details className="fd-fold" open={!folded} onToggle={x => { const isOpen = (x.target as HTMLDetailsElement).open; if (isOpen && folded) setTimeout(() => slowScroll(document.getElementById('jr-card'), 'start'), 60); setFolded(!isOpen) }}><summary className="fd-fold-ico"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z" /></svg><span>{t('jr.replica')}</span></summary></details>
        {!folded && <div className="jr-card" id="jr-card" key={a.id}>

          <MissingDetailsKey e={storedEntry} t={t} />
          {missing.length === 0 && <p className="jr-ready">{ICON_CHECK}{t('jr.ready')}</p>}
          <p className="jr-q">{Q.when}</p>
          <Val k="date" label="Date" field="date" value={e.date} required />
          <p className="jr-q">{Q.how}</p>
          <Pick label="" options={['Elektronisch', 'Brieflich', 'Persönlich', 'Telefonisch']} chosen={JR_METHOD[e.method]} />
          <p className="jr-q">{Q.where}</p>
          <Val k="biz" label="Business" field="company" value={e.business} required />
          <Val k="street" label="Street" field="street" value={e.street} />
          <Val k="no" label="No." field="streetNo" value={e.streetNo} />
          <Val k="po" label="PO box no." field="poBox" value={e.poBox} />
          <Val k="country" label="Country" value={e.country} />
          <Val k="postal" label="Postal code" field="postal" value={e.postal} required />
          <Val k="city" label="City" field="city" value={e.city} required />
          <Val k="person" label="Kontaktperson" field="contactPerson" value={e.contactPerson} />
          <Val k="email" label="Email" field="email" value={e.email} required={e.method === 'electronic' && !e.linkIsJob} />
          <Val k="phone" label="Phone number" field="phone" value={e.phone} />
          <p className="jr-q">{Q.job}</p>
          <Val k="job" label="Job title" field="role" value={e.jobTitle} required />
          <Val k="link" label="Link zum Online-Formular" field="link" value={e.link} required={e.method === 'electronic' && !e.email} />
          <p className="jr-q">{Q.rav}</p>
          <Pick label="" options={['No', 'Yes']} chosen={e.assigned ? 'Yes' : 'No'} />
          <p className="jr-q">{Q.rate}</p>
          <Pick label="" options={['Vollzeit', 'Teilzeit']} chosen={e.fullTime ? 'Vollzeit' : 'Teilzeit'} />
          <p className="jr-q">{Q.result}</p>
          <Pick label="" options={['Vorstellungsgespräch', 'Noch offen', 'Anstellung', 'Absage']} chosen={e.result} />
        </div>}
      {/* 2026-10-14 owner: "what happens when the gov changes a field?" - the fields live in one place; a changed form is one tap away */}
      {!folded && <p className="jr-form-check">{(() => {
          const parts = t('jr.formChecked').replace('{date}', FORM_CHECKED).split('|')
          const fresh = lastOk && (Date.now() - new Date(lastOk + 'T12:00:00').getTime()) < 60 * 86400000
          const first = !lastOk ? parts[0] : fresh ? t('jr.formOk').replace('{date}', swissDate(lastOk)) : t('jr.formStale').replace('{date}', swissDate(lastOk))
          return <><span>{first}</span><br /><span>{parts[1]}</span></>
        })()}{' '}
        {!isApp() && <a target="_blank" rel="noopener noreferrer" href={'/contact?help=1&msg=' + encodeURIComponent("Job-Room's ENTER form has changed. Field: ")}>{t('jr.formTell')}</a>}</p>}
      </div>
      {!cleanupOnly && readyForForm && fillChoice}
      {!cleanupOnly && readyForForm && fillReady && !manual && isApp() && inAppFill && <AppFill key={'app' + a.id} t={t} monthLabel={monthLabel} glow={glow33} onVisit={() => { setVisited(true); if (KEEP) KEEP.visited = true }} />}
      {!cleanupOnly && readyForForm && fillReady && mobile && !manual && !isApp() && <PhoneFill key={a.id} t={t} monthLabel={monthLabel} glow={glow33} onVisit={() => { setVisited(true); if (KEEP) KEEP.visited = true }} />}
      {!cleanupOnly && readyForForm && fillReady && (mobile || manual ? ((mobile && !manual && !isApp()) || (!manual && isApp() && inAppFill)) ? null : <p id="jr-step3" className={'jr-step' + (glow33 ? ' jr-glow jt-guidance-glow' : '')}><b className="jts-num">{mobile ? '1.3.' : '3.3.'}</b> <a className={'jr-link' + (glow33 ? ' jt-guidance-glow' : '')} href="https://www.job-room.ch/dashboard/job-seeker" target="jobroom" rel="noopener noreferrer" onClick={() => { setVisited(true); if (KEEP) KEEP.visited = true }}><b>Job-Room</b></a>{glow33 && <small className="jr-newtab"> {t('jr.newTab')}</small>}<b>:</b> {/* 2026-12-02 owner (app): 1.3 steps tap to dim + strike, same as the phone browser */}<SegSteps id="jr13copy" text={monthStep(t('jr.flowCopy').replace(t('jr.enteredBtn'), '{entered}'), monthLabel)} map={{ month: <b className="jr-month">{monthLabel}</b>, entered: <b className="jr-bmname">{t('jr.enteredBtn')}</b> }} /></p> : <>
      <p id="jr-step3" className={'jr-step' + (glow33 ? ' jr-glow jt-guidance-glow' : '')}><b className="jts-num">3.3.</b> <a className={'jr-link' + (glow33 ? ' jt-guidance-glow' : '')} href="https://www.job-room.ch/dashboard/job-seeker" target="jobroom" rel="noopener noreferrer" onClick={() => { setVisited(true); if (KEEP) KEEP.visited = true }}><b>Job-Room</b></a>{glow33 && <small className="jr-newtab"> {t('jr.newTab')}</small>}<b> ({t('jr.autoFill')}):</b> {t('jr.flow1').split('{month}')[0]}<b className="jr-month">{monthLabel}</b>{(t('jr.flow1').split('{month}')[1] ?? '').split('Job-Room fill')[0]}<b className="jr-bmname">Job-Room fill</b>{(() => { const tail = (t('jr.flow1').split('{month}')[1] ?? '').split('Job-Room fill')[1] ?? ''; const eb = t('jr.enteredBtn'); const k = tail.indexOf(eb); return k < 0 ? tail : <>{tail.slice(0, k)}<b className="jr-bmname">{eb}</b>{tail.slice(k + eb.length)}</> })()}
        {!pro && <><br /><span className="jr-trial">{t('jr.trial')} <button type="button" className="btn-secondary jr-bm-back" onClick={() => buyPro({ scope: PRO_SCOPE, amount: PRO_USD, title: 'JobTrack Pro', subtitle: t('jr.proSub') })}>{t('jr.proBtn')}</button></span></>}
        {/* 2026-10-14 owner: the bookmark step must stay findable */}
        {onSetup && <><br /><button type="button" className="btn-secondary jr-bm-back" onClick={onSetup}>{t('jr.noBookmark')}</button></>}</p>
      </>)}

      <div className="jr-nav">
        <button type="button" className="btn-secondary" disabled={idx === 0} onClick={() => chooseJob(idx - 1)}>{t('jr.back')}</button>
        {/* 2026-12-02 owner: square 6 marked by mistake and no way back - Not entered yet shows on every green square, not only once the form step is ready */}
        {!cleanupOnly && (a.jobroomDone
          ? <button type="button" className="btn-secondary" onClick={() => onUpdate(a.id, { jobroomDone: undefined })}>{t('jr.undo')}</button>
          : readyForForm && fillReady && <>
              <button type="button" className={(visited && !incompleteNow ? 'btn btn-glow jt-guidance-glow' : 'btn-secondary') + ' jr-entered'} onClick={entered}>{ICON_CHECK}{t('jr.enteredBtn')}</button>
            </>)}
        {enteringForm
          ? (a.jobroomDone
              ? <button type="button" className="btn-secondary" disabled={idx === rows.length - 1} onClick={() => chooseJob(idx + 1)}>{t('jr.next')}</button>   // Entered in Job-Room already moves on, so Next is only for a done job
              : (() => {
                  const order = [...rows.keys()].map(k => (idx + 1 + k) % rows.length).filter(n => n !== idx && hasGap(rows[n]))
                  return order.length > 0 && <button type="button" id="jr-nextgap" className="btn-secondary" onClick={() => chooseJob(order[0])}>{t('jr.nextGap')} ({order.length} {t('jr.toGo')})</button>
                })())
          : (() => {
              const order = [...rows.keys()].map(k => (idx + 1 + k) % rows.length).filter(n => n !== idx && hasGap(rows[n]))
              return <button type="button" className={'btn-secondary' + (order.length ? ' btn-glow jt-guidance-glow' : '')} disabled={!order.length} onClick={() => chooseJob(order[0])}>{t('jr.nextGap')} ({order.length} {t('jr.toGo')})</button>
            })()}
        {!cleanupOnly && readyForForm && fillNext?.(!rows.some(hasGap))}
      </div>
      {!mobile && !manual && !cleanupOnly && readyForForm && fillReady && <FillRate country="CH" t={t} />}
      {done === rows.length && <p className="jr-all">{ICON_CHECK}{t('jr.all')}</p>}
      {/* 2026-12-03 owner: a report right where Job-Room filling can break */}
      <JobTrackReport where={`Job-Room fill (${mobile ? 'phone' : 'computer'}${manual ? ', manual' : ''})`} t={t} />

    </div>
  )
}

// 2026-12-02 owner: "phone filling in is a lot of copy, switch tab, paste... build a phone version of the fill".
// The same Job-Room fill bookmark runs in Safari / Chrome on the phone; it is set up by pasting its code into a bookmark.
// UI labels below are written from iOS Safari as of 12.2026 - check them on the owner's phone (feedback: labels from real screens).
// 2026-12-02 owner: "the app is supposed to be easiest" - Job-Room opens inside the app, a green JobTrack fill button fills the form
// 2026-12-02 owner: Job-Room opens on the current month - the "tap <month>" step only shows when the entry goes in another month (catching up)
const thisMonth = () => new Date().toLocaleString(document.documentElement.lang || 'en', { month: 'long', year: 'numeric' })
const monthStep = (text: string, monthLabel: string) => monthLabel === thisMonth() ? text.split(/\s*->\s*/).filter(x => !x.includes('{month}')).join(' -> ') : text

// 2026-12-02 owner: a comparison so people pick the easiest way - the computer has every feature, the app is the easy
// way without a computer, the phone browser works with more taps. Same hand + tap count picture as the searches.
// Taps per job, counted from the open job square: computer = Job-Room, + Enter, Job-Room fill, Save, Entered (+ the square) = 6;
// app = Fill in Job-Room, + Enter, JobTrack fill, Save, close, Entered = 6; phone browser = copy + open, + Enter, 3 dots,
// Bookmarks, Desktop Bookmarks, Bookmarks Toolbar, Job-Room fill, hold, Paste, OK, Save, back, Entered = 13.
const EASE = [{ k: 'pc', n: 6 }, { k: 'app', n: 6 }, { k: 'web', n: 13 }] as const
// 2026-12-02 owner: "(Desktop has autofill.)" must open + show this fold in the app too - React state, not a DOM poke
// (WKWebView kept it shut), opened by the 'jr-ease-open' event, scrolled to after React has opened it.
function EaseCompare({ t, here, open }: { t: (k: string) => string; here: 'pc' | 'app' | 'web'; open: boolean }) {
  const [isOpen, setOpen] = useState(open)
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => setOpen(open), [open])
  useEffect(() => {
    const go = () => { setOpen(true); setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80) }
    window.addEventListener('jr-ease-open', go); return () => window.removeEventListener('jr-ease-open', go)
  }, [])
  return <details ref={ref} id="jr-ease" className="fd-fold jr-ease" open={isOpen} onToggle={e => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
    <summary>{t('jr.ease.h')}</summary>
    <ul className="jr-ease-list">{EASE.map(e => <li key={e.k} className={e.k === here ? 'on' : undefined}>
      <TapCount n={e.n} label={t('fd.tapsAria')} maxCount={13} /> <span>{t('jr.ease.' + e.k)}{e.k === here && <b> - {t('jr.ease.here')}</b>}</span></li>)}</ul>
  </details>
}

// 2026-12-06 owner: back from Job-Room, the Entered in Job-Room button comes to the middle of the screen (no hunting)
function toEntered() {
  setTimeout(() => { document.querySelector('.jr-entered')?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, 400)
}

function AppFill({ t, monthLabel, glow, onVisit }: { t: (k: string) => string; monthLabel: string; glow: boolean; onVisit: () => void }) {
  const [opened, setOpened] = useState(false)
  const m = { month: <b className="jr-month">{monthLabel}</b>, entered: <b className="jr-bmname">{t('jr.enteredBtn')}</b> }
  const open = () => {
    let d = ''; try { d = localStorage.getItem(FILL_KEY) || '' } catch { /* private mode */ }
    if (!d) return
    onVisit(); setOpened(true)
    void openJobRoomFill(JSON.parse(d), { btn: t('jr.app.formBtn'), ok: t('jr.app.ok'), fix: t('jr.app.fix'), noForm: t('jr.app.noForm'), noFormH: t('jr.app.noFormH'), noLogin: t('jr.app.noLogin'), noLoginH: t('jr.app.noLoginH'), noMenu: t('jr.app.noMenu'), loading: t('jr.app.loading'), slow: t('jr.app.slow'), agovTick: t('jr.app.agovTick'), agovBack: t(isAndroid() ? 'jr.app.agovBackA' : 'jr.app.agovBack') }, () => toEntered())
  }
  return <p id="jr-step3" className={'jr-step' + (glow ? ' jr-glow jt-guidance-glow' : '')}><b className="jts-num">1.3.</b> <button type="button" className={opened ? 'btn-secondary' : 'btn btn-glow jt-guidance-glow'} onClick={open}>{t('jr.app.btn')}</button>
    {/* 2026-12-02 owner: courtesy pre-warning before the login - AGOV access says nothing, so JobTrack tells: back at the green tick, no OK, how to swipe */}
    {/* 2026-12-05 owner: a boomerang = "come back to JobTrack", level with the AGOV line; the swipe picture bigger, level with the swipe line */}
    <span className="jr-agov-tip">
      <svg className="jr-agov-ic" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9.0 34.0 L9.4 33.3 L9.8 32.6 L10.2 31.9 L10.5 31.2 L10.9 30.5 L11.2 29.8 L11.6 29.1 L11.9 28.4 L12.3 27.7 L12.6 27.0 L12.9 26.3 L13.3 25.6 L13.6 24.9 L14.0 24.2 L14.3 23.5 L14.6 22.8 L15.0 22.1 L15.3 21.4 L15.6 20.7 L15.9 20.3 L16.1 19.9 L16.3 19.5 L16.6 19.1 L16.8 18.7 L17.1 18.3 L17.4 18.0 L17.7 17.7 L18.0 17.3 L18.4 17.0 L18.7 16.7 L19.1 16.4 L19.4 16.1 L19.8 15.9 L20.2 15.6 L20.6 15.4 L21.0 15.2 L21.4 15.0 L21.8 14.8 L22.2 14.6 L22.6 14.5 L23.1 14.3 L23.5 14.2 L23.9 14.1 L24.4 14.0 L24.8 13.9 L25.3 13.9 L25.8 13.8 L26.2 13.8 L26.7 13.8 L27.5 13.8 L28.3 13.8 L29.2 13.8 L30.0 13.8 L30.9 13.8 L31.7 13.8 L32.5 13.8 L33.4 13.8 L34.2 13.8 L35.0 13.8 L35.9 13.8 L36.7 13.8 L37.5 13.8 L38.4 13.8 L39.2 13.8 L40.1 13.8 L40.9 13.8 L41.7 13.8 L42.6 13.7 A2.75 2.75 0 0 0 42.8 8.2 L41.9 8.1 L41.1 8.0 L40.3 7.9 L39.4 7.9 L38.6 7.8 L37.8 7.7 L36.9 7.7 L36.1 7.6 L35.3 7.5 L34.4 7.5 L33.6 7.4 L32.8 7.4 L31.9 7.3 L31.1 7.3 L30.2 7.2 L29.4 7.2 L28.6 7.1 L27.7 7.1 L26.9 7.0 L26.2 7.0 L25.5 7.0 L24.7 7.0 L24.0 7.1 L23.3 7.2 L22.6 7.3 L21.8 7.5 L21.1 7.6 L20.4 7.9 L19.7 8.1 L19.1 8.4 L18.4 8.7 L17.7 9.0 L17.1 9.3 L16.5 9.7 L15.9 10.1 L15.3 10.5 L14.7 11.0 L14.1 11.4 L13.6 11.9 L13.1 12.5 L12.6 13.0 L12.1 13.6 L11.6 14.1 L11.2 14.7 L10.8 15.3 L10.4 16.0 L10.1 16.6 L9.8 17.3 L9.5 17.9 L9.2 18.6 L8.9 19.4 L8.6 20.1 L8.3 20.8 L8.0 21.5 L7.7 22.3 L7.4 23.0 L7.1 23.7 L6.8 24.4 L6.5 25.2 L6.2 25.9 L5.9 26.6 L5.6 27.3 L5.3 28.1 L5.1 28.8 L4.8 29.5 L4.5 30.3 L4.2 31.0 L4.0 31.8 A2.75 2.75 0 0 0 9.0 34.0 Z" fill="currentColor" fillOpacity=".25" /><circle cx="8.7" cy="27.9" r=".9" fill="currentColor" stroke="none" /><circle cx="10.7" cy="23.6" r=".9" fill="currentColor" stroke="none" /><circle cx="12.6" cy="19.3" r=".9" fill="currentColor" stroke="none" /><circle cx="15.1" cy="15.3" r=".9" fill="currentColor" stroke="none" /><circle cx="18.8" cy="12.4" r=".9" fill="currentColor" stroke="none" /><circle cx="23.8" cy="10.6" r=".9" fill="currentColor" stroke="none" /><circle cx="28.5" cy="10.5" r=".9" fill="currentColor" stroke="none" /><circle cx="33.5" cy="10.6" r=".9" fill="currentColor" stroke="none" /><circle cx="38.5" cy="10.8" r=".9" fill="currentColor" stroke="none" /><path d="M39 27 A11 11 0 0 1 23 42" strokeDasharray="3 3.5" /><path d="M27 39.5 l-4.5 2.5 l3 4" /></svg>
      <b>{t('jr.app.agovTick')}</b>
      <svg className="jr-agov-ic jr-agov-swipe" viewBox="0 0 56 90" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="2" width="40" height="62" rx="7" /><path d="M24 52V44c0-4 2-6 6-6h8" /><path d="M35 34l4 4-4 4" /><path d="M21 80V61a3 3 0 0 1 6 0v10" /><path d="M27 70a3 3 0 0 1 6 0v3" /><path d="M33 72a3 3 0 0 1 6 0v5c0 6-4 11-10 11h-3c-4 0-6-2-8-5l-5-7a2.5 2.5 0 0 1 4-3l4 3" /></svg>
      <span>{t(isAndroid() ? 'jr.app.agovBackA' : 'jr.app.agovBack')}</span>
    </span>
    {/* 2026-12-05 owner: the done-steps were too small to tap - each step is now a big tap box */}
    <span className="jr-app-steps">
    <b>{t('jr.app.page')}</b> <SegSteps id="jr13app1" text={monthStep(t('jr.pf.fx1'), monthLabel)} map={m} />
    <br /><b>{t('jr.pf.fxJr')}</b> <SegSteps id="jr13app2" text={t('jr.app.l2')} map={m} />
    <br /><b>{t('jr.pf.fxJt')}</b> <SegSteps id="jr13app3" text={t('jr.pf.fx4')} map={m} /></span></p>
}

function PhoneFill({ t, monthLabel, glow, onVisit }: { t: (k: string) => string; monthLabel: string; glow: boolean; onVisit: () => void }) {
  // 2026-12-02: DE/FR added - {month}/{fill}/{entered}/{name} become bold parts
  const fmt = (k: string, parts: Record<string, ReactNode>) => t(k).split(/(\{\w+\})/).map((x, i) => { const m = x.match(/^\{(\w+)\}$/); return m && m[1] in parts ? <Fragment key={i}>{parts[m[1]]}</Fragment> : x })
  const fillName = <b className="jr-bmname">Job-Room fill</b>
  const [used] = useState(() => { try { return !!localStorage.getItem('kworld_jobtrack_fill_used') } catch { return false } })
  const [copied, setCopied] = useState(false)
  const copy = () => { void navigator.clipboard?.writeText(bookmarklet(window.location.origin)).then(() => setCopied(true)).catch(() => {}) }
  const fx = /FxiOS|CriOS|EdgiOS/.test(navigator.userAgent)
  const [copiedJob, setCopiedJob] = useState(false)
  // 2026-12-02 owner: one tap copies the job AND opens Job-Room, so the user is on Job-Room when the bookmark is tapped
  const copyJob = () => { let d = ''; try { d = localStorage.getItem(FILL_KEY) || '' } catch { /* private mode */ } if (d) { onVisit(); window.open('https://www.job-room.ch/dashboard/job-seeker', 'jobroom')   /* 2026-12-02 owner: 5 Job-Room tabs piled up - one named tab, reused */ } if (d) void navigator.clipboard?.writeText(d).then(() => { setCopiedJob(true); try { localStorage.setItem('kworld_jobtrack_fill_used', new Date().toISOString().slice(0, 10)) } catch { /* private mode */ } }).catch(() => {}) }   // 2026-12-02: the hand-over window never runs in Firefox/Chrome on iPhone, so the first copy counts as set up
  return <>
    {/* 2026-12-02 owner: on Firefox/Chrome (iPhone) the copy comes first - it sits inside 1.3 and glows, then Job-Room glows */}
    {fx ? <p id="jr-step3" className={'jr-step' + (glow ? ' jr-glow jt-guidance-glow' : '')}><b className="jts-num">1.3.</b> <button type="button" className={copiedJob ? 'btn-secondary' : 'btn btn-glow jt-guidance-glow'} onClick={copyJob}>{copiedJob ? t('jr.pf.copied') : t('jr.pf.copyJob')}</button> -&gt; <a className={'jr-link' + (copiedJob ? ' jt-guidance-glow' : '')} href="https://www.job-room.ch/dashboard/job-seeker" target="jobroom" rel="noopener noreferrer" onClick={onVisit}><b>{t('jr.pf.jrPage')}</b></a><b>:</b> <SegSteps id="jr13a" text={monthStep(t('jr.pf.fx1'), monthLabel)} map={{ month: <b className="jr-month">{monthLabel}</b>, fill: fillName, entered: <b className="jr-bmname">{t('jr.enteredBtn')}</b> }} />{/* 2026-12-02 owner: the 3 dots are the browser's, not Job-Room's - each place on its own line */}<br /><b>{t('jr.pf.fxBrowser')}</b> <SegSteps id="jr13b" text={t('jr.pf.fx2')} map={{ month: <b className="jr-month">{monthLabel}</b>, fill: fillName, entered: <b className="jr-bmname">{t('jr.enteredBtn')}</b> }} /><br /><b>{t('jr.pf.fxJr')}</b> <SegSteps id="jr13c" text={t('jr.pf.fx3')} map={{ month: <b className="jr-month">{monthLabel}</b>, fill: fillName, entered: <b className="jr-bmname">{t('jr.enteredBtn')}</b> }} /><br /><b>{t('jr.pf.fxJt')}</b> <SegSteps id="jr13d" text={t('jr.pf.fx4')} map={{ month: <b className="jr-month">{monthLabel}</b>, fill: fillName, entered: <b className="jr-bmname">{t('jr.enteredBtn')}</b> }} /></p>
    : <p id="jr-step3" className={'jr-step' + (glow ? ' jr-glow jt-guidance-glow' : '')}><b className="jts-num">1.3.</b> <a className={'jr-link' + (glow ? ' jt-guidance-glow' : '')} href="https://www.job-room.ch/dashboard/job-seeker" target="jobroom" rel="noopener noreferrer" onClick={onVisit}><b>Job-Room</b></a><b>:</b> <SegSteps id="jr13" text={monthStep(t('jr.pf.flow'), monthLabel)} map={{ month: <b className="jr-month">{monthLabel}</b>, fill: fillName, entered: <b className="jr-bmname">{t('jr.enteredBtn')}</b> }} /></p>}
    {/* 2026-12-02 owner tested on Firefox (iPhone): its bookmarks don't run code the way Safari's do - send them to Safari, no guessed Firefox path */}
    {/* 2026-12-02 owner test: Firefox on the iPhone runs the bookmark, but the hand-over window can't reach Job-Room - so copy the job here, paste it into the bookmark's box */}
    {/* 2026-12-02: Firefox/Chrome get the bookmark from the computer (Sync) - the Safari set-up is hidden there */}
    {!fx && <details className="fd-fold jr-phonefill" open={!used}>
      <summary>{t('jr.pf.setup')}</summary>
      <ol className="jr-phonefill-steps">
        <li>{t('jr.pf.here')} <button type="button" className={copied ? 'btn-secondary' : 'btn btn-glow jt-guidance-glow'} onClick={copy}>{copied ? t('jr.pf.copied') : t('jr.pf.copyCode')}</button></li>
        <li>{fmt('jr.pf.s2', { name: <b>Job-Room fill</b> })}</li>
        <li>{fmt('jr.pf.s3', { name: <b>Job-Room fill</b> })}</li>
      </ol>
    </details>}
  </>
}
