import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const BUILD_STAMP = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).replace(/\D/g, '')   // 2026-12-02 owner: one version format on app + website = build time YYYYMMDDhhmm (Zurich)

export default defineConfig({ plugins: [react()], base: './', define: { __BUILD_STAMP__: JSON.stringify(BUILD_STAMP) } })
