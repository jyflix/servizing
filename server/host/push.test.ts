import { createECDH, randomBytes } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import webpush from 'web-push'
import { World } from '../test/harness'
import { createPush, keptVapidKeys } from './push'

const keys = webpush.generateVAPIDKeys()
const phone = createECDH('prime256v1')
const target = { endpoint: 'https://fcm.googleapis.com/wp/abc', p256dh: phone.generateKeys('base64url'), auth: randomBytes(16).toString('base64url') }
const ring = { title: 'Rohit is at the gate', body: 'Let them in?', link: '/resident/gate', kind: 'visit_ring', tag: 'visit-1', data: { visitId: 'vis_1' } }
const failWith = (...codes: (number | null)[]) => vi.fn(async () => {
  const code = codes.shift()
  if (code === undefined) return { statusCode: 201, body: '', headers: {} }
  throw code === null ? new Error('Socket timeout') : new webpush.WebPushError('no', code, {}, '', target.endpoint)
})

afterEach(() => void vi.restoreAllMocks())

describe('web push', () => {
  it('sends the message as JSON with the time to live and urgency it was given, signed with our keys', async () => {
    const requests: ReturnType<typeof webpush.generateRequestDetails>[] = []
    const bodies: string[] = []
    const push = createPush(keys, 'mailto:office@example.com', async (sub, body, options) => {
      const { timeout, ...rest } = options!
      expect(timeout).toBe(10_000)
      bodies.push(body as string)
      requests.push(webpush.generateRequestDetails(sub, body as string, rest))
      return { statusCode: 201, body: '', headers: {} }
    })
    expect(await push(target, ring, { urgent: true, ttlSeconds: 60 })).toBe('sent')
    expect(await push(target, ring, { urgent: false, ttlSeconds: 86_400 })).toBe('sent')
    expect(JSON.parse(bodies[0]!)).toEqual(ring)
    expect(requests.map((r) => [r.headers.TTL, r.headers.Urgency])).toEqual([[60, 'high'], [86_400, 'normal']])
    expect(requests[0]!.headers.Authorization).toContain(`k=${keys.publicKey}`)
    expect(requests[0]!.endpoint).toBe(target.endpoint)
  })
  it.each([404, 410])('reports a phone that is no longer there (%i)', async (code) => {
    const send = failWith(code)
    expect(await createPush(keys, 'mailto:a@b.in', send)(target, ring, { urgent: true, ttlSeconds: 60 })).toBe('gone')
    expect(send).toHaveBeenCalledTimes(1)
  })
  it('tries an urgent alert once more when the push service stumbles, and an ordinary one not at all', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    const stumbles = failWith(503)
    expect(await createPush(keys, 'mailto:a@b.in', stumbles)(target, ring, { urgent: true, ttlSeconds: 60 })).toBe('sent')
    expect(stumbles).toHaveBeenCalledTimes(2)
    const calm = failWith(503)
    expect(await createPush(keys, 'mailto:a@b.in', calm)(target, ring, { urgent: false, ttlSeconds: 60 })).toBe('failed')
    expect(calm).toHaveBeenCalledTimes(1)
    const refused = failWith(403)
    expect(await createPush(keys, 'mailto:a@b.in', refused)(target, ring, { urgent: true, ttlSeconds: 60 })).toBe('failed')
    expect(refused).toHaveBeenCalledTimes(1)
    // The address is a secret of that phone, so the log names only the service.
    expect(said.mock.calls.flat()).toEqual(['push to fcm.googleapis.com failed: 503', 'push to fcm.googleapis.com failed: 403'])
  })
  it('keeps the words when the extras make a message too long', async () => {
    const send = failWith()
    await createPush(keys, 'mailto:a@b.in', send)(target, { ...ring, data: { long: 'x'.repeat(4000) } }, { urgent: false, ttlSeconds: 60 })
    const [, body] = send.mock.calls[0]! as unknown as [unknown, string]
    expect(JSON.parse(body)).toEqual({ ...ring, data: undefined })
  })
  it.each(['https://localhost/x', 'https://10.0.0.5/x', 'https://[::1]/x', 'https://db.internal/x', 'http://push.example.com/x'])('never calls an address inside our own network (%s)', async (endpoint) => {
    const send = failWith()
    expect(await createPush(keys, 'mailto:a@b.in', send)({ ...target, endpoint }, ring, { urgent: true, ttlSeconds: 60 })).toBe('gone')
    expect(send).not.toHaveBeenCalled()
  })
  it('makes its keys once and keeps them', async () => {
    const { db } = await World.create()
    const [a, b] = await Promise.all([keptVapidKeys(db), keptVapidKeys(db)])
    expect(a).toEqual(b)
    expect(await keptVapidKeys(db)).toEqual(a)
    expect(Buffer.from(a.publicKey, 'base64url')).toHaveLength(65)
  })
})
