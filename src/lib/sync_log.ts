// 2026-12-06 owner: "sync failed twice ... then auto fixed" with nothing to report - "sync and errors need to be much
// easier for users to capture and troubleshoot or send to the developer". Every sync step is noted here, on this
// device only (last 50, no job data, no room or key). The failure box shows a code + Copy report / Send to developer;
// sending is the person's own email, they see every line before it goes.
const KEY = 'kworld_jobtrack_sync_log'
export interface SyncLogEntry { at: number; ev: string; d?: string }

export function syncLog(ev: string, d?: string) {
  try {
    const a: SyncLogEntry[] = JSON.parse(localStorage.getItem(KEY) || '[]')
    a.push(d ? { at: Date.now(), ev, d } : { at: Date.now(), ev })
    localStorage.setItem(KEY, JSON.stringify(a.slice(-50)))
  } catch { /* private mode - nothing kept */ }
}

export function syncLogRead(): SyncLogEntry[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] }
}

// failure codes shown on screen - short, so they can be read out or typed
export const SYNC_CODES: Record<string, string> = {
  'JT-SYNC-01': 'sync server not reached within 6 s',
  'JT-SYNC-02': 'connection to the sync server dropped',
  'JT-SYNC-03': 'the computer never joined (QR not scanned, or computer page closed)',
  'JT-SYNC-04': 'the computer joined but sent no answer within 25 s',
  'JT-SYNC-05': 'both lists were empty',
  'JT-SYNC-06': 'Sync tapped, no confirmation from the computer within 15 s',
  'JT-SYNC-07': 'the QR closed after 30 s with no phone linked',
  'JT-SYNC-08': 'sync could not start on this device',
}

const two = (n: number) => String(n).padStart(2, '0')
const hms = (t: number) => { const d = new Date(t); return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}` }

export function syncReport(side: string, code: string, where: string): string {
  const build = Array.from(document.querySelectorAll('script[src]')).map(s => (s as HTMLScriptElement).src.split('/').pop()).find(x => x && x.startsWith('index-')) || 'dev'
  const d = new Date()
  return [
    'JobTrack sync report',
    `Code: ${code || 'none'}${SYNC_CODES[code] ? ' - ' + SYNC_CODES[code] : ''}`,
    `Device: ${side}, ${where}`,
    `Build: ${build}`,
    `Browser: ${navigator.userAgent}`,
    `Time: ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${hms(d.getTime())}`,
    '',
    'Last steps on this device:',
    ...syncLogRead().slice(-25).map(e => `${hms(e.at)} ${e.ev}${e.d ? ': ' + e.d : ''}`),
  ].join('\n')
}

export const SYNC_REPORT_TO = 'access@kworld.space'
export function syncMailto(code: string, report: string) {
  return `mailto:${SYNC_REPORT_TO}?subject=${encodeURIComponent('JobTrack sync report ' + (code || ''))}&body=${encodeURIComponent(report)}`
}
