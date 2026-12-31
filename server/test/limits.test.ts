import { beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { createApp } from '../app'
import { appRouter } from '../router'
import { message, World } from './harness'

type Json = z.core.JSONSchema.BaseSchema

/** A pattern that begins, ends and repeats nothing without an end, such as six digits. */
const endsByItself = (pattern: string) => /^\^.*\$$/.test(pattern) && !/[*+]|\{\d+,\}/.test(pattern)

/** Every field below this one that takes as much as anybody cares to send. */
function endless(field: Json, at: string, root: Json): string[] {
  if (field.$ref) return endless(root.$defs![field.$ref.split('/').at(-1)!]!, at, root)
  const below = [...(field.anyOf ?? []), ...(field.oneOf ?? []), ...(field.allOf ?? [])].flatMap((f) => endless(f, at, root))
  if (field.enum || field.const !== undefined) return below
  if (field.type === 'string' && field.maxLength === undefined && !endsByItself(field.pattern ?? '')) below.push(`${at}: text of any length`)
  if (field.type === 'number' || field.type === 'integer') {
    if (field.minimum === undefined && field.exclusiveMinimum === undefined) below.push(`${at}: a number as small as you like`)
    if (field.maximum === undefined && field.exclusiveMaximum === undefined) below.push(`${at}: a number as large as you like`)
  }
  if (field.type === 'array') {
    if (field.maxItems === undefined) below.push(`${at}: a list of any length`)
    below.push(...endless(field.items as Json, `${at}[]`, root))
  }
  for (const [name, f] of Object.entries(field.properties ?? {})) below.push(...endless(f as Json, `${at}.${name}`, root))
  if (typeof field.additionalProperties === 'object') below.push(...endless(field.additionalProperties, `${at}[any]`, root))
  return below
}

/**
 * A request in which one part hangs in many places: a list of seven that are all the same list of seven, ten levels deep. It is
 * fifteen hundred letters long, and there are 280 million ways through it. With twenty in each list nobody could wait for the end.
 */
function knot(): string {
  let json: unknown = []
  const places: Record<string, string[]> = {}
  for (let level = 0; level < 10; level++) {
    json = [json, ...Array<null>(6).fill(null)]
    const first = ['x', ...Array<string>(level).fill('0')].join('.')
    places[`${first}.0`] = Array.from({ length: 6 }, (_, i) => `${first}.${i + 1}`)
  }
  return JSON.stringify({ json: { phone: '9811100033', x: json }, meta: { referentialEqualities: places } })
}

let w: World
let app: ReturnType<typeof createApp>
beforeAll(async () => {
  w = await World.create()
  app = createApp(w.services)
}, 60_000)

describe('what people send', () => {
  it('cannot tie the server up, however it is knotted', async () => {
    const began = performance.now()
    const res = await app.request('http://test/api/trpc/auth.requestCode', { method: 'POST', headers: { 'content-type': 'application/json' }, body: knot() })
    expect(await res.text()).toContain('Sign-in codes are not set up yet')
    expect(performance.now() - began).toBeLessThan(3_000)
  }, 60_000)

  it('has a limit in every field of every procedure', () => {
    // Dates cannot be told apart here. The one rule for all of them is in core/trpc.ts.
    const procedures = Object.entries(appRouter._def.procedures as unknown as Record<string, { _def: { inputs: z.ZodType[] } }>)
    const found = procedures.flatMap(([name, { _def }]) =>
      _def.inputs.flatMap((input) => {
        const root = z.toJSONSchema(input, { io: 'input', unrepresentable: 'any' })
        return endless(root, name, root)
      }),
    )
    expect(procedures.length).toBeGreaterThan(200)
    expect(found).toEqual([])
  })
})

describe('what one person can set going', () => {
  it('is ten phones at most, and the latest ones stay', async () => {
    const soc = await w.society()
    // Not even confirmed by the office: every alert to them goes out once for each of these.
    const p = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id], status: 'pending' })
    const phone = (n: number) => p.api.me.subscribePush({ endpoint: `https://push.example/${p.userId}/${n}`, p256dh: 'k', auth: 'a' })
    for (let n = 1; n <= 14; n++) {
      w.later(1000)
      await phone(n)
    }
    w.later(1000)
    // One that is opened again counts as used just now.
    await phone(5)
    expect(await p.api.me.testAlert()).toEqual({ reached: 10, devices: 10 })
    expect(w.pushes.map((x) => Number(x.endpoint.split('/').at(-1))).sort((a, b) => a - b)).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13, 14])
    for (let i = 0; i < 9; i++) await p.api.me.testAlert()
    expect(await message(p.api.me.testAlert())).toContain('Try again in an hour')
  })
  it('is a few pictures for somebody the office has not confirmed', async () => {
    const soc = await w.society('HAR')
    const send = async (who: { token: string }) => (await app.request('/api/files?kind=avatar', { method: 'POST', headers: { authorization: `Bearer ${who.token}` }, body: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]) })).status
    const waiting = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id], status: 'pending' })
    const known = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    for (let i = 0; i < 10; i++) expect(await send(waiting)).toBe(200)
    expect(await send(waiting)).toBe(429)
    for (let i = 0; i < 12; i++) expect(await send(known)).toBe(200)
  })
})
