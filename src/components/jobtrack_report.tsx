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
    // 2026-12-03 owner: the phone and OS model too. A webpage can't read the exact iPhone model,
    // so the screen size + pixel ratio narrows it down; Safari 26 freezes the iOS number in the
    // user agent at 18.x, so its Version/ number is added and the raw user agent closes the report.
    const ios = /OS (\d+)_(\d+)/.exec(ua), android = /Android ([\d.]+)(?:; ([^;)]+))?/.exec(ua), safariV = /Version\/([\d.]+)/.exec(ua)
    const os = ios ? `iOS ${ios[1]}.${ios[2]}${safariV ? ` (Safari ${safariV[1]})` : ''}` : android ? `Android ${android[1]}` : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'other'
    const model = android?.[2] && android[2] !== 'K' ? android[2] : device
    const screenLine = `${screen.width}x${screen.height} @${window.devicePixelRatio || 1}x`
    const msg = `JobTrack problem report\nWhere: ${where}\nCountry: ${country || '-'}\nVersion: ${version} (${isApp() ? (isAndroid() ? 'Android app' : 'iPhone app') : 'website, ' + browser})\nPhone: ${model}, ${os}, screen ${screenLine}\n---\n${ua}`
    return (isApp() ? 'https://kworld.space' : '') + '/contact?topic=jobtrack&msg=' + encodeURIComponent(msg)
  }
  return <p className="jt-report"><a href="/contact?topic=jobtrack" target="_blank" rel="noopener noreferrer" onClick={e => { e.currentTarget.href = href() }}>{t('report.link')}</a></p>
}
