import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'

import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** Writes sw.js with the list of files to store, and a version that changes when they do. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const built = Object.keys(bundle).filter(
        // Other alphabets are fetched if a place name ever needs them.
        (file) => !file.endsWith('.map') && !/overpass-(?!latin-wght)/.test(file),
      )
      const icons = readdirSync('public').filter((file) => file !== 'og.png')
      const shell = [
        '/',
        ...[...built, ...icons].filter((f) => f !== 'index.html').map((f) => `/${f}`),
      ]
      const version = createHash('sha256').update(shell.join()).digest('hex').slice(0, 10)
      const source = readFileSync('sw.template.js', 'utf8')
        .replace('__VERSION__', version)
        .replace('__SHELL__', JSON.stringify(shell))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
  preview: { proxy: { '/api': 'http://127.0.0.1:8000' } },
  test: { include: ['src/**/*.test.ts'] },
  build: { chunkSizeWarningLimit: 1200 }, // MapLibre is about 1 MB and loads on its own
})
