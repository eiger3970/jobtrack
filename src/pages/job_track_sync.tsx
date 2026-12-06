import React, { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import type { ReactNode } from 'react'
import { type Application } from '../lib/orp'
import { isApp } from '../lib/platform'
import { ShieldLink, ShieldIcon } from '../components/security_shield'
import SyncFlow from '../components/sync_flow'
import { merge, baseOf, key, newRoom, newKey, linkFromHash, linkFromText, openLink, type Base, type MergeResult, type SyncLink } from '../lib/jobtrack_sync'
import { adoptProfileFields, saveSnapshot, popSnapshot, snapshots, binRemoved, removedList, restoreRemoved, notePeer, peers, changedSince, ago, type Device, type DeviceKind } from '../lib/jobtrack_sync_safety'
import { deviceId } from '../lib/ai_find'
import { syncLog, syncReport, syncMailto, SYNC_CODES } from '../lib/sync_log'

// 2026-10-14 owner: phone + desktop (also library computers) share one list.
// Computer: Sync -> QR. Phone: Camera -> scan -> the page opens and syncs.
// Owner: "include the image as per file transfer webpage, showing how the
// data is private, only the linking devices is seen".

type Lang = 'en' | 'de' | 'fr'
type Tx = (en: string, de: string, fr: string) => string
interface Quota { target: number; period: 'week' | 'fortnight' | 'month' }
interface Props {
  lang: Lang; apps: Application[]; quota: Quota | null
  setApps: (a: Application[]) => void; setQuota: (q: Quota) => void; onClose: () => void
  onBackup?: () => void   // 2026-12-02 owner: save a backup file before clearing a shared computer
}

// the list as it was right after this device's last sync (see merge rules)
const BASE = 'kworld_jobtrack_sync_base'
export function loadBase(): Base { try { return JSON.parse(localStorage.getItem(BASE) || '{}') } catch { return {} } }
// 2026-12-05: dates as the owner reads them, 15.11.2026
const dmy = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split('-').reverse().join('.') : d
// this device's own copies of the jobs a sync deletes -> Removed (30 days)
function mineRemoved(r: MergeResult, mine: Application[]): Application[] {
  const k = new Set((r.removedApps ?? []).map(key))
  return mine.filter(a => k.has(key(a)))
}
function keepBase(apps: Application[]) { try { localStorage.setItem(BASE, JSON.stringify(baseOf(apps))); localStorage.setItem(SYNC_AT, String(Date.now())) } catch { /* private mode */ } }
function setBase(b: Base) { try { localStorage.setItem(BASE, JSON.stringify(b)) } catch { /* private mode */ } }
// 2026-11-19 owner: a device that has not synced today reminds you before the Job-Room squares
export const SYNC_AT = 'kworld_jobtrack_sync_at'
export function lastSyncAt(): number { try { return Number(localStorage.getItem(SYNC_AT)) || 0 } catch { return 0 } }
// the ORP form details (name, AVS...) travel too, so clearing a library computer loses nothing;
// a device that already has its own keeps them
const ORP_PROFILE = 'kworld_jobtrack_orp_profile'
function readKey(k: string): string | null { try { return localStorage.getItem(k) } catch { return null } }
// 2026-12-05: field by field - a device keeps every detail it has and takes only the ones it lacks (registration date)
const adoptProfile = (p: unknown) => adoptProfileFields(p)

// 2026-10-14 owner: shown like a real passphrase - Capital + number on the first
// word (Scorn5-most-ozone-frisk). The number comes from the room, so both screens match.
const words = (room: string) => {
  const n = [...room].reduce((a, c) => a + c.charCodeAt(0), 0) % 10
  return room.split('0').map((w, i) => (i === 0 ? w[0].toUpperCase() + w.slice(1) + n : w)).join('-')
}


// 2026-11-05 owner: "too much verbose text, just make svg images" - one tick, the job count, then icon + number chips (full wording on tap/hover and for screen readers)
const SV = { viewBox: '0 0 24 24', width: 22, height: 22, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
const ICON_JOIN = <svg {...SV}><path d="M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3 12h6M15 12h6" /></svg>   // git commit: two copies became one
const ICON_BOTH = <svg {...SV}><path d="M6 3v12M15 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0M18 9a9 9 0 0 1-9 9" /></svg>   // git branch: both copies kept
const ICON_MERGE = <svg {...SV}><path d="M15 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0M6 21V9a9 9 0 0 0 9 9" /></svg>   // git merge
const ICON_BIN = <svg {...SV}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>
// 2026-12-05 owner: preview before anything changes - the same picture with each device's count before -> after
function Done({ r, L, before, preview }: { r: MergeResult; L: Tx; before?: { pc: number; phone: number }; preview?: boolean }) {
  // 2026-11-30 owner: "stick with standard git imagery" - merge, branch, commit icons. Earlier: "bottom left shows a weird Y 1" - the meaning was only a mouse hover; a short word now sits next to the count
  const chip = (icon: ReactNode, n: number, label: string, word: string) => <span className="jts-chip" title={label} aria-label={`${label}: ${n}`} role="img">{icon}<b>{n}</b><span className="jts-chip-word">{word}</span></span>
  return (
    <div className="jts-done">
      {preview && before
        ? <p className="jts-done-title jts-preview-title">After you tap Sync: Total {r.apps.length} jobs on both</p>
        : <p className="jts-done-title"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><DoubleTick /></svg> {L('Synced', 'Synchronisiert', 'Synchronisé')} · Total {r.apps.length} jobs</p>}
      {/* 2026-11-10 owner: show the result with images - computer (blue) and phone (green), one arrow each way with its count. 2026-12-01 owner: computer left, phone right (arrows flipped in CSS) */}
      <div className="jts-xfer" role="img" aria-label={`${L('Sent from the computer to the phone', 'Vom Computer an das Telefon gesendet', "Envoyé de l'ordinateur au téléphone")}: ${r.fromComputer}. ${L('Sent from the phone to the computer', 'Vom Telefon an den Computer gesendet', "Envoyé du téléphone à l'ordinateur")}: ${r.fromPhone}`}>
        <span className="jts-xfer-dev jts-xfer-pc"><svg viewBox="0 0 24 24" width="46" height="46" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" /></svg>{before && <span className="jts-xfer-n">Total {before.pc} → {r.apps.length}</span>}</span>
        <span className="jts-xfer-arrows">
          {/* 2026-12-02 owner: computer -> phone row on top, phone -> computer on the bottom */}
          <span className={`jts-xfer-row${r.fromComputer ? '' : ' jts-xfer-zero'}`}><svg viewBox="0 0 48 12" width="64" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M46 6H4M10 1L4 6l6 5" /></svg><b>{r.fromComputer}</b></span>
          <span className={`jts-xfer-row${r.fromPhone ? '' : ' jts-xfer-zero'}`}><b>{r.fromPhone}</b><svg viewBox="0 0 48 12" width="64" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 6h42M38 1l6 5-6 5" /></svg></span>
        </span>
        <span className="jts-xfer-dev jts-xfer-phone"><svg viewBox="0 0 24 24" width="46" height="46" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></svg>{before && <span className="jts-xfer-n">Total {before.phone} → {r.apps.length}</span>}</span>
      </div>
      <div className="jts-chips">
        {(r.joined ?? 0) > 0 && chip(ICON_JOIN, r.joined ?? 0, L('Duplicates joined (same job, date and company)', 'Doppelte zusammengelegt (gleiche Stelle, Datum, Firma)', 'Doublons réunis (même poste, date, entreprise)'), 'duplicates joined')}
        {(r.merged ?? 0) > 0 && chip(ICON_MERGE, r.merged ?? 0, L('Merged automatically (different details changed)', 'Automatisch zusammengeführt (verschiedene Angaben geändert)', 'Fusionné automatiquement (détails différents modifiés)'), 'merged (both devices changed it)')}
        {r.both > 0 && chip(ICON_BOTH, r.both, L('Kept both (changed on both)', 'Beide behalten (auf beiden geändert)', 'Gardé les deux (modifié des deux côtés)'), 'kept both copies')}
        {r.removed > 0 && chip(ICON_BIN, r.removed, L('Deleted (deleted on one device)', 'Gelöscht (auf einem Gerät gelöscht)', 'Supprimé (supprimé sur un appareil)'), (preview ? 'deleted on the other device, Restore button after Sync' : 'moved to Removed, Restore button below') + ((r.removedApps?.length ?? 0) ? ': ' + r.removedApps!.map(a => `${a.company || '?'} - ${a.role || '?'}, ${dmy(a.date)}`).join('; ') : ''))}
      </div>
    </div>
  )
}
// 2026-10-14 owner: the phone app (and a phone browser opened by hand) scans
// the computer's QR itself - the iPhone Camera would open Safari, not the app.
function Scanner({ L, onLink, onTimeout }: { L: Tx; onLink: (l: { room: string; key: string }) => void; onTimeout: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState(false)
  // localhost preview on a computer without a webcam: keep the camera square and the prompt on screen
  const keepPreview = import.meta.env.DEV && window.location.hash.startsWith('#preview=sync')
  // 2026-11-10 owner: the camera needs an automatic prompt saying what to scan; fades after 8 s, ? brings it back
  const [help, setHelp] = useState(true)
  // 2026-11-10 owner: the camera must not sit open forever - a countdown shows bottom right for the last 15 s of 60 s, then the window closes; tap the timer for 60 s more
  const [left, setLeft] = useState<number | null>(null)
  const started = useRef(Date.now())
  useEffect(() => {
    const id = setInterval(() => {
      const secs = 60 - Math.floor((Date.now() - started.current) / 1000)
      setLeft(secs <= 15 ? Math.max(secs, 0) : null)
      if (secs <= 0) { clearInterval(id); if (!keepPreview) onTimeout() }
    }, 500)
    return () => clearInterval(id)
  }, [])
  useEffect(() => { const a = setTimeout(() => setHelp(false), 10000), b = setTimeout(() => setHelp(true), 25000); return () => { clearTimeout(a); clearTimeout(b) } }, [])
  useEffect(() => {
    let stream: MediaStream | null = null, stop = false
    let jsQR: typeof import('jsqr').default | null = null
    import('jsqr').then(m => { jsQR = m.default }).catch(() => {})
    const BD = (window as any).BarcodeDetector
    const detector = BD ? new BD({ formats: ['qr_code'] }) : null
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const found = (text: string) => { const l = linkFromText(text); if (l) { stop = true; onLink(l) } return !!l }
    const tick = async () => {
      if (stop) return
      const v = video.current
      if (v && v.readyState >= 2) {
        if (detector) { try { const r = await detector.detect(v); if (r[0] && found(r[0].rawValue)) return } catch { /* jsQR below */ } }
        if (jsQR && ctx && v.videoWidth) {
          canvas.width = v.videoWidth; canvas.height = v.videoHeight
          ctx.drawImage(v, 0, 0)
          const code = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
          if (code && found(code.data)) return
        }
      }
      setTimeout(tick, 200)
    }
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(s => {
      if (stop) { s.getTracks().forEach(t => t.stop()); return }
      stream = s
      // 2026-11-10 owner: the camera did not zoom - start at 2x where the phone allows it, pinch to change
      try {
        const tr = s.getVideoTracks()[0], cap = (tr.getCapabilities?.() ?? {}) as { zoom?: { min: number; max: number } }
        if (cap.zoom) {
          const clamp = (z: number) => Math.min(cap.zoom!.max, Math.max(cap.zoom!.min, z))
          let cur = clamp(2)
          void tr.applyConstraints({ advanced: [{ zoom: cur } as MediaTrackConstraintSet] })
          let d0 = 0, z0 = cur
          const dist = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
          const el = video.current
          el?.addEventListener('touchstart', e => { if (e.touches.length === 2) { d0 = dist(e); z0 = cur } }, { passive: true })
          el?.addEventListener('touchmove', e => { if (e.touches.length === 2 && d0) { cur = clamp(z0 * dist(e) / d0); void tr.applyConstraints({ advanced: [{ zoom: cur } as MediaTrackConstraintSet] }) } }, { passive: true })
        }
      } catch { /* no zoom on this camera */ }
      if (video.current) { video.current.srcObject = s; void video.current.play() }
      tick()
    }).catch(() => { if (!keepPreview) setErr(true) }) ?? (keepPreview || setErr(true))
    return () => { stop = true; stream?.getTracks().forEach(t => t.stop()) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return err
    ? <p className="jts-lost" style={{ display: 'flex', alignItems: 'center', gap: '.7rem', textAlign: 'left' }}><svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="#ffb020" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}><path d="M2 2l20 20M9 5h5l1.5 2H19a2 2 0 0 1 2 2v8M5 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14" /><path d="M10 10a3.5 3.5 0 0 0 4.5 4.5" /></svg><span><b>{L('No camera?', 'Keine Kamera?', 'Pas de caméra ?')}</b><br />{L('Settings -⁠> JobTrack (or browser) -⁠> Camera -⁠> Allow -⁠> try again.', 'Einstellungen -⁠> JobTrack (oder Browser) -⁠> Kamera -⁠> Erlauben -⁠> nochmals.', 'Réglages -⁠> JobTrack (ou navigateur) -⁠> Appareil photo -⁠> Autoriser -⁠> réessayer.')}</span></p>
    : <div className="jts-cam-wrap"><video ref={video} className="jts-cam" playsInline muted aria-label={L('Camera: point at the QR code on the computer', 'Kamera: auf den QR-Code am Computer richten', "Caméra: visez le code QR de l'ordinateur")} /><svg className="jts-cam-sight" viewBox="0 0 24 24" fill="none" stroke="#00ff41" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path vectorEffect="non-scaling-stroke" d="M5 9V5h4M15 5h4v4M19 15v4h-4M9 19H5v-4" /></svg>{left !== null && <button type="button" className="jts-cam-timer" onClick={() => { started.current = Date.now(); setLeft(null) }} aria-label={L('Camera closes soon. Tap for more time.', 'Kamera schliesst bald. Tippen für mehr Zeit.', "La caméra se ferme bientôt. Touchez pour plus de temps.")}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2 2M9 2h6" /></svg>0:{String(left).padStart(2, '0')}</button>}{help ? <button type="button" className="jts-cam-help" onClick={() => setHelp(false)} aria-label={L('Where to find the QR code: on your computer open kworld.space/jobtrack, tap the blue computer and green phone icon, then scan the QR code', 'Wo der QR-Code ist: am Computer kworld.space/jobtrack öffnen, das Symbol mit blauem Computer und grünem Telefon tippen, dann den QR-Code scannen', "Où trouver le code QR : sur l'ordinateur ouvrez kworld.space/jobtrack, touchez l'icône ordinateur bleu et téléphone vert, puis scannez le code QR")}>
          <span className="jts-help-row"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#4da3ff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" /></svg><b>1.</b><span className="jts-help-txt"><span className="jts-dev-desk">{L('Desktop:', 'Computer:', 'Ordinateur\u202f:')}</span> <code>kworld.space/jobtrack</code></span></span>
          <span className="jts-help-row"><span className="jts-help-btn"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="11" y="2" width="11" height="8" rx="1" stroke="#4da3ff" /><path d="M16.5 10v3m-3 0h6" stroke="#4da3ff" /><rect x="2" y="12" width="6" height="10" rx="1.5" stroke="#00ff41" /><path d="M10 16l2-2m-1-3 2-2" stroke="#00ff41" strokeDasharray="1 3" /></svg></span><b>2.</b><span><span className="jts-dev-desk">{L('Desktop:', 'Computer:', 'Ordinateur\u202f:')}</span> {L('tap this icon', 'dieses Symbol antippen', 'touchez cette icône')}</span></span>
          <span className="jts-help-row"><span className="jts-help-pair"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#00ff41" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5" /><path d="M9 8V6h2M15 8V6h-2M9 14v2h2M15 14v2h-2M10 11h4" /></svg></span><b>3.</b><span><span className="jts-dev-phone">{L('Phone:', 'Telefon:', 'Téléphone\u202f:')}</span> {L('scan the QR code', 'QR-Code scannen', 'scannez le code QR')}</span></span>
        </button> : left === null && <button type="button" className="jts-cam-q" onClick={() => setHelp(true)} aria-label={L('Help', 'Hilfe', 'Aide')}>?</button>}</div>
}

type State = 'start' | 'scan' | 'waiting' | 'syncing' | 'preview' | 'done' | 'lost' | 'cleared' | 'undone'
const onPhone = () => isApp() || /iPhone|iPod|Android/i.test(navigator.userAgent)

// 2026-10-14 owner: library computer -> sync to the phone, then clear it.
// JobTrack only by default; the CV page's data isn't synced, so it's a separate tick.
export function clearComputer(withCv: boolean) {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('kworld_jobtrack') || (withCv && k.startsWith('cvgen-'))) localStorage.removeItem(k)
    sessionStorage.clear()
  } catch { /* private mode - nothing stored anyway */ }
}

// 2026-10-14 owner: the Clear button "could wipe hours of work" - amber, with a
// warning, and a confirm step that says what is safe where. Also offered on the
// main screen after a sync (job_track_backup.tsx), where it can't be missed.
export const SYNCED_KEY = 'kworld_jobtrack_synced'
export function lastSync(): { at: number; n: number } | null {
  try { return JSON.parse(sessionStorage.getItem(SYNCED_KEY) || 'null') } catch { return null }
}
const WARN = <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" /></svg>

export function ClearBox({ L, n, at, onClear, extra }: { L: Tx; n: number; at: number; onClear: () => void; extra?: React.ReactNode }) {
  const [ask, setAsk] = useState(false)
  const time = new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return ask ? (
    <div className="jts-confirm">
      <p className="jts-confirm-title">{WARN}{L('Delete JobTrack from this computer?', 'JobTrack von diesem Computer löschen?', 'Effacer JobTrack de cet ordinateur?')}</p>
      <p>{n === 1 ? L(`Your 1 entry is safe on your phone (synced ${time}). Only this computer's copy is deleted.`, `Ihr 1 Eintrag ist sicher auf Ihrem Telefon (synchronisiert ${time}). Nur die Kopie auf diesem Computer wird gelöscht.`, `Votre 1 entrée est en sécurité sur votre téléphone (synchro ${time}). Seule la copie de cet ordinateur est effacée.`) : L(`Your ${n} entries are safe on your phone (synced ${time}). Only this computer's copy is deleted.`, `Ihre ${n} Einträge sind sicher auf Ihrem Telefon (synchronisiert ${time}). Nur die Kopie auf diesem Computer wird gelöscht.`, `Vos ${n} entrées sont en sécurité sur votre téléphone (synchro ${time}). Seule la copie de cet ordinateur est effacée.`)}</p>
      {extra}
      <div className="jts-confirm-btns">
        <button className="btn-secondary" onClick={() => setAsk(false)}>{L('Keep it', 'Behalten', 'Garder')}</button>
        <button className="jts-clear-amber" onClick={onClear}>{WARN}{L('Yes, clear this computer', 'Ja, Computer leeren', 'Oui, vider cet ordinateur')}</button>
      </div>
    </div>
  ) : (
    <button className="jts-clear-amber" onClick={() => setAsk(true)}>{WARN}{L('Clear JobTrack from this computer', 'JobTrack von diesem Computer löschen', 'Effacer JobTrack de cet ordinateur')}</button>
  )
}

const STEP_IC = [
  'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2', // QR
  'M9 15l6-6M8 11l-2 2a3 3 0 0 0 4 4l2-2M16 13l2-2a3 3 0 0 0-4-4l-2 2',       // link
  'M4 9h13l-4-4M20 15H7l4 4',                                                   // both ways
  '',   // done: <DoubleTick /> (two paths, see SyncSteps)
]
// 2026-12-05 owner picked C: back tick dimmed, offset sideways at the same height
const DoubleTick = () => <><path d="M8 12.5l4.5 4.5L23 6.5" opacity=".45" /><path d="M1 12.5l4.5 4.5L16 6.5" /></>
const STEP_TXT = ['Scan', 'Link', 'Check', 'Synced']
// what this machine is doing now, per step
function nowLine(phone: boolean, step: number, left: number | null, check = false) {
  if (step === 3 && check) return 'Not synced yet.\nTap Sync to realise preview below'   // 2026-12-05 owner's wording
  if (step === 1) return phone ? 'Phone: scan the QR on the computer' : 'Computer: waiting for the phone to scan this QR'
  if (step === 2) return phone ? `Phone: linking to the computer${left !== null ? ` - ${left} s` : ''}` : 'Computer: phone linked, waiting for its jobs'
  if (step === 3) return phone ? 'Phone: jobs sent, the computer is merging' : 'Computer: merging both lists, sending them back'
  return phone ? 'Phone: synced' : 'Computer: synced'
}
const STEP_MS = 1500
function useHeldStep(target: number) {
  const [shown, setShown] = useState(target)
  useEffect(() => {
    if (target < shown) { setShown(target); return }   // a retry starts over at once
    if (target === shown) return
    const id = setTimeout(() => setShown(n => n + 1), STEP_MS)
    return () => clearTimeout(id)
  }, [target, shown])
  return shown
}
function SyncSteps({ phone, step, left, check, action }: { phone: boolean; step: number; left: number | null; check?: boolean; action?: ReactNode }) {
  return (
    <div className="jts-steps" role="status" aria-live="polite">
      <ol>{STEP_TXT.map((label, i) => {
        const n = i + 1, cls = n < step || step === 4 ? 'done' : n === step ? 'now' : ''
        return <li key={label} className={cls}>
          <span className="jts-step-ic"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{i === 3 ? <DoubleTick /> : <path d={STEP_IC[i]} />}</svg></span>
          <span className="jts-step-txt">{label}</span>
        </li>
      })}</ol>
      {action}
      <p className="jts-now">{step < 4 && !check && <span className="jts-spin" />}{nowLine(phone, step, left, check)}</p>
    </div>
  )
}

// 2026-12-05 owner: "not knowing what device to first sync and the fear of losing data" - which devices this one
// synced with and when (amber after a day), its own unsynced changes, Undo, and the Removed list (30 days)
const KIND_NAME: Record<DeviceKind, string> = { computer: 'Computer', phone: 'Phone browser', app: 'App' }
function Safety({ phone, apps, setApps, canUndo, onUndo }: { phone: boolean; apps: Application[]; setApps: (a: Application[]) => void; canUndo: boolean; onUndo: () => void }) {
  const [, redraw] = useState(0)
  const here = phone ? (isApp() ? 'This app' : 'This phone browser') : 'This computer'
  const at = lastSyncAt()
  const changed = changedSince(apps, loadBase())
  const list = Object.values(peers()).sort((x, y) => y.at - x.at)
  const snaps = snapshots()
  const bin = removedList(apps)
  const old = (t: number) => Date.now() - t > 864e5
  return (
    <div className="jts-safety">
      <p className={changed > 0 ? 'jts-safety-amber' : ''}><b>{here}:</b> {at ? `last sync ${ago(at)}` : 'never synced'}{changed > 0 ? ` · ${changed} ${changed === 1 ? 'change' : 'changes'} not synced yet` : ''}</p>
      {list.map((d, i) => <p key={i} className={old(d.at) ? 'jts-safety-amber' : ''}><b>{KIND_NAME[d.kind] ?? 'Device'}:</b> synced with this one {ago(d.at)}{old(d.at) ? ' - sync it too' : ''}</p>)}
      {canUndo && snaps.length > 0 && <button type="button" className="btn-secondary jts-undo" onClick={onUndo}>Undo last sync ({ago(snaps[snaps.length - 1].at)})</button>}
      {bin.length > 0 && <>
        <p className="jts-safety-amber"><b>Removed by sync ({bin.length}):</b> tap Restore to bring a job back (kept 30 days)</p>
        {<ul className="jts-bin">{bin.map(r => <li key={`${r.at}-${r.app.id}`}>
          <span>{r.app.company || '?'} - {r.app.role || '?'}, {dmy(r.app.date)} (removed {ago(r.at)})</span>
          <button type="button" className="btn-secondary" onClick={() => { setApps(restoreRemoved(r, apps)); redraw(n => n + 1) }}>Restore</button>
        </li>)}</ul>}
      </>}
    </div>
  )
}

export default function JobTrackSync({ lang, apps, quota, setApps, setQuota, onClose, onBackup }: Props) {
  const [backedUp, setBackedUp] = useState(false)
  const L: Tx = (en, de, fr) => (lang === 'de' ? de : lang === 'fr' ? fr : en)
  // the phone arrives with #sync=...&e=... from the QR, or scans it (app)
  const [hashLink] = useState(linkFromHash)
  // 2026-12-02 owner: after one failed try the #sync= code stayed in the phone's address, so every refresh rejoined the old,
  // dead session ("no answer from the computer") - the code leaves the address as soon as it is read
  useEffect(() => { if (hashLink) history.replaceState(null, '', window.location.pathname) }, [hashLink])
  const phone = hashLink !== null || onPhone() || (import.meta.env.DEV && /^#preview=sync(phone|lost|scan)$/.test(window.location.hash))
  const [link, setLink] = useState<{ room: string; key: string } | null>(() => hashLink ?? (phone ? null : { room: newRoom(), key: newKey() }))
  const [state, setState] = useState<State>(import.meta.env.DEV && window.location.hash === '#preview=synclost' ? 'lost' : import.meta.env.DEV && window.location.hash === '#preview=syncdone' ? 'done' : import.meta.env.DEV && window.location.hash === '#preview=synccheck' ? 'preview' : hashLink ? 'waiting' : phone ? 'scan' : 'start')
  const [qr, setQr] = useState('')
  const [result, setResult] = useState<MergeResult | null>(() => (import.meta.env.DEV && window.location.hash === '#preview=synccheck' ? ({ apps: new Array(26).fill(null), fromPhone: 3, fromComputer: 0, both: 0, removed: 1, joined: 0, merged: 2 } as unknown as MergeResult) : import.meta.env.DEV && window.location.hash === '#preview=syncdone' ? ({ apps: new Array(35).fill(null), fromPhone: 0, fromComputer: 35, both: 0, removed: 0, joined: 0, merged: 0 } as unknown as MergeResult) : null))
  const [attempt, setAttempt] = useState(0)
  // 2026-11-30 owner: "phone shows a tick, desktop shows no confirmation" - both screens now show the same 4 steps and what
  // this machine is doing right now; the phone counts down its 25 s wait
  const [linked, setLinked] = useState(false)
  const phoneEnd = useRef(Date.now() + 25000)
  const [phoneLeft, setPhoneLeft] = useState(25)
  useEffect(() => {
    if (!phone || state !== 'waiting') return
    phoneEnd.current = Date.now() + 25000
    const id = setInterval(() => setPhoneLeft(Math.max(0, Math.ceil((phoneEnd.current - Date.now()) / 1000))), 500)
    return () => clearInterval(id)
  }, [phone, state, attempt])
  // computer: the QR stays open 30 seconds; a small countdown shows the last minute, then the 'no link' help fades in
  const deskEnd = useRef(Date.now() + 30000)
  const [deskLeft, setDeskLeft] = useState<number | null>(null)
  useEffect(() => {
    if (phone) return
    const id = setInterval(() => {
      const secs = Math.ceil((deskEnd.current - Date.now()) / 1000)
      setDeskLeft(secs <= 60 ? Math.max(secs, 0) : null)
      if (secs <= 0 && !import.meta.env.DEV) setState(st => { if (st === 'start' || st === 'waiting') { failAs('JT-SYNC-07'); return 'lost' } return st })
    }, 500)
    return () => clearInterval(id)
  }, [phone])
  const [withCv, setWithCv] = useState(false)
  // 2026-12-06 owner: every failure gets a code + a report the person can copy or send (src/lib/sync_log.ts)
  const [failCode, setFailCode] = useState(import.meta.env.DEV && window.location.hash === '#preview=synclost' ? 'JT-SYNC-03' : '')
  const [copied, setCopied] = useState(false)
  const failAs = (code: string, d?: string) => { setFailCode(code); setCopied(false); syncLog('FAIL ' + code, d) }
  const side = phone ? (isApp() ? 'app' : 'phone browser') : 'computer'
  const hasCv = (() => { try { return localStorage.getItem('cvgen-data') !== null } catch { return false } })()
  // fresh values inside the socket callbacks
  const appsRef = useRef(apps); appsRef.current = apps
  const quotaRef = useRef(quota); quotaRef.current = quota
  // 2026-12-05 owner (sync fear): the computer works out the result and BOTH screens show it first; nothing changes
  // until Sync is tapped on either device. Before applying, each device snapshots its list (Undo) and puts the jobs
  // the sync deletes into Removed.
  const me: Device = { id: deviceId(), kind: (phone ? (isApp() ? 'app' : 'phone') : 'computer') as DeviceKind }
  const linkRef = useRef<SyncLink | null>(null)
  const pending = useRef<{ r: MergeResult; body: any } | null>(null)
  const [before, setBefore] = useState<{ pc: number; phone: number } | null>(import.meta.env.DEV && window.location.hash === '#preview=synccheck' ? { pc: 23, phone: 26 } : null)
  const [going, setGoing] = useState(false)
  const [undoneN, setUndoneN] = useState(0)
  // computer: apply the pending result and send it to the phone
  function applyHere() {
    const p = pending.current
    if (!p) return
    pending.current = null
    const { r, body } = p
    saveSnapshot(appsRef.current, loadBase())
    binRemoved(mineRemoved(r, appsRef.current))
    setApps(r.apps); keepBase(r.apps)
    if (!quotaRef.current && body.quota) setQuota(body.quota)
    adoptProfile(body.profile)
    notePeer(body.device)
    void linkRef.current?.send('result', { r, quota: quotaRef.current ?? body.quota ?? null, profile: readKey(ORP_PROFILE), device: me })
    syncLog('synced', `${r.apps.length} jobs`)
    setResult(r); setState('done')
    try { sessionStorage.setItem(SYNCED_KEY, JSON.stringify({ at: Date.now(), n: r.apps.length })) } catch { /* private mode */ }
  }
  function tapSync() {
    if (!phone) { applyHere(); return }
    setGoing(true)
    void linkRef.current?.send('go', {})
    // no answer within 15 s: say so - nothing changed on this phone
    setTimeout(() => setState(s => { if (s === 'preview') { failAs('JT-SYNC-06'); return 'lost' } return s }), 15000)
  }
  function undo() {
    const snap = popSnapshot()
    if (!snap) return
    setApps(snap.apps); setBase(snap.base)
    setUndoneN(snap.apps.length); setState('undone')
  }

  // the QR always points at the website, also when shown in the app
  const url = link ? `https://kworld.space/jobtrack#sync=${link.room}&e=${link.key}` : ''
  useEffect(() => {
    if (!phone && url) QRCode.toDataURL(url, { margin: 1, width: 300, color: { dark: '#03020a', light: '#ffffff' } }).then(setQr)
  }, [url, phone])

  useEffect(() => {
    if (!link) return
    // localhost preview only: the relay refuses localhost, so a failed connect would hide the QR
    // 2026-11-16: no developer preview ever joins a real sync (its sample jobs would spread to the other device)
    if (import.meta.env.DEV && window.location.hash.startsWith('#preview=')) return
    let l: SyncLink | null = null, sent = false, gone = false, retry: ReturnType<typeof setTimeout> | undefined, met = false
    const role = phone ? 'phone' : 'computer'
    syncLog('start', `${side}, try ${attempt + 1}`)
    // phone: no answer within 25 s -> say so, offer to try again
    const timer = phone ? setTimeout(() => { if (!gone) setState(s => { if (s === 'done' || s === 'preview' || s === 'undone') return s; failAs(met ? 'JT-SYNC-04' : 'JT-SYNC-03'); return 'lost' }) }, 25000) : undefined
    openLink(link.room, link.key, role, {
      open: () => syncLog('server connected'),
      // computer: the relay closes idle sockets - reconnect quietly, the QR stays valid; the countdown decides when to give up
      lost: why => { syncLog('server lost', why); if (!phone) { if (!gone) retry = setTimeout(() => setAttempt(n => n + 1), 1000) } else setState(s => { if (s === 'done' || s === 'cleared' || s === 'undone') return s; failAs(why.startsWith('handshake') ? 'JT-SYNC-01' : 'JT-SYNC-02', why); return 'lost' }) },
      peers: n => {
        syncLog('devices in room', String(n))
        if (n >= 2) { setLinked(true); met = true }
        if (phone && n >= 2 && !sent && l) {
          sent = true
          setState('syncing')
          void l.send('list', { apps: appsRef.current, base: loadBase(), quota: quotaRef.current, profile: readKey(ORP_PROFILE), device: me })
        }
      },
      msg: (kind, body) => {
        syncLog('received', kind)
        if (!phone && kind === 'list') {
          const r = merge(appsRef.current, loadBase(), body.apps ?? [], body.base ?? {})
          pending.current = { r, body }
          const b = { pc: appsRef.current.length, phone: (body.apps ?? []).length }
          setBefore(b); setResult(r)
          // an older app/page (no device in its list) waits for 'result' only: sync at once, still with snapshot + Removed here
          if (!body.device) { applyHere(); return }
          setState('preview')
          void l?.send('preview', { r, before: b })
        }
        if (!phone && kind === 'go') applyHere()
        if (phone && kind === 'preview') {
          const r: MergeResult = body.r
          if (r.apps.length === 0 && appsRef.current.length === 0) { failAs('JT-SYNC-05'); setState('lost'); return }
          setBefore(body.before); setResult(r); setState('preview')
        }
        if (phone && kind === 'result') {
          const r: MergeResult = body.r
          // 2026-11-10 owner: a first scan showed "Synced" with 0 jobs and the next scans found them - an empty answer to an empty phone is not a success, offer the retry instead
          if (r.apps.length === 0 && appsRef.current.length === 0) { failAs('JT-SYNC-05'); setState('lost'); return }
          syncLog('synced', `${r.apps.length} jobs`)
          saveSnapshot(appsRef.current, loadBase())
          binRemoved(mineRemoved(r, appsRef.current))
          notePeer(body.device)
          setApps(r.apps); keepBase(r.apps)
          if (!quotaRef.current && body.quota) setQuota(body.quota)
          adoptProfile(body.profile)
          setResult(r); setState('done')
          if (hashLink) history.replaceState(null, '', window.location.pathname)
        }
      },
    }).then(x => {
      if (gone) { x.close(); return }
      l = x; linkRef.current = x
    }).catch(e => { syncLog('start failed', String(e?.message || e)); if (phone) { failAs('JT-SYNC-08', String(e?.message || e)); setState('lost') } else if (!gone) retry = setTimeout(() => setAttempt(n => n + 1), 2000) })
    return () => { gone = true; clearTimeout(timer); clearTimeout(retry); l?.close(); if (linkRef.current === l) linkRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link, attempt])

  function close() {
    if (hashLink) history.replaceState(null, '', window.location.pathname)
    onClose()
  }
  function clearHere() {
    setApps([])
    // after React writes the empty list, remove every JobTrack key
    setTimeout(() => { clearComputer(withCv); setState('cleared') }, 0)
  }
  function again() {
    deskEnd.current = Date.now() + 30000
    setState(phone && !hashLink ? 'scan' : phone ? 'waiting' : 'start')
    if (phone && !hashLink) setLink(null)
    setAttempt(a => a + 1)
  }

  const title = phone ? L('Sync with the computer', 'Mit dem Computer synchronisieren', "Synchroniser avec l'ordinateur") : L('Sync with your phone', 'Mit dem Telefon synchronisieren', 'Synchroniser avec votre téléphone')
  // 2026-11-30 owner: "message needs to appear longer than a nanosecond" - link and send take milliseconds, so the bar
  // moves on one step at a time, each step stays at least STEP_MS on screen; the result box waits for the last step
  const target = state === 'done' ? 4 : state === 'syncing' || state === 'preview' ? 3 : linked || (phone && state === 'waiting') ? 2 : 1
  const shown = useHeldStep(target)
  const holding = shown < 4

  let body
  if (state === 'undone') body = (
    <div className="jts-done">
      <p className="jts-done-title">Undone on this {phone ? (isApp() ? 'app' : 'phone') : 'computer'}: back to {undoneN} jobs</p>
      <p className="jts-safety-note">The other device keeps the synced list. The next sync brings both together again - nothing is deleted by it.</p>
    </div>
  )
  else if (state === 'preview' && shown < 3) body = null
  else if (state === 'preview' && result) body = (<>
    <Done r={result} L={L} before={before ?? undefined} preview />
    <p className="jts-both">Computer, phone, app: any order. Changed your mind after Sync? One tap on Undo, on the main screen.</p>
  </>)
  else if (state === 'cleared') body = (
    <div className="jts-done">
      <p className="jts-done-title">{L('This computer is clear', 'Dieser Computer ist leer', 'Cet ordinateur est vidé')}</p>
      <p>{L('Your list is on your phone. Last step: close this browser window.', 'Ihre Liste ist auf Ihrem Telefon. Letzter Schritt: dieses Browserfenster schliessen.', 'Votre liste est sur votre téléphone. Dernière étape: fermez cette fenêtre du navigateur.')}</p>
    </div>
  )
  else if (state === 'done' && holding) body = null   // the steps finish on screen first
  else if (state === 'done' && result) body = (<>
    <Done r={result} L={L} />
    {snapshots().length > 0 && <button type="button" className="btn-secondary jts-undo" onClick={undo}>Undo this sync</button>}
    {phone && hashLink && !isApp() && <p className="jts-app-line">{L('This synced the browser. Using the JobTrack app? Sync from inside the app.', 'Synchronisiert wurde der Browser. JobTrack-App? In der App synchronisieren.', "Le navigateur est synchronisé. Vous utilisez l'app JobTrack\u202f? Synchronisez depuis l'app.")}</p>}
    {!phone && <div className="jts-shared">
      <p className="jts-step">{L('Shared or library computer? Clear it now:', 'Fremder oder Bibliotheks-Computer? Jetzt leeren:', 'Ordinateur partagé ou de bibliothèque? Videz-le maintenant:')}</p>
      {/* 2026-12-02 owner: backup first, so hard-won data is never lost - Clear only shows once the backup file is saved */}
      {onBackup && <button type="button" className={backedUp ? 'btn-secondary' : 'btn btn-glow jt-guidance-glow'} onClick={() => { onBackup(); setBackedUp(true) }}>{backedUp ? L('Backup file saved', 'Sicherungsdatei gespeichert', 'Fichier de sauvegarde enregistré') : L('1. Save backup file', '1. Sicherungsdatei speichern', '1. Enregistrer le fichier de sauvegarde')}</button>}
      {(!onBackup || backedUp) && <ClearBox L={L} n={result.apps.length} at={Date.now()} onClear={clearHere}
        extra={hasCv && <label className="jts-check"><input type="checkbox" checked={withCv} onChange={e => setWithCv(e.target.checked)} />{L('Also my CV from the CV page (not synced - download it first)', 'Auch meinen Lebenslauf von der CV-Seite (nicht synchronisiert - zuerst herunterladen)', 'Aussi mon CV de la page CV (non synchronisé - téléchargez-le avant)')}</label>} />}
    </div>}
  </>)
  else if (state === 'lost') body = (
    <div className="jts-lost">
      {/* 2026-11-30 owner: "the message is unclear, users need to be clear what the machine is doing" - the head says what happened on THIS machine */}
      <p className="jts-lost-head jts-lost-say" role="status"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#ffb020" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l10 18H2L12 3zM12 10v5M12 18h.01" /></svg><span>{phone ? 'Phone: no answer from the computer - nothing was synced' : 'Computer: the QR closed after 30 s - no phone linked, nothing was synced'}</span></p>
      {/* 2026-12-06 owner: capture the error - code on screen, report copied or sent in one tap */}
      <div className="jts-report">
        <p className="jts-report-code"><b>{failCode || 'JT-SYNC'}</b>{SYNC_CODES[failCode] ? ': ' + SYNC_CODES[failCode] : ''}</p>
        <div className="jts-report-btns">
          <button type="button" className="btn-secondary" onClick={() => { void navigator.clipboard?.writeText(syncReport(side, failCode, window.location.host || 'app')).then(() => setCopied(true)) }}>{copied ? 'Report copied' : 'Copy report'}</button>
          <a className="btn-secondary" href={syncMailto(failCode, syncReport(side, failCode, window.location.host || 'app'))}>Send to developer</a>
        </div>
      </div>
      {/* 2026-11-10 owner: an image before 1. and 2., the text folded up by default */}
      {phone ? <div className="jts-hint"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#4da3ff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" /><rect x="8" y="6" width="3" height="3" /><rect x="13" y="6" width="3" height="3" /><rect x="8" y="11" width="3" height="3" /><path d="M13 11h3v3" /></svg><b className="jts-num">1.</b><p>{L('Computer: is the QR still open? It closes after 30 s - New QR there, then scan again', 'Computer -> kworld.space/jobtrack -> Sync Telefon + Computer: ist der QR noch offen?', 'Ordinateur -> kworld.space/jobtrack -> Sync téléphone + ordinateur: le QR est-il encore ouvert?')}</p></div> : <div className="jts-hint"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#00ff41" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5" /><path d="M9 8V6h2M15 8V6h-2M9 14v2h2M15 14v2h-2M10 11h4" /></svg><b className="jts-num">1.</b><p>Phone: open the camera first, then tap New QR below and scan it at once</p></div>}
      {/* 2026-12-02 owner: sync only worked after both browsers were refreshed and the phone browser restarted - say so first */}
      <div className="jts-hint"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#ffb020" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg><p><b>{L('Refresh, then restart', 'Neu laden, dann neu starten', 'Actualisez, puis redémarrez')}</b><br />{L('1. refresh JobTrack on the phone and on the computer', '1. JobTrack auf Handy und Computer neu laden', '1. actualisez JobTrack sur le téléphone et sur l’ordinateur')}<br />{L('2. still failing: close the phone browser completely, open it again', '2. geht es noch nicht: Handy-Browser ganz schließen, wieder öffnen', '2. toujours pas : fermez complètement le navigateur du téléphone, rouvrez-le')}</p></div>
      <div className="jts-hint"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#00ff41" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0" /><circle cx="12" cy="19.5" r="1" /></svg><b className="jts-num">2.</b><p><b>{L('Cable or Wi-Fi', 'Kabel oder WLAN', 'Câble ou Wi-Fi')}</b><br />{L('cable: unplug, plug back in firmly', 'Kabel: ausstecken, fest wieder einstecken', 'câble: débranchez, rebranchez bien')}<br />{L('Wi-Fi: off and on again, on both devices', 'WLAN: aus und wieder ein, auf beiden Geräten', 'Wi-Fi: désactivez puis réactivez, sur les deux appareils')}</p></div>
      <button className="btn btn-glow" onClick={again} aria-label={L('Try again', 'Nochmals versuchen', 'Réessayer')}><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.5-5.8M20 4v5h-5" /></svg><span className="jts-again-txt">{phone ? 'Try again' : 'New QR'}</span></button>
    </div>
  )
  else if (phone && !link) body = <>
      {/* 2026-11-10 owner: no button - the camera opens by itself, in a large square; no text */}
      <div className="jts-pic" role="img" aria-label={L('Computer shows a QR code, phone scans it', 'Computer zeigt einen QR-Code, Telefon scannt ihn', "L'ordinateur affiche un code QR, le téléphone le scanne")}>
        <svg viewBox="0 0 24 24" fill="none" stroke="#4da3ff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" /><rect x="8" y="6" width="3" height="3" /><rect x="13" y="6" width="3" height="3" /><rect x="8" y="11" width="3" height="3" /><path d="M13 11h3v3" /></svg>
        <svg className="jts-pic-arrow" viewBox="0 0 24 24" fill="none" stroke="#f0eeff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4" /></svg>
        <svg viewBox="0 0 24 24" fill="none" stroke="#00ff41" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5" /><path d="M9 8V6h2M15 8V6h-2M9 14v2h2M15 14v2h-2M10 11h4" /></svg>
      </div>
      <Scanner L={L} onLink={l => { setLink(l); setState('waiting') }} onTimeout={close} />
    </>
  else if (phone) body = null   // 2026-11-30 owner: the tick here read as 'done' while still linking - the steps above say it now
  else body = (<>
    {/* 2026-11-10 owner: the computer window follows the phone app: pictures, the QR in the big square, almost no words */}
<div className="jts-pic" role="img" aria-label={L('Computer shows a QR code, phone scans it', 'Computer zeigt einen QR-Code, Telefon scannt ihn', "L'ordinateur affiche un code QR, le téléphone le scanne")}>
        <svg viewBox="0 0 24 24" fill="none" stroke="#4da3ff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" /><rect x="8" y="6" width="3" height="3" /><rect x="13" y="6" width="3" height="3" /><rect x="8" y="11" width="3" height="3" /><path d="M13 11h3v3" /></svg>
        <svg className="jts-pic-arrow" viewBox="0 0 24 24" fill="none" stroke="#f0eeff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4" /></svg>
        <svg viewBox="0 0 24 24" fill="none" stroke="#00ff41" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5" /><path d="M9 8V6h2M15 8V6h-2M9 14v2h2M15 14v2h-2M10 11h4" /></svg>
      </div>
    {/* 2026-12-01 owner: users must know sync goes both ways - the newer phone updates the computer too (two-way arrow above + this line) */}
    {/* 2026-12-05 owner: sync fear - say order does not matter and nothing is lost */}
    <p className="jts-both">Computer, phone, app: sync them in any order, as often as you like. Nothing is lost: you see the result first, and after Sync an Undo button waits on the main screen.</p>
    <div className="jts-qr-wrap">{qr ? <img className="jts-qr" src={qr} alt={L('QR code to sync', 'QR-Code zum Synchronisieren', 'Code QR pour synchroniser')} /> : <div className="jts-qr" />}{deskLeft !== null && state !== 'syncing' && <button type="button" className="jts-cam-timer" onClick={() => { deskEnd.current = Date.now() + 30000; setDeskLeft(null) }} aria-label={L('QR code closes soon. Click for more time.', 'QR-Code schliesst bald. Klicken für mehr Zeit.', "Le code QR se ferme bientôt. Cliquez pour plus de temps.")}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2 2M9 2h6" /></svg>0:{String(deskLeft).padStart(2, '0')}</button>}</div>
    <p className="jts-qr-line"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#00ff41" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5" /><path d="M9 8V6h2M15 8V6h-2M9 14v2h2M15 14v2h-2M10 11h4" /></svg><span><span className="jts-dev-phone">{L('Phone:', 'Telefon:', 'Téléphone\u202f:')}</span> {L('scan this QR code', 'diesen QR-Code scannen', 'scannez ce code QR')}</span></p>
    {/* 2026-11-16 owner: the iPhone Camera opens Safari, so the app was never synced - app users scan from inside the app */}
    <p className="jts-app-line">{L('JobTrack app: scan from inside the app, not with the phone camera', 'JobTrack-App: in der App scannen, nicht mit der Telefonkamera', "App JobTrack\u202f: scannez depuis l'app, pas avec l'appareil photo du téléphone")}</p>
    {state === 'syncing' && <p className="jts-wait" role="status"><span className="jts-spin" /></p>}
    {/* greyed out on purpose: nothing may be cleared before the list is safe on the phone; it unlocks after the sync */}
    <button className="jts-clear-amber jts-clear-wait" disabled title={L('Unlocks after the sync', 'Wird nach dem Sync freigeschaltet', 'Se débloque après la synchro')}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>{L('Clear this computer', 'Computer leeren', 'Vider cet ordinateur')}</button>
  </>)

  return (
    <div className="modal" onClick={close}>
      <div className="modal-content jts-panel" aria-label={title} onClick={e => e.stopPropagation()}>
        {state !== 'cleared' && state !== 'lost' && state !== 'undone' && !(phone && state === 'scan') && <SyncSteps phone={phone} step={shown} left={phone && shown === 2 && state === 'waiting' ? phoneLeft : null} check={state === 'preview' && !going}
          // 2026-12-05 owner: glowing Sync button right under the 4 step icons, above "Not synced yet"
          action={state === 'preview' && result && shown >= 3 ? <button type="button" className="btn btn-glow jt-guidance-glow jts-sync-go" disabled={going} onClick={tapSync}>{going ? <><span className="jts-spin" /> Syncing</> : 'Sync'}</button> : undefined} />}
                {body}
        {(state === 'start' || state === 'scan' || state === 'done' || state === 'undone' || state === 'lost') && <Safety phone={phone} apps={apps} setApps={setApps} canUndo={state !== 'done'} onUndo={undo} />}
        {state !== 'cleared' && <>
          {/* 2026-10-14 owner: same picture as /transfer - shared component, relay variant */}
          {state !== 'lost' && <p className="jts-report-link"><a href={syncMailto('', syncReport(side, '', window.location.host || 'app'))}>Sync problem? Send report</a></p>}
          <p className="jts-private"><ShieldLink topic="transfers" iconOnly className="jts-private-link"><ShieldIcon size={22} />{L('Private and secure', 'Privat und sicher', 'Privé et sécurisé')}</ShieldLink></p>
          {link && state !== 'lost' && <p className="jts-match"><ShieldLink topic="transfers" point="words" iconOnly className="jts-words-link"><code className="jts-words">{words(link.room)}</code></ShieldLink></p>}
          <SyncFlow variant="relay" className="trx-flow jts-flow"
            label={L('The lock key lives only on your phone and computer. Our server passes the list on, locked, and sees only that two devices linked.', 'Der Schlüssel liegt nur auf Telefon und Computer. Unser Server reicht die Liste verschlossen weiter und sieht nur, dass zwei Geräte verbunden sind.', "La clé n'existe que sur votre téléphone et votre ordinateur. Notre serveur transmet la liste verrouillée et voit seulement que deux appareils sont liés.")}
            lockTip={L('The secret key - tap to learn about passphrases', 'Der geheime Schlüssel - tippen, mehr über Passphrasen', 'La clé secrète - touchez pour en savoir plus')}
            onLock={() => window.open('/passphrase#why', '_blank', 'noopener')} />
                  </>}
        
      </div>
    </div>
  )
}

// 2026-12-05 owner: "Every sync can be undone, but how? ... make it easy, give it to them, don't make user think" -
// one line on the main screen after a sync: Undo in one tap (7 days), and Restore when a sync removed something.
export function SyncUndoLine({ apps, setApps, onOpenSync }: { apps: Application[]; setApps: (a: Application[]) => void; onOpenSync: () => void }) {
  // 2026-12-06 owner: "Last sync 5 min ago Undo it messes up the phone app layout ... not always there" - now one small
  // undo icon after the Sync icon, only for 24 h after a sync; tapping asks first. Undo stays in the Sync window for 7 days.
  const [msg, setMsg] = useState('')
  const snaps = snapshots()
  const demo = import.meta.env.DEV && window.location.hash === '#preview=syncundo'
  const last = demo ? { at: Date.now() - 600000, apps: [], base: {} } : snaps[snaps.length - 1]
  const recent = !!last && Date.now() - last.at < 864e5
  const bin = demo ? [{ at: Date.now(), app: apps[0] }] : removedList(apps)
  useEffect(() => { if (!msg) return; const id = setTimeout(() => setMsg(''), 6000); return () => clearTimeout(id) }, [msg])
  if (!msg && !recent && !bin.length) return null
  function undoIt() {
    if (!window.confirm(`Undo the sync from ${ago(last.at)}? This device goes back to ${last.apps.length} jobs.`)) return
    const snap = popSnapshot()
    if (!snap) return
    setApps(snap.apps); setBase(snap.base)
    setMsg(`Sync undone: ${snap.apps.length} jobs`)
  }
  return (
    <span className="jt-sync-undo" role="status">
      {msg ? <span className="jt-sync-undo-msg">{msg}</span> : <>
        {recent && <button type="button" className="jt-sync-undo-btn" onClick={undoIt} title={`Undo last sync (${ago(last.at)})`} aria-label={`Undo last sync (${ago(last.at)})`}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
        </button>}
        {recent && <span className="jt-sync-undo-ago"><span className="jt-sync-undo-word">Synced </span>{ago(last.at)}</span>}
        {bin.length > 0 && <button type="button" className="jt-sync-undo-btn" onClick={onOpenSync} title={`Removed by sync: ${bin.length} - Restore`} aria-label={`Removed by sync: ${bin.length} - Restore`}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 14h10l1-14" /></svg>
          <span className="jt-sync-undo-n">{bin.length}</span>
        </button>}
      </>}
    </span>
  )
}
