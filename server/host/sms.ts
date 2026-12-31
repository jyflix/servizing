import { brand } from '@shared/brand'
import type { Platform } from '../core/platform'
import type { SmsConfig } from './config'

const GIVE_UP_MS = 8_000

/** The words sent through Twilio. MSG91 and a webhook use the text registered with them. */
const codeText = (code: string) => `${code} is your ${brand.name} sign-in code. It works for 10 minutes. Do not share it with anyone.`

/** Sends sign-in codes through the chosen provider. Throws when the message was not taken, so the person can be told at once. */
export function createSms(config: SmsConfig, send: typeof fetch = fetch): NonNullable<Platform['sendSms']> {
  const post = async (url: string, headers: Record<string, string>, body?: string): Promise<string> => {
    const res = await send(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(GIVE_UP_MS) })
    const answer = await res.text()
    if (!res.ok) throw new Error(`${config.provider} answered ${res.status}: ${forLog(answer)}`)
    return answer
  }

  switch (config.provider) {
    case 'webhook':
      return async (phone, code) => {
        await post(config.url, { 'content-type': 'application/json', ...(config.token ? { authorization: `Bearer ${config.token}` } : {}) }, JSON.stringify({ phone, code }))
      }
    case 'msg91':
      return async (phone, code) => {
        const query = new URLSearchParams({ template_id: config.templateId, mobile: `91${phone}`, otp: code })
        const answer = await post(`https://control.msg91.com/api/v5/otp?${query}`, { authkey: config.authKey, 'content-type': 'application/json' })
        // MSG91 answers 200 even when it refuses. The reason is in the body.
        if (!/"type"\s*:\s*"success"/.test(answer)) throw new Error(`msg91 refused: ${forLog(answer)}`)
      }
    case 'twilio':
      return async (phone, code) => {
        const { accountSid, authToken, from } = config
        const form = new URLSearchParams({ To: `+91${phone}`, Body: codeText(code), ...(from.startsWith('MG') ? { MessagingServiceSid: from } : { From: from }) })
        await post(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
          { authorization: `Basic ${btoa(`${accountSid}:${authToken}`)}`, 'content-type': 'application/x-www-form-urlencoded' },
          form.toString(),
        )
      }
  }
}

/** Providers repeat the number and the code in their errors. Neither belongs in a log. */
const forLog = (answer: string) => answer.replace(/\d{4,}/g, '…').slice(0, 200)
