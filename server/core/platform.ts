import type { Message } from '@shared/messages'

/** What the host (Node, or a browser running the demo) provides. Nothing outside this file knows which one it is. */
export interface PushPayload extends Message {
  /** What it is written in, so that whatever the server says to an answer given right there comes in the same language. */
  lang?: 'en' | 'hi'
  link: string
  tag?: string
  kind: string
  data?: Record<string, unknown>
}

export interface PushTarget {
  endpoint: string
  p256dh: string
  auth: string
}

export interface Platform {
  /** Demo mode seeds sample data, shows sign-in codes on screen and allows one-tap personas. */
  demo: boolean
  /** Shows sign-in codes on screen when no SMS provider is configured. Never true in production. */
  revealCodes: boolean
  secureCookies: boolean
  pushKey?: string
  sendPush?: (target: PushTarget, payload: PushPayload, opts: { urgent: boolean; ttlSeconds: number }) => Promise<'sent' | 'gone' | 'failed'>
  sendSms?: (phone: string, code: string) => Promise<void>
  /** One-time key printed at first start, needed to create the first head-office account. */
  setupKey?: string
  now: () => Date
}

/** Whether a number alone lets somebody in. Without a text service only their own PIN or a joining link does. */
export const canSendCodes = (p: Platform): boolean => Boolean(p.sendSms) || p.revealCodes || p.demo

export const basePlatform = (over: Partial<Platform> = {}): Platform => ({
  demo: false,
  revealCodes: false,
  secureCookies: false,
  now: () => new Date(),
  ...over,
})
