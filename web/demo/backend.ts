import { PGlite } from '@electric-sql/pglite'
import { createApp } from '@server/app'
import { Bus } from '@server/core/bus'
import { runDueJobs } from '@server/core/jobs'
import { basePlatform } from '@server/core/platform'
import { migrate, wrapPglite } from '@server/db/client'
import { seed } from '@server/db/seed'
import { allJobs } from '@server/jobs'
import type { Transport } from '@/lib/session'

export type Progress = (share: number, doing: string) => void

/** Sizes of the packed files, so progress can be real even when the host sends no length. */
const parts = [
  { name: 'engine', path: './pg/engine.txt', size: 4_520_000 },
  { name: 'files', path: './pg/files.txt', size: 2_520_000 },
  { name: 'setup', path: './pg/setup.txt', size: 173_000 },
] as const

/**
 * Starts the real server, database and all, inside this page. Postgres runs as WebAssembly, and requests go to the same
 * handler that Node serves in production. Closing the page throws everything away.
 */
export async function startBackend(progress: Progress): Promise<Transport> {
  const total = parts.reduce((n, p) => n + p.size, 0)
  const got: number[] = parts.map(() => 0)
  const [engine, files, setup] = await Promise.all(parts.map((p, i) => fetchPacked(p.path, (n) => {
    got[i] = Math.min(n, p.size)
    progress((got.reduce((a, b) => a + b, 0) / total) * 0.6, 'Bringing the society server')
  })))
  progress(0.62, 'Starting the database')
  const [pgliteWasmModule, initdbWasmModule] = await Promise.all([WebAssembly.compile(engine!), WebAssembly.compile(setup!)])
  const pg = await PGlite.create({ fsBundle: new Blob([files!]), pgliteWasmModule, initdbWasmModule })
  progress(0.74, 'Drawing up the registers')
  const db = wrapPglite(pg)
  await migrate(db)
  progress(0.78, 'Moving eight societies in')
  await seed(db, { now: new Date() })
  progress(0.97, 'Opening the gate')
  const services = { db, bus: new Bus(), platform: basePlatform({ demo: true }) }
  const app = createApp(services)
  let busy = false
  setInterval(() => {
    if (busy) return
    busy = true
    void runDueJobs(services, allJobs).finally(() => (busy = false))
  }, 5000)
  progress(1, 'Ready')
  return { virtual: true, fetch: async (path, init) => app.fetch(new Request(new URL(path, 'http://demo.local'), init)) }
}

/** The database engine is stored gzipped as text, a file type every static host will serve. */
async function fetchPacked(path: string, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(path)
  if (!res.ok || !res.body) throw new Error('Part of the demo did not download. Please reload the page.')
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let n = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    onBytes((n += value.length))
  }
  const text = await new Blob(chunks as BlobPart[]).text()
  const raw = atob(text)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
