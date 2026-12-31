// Second half of `npm run build`: bundles the server into one file, and squeezes the web app's text files so they travel small.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { build } from 'esbuild'

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url))

await build({
  entryPoints: [at('server/node.ts')],
  outfile: at('dist/server/index.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  // These bring files of their own (WebAssembly, native code) and are installed beside the bundle.
  external: ['@electric-sql/pglite', 'pg', 'web-push'],
  alias: { '@shared': at('shared'), '@server': at('server') },
  // Start with "node --enable-source-maps" to see the original file and line in an error.
  sourcemap: true,
  legalComments: 'none',
  logLevel: 'warning',
})
console.log(`dist/server/index.mjs  ${kb(statSync(at('dist/server/index.mjs')).size)}`)

const web = at('dist/web')
if (existsSync(web)) squeeze(web)
else console.log('dist/web is missing, so only the server was built. Run "npm run build" for both.')

/** Writes a .br and a .gz beside every text file. The server hands them out as they are, at no cost per visit. */
function squeeze(folder) {
  let before = 0
  let after = 0
  for (const name of readdirSync(folder, { recursive: true })) {
    const file = join(folder, name)
    if (!/\.(html|js|mjs|css|svg|json|webmanifest|txt|wasm)$/.test(name) || statSync(file).size < 1024) continue
    const bytes = readFileSync(file)
    const small = brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length } })
    writeFileSync(`${file}.br`, small)
    writeFileSync(`${file}.gz`, gzipSync(bytes, { level: 9 }))
    before += bytes.length
    after += small.length
  }
  console.log(`dist/web               ${kb(before)} of text, ${kb(after)} to download`)
}

function kb(bytes) {
  return `${Math.round(bytes / 1024).toLocaleString('en-IN')} KB`
}
