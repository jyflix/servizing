import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url))

/** The name also stands in three files the bundler copies as they are: the page title, the install manifest and the alerts. */
const appName = (name: string | undefined): Plugin => {
  let out = ''
  return {
    name: 'app-name',
    configResolved: (config) => void (out = config.build.outDir),
    transformIndexHtml: (html) => (name ? html.replace('<title>Chowk</title>', () => `<title>${name.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)}</title>`) : html),
    closeBundle() {
      if (!name) return
      const manifest = join(out, 'manifest.webmanifest')
      writeFileSync(manifest, JSON.stringify({ ...JSON.parse(readFileSync(manifest, 'utf8')), name, short_name: name }, null, 2))
      const worker = join(out, 'sw.js')
      writeFileSync(worker, readFileSync(worker, 'utf8').replace("'Chowk'", () => JSON.stringify(name)))
    },
  }
}

/**
 * Two builds come out of this config:
 *  - `vite build`              the app, talking to the Node server over HTTP
 *  - `vite build --mode demo`  a static site with the whole backend running in the browser
 */
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo'
  return {
    root: at('./web'),
    // Settings live beside package.json. Only the ones that start with VITE_ ever reach the pages.
    envDir: at('.'),
    base: demo ? './' : '/',
    publicDir: at('./web/public'),
    plugins: [react(), tailwindcss(), appName(loadEnv(mode, at('.'), 'VITE_').VITE_APP_NAME?.trim())],
    resolve: {
      alias: {
        '@shared': at('./shared'),
        '@server': at('./server'),
        '@': at('./web'),
        // jsPDF would bring these along for turning web pages into PDFs. Bills and receipts are drawn line by line and never need them.
        html2canvas: at('./web/lib/unused.ts'),
        dompurify: at('./web/lib/unused.ts'),
        canvg: at('./web/lib/unused.ts'),
      },
    },
    define: { __DEMO_BUILD__: JSON.stringify(demo) },
    optimizeDeps: { exclude: ['@electric-sql/pglite'] },
    server: {
      port: Number(process.env.WEB_PORT ?? 5173),
      strictPort: Boolean(process.env.WEB_PORT),
      proxy: { '/api': { target: `http://localhost:${process.env.PORT ?? 8787}`, changeOrigin: false } },
    },
    build: {
      outDir: demo ? at('./dist/demo') : at('./dist/web'),
      emptyOutDir: true,
      target: 'es2022',
      sourcemap: false,
      chunkSizeWarningLimit: 900,
      rolldownOptions: {
        input: { index: at('./web/index.html') },
        // Static hosts limit how many files a site may have. The demo has the whole server to load anyway, so it gets one file for each area.
        ...(demo ? { output: { codeSplitting: { groups: [{ name: 'icons', test: /@phosphor-icons/ }, { name: (id: string) => /web\/features\/(\w+)\//.exec(id)?.[1] ?? null }] } } } : {}),
      },
    },
    test: {
      root: at('.'),
      include: ['shared/**/*.test.ts', 'server/**/*.test.ts', 'web/**/*.test.{ts,tsx}'],
      environment: 'node',
      testTimeout: 20_000,
      hookTimeout: 30_000,
    },
  }
})
