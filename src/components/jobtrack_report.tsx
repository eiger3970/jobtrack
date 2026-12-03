import { isApp, isAndroid } from '../lib/platform'

declare const __BUILD_STAMP__: string

// 2026-12-03 owner: JobTrack will meet many problems - job offices around the
// world change their forms. One clear tap sends a ready report (where, country,
// version, device) so a fix can ship fast. No job data goes in - only these lines.
export default function JobTrackReport({ where, t }: { where: string; t: (k: string) => string }) {
  const href = () => {
    let country = ''
    try { country = (localStorage.getItem('kworld_jobtrack_country') || '').toUpperCase() } catch { /* private mode */ }
    const ua = navigator.userAgent
    const device = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : 'computer'
    const browser = /FxiOS|Firefox/.test(ua) ? 'Firefox' : /CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'other'
    const version = typeof __BUILD_STAMP__ === 'undefined' ? 'dev' : __BUILD_STAMP__
    const msg = `JobTrack problem report\nWhere: ${where}\nCountry: ${country || '-'}\nVersion: ${version} (${isApp() ? (isAndroid() ? 'Android app' : 'iPhone app') : 'website, ' + browser} on ${device})\nWhat happened: `
    return (isApp() ? 'https://kworld.space' : '') + '/contact?topic=jobtrack&msg=' + encodeURIComponent(msg)
  }
  return <p className="jt-report"><a href="/contact?topic=jobtrack" target="_blank" rel="noopener noreferrer" onClick={e => { e.currentTarget.href = href() }}>{t('report.link')}</a></p>
}
