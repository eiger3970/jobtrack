// 2026-10-14 owner: "I work between phone and desktop, so that messes up
// jobtrack" - each browser kept its own list. Sync = the computer shows a QR,
// the phone scans it, both lists become one. Works on a library computer too
// (just the web page, nothing to install).
// The list goes through the transfer-signal introducer, locked (AES-256-GCM)
// with a key that travels only inside the QR (#e=, never sent over a network).
// The server sees locked data and that two devices linked - nothing else.
import { type Application } from './orp'
import { EFF_BY_LEN } from '../pages/passphrase_words'

export const SIGNAL = import.meta.env.DEV && new URLSearchParams(window.location.search).has('localsig')
  ? 'ws://localhost:8787/room/'
  : 'wss://transfer-signal.kinhswch-cloudflare.workers.dev/room/'

// ── Merge ──
// Owner rule: never lose data > never duplicate. Each device keeps the list as
// it was right after its last sync (its "base"). Per entry:
//  - same on both sides -> one
//  - only one side changed it since its last sync -> that side's version
//  - both changed it -> merged field by field against the last sync (2026-10-14 owner:
//    "can this be auto merged?"); Keep Both only when the SAME field changed differently
//  - one side deleted it, the other didn't touch it -> deleted
//  - one side deleted it, the other changed it -> kept
export type Base = Record<number, string>
export const baseOf = (apps: Application[]): Base => Object.fromEntries(apps.map(a => [a.id, key(a)]))
// field order doesn't matter - sorted keys
export function key(a: Application): string {
  return JSON.stringify(Object.keys(a).sort().map(k => [k, (a as any)[k] ?? '']).filter(([, v]) => v !== ''))
}

// 2026-11-30 owner: after a sync both screens went black - the merge below drops empty fields, so a job lost cv/cover
// and JobTrack Pro's a.cv.trim() crashed. Every job keeps the basic text fields, empty or not.
const BASIC = ['company', 'role', 'date', 'status', 'cv', 'cover', 'nextDate', 'notes'] as const
export function withBasics<T extends Application>(a: T): T {
  const o = a as any
  return BASIC.every(k => typeof o[k] === 'string') ? a : { ...a, ...Object.fromEntries(BASIC.map(k => [k, typeof o[k] === 'string' ? o[k] : o[k] == null ? '' : String(o[k])])) }
}

// removedApps: the jobs this sync deletes (deleted on the other device) - each device puts its own copy in Removed
export interface MergeResult { apps: Application[]; fromPhone: number; fromComputer: number; both: number; removed: number; merged: number; joined: number; removedApps?: Application[] }

// the entry as it was at the last sync (key() is sorted [field, value] pairs)
function unkey(k: string | undefined): Record<string, unknown> | null {
  if (k === undefined) return null
  try { return Object.fromEntries(JSON.parse(k)) } catch { return null }
}

// 3-way per field: one side changed it -> take that side; both changed it the same way -> fine;
// both changed it differently -> null (caller keeps both)
function fieldMerge(base: Record<string, unknown>, p: Application, q: Application): Application | null {
  const out: Record<string, unknown> = {}
  const keys = new Set([...Object.keys(base), ...Object.keys(p), ...Object.keys(q)])
  for (const k of keys) {
    const b = base[k] ?? '', pv = (p as any)[k] ?? '', qv = (q as any)[k] ?? ''
    const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y)
    if (same(pv, qv)) out[k] = pv
    else if (same(pv, b)) out[k] = qv
    else if (same(qv, b)) out[k] = pv
    else return null
  }
  for (const k of Object.keys(out)) if (out[k] === '') delete out[k]
  return withBasics({ ...(out as unknown as Application), id: p.id })
}

// every detail from p; a detail p lacks comes from q (never lose data)
function fillGaps(p: Application, q: Application): Application {
  const o: Record<string, unknown> = { ...(q as any), ...(p as any) }
  for (const k of Object.keys(q)) { const pv = (p as any)[k]; if (pv === undefined || pv === null || pv === '') o[k] = (q as any)[k] }
  return withBasics({ ...(o as unknown as Application), id: p.id })
}

export function merge(pc: Application[], pcBase: Base, phone: Application[], phoneBase: Base): MergeResult {
  // 2026-11-16 owner (35 jobs on the computer, 0 in a freshly installed app, sync moved 0): a device whose whole list is
  // empty but whose last-sync record is not has lost its storage (reinstall, cleared data) - it did not delete every job.
  // Its record is ignored, so the other side's jobs are copied to it instead of deleted everywhere. Never lose data.
  if (phone.length === 0 && Object.keys(phoneBase).length > 0) phoneBase = {}
  if (pc.length === 0 && Object.keys(pcBase).length > 0) pcBase = {}
  const P = new Map(pc.map(a => [a.id, a]))
  const Q = new Map(phone.map(a => [a.id, a]))
  const ids = [...new Set([...P.keys(), ...Q.keys()])]
  const out: Application[] = []
  let fromPhone = 0, fromComputer = 0, both = 0, removed = 0, merged = 0
  const removedApps: Application[] = []
  let nextId = Math.max(Date.now(), ...ids) + 1
  for (const id of ids) {
    const p = P.get(id), q = Q.get(id)
    const pChanged = p ? pcBase[id] !== key(p) : id in pcBase
    const qChanged = q ? phoneBase[id] !== key(q) : id in phoneBase
    if (p && q) {
      if (key(p) === key(q)) out.push(p)
      // 2026-12-02 owner (3 devices): app synced 20 entered to the computer, then the phone website (16, untouched since its
      // last sync) set the computer back to 16 - neither side had changed the job, the phone was just behind. When neither
      // side changed it, nothing is lost: each detail keeps whichever side has it (computer's if both differ).
      else if (!pChanged && !qChanged) { out.push(fillGaps(p, q)); merged++ }
      else if (!pChanged) { out.push(q); fromPhone++ }
      else if (!qChanged) { out.push(p); fromComputer++ }
      else {
        // a common starting point is needed to tell who changed what
        const base = pcBase[id] !== undefined && pcBase[id] === phoneBase[id] ? unkey(pcBase[id]) : null
        const m = base ? fieldMerge(base, p, q) : null
        if (m) { out.push(m); merged++ }
        else { out.push(p, { ...q, id: nextId++ }); both++ }
      }
    } else if (p) {
      // the phone had it and deleted it, the computer didn't touch it -> gone
      if (id in phoneBase && !pChanged) { removed++; removedApps.push(p) }
      else { out.push(p); if (!(id in phoneBase)) fromComputer++ }
    } else if (q) {
      if (id in pcBase && !qChanged) { removed++; removedApps.push(q) }
      else { out.push(q); if (!(id in pcBase)) fromPhone++ }
    }
  }
  const d = dedupe(out)
  return { apps: d.apps, fromPhone, fromComputer, both, removed, merged, joined: d.joined, removedApps }
}

// 2026-10-14 owner: "merging could cause a big mess of 35 hard to find job duplicates
// ... can this not be auto checked?" Same job = same date + company + role (case,
// accents, spaces, "100%" ignored). Copies are joined: empty fields filled from the
// other copy; a different value for the same detail goes into the notes - never lost.
const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\d+\s*([-–—]\s*\d+\s*)?%/g, '').replace(/[^a-z0-9]+/g, '')
// 2026-10-25 owner: 6 of 41 jobs stayed doubled - the same job saved twice with small differences
// (en dash vs hyphen in "50-100%", "Un(e) Serveur(euse)" vs "Serveur(euse)", a shorter company name,
// "d'Android" vs "Android", a trimmed city list). Same date, similar company and similar role = same job.
const FILLER = new Set(['une', 'der', 'die', 'das', 'les', 'des', 'und', 'and', 'the', 'saison', 'wintersaison', 'sommersaison', 'winter', 'hiver', 'season', 'sommer', 'summer', 'team', 'group', 'groupe', 'gmbh', 'sagl', 'cdi', 'cdd'])
const words = (x: string) => new Set(x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\d+\s*([-–—]\s*\d+\s*)?%/g, ' ').replace(/[^a-z]+/g, ' ').split(' ')
  .filter(w => w.length >= 3 && !FILLER.has(w)))
function alike(a: string, b: string, needSubset: boolean): boolean {
  if (norm(a) === norm(b)) return true
  const x = words(a), y = words(b)
  if (!x.size || !y.size) return false
  const [small, big] = x.size <= y.size ? [x, y] : [y, x]
  const shared = [...small].filter(w => big.has(w)).length
  if (shared === small.size && (small.size >= 2 || !needSubset)) return true   // the shorter name sits inside the longer
  return shared / new Set([...x, ...y]).size >= 0.6
}
const sameJob = (a: Application, b: Application) => a.date === b.date && !!norm(a.company) && alike(a.company, b.company, false) && alike(a.role, b.role, true)
const SKIP = new Set(['id', 'notes'])
function filled(a: Application) { return Object.entries(a).filter(([k, v]) => !SKIP.has(k) && v !== '' && v !== undefined && v !== null).length }

export function dedupe(apps: Application[]): { apps: Application[]; joined: number } {
  const out: Application[] = []
  let joined = 0
  for (const a of apps) {
    const first = out.find(x => sameJob(x, a))
    if (!first) { out.push(a); continue }
    // keep the fuller copy, fill its gaps from the other
    const [keep, other] = filled(a) > filled(first) ? [a, first] : [first, a]
    const m: Record<string, unknown> = { ...keep }
    const extra: string[] = []
    for (const [f, v] of Object.entries(other)) {
      if (SKIP.has(f) || v === '' || v === undefined || v === null) continue
      const cur = m[f]
      if (cur === '' || cur === undefined || cur === null) m[f] = v
      else if (f === 'company' || f === 'role') continue // only the spelling differs: they matched as the same job
      else if (JSON.stringify(cur) !== JSON.stringify(v)) extra.push(`${f} = ${v}`)
    }
    const notes = [keep.notes, other.notes && other.notes !== keep.notes ? other.notes : '', extra.length ? `Other copy: ${extra.join(', ')}` : ''].filter(Boolean).join('\n')
    out[out.indexOf(first)] = { ...(m as unknown as Application), notes }
    joined++
  }
  return { apps: out, joined }
}

// ── Link ──
const SHORT = [3, 4, 5].flatMap(n => EFF_BY_LEN[n] ?? [])
// room = 4 EFF words joined by 0 (the introducer takes [a-z0-9] only)
export const newRoom = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), n => SHORT[n % SHORT.length]).join('0')
const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const b64uEnc = (b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export const newKey = () => b64uEnc(crypto.getRandomValues(new Uint8Array(32)))
// a scanned QR (app) or this page's own address (phone browser)
export function linkFromText(t: string): { room: string; key: string } | null {
  const m = /[#&]sync=([a-z0-9]{10,40})&e=([A-Za-z0-9_-]{43})/.exec(t)
  return m ? { room: m[1], key: m[2] } : null
}
export const linkFromHash = () => linkFromText(window.location.hash)

const enc = new TextEncoder()
async function importKey(raw: string) { return crypto.subtle.importKey('raw', b64u(raw), 'AES-GCM', false, ['encrypt', 'decrypt']) }
async function seal(k: CryptoKey, text: string, aad: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, k, enc.encode(text)))
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12)
  return b64uEnc(out)
}
async function unseal(k: CryptoKey, s: string, aad: string): Promise<string> {
  const b = b64u(s)
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: enc.encode(aad) }, k, b.subarray(12)))
}

// the introducer drops messages over 64,000 characters
const PART = 48000

export interface SyncLink { send: (kind: string, body: unknown) => Promise<void>; close: () => void }

// Joins the room; onPeers(n) = how many browsers are in it, onMsg = a whole
// unlocked message. A message that fails to unlock (wrong key) is dropped.
export async function openLink(room: string, rawKey: string, role: 'computer' | 'phone', on: {
  open: () => void; peers: (n: number) => void; msg: (kind: string, body: any) => void; lost: (why: string) => void
}): Promise<SyncLink> {
  const k = await importKey(rawKey)
  const ws = new WebSocket(SIGNAL + room + '?role=' + role)
  let alive = true, failed = false
  const parts = new Map<string, string[]>()
  const fail = (why: string) => { if (alive && !failed) { failed = true; on.lost(why) } }   // error + close both fire: report once
  // 2026-11-30 owner (Firefox): sync hung with a blank WS status until Firefox restarted. Firefox opens one WebSocket to a
  // host at a time, so one stuck handshake queues every newer one behind it. A handshake not done in 6 s is cancelled.
  const opening = setTimeout(() => { if (ws.readyState === WebSocket.CONNECTING) { try { ws.close() } catch { /* gone */ } fail('handshake over 6 s') } }, 6000)
  ws.onopen = () => { clearTimeout(opening); on.open() }
  ws.onerror = () => { clearTimeout(opening); fail('socket error') }
  ws.onclose = ev => { clearTimeout(opening); fail(`closed ${ev.code}${ev.reason ? ' ' + ev.reason : ''}`) }
  ws.onmessage = async ev => {
    let m: any
    try { m = JSON.parse(ev.data) } catch { return }
    if (m.type === 'peers') { on.peers(m.n); return }
    if (m.type !== 'js' || typeof m.id !== 'string') return
    const got = parts.get(m.id) ?? []
    got[m.i] = m.d
    parts.set(m.id, got)
    if (got.filter(x => x !== undefined).length !== m.n) return
    parts.delete(m.id)
    try {
      const { kind, body } = JSON.parse(await unseal(k, got.join(''), room))
      on.msg(kind, body)
    } catch { /* not ours / wrong key */ }
  }
  return {
    async send(kind, body) {
      const s = await seal(k, JSON.stringify({ kind, body }), room)
      const id = b64uEnc(crypto.getRandomValues(new Uint8Array(6)))
      const n = Math.ceil(s.length / PART) || 1
      for (let i = 0; i < n; i++) ws.send(JSON.stringify({ type: 'js', id, i, n, d: s.slice(i * PART, (i + 1) * PART) }))
    },
    close() { alive = false; clearTimeout(opening); try { ws.close() } catch { /* gone */ } },
  }
}
