import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import type { Context } from 'hono'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { LiveEvent } from '@shared/live'
import { newId } from '@shared/ids'
import { schema } from '../db/client'
import { World } from '../test/harness'
import { readConfig } from './config'
import { repeat, start, type Running } from './start'
import { freshPostgres, TEST_DATABASE_URL } from './testdb'
import { callerAddress } from './web'

const SCRIPT = `console.log(${JSON.stringify('hello '.repeat(400))})`
let web: string
beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  web = mkdtempSync(join(tmpdir(), 'chowk-web-'))
  mkdirSync(join(web, 'assets'))
  writeFileSync(join(web, 'index.html'), '<!doctype html><title>Chowk</title>')
  writeFileSync(join(web, 'sw.js'), 'self.skipWaiting()')
  writeFileSync(join(web, 'icon.svg'), '<svg/>')
  writeFileSync(join(web, 'assets', 'app-1a2b.js'), SCRIPT)
  writeFileSync(join(web, 'assets', 'app-1a2b.js.br'), brotliCompressSync(SCRIPT))
})
afterAll(() => rmSync(web, { recursive: true }))

const at = (app: Running) => `http://127.0.0.1:${app.port}`
const send = (app: Running, path: string, input: unknown, headers: Record<string, string> = {}) =>
  fetch(`${at(app)}/api/trpc/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ json: input }) })
const answer = async <T>(res: Response) => ((await res.json()) as { result: { data: { json: T } } }).result.data.json

/** Opens the live connection and hands over its events as they arrive. */
async function listen(app: Running, headers: Record<string, string>) {
  const res = await fetch(`${at(app)}/api/live`, { headers })
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  let text = ''
  const block = async () => {
    while (!text.includes('\n\n')) text += decoder.decode((await reader.read()).value, { stream: true })
    const [first = '', ...rest] = text.split('\n\n')
    text = rest.join('\n\n')
    return first
  }
  return { res, reader, hello: await block(), next: async () => JSON.parse((await block()).replace('data: ', '')) as LiveEvent }
}

describe('one server', () => {
  let app: Running
  let cookie = ''
  beforeAll(async () => {
    app = await start(readConfig({ PORT: '0', DATA_DIR: 'memory:', SETUP_KEY: 'open-sesame' }), web)
  })
  afterAll(() => app.stop())

  it('says it is well, and that it needs setting up', async () => {
    expect(await (await fetch(`${at(app)}/api/health`)).json()).toEqual({ ok: true })
    const res = await fetch(`${at(app)}/api/trpc/auth.status`)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await answer(res)).toMatchObject({ setupNeeded: true, demo: false, canSendCodes: false, pushKey: expect.stringMatching(/^[\w-]{80,}$/) })
  })

  it('makes the first account with the setup key, once', async () => {
    const first = { orgName: 'Vriksha Homes', name: 'Arjun Mehta', phone: '9810000001', pin: '4826' }
    expect((await send(app, 'auth.setup', { ...first, setupKey: 'guess' })).status).toBe(403)
    const res = await send(app, 'auth.setup', { ...first, setupKey: 'open-sesame' })
    cookie = res.headers.get('set-cookie')!.split(';')[0]!
    expect(res.headers.get('set-cookie')).not.toContain('Secure')
    const me = await fetch(`${at(app)}/api/trpc/me.get`, { headers: { cookie } })
    expect(await answer(me)).toMatchObject({ user: { name: 'Arjun Mehta' }, active: { role: 'hq' } })
    expect((await send(app, 'auth.setup', { ...first, setupKey: 'open-sesame' })).status).toBe(409)
  })

  it('streams live events as they happen and never holds them back to compress them', async () => {
    const live = await listen(app, { cookie, 'accept-encoding': 'gzip, br' })
    expect(live.res.headers.get('content-type')).toBe('text/event-stream')
    expect(live.res.headers.get('content-encoding')).toBeNull()
    expect(live.hello).toContain('event: hello')
    const [org] = await app.services.db.select().from(schema.orgs)
    const event: LiveEvent = { type: 'refresh', orgId: org!.id, societyId: null, touch: ['org'] }
    app.services.bus.publish(event)
    expect(await live.next()).toEqual(event)
    await live.reader.cancel()
    await vi.waitFor(() => expect(app.services.bus.size).toBe(0))
    expect((await fetch(`${at(app)}/api/live`)).status).toBe(401)
  })

  it('lets browsers keep hashed files for good and check everything else', async () => {
    const get = (path: string, encoding = 'gzip, br') => fetch(at(app) + path, { headers: { 'accept-encoding': encoding } })
    const asset = await get('/assets/app-1a2b.js')
    expect([asset.headers.get('cache-control'), asset.headers.get('content-encoding'), asset.headers.get('content-type')]).toEqual(['public, max-age=31536000, immutable', 'br', 'text/javascript; charset=utf-8'])
    expect(await asset.text()).toBe(SCRIPT)
    // No .gz was made for this one, so it is squeezed on the way out.
    expect((await get('/assets/app-1a2b.js', 'gzip')).headers.get('content-encoding')).toBe('gzip')
    for (const path of ['/', '/index.html', '/sw.js']) expect((await get(path)).headers.get('cache-control')).toBe('no-cache')
    expect((await get('/icon.svg')).headers.get('cache-control')).toBe('public, max-age=86400')
  })

  it('answers every screen with the app, and a missing file with 404', async () => {
    for (const path of ['/resident/bills', '/people/requests?unit=A-101', '/sos/sos_1']) {
      const res = await fetch(at(app) + path)
      expect([res.status, await res.text(), res.headers.get('cache-control')]).toEqual([200, '<!doctype html><title>Chowk</title>', 'no-cache'])
    }
    for (const path of ['/assets/app-old.js', '/assets/', '/favicon.ico', '/api/nope', '/.env']) expect([path, (await fetch(at(app) + path)).status]).toEqual([path, 404])
  })

  it('sends a strict policy, and leaves the stricter one on uploaded files alone', async () => {
    const home = await fetch(at(app))
    expect(home.headers.get('content-security-policy')).toBe(
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob: data:; connect-src 'self'; font-src 'self'; frame-src 'self' blob:; worker-src 'self' blob:; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
    )
    expect(home.headers.get('x-content-type-options')).toBe('nosniff')
    expect(home.headers.get('strict-transport-security')).toBeNull()
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
    const { id } = (await (await fetch(`${at(app)}/api/files?kind=avatar`, { method: 'POST', headers: { cookie }, body: png })).json()) as { id: string }
    const file = await fetch(`${at(app)}/api/files/${id}`, { headers: { cookie } })
    expect(file.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(file.headers.get('cache-control')).toContain('private')
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(png)
  })

  it('turns away what is too big to be meant', async () => {
    const big = await fetch(`${at(app)}/api/files?kind=avatar`, { method: 'POST', headers: { cookie }, body: new Uint8Array(4 * 1024 * 1024 + 1) })
    expect([big.status, await big.json()]).toEqual([413, { message: 'That file is too big. The limit is 4 MB.' }])
    expect((await send(app, 'auth.requestCode', { phone: '9'.repeat(3 * 1024 * 1024) })).status).toBe(413)
  })

  it('says so when the port is taken', async () => {
    await expect(start(readConfig({ PORT: String(app.port), DATA_DIR: 'memory:' }), web)).rejects.toThrow(`Port ${app.port} is already taken.`)
  })
})

it('stops at once even while phones are connected, and marks cookies and pages as https-only when it should', async () => {
  const app = await start(readConfig({ PORT: '0', DATA_DIR: 'memory:', SETUP_KEY: 'open-sesame', APP_URL: 'https://society.example.com' }), join(web, 'not-built'))
  const res = await send(app, 'auth.setup', { orgName: 'Vriksha Homes', name: 'Arjun Mehta', phone: '9810000001', pin: '4826', setupKey: 'open-sesame' })
  expect(res.headers.get('set-cookie')).toContain('; Secure')
  expect(res.headers.get('strict-transport-security')).toBe('max-age=31536000')
  expect(await (await fetch(at(app))).text()).toContain('the web app has not been built')
  const live = await listen(app, { cookie: res.headers.get('set-cookie')!.split(';')[0]! })
  const began = Date.now()
  await app.stop()
  expect(Date.now() - began).toBeLessThan(3500) // well before the four seconds that unfinished requests are given
  await expect(live.reader.read().then((r) => (r.done ? Promise.reject(new Error('closed')) : r))).rejects.toThrow()
  await expect(fetch(at(app))).rejects.toThrow()
  await app.stop()
})

describe('background work', () => {
  it('never starts a round before the last one is over, survives a failure, and finishes before stopping', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    let running = 0
    let most = 0
    let rounds = 0
    const stop = repeat(1, async () => {
      most = Math.max(most, ++running)
      await new Promise((r) => setTimeout(r, 8))
      running--
      if (++rounds < 4) throw new Error('database away')
    })
    await vi.waitFor(() => expect(rounds).toBeGreaterThan(5))
    await stop()
    const after = rounds
    expect([running, most]).toEqual([0, 1])
    await new Promise((r) => setTimeout(r, 30))
    expect(rounds).toBe(after)
    expect(quiet).toHaveBeenCalledTimes(1)
    quiet.mockRestore()
  })
})

describe('the caller’s address', () => {
  const request = (forwarded?: string) => ({ env: { incoming: { socket: { remoteAddress: '::ffff:10.0.0.9' } } }, req: { header: () => forwarded } }) as unknown as Context
  const from = (proxies: number, forwarded?: string) => callerAddress(proxies)(request(forwarded))
  it('believes only what our own proxies wrote', () => {
    expect(from(0)).toBe('10.0.0.9')
    expect(from(1)).toBe('10.0.0.9')
    expect(from(1, 'made-up, 49.36.1.2')).toBe('49.36.1.2')
    expect(from(2, 'made-up, 49.36.1.2, 172.16.0.1')).toBe('49.36.1.2')
    expect(from(3, '49.36.1.2, 172.16.0.1')).toBe('49.36.1.2')
  })
  it('takes all the addresses of one phone or one home for the same caller', () => {
    // Every one of these is free for whoever has the first four groups, so a limit by address would be none.
    expect(['2401:4900:1c3a:7f12:a8bb:1:2:3', '2401:4900:1c3a:7f12::9', '2401:4900:1C3A:7f12:0:0:0:1%eth0'].map((a) => from(1, a))).toEqual(Array(3).fill('2401:4900:1c3a:7f12::/64'))
    expect(from(1, '2401:4900:1c3a:7f13::9')).toBe('2401:4900:1c3a:7f13::/64')
    expect([from(1, '::1'), from(1, '2401:db8::1'), from(1, '::ffff:49.36.1.2'), from(1, 'unknown')]).toEqual(['0:0:0:0::/64', '2401:db8:0:0::/64', '49.36.1.2', 'unknown'])
  })
  it('ignores what it was not told to trust, and says once that a proxy seems to be there', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const address = callerAddress(0)
    expect([address(request('1.1.1.1')), address(request('2.2.2.2'))]).toEqual(['10.0.0.9', '10.0.0.9'])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]![0]).toContain('Set TRUST_PROXY')
    warn.mockRestore()
  })
})

describe.skipIf(!TEST_DATABASE_URL)('two servers on one Postgres', () => {
  it('behave as one: an SOS raised on either rings on both, once', async () => {
    const pgdb = await freshPostgres()
    const config = readConfig({ PORT: '0', DATABASE_URL: pgdb.url })
    const servers: Running[] = []
    try {
      servers.push(...(await Promise.all([start(config, web), start(config, web)])))
      const [a, b] = servers as [Running, Running]
      const w = new World()
      w.db = a.services.db
      w.clock = new Date()
      w.orgId = newId('org')
      await w.db.insert(schema.orgs).values({ id: w.orgId, name: 'Vriksha Homes' })
      const soc = await w.society()
      const guard = await w.person('guard', soc.id, { name: 'Suresh' })
      const meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [soc.units[0]!.id] })
      const live = await listen(b, { authorization: `Bearer ${guard.token}` })

      const taps = await Promise.all(Array.from({ length: 8 }, (_, i) => send(i % 2 ? a : b, 'care.raiseSos', { kind: 'medical' }, { authorization: `Bearer ${meera.token}` })))
      const ids = await Promise.all(taps.map(async (t) => (await answer<{ id: string }>(t)).id))
      expect(new Set(ids).size).toBe(1)
      expect(await live.next()).toMatchObject({ type: 'sos', data: { id: ids[0], unit: 'A-101', name: 'Meera', drill: false } })

      const answers = await Promise.all([a, b].map((s) => send(s, 'care.ackSos', { alertId: ids[0] }, { authorization: `Bearer ${guard.token}` })))
      expect(answers.map((r) => r.status)).toEqual([200, 200])
      const rows = await w.db.select().from(schema.sosAlerts)
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ status: 'acknowledged', ackBy: guard.userId })
      await live.reader.cancel()
    } finally {
      await Promise.all(servers.map((s) => s.stop()))
      await pgdb.drop()
    }
  })
})
