import { z } from 'zod'

/** Something the person starting the server can put right. Printed as a sentence, without a stack trace. */
export class Problem extends Error {}

export type SmsConfig =
  | { provider: 'webhook'; url: string; token?: string }
  | { provider: 'msg91'; authKey: string; templateId: string }
  | { provider: 'twilio'; accountSid: string; authToken: string; from: string }

export interface Config {
  port: number
  /** Postgres when set. Otherwise the database lives in `dataDir`. */
  databaseUrl?: string
  dataDir: string
  demo: boolean
  /** Running from source with `npm run dev`. Without an SMS provider, sign-in codes are then shown on screen. */
  development: boolean
  appUrl?: string
  https: boolean
  /** How many proxies of our own stand in front of the server. */
  trustProxy: number
  setupKey?: string
  sms: SmsConfig | null
  vapid: { publicKey: string; privateKey: string } | null
  vapidSubject: string
}

/** Hosting panels and Compose files pass unset variables as empty text. */
const blank = (v: unknown) => (typeof v === 'string' && !v.trim() ? undefined : typeof v === 'string' ? v.trim() : v)
const text = z.preprocess(blank, z.string().optional())
const url = z.preprocess(blank, z.url({ protocol: /^https?$/, error: 'Use a full address such as https://society.example.com' }).optional())
const flag = z.preprocess(blank, z.enum(['0', '1', 'false', 'true', 'no', 'yes', 'off', 'on'], 'Use 1 for on or 0 for off.').optional()).transform((v) => ['1', 'true', 'yes', 'on'].includes(v ?? '0'))
const whole = (max: number, usual: number, error: string) => z.preprocess(blank, z.coerce.number(error).int(error).min(0, error).max(max, error).default(usual))

const environment = z
  .object({
    PORT: whole(65_535, 8787, 'Use a port number such as 8787.'),
    DATABASE_URL: z.preprocess(
      blank,
      z
        .string()
        .regex(/^postgres(ql)?:\/\//, { error: 'Use an address that starts with postgres://', abort: true })
        .refine((v) => URL.canParse(v), 'This is not a complete address. If the password has signs such as @ or /, write them as %40 and %2F.')
        .optional(),
    ),
    DATA_DIR: z.preprocess(blank, z.string().default('./.data')),
    DEMO: flag,
    NODE_ENV: text,
    APP_URL: url,
    TRUST_PROXY: z.preprocess((v) => (blank(v) === 'true' ? 1 : v), whole(9, 0, 'Say how many proxies stand in front of the server, such as 1.')),
    SETUP_KEY: z.preprocess(blank, z.string().min(8, 'Use at least 8 characters.').optional()),
    SMS_PROVIDER: z.preprocess(blank, z.enum(['none', 'webhook', 'msg91', 'twilio'], 'Use none, webhook, msg91 or twilio.').default('none')),
    SMS_WEBHOOK_URL: url,
    SMS_WEBHOOK_TOKEN: text,
    MSG91_AUTH_KEY: text,
    MSG91_TEMPLATE_ID: text,
    TWILIO_ACCOUNT_SID: text,
    TWILIO_AUTH_TOKEN: text,
    TWILIO_FROM: text,
    VAPID_PUBLIC_KEY: text,
    VAPID_PRIVATE_KEY: text,
    VAPID_SUBJECT: z.preprocess(blank, z.string().regex(/^(mailto:.+@.+|https:\/\/.+)$/, 'Use mailto:you@example.com or an https:// address.').optional()),
  })
  .superRefine((e, ctx) => {
    const needed: Record<typeof e.SMS_PROVIDER, (keyof typeof e)[]> = {
      none: [],
      webhook: ['SMS_WEBHOOK_URL'],
      msg91: ['MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID'],
      twilio: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM'],
    }
    for (const key of needed[e.SMS_PROVIDER]) if (!e[key]) ctx.addIssue({ code: 'custom', path: [key], message: `Needed because SMS_PROVIDER is ${e.SMS_PROVIDER}.` })
    if (Boolean(e.VAPID_PUBLIC_KEY) !== Boolean(e.VAPID_PRIVATE_KEY)) ctx.addIssue({ code: 'custom', path: [e.VAPID_PUBLIC_KEY ? 'VAPID_PRIVATE_KEY' : 'VAPID_PUBLIC_KEY'], message: 'The two VAPID keys go together. Set both, or neither.' })
  })

function smsOf(e: z.infer<typeof environment>): SmsConfig | null {
  switch (e.SMS_PROVIDER) {
    case 'webhook':
      return { provider: 'webhook', url: e.SMS_WEBHOOK_URL!, token: e.SMS_WEBHOOK_TOKEN }
    case 'msg91':
      return { provider: 'msg91', authKey: e.MSG91_AUTH_KEY!, templateId: e.MSG91_TEMPLATE_ID! }
    case 'twilio':
      return { provider: 'twilio', accountSid: e.TWILIO_ACCOUNT_SID!, authToken: e.TWILIO_AUTH_TOKEN!, from: e.TWILIO_FROM! }
    case 'none':
      return null
  }
}

/** Reads and checks the settings together, so a mistake shows at the start and not when the first code is sent. `.env.example` explains each one. */
export function readConfig(env: Record<string, string | undefined>): Config {
  const read = environment.safeParse(env)
  if (!read.success) throw new Problem(`The server cannot start until these settings are fixed:\n${read.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`)
  const e = read.data
  const appUrl = e.APP_URL?.replace(/\/+$/, '')
  const https = Boolean(appUrl?.startsWith('https://'))
  return {
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    dataDir: e.DATA_DIR,
    demo: e.DEMO,
    development: e.NODE_ENV === 'development',
    appUrl,
    https,
    trustProxy: e.TRUST_PROXY,
    setupKey: e.SETUP_KEY,
    sms: smsOf(e),
    vapid: e.VAPID_PUBLIC_KEY ? { publicKey: e.VAPID_PUBLIC_KEY, privateKey: e.VAPID_PRIVATE_KEY! } : null,
    vapidSubject: e.VAPID_SUBJECT ?? (https ? appUrl! : 'mailto:alerts@example.com'),
  }
}
