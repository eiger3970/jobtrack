// 2026-12-05 owner: "This is the user awkwardness with syncing, not knowing what device to first sync and the fear of
// losing data." Order never mattered (the merge gives the same result either way); this file makes every sync safe
// to try and easy to read:
//  - a snapshot of this device's list before every sync, last 5 kept -> "Undo last sync"
//  - a job a sync deletes here (deleted on the other device) goes to Removed, restorable for 30 days
//  - each device remembers the devices it synced with and when -> "App: 3 days ago" on the sync screen
// Everything stays in this browser / app (kworld_ keys, mirrored natively in the app). Nothing goes to a server.
import { type Application } from './orp'
import { type Base, key } from './jobtrack_sync'

const SNAPS = 'kworld_jobtrack_sync_snapshots'
const BIN = 'kworld_jobtrack_removed'
const PEERS = 'kworld_jobtrack_peers'
const KEEP_SNAPS = 5
const BIN_DAYS = 30

function read<T>(k: string, fallback: T): T {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : fallback } catch { return fallback }
}
// a full browser store must not stop a sync: drop the oldest entries until it fits
function writeList<T>(k: string, list: T[]): void {
  for (let l = list; ; l = l.slice(1)) {
    try { if (l.length) localStorage.setItem(k, JSON.stringify(l)); else localStorage.removeItem(k); return } catch { if (!l.length) return }
  }
}

// ── Snapshots + Undo ──
export interface Snapshot { at: number; apps: Application[]; base: Base }
export const snapshots = (): Snapshot[] => read<Snapshot[]>(SNAPS, [])
export function saveSnapshot(apps: Application[], base: Base): void {
  writeList(SNAPS, [...snapshots(), { at: Date.now(), apps, base }].slice(-KEEP_SNAPS))
}
// the newest snapshot, taken off the list (undo twice = two syncs back)
export function popSnapshot(): Snapshot | null {
  const s = snapshots()
  const last = s.pop() ?? null
  writeList(SNAPS, s)
  return last
}

// ── Removed (30 days) ──
export interface Removed { at: number; app: Application }
export function removedList(current: Application[]): Removed[] {
  const cut = Date.now() - BIN_DAYS * 864e5
  const have = new Set(current.map(a => key(a)))
  const all = read<Removed[]>(BIN, [])
  const keep = all.filter(r => r.at >= cut)
  if (keep.length !== all.length) writeList(BIN, keep)
  // back in the list already (undo, or the same job came back) - not shown
  return keep.filter(r => !have.has(key(r.app)))
}
export function binRemoved(apps: Application[]): void {
  if (!apps.length) return
  const now = Date.now()
  writeList(BIN, [...read<Removed[]>(BIN, []), ...apps.map(app => ({ at: now, app }))])
}
// restore one: it leaves Removed; a clashing id gets a new one so nothing is overwritten
export function restoreRemoved(r: Removed, current: Application[]): Application[] {
  writeList(BIN, read<Removed[]>(BIN, []).filter(x => !(x.at === r.at && x.app.id === r.app.id)))
  const clash = current.some(a => a.id === r.app.id)
  return [...current, clash ? { ...r.app, id: Math.max(Date.now(), ...current.map(a => a.id)) + 1 } : r.app]
}

// ── Devices ──
export type DeviceKind = 'computer' | 'phone' | 'app'
export interface Device { id: string; kind: DeviceKind }
export interface Peer { kind: DeviceKind; at: number }
export const peers = (): Record<string, Peer> => read<Record<string, Peer>>(PEERS, {})
export function notePeer(d: Device | undefined): void {
  if (!d || typeof d.id !== 'string' || !d.id) return
  try { localStorage.setItem(PEERS, JSON.stringify({ ...peers(), [d.id]: { kind: d.kind, at: Date.now() } })) } catch { /* private mode */ }
}
// jobs added, changed or deleted on this device since its last sync
export function changedSince(apps: Application[], base: Base): number {
  const ids = new Set(apps.map(a => a.id))
  return apps.filter(a => base[a.id] !== key(a)).length + Object.keys(base).filter(id => !ids.has(Number(id))).length
}
export function ago(at: number): string {
  const m = Math.round((Date.now() - at) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  return d === 1 ? '1 day ago' : `${d} days ago`
}

// ── Job-Room profile (registration date, 3-month view, name, AVS) ──
// 2026-12-05 owner: after a reinstall + backup import the app showed 17 squares (one month) instead of 35 - the
// registration date was in neither the backup file nor (if the device had any profile) the sync. It travels in both
// now; a device only takes the fields it is MISSING, so a date set here is never overwritten.
const PROFILE = 'kworld_jobtrack_orp_profile'
export function readProfile(): Record<string, unknown> | null {
  try { const v = localStorage.getItem(PROFILE); return v ? JSON.parse(v) : null } catch { return null }
}
export function adoptProfileFields(other: unknown): void {
  let o: unknown = other
  if (typeof o === 'string') { try { o = JSON.parse(o) } catch { return } }
  if (!o || typeof o !== 'object') return
  const mine: Record<string, unknown> = readProfile() ?? {}
  let changed = false
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    if (v !== '' && v != null && (mine[k] === '' || mine[k] == null)) { mine[k] = v; changed = true }
  }
  if (changed) try { localStorage.setItem(PROFILE, JSON.stringify(mine)) } catch { /* private mode */ }
}
