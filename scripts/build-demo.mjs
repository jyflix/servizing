// `npm run build:demo`: the whole app as a static site in dist/demo. The server and its database run inside the page, so any
// host that serves files will do. Everything a visitor does stays in their own browser tab.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { build } from 'vite'

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url))
const out = at('dist/demo')

await build({ configFile: at('vite.config.ts'), mode: 'demo', logLevel: 'warn' })

// Postgres itself. Some static hosts refuse .wasm and .data files, so it travels as compressed text (see web/demo/backend.ts).
const engine = at('node_modules/@electric-sql/pglite/dist')
mkdirSync(join(out, 'pg'), { recursive: true })
for (const [from, to] of [['pglite.wasm', 'engine.txt'], ['pglite.data', 'files.txt'], ['initdb.wasm', 'setup.txt']]) {
  writeFileSync(join(out, 'pg', to), gzipSync(readFileSync(join(engine, from)), { level: 9 }).toString('base64'))
}

// The bundler also copies the engine's original files because the library mentions them. Nothing here loads those.
const assets = join(out, 'assets')
for (const name of readdirSync(assets)) if (/\.(wasm|data|tar|gz)$/.test(name) && !/zxing/.test(name)) rmSync(join(assets, name))
// A page that lives in one tab has nothing to install or to wake up for.
for (const name of ['sw.js', 'manifest.webmanifest']) rmSync(join(out, name), { force: true })
const page = join(out, 'index.html')
const about =
  'A working demo of a housing society app for a builder who runs many societies. Two phones show a guard at the gate and a resident at home, live: ring the flat on one and answer on the other. Switch to maintenance crew, supervisor, helpdesk, accounts, society admin or head office. Complaints, bills, bookings, notices, patrols, upkeep and SOS all work. The people and societies are invented, and everything resets when the page is reloaded. Similar in kind to MyGate or other society management apps.'
writeFileSync(
  page,
  readFileSync(page, 'utf8')
    .replace(/\s*<link rel="(manifest|apple-touch-icon)"[^>]*>/g, '')
    .replace(/(<title>[^<]*<\/title>)/, `$1\n    <meta name="claude:search" content="${about}" />`),
)

const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name))
const size = files.reduce((n, f) => n + statSync(f).size, 0)
const sizes = ['engine.txt', 'files.txt', 'setup.txt'].map((f) => statSync(join(out, 'pg', f)).size)
console.log(`dist/demo  ${files.length} files, ${(size / 1024 / 1024).toFixed(1)} MB (database engine ${sizes.map((n) => n.toLocaleString('en-IN')).join(' + ')} bytes)`)
if (!existsSync(page)) process.exitCode = 1
