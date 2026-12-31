import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SmsConfig } from './config'
import { createSms } from './sms'

/** A provider that answers what it is told and remembers what it was asked. */
function provider(status: number, answer: unknown) {
  const calls: { url: string; method?: string; headers: Record<string, string>; body: string }[] = []
  const send = (async (url: string, init: RequestInit) => {
    calls.push({ url, method: init.method, headers: init.headers as Record<string, string>, body: String(init.body ?? '') })
    return new Response(typeof answer === 'string' ? answer : JSON.stringify(answer), { status })
  }) as typeof fetch
  return { calls, send }
}
const msg91: SmsConfig = { provider: 'msg91', authKey: 'key-1', templateId: 'tpl-1' }
const twilio: SmsConfig = { provider: 'twilio', accountSid: 'AC123', authToken: 'secret', from: '+15550001111' }

afterEach(() => void vi.restoreAllMocks())

describe('sending a sign-in code', () => {
  it('asks MSG91 with the template, the number and the code', async () => {
    const { calls, send } = provider(200, { type: 'success', request_id: 'r1' })
    await createSms(msg91, send)('9876543210', '482913')
    const url = new URL(calls[0]!.url)
    expect(calls[0]).toMatchObject({ method: 'POST', headers: { authkey: 'key-1' } })
    expect(url.origin + url.pathname).toBe('https://control.msg91.com/api/v5/otp')
    expect(Object.fromEntries(url.searchParams)).toEqual({ template_id: 'tpl-1', mobile: '919876543210', otp: '482913' })
  })
  it('notices when MSG91 refuses with a 200', async () => {
    const { send } = provider(200, { type: 'error', message: 'Template ID missing for 919876543210' })
    const sending = createSms(msg91, send)('9876543210', '482913')
    await expect(sending).rejects.toThrow('msg91 refused')
    await expect(sending).rejects.not.toThrow('9876543210')
  })
  it('asks Twilio with basic auth and a form', async () => {
    const { calls, send } = provider(201, { sid: 'SM1' })
    await createSms(twilio, send)('9876543210', '482913')
    expect(calls[0]!.url).toBe('https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json')
    expect(calls[0]!.headers).toEqual({ authorization: `Basic ${Buffer.from('AC123:secret').toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' })
    const form = Object.fromEntries(new URLSearchParams(calls[0]!.body))
    expect(form).toMatchObject({ To: '+919876543210', From: '+15550001111' })
    expect(form.Body).toMatch(/^482913 is your .+ sign-in code\./)
  })
  it('uses a Twilio messaging service when given one', async () => {
    const { calls, send } = provider(201, {})
    await createSms({ ...twilio, from: 'MG999' }, send)('9876543210', '482913')
    const form = new URLSearchParams(calls[0]!.body)
    expect(form.get('MessagingServiceSid')).toBe('MG999')
    expect(form.has('From')).toBe(false)
  })
  it('posts the number and code to a webhook, with the token when there is one', async () => {
    const { calls, send } = provider(200, 'ok')
    await createSms({ provider: 'webhook', url: 'https://sms.example.com/send', token: 'tok' }, send)('9876543210', '482913')
    await createSms({ provider: 'webhook', url: 'https://sms.example.com/send' }, send)('9876543210', '482913')
    expect(calls[0]).toMatchObject({ url: 'https://sms.example.com/send', method: 'POST', headers: { authorization: 'Bearer tok', 'content-type': 'application/json' } })
    expect(JSON.parse(calls[0]!.body)).toEqual({ phone: '9876543210', code: '482913' })
    expect(calls[1]!.headers).not.toHaveProperty('authorization')
  })
  it('fails when the provider does, without repeating the number, the code or a key', async () => {
    const { send } = provider(401, { code: 20003, message: "Authenticate for +919876543210 body '482913'" })
    const error: Error = await createSms(twilio, send)('9876543210', '482913').then(() => { throw new Error('should have failed') }, (e) => e)
    expect(error.message).toContain('twilio answered 401')
    for (const secret of ['9876543210', '482913', 'secret']) expect(error.message).not.toContain(secret)
  })
  it('gives up after eight seconds', async () => {
    const clock = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => AbortSignal.abort(new DOMException('The operation timed out', 'TimeoutError')))
    const never = ((_: string, init: RequestInit) => (init.signal!.aborted ? Promise.reject(init.signal!.reason) : new Promise(() => {}))) as unknown as typeof fetch
    for (const config of [msg91, twilio, { provider: 'webhook', url: 'https://sms.example.com/send' } as const]) await expect(createSms(config, never)('9876543210', '482913')).rejects.toThrow('timed out')
    expect(clock.mock.calls).toEqual([[8000], [8000], [8000]])
  })
})
