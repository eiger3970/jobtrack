import { Component, type ReactNode } from 'react'

// 2026-11-30 owner: after a sync both screens went black (Firefox + Safari), F5 brought the list back - the crash left no
// trace. A crash now shows its error text (for a screenshot) and a Reload button. Nothing is sent anywhere; the saved list
// stays in this browser untouched.
export default class CrashCatcher extends Component<{ children: ReactNode }, { err: Error | null; copied: boolean }> {
  state = { err: null as Error | null, copied: false }
  static getDerivedStateFromError(err: Error) { return { err, copied: false } }
  render() {
    const { err, copied } = this.state
    if (!err) return this.props.children
    const head = `${err.name}: ${err.message}`, stack = (err.stack || '').split('\n').filter(l => l.trim() && l !== head).slice(0, 7).join('\n')   // Chrome repeats the message as the stack's first line
    const text = `${head}\n${stack}\n${navigator.userAgent}`
    return (
      <div role="alert" style={{ background: '#03020a', color: '#f0eeff', minHeight: '100vh', padding: '5rem 1.25rem 2rem', boxSizing: 'border-box' }}>
        <div style={{ maxWidth: '40rem', margin: '0 auto' }}>
          <p style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontWeight: 700, fontSize: '1.1rem', margin: '0 0 0.5rem' }}>
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#ffb020" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l10 18H2L12 3zM12 10v5M12 18h.01" /></svg>
            JobTrack stopped
          </p>
          <p style={{ margin: '0 0 1rem', color: '#c8c6d8' }}>Your jobs are safe on this device. Take a screenshot of the box below, then tap Reload.</p>
          <button type="button" style={{ marginBottom: '1rem', padding: '0.7rem 1.6rem', border: 0, borderRadius: 8, background: '#00ff41', color: '#03020a', font: 'inherit', fontWeight: 700, cursor: 'pointer' }} onClick={() => window.location.reload()}>Reload</button>
          <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: '0.75rem', lineHeight: 1.4, background: '#0d0b1a', border: '1px solid #ffb020', borderRadius: 8, padding: '0.8rem', margin: '0 0 0.75rem' }}>{text}</pre>
          <button type="button" className="btn-secondary" onClick={() => { void navigator.clipboard?.writeText(text).then(() => this.setState({ copied: true })) }}>{copied ? 'Copied' : 'Copy error'}</button>
        </div>
      </div>
    )
  }
}
