/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

/**
 * BASE_PATH ustawia GitHub Actions na "/<nazwa-repozytorium>/".
 * Lokalnie (dev/preview) aplikacja działa pod "/".
 */
const base = process.env.BASE_PATH || '/'

/** Content-Security-Policy dodawana tylko w wersji produkcyjnej (w dev Vite wstrzykuje skrypty inline). */
function cspPlugin(): Plugin {
  const directives = (scriptHashes: string[]) => [
    "default-src 'self'",
    `script-src 'self' ${scriptHashes.map((h) => `'sha256-${h}'`).join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    // Supabase (https + websocket). Brak innych usług zewnętrznych, brak analityki.
    "connect-src 'self' https: wss:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ]
  let outDir = 'dist'
  return {
    name: 'finanse-csp',
    apply: 'build',
    enforce: 'post',
    configResolved(cfg) {
      outDir = path.resolve(cfg.root, cfg.build.outDir)
    },
    // Po zapisaniu plików: liczymy skróty SHA-256 skryptów inline w końcowym index.html.
    closeBundle() {
      const file = path.join(outDir, 'index.html')
      if (!fs.existsSync(file)) return
      const html = fs.readFileSync(file, 'utf8')
      const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) =>
        createHash('sha256').update(m[1].replace(/\r\n?/g, '\n')).digest('base64'),
      )
      const csp = directives(hashes).join('; ')
      fs.writeFileSync(file, html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`))
    },
  }
}

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    // Identyfikator wydania (commit z GitHub Actions + data), aby łatwo sprawdzić, czy telefon ma aktualną wersję.
    __APP_BUILD__: JSON.stringify(
      `${(process.env.GITHUB_SHA ?? 'lokalna').slice(0, 7)} · ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    ),
  },
  plugins: [
    react(),
    cspPlugin(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.ico', 'logo.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Finanse – budżet osobisty',
        short_name: 'Finanse',
        description: 'Prywatne zarządzanie finansami: konta, transakcje, budżety, raporty.',
        lang: 'pl',
        dir: 'ltr',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0b1020',
        theme_color: '#0b1020',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Skróty po przytrzymaniu ikony – obsługiwane na Androidzie i w Windows/Chrome OS.
        // iOS (ekran początkowy) nie obsługuje skrótów aplikacji PWA.
        shortcuts: [
          { name: 'Dodaj wydatek', short_name: 'Wydatek', url: `${base}#/dodaj?typ=wydatek`, icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Dodaj przychód', short_name: 'Przychód', url: `${base}#/dodaj?typ=przychod`, icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Szybki wpis tekstem', short_name: 'Szybki wpis', url: `${base}#/dodaj?szybki=1`, icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Kalendarz', short_name: 'Kalendarz', url: `${base}#/kalendarz`, icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }] },
        ],
      },
      workbox: {
        // Cache wyłącznie statycznych zasobów aplikacji. Odpowiedzi API (Supabase)
        // NIE są cache'owane – dane użytkownika żyją tylko w IndexedDB.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['tests/unit/setup.ts'],
  },
})
