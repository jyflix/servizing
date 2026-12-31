import { describe, expect, it } from 'vitest'
import { Problem, readConfig } from './config'

const problem = (env: Record<string, string>) => {
  try {
    readConfig(env)
  } catch (error) {
    expect(error).toBeInstanceOf(Problem)
    return (error as Problem).message
  }
  throw new Error('expected these settings to be refused')
}

describe('settings', () => {
  it('works with nothing set, and treats empty text as not set', () => {
    const plain = readConfig({})
    expect(plain).toMatchObject({ port: 8787, dataDir: './.data', demo: false, development: false, https: false, trustProxy: 0, sms: null, vapid: null })
    expect(plain.databaseUrl).toBeUndefined()
    expect(readConfig({ PORT: '', DATABASE_URL: ' ', DEMO: '', APP_URL: '', TRUST_PROXY: '', SMS_PROVIDER: '', VAPID_PUBLIC_KEY: '' })).toEqual(plain)
  })
  it('reads what a real installation sets', () => {
    const c = readConfig({ PORT: '80', DATABASE_URL: 'postgresql://app:secret@db/chowk', APP_URL: 'https://society.example.com/', TRUST_PROXY: 'true', SETUP_KEY: 'open-sesame', VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' })
    expect(c).toMatchObject({ port: 80, databaseUrl: 'postgresql://app:secret@db/chowk', appUrl: 'https://society.example.com', https: true, trustProxy: 1, setupKey: 'open-sesame', vapid: { publicKey: 'pub', privateKey: 'priv' }, vapidSubject: 'https://society.example.com' })
    expect(readConfig({ APP_URL: 'http://192.168.1.5:8787' })).toMatchObject({ https: false, vapidSubject: 'mailto:alerts@example.com' })
  })
  it.each([['1', true], ['true', true], ['yes', true], ['0', false], ['false', false]])('reads DEMO=%s', (value, on) => {
    expect(readConfig({ DEMO: value }).demo).toBe(on)
  })
  it('knows what each SMS provider needs', () => {
    expect(readConfig({ SMS_PROVIDER: 'webhook', SMS_WEBHOOK_URL: 'https://sms.example.com/send' }).sms).toEqual({ provider: 'webhook', url: 'https://sms.example.com/send', token: undefined })
    expect(readConfig({ SMS_PROVIDER: 'msg91', MSG91_AUTH_KEY: 'k', MSG91_TEMPLATE_ID: 't' }).sms).toEqual({ provider: 'msg91', authKey: 'k', templateId: 't' })
    expect(readConfig({ SMS_PROVIDER: 'twilio', TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM: '+15550001111' }).sms).toEqual({ provider: 'twilio', accountSid: 'AC1', authToken: 't', from: '+15550001111' })
    expect(problem({ SMS_PROVIDER: 'msg91' })).toContain('MSG91_AUTH_KEY: Needed because SMS_PROVIDER is msg91.\n  MSG91_TEMPLATE_ID: Needed')
    expect(problem({ SMS_PROVIDER: 'pigeon' })).toContain('SMS_PROVIDER: Use none, webhook, msg91 or twilio.')
  })
  it('says in plain words what is wrong, all together', () => {
    const said = problem({ PORT: 'eighty', DATABASE_URL: 'mysql://db', APP_URL: 'society.example.com', DEMO: 'maybe', SETUP_KEY: 'short' })
    expect(said.split('\n')).toEqual([
      'The server cannot start until these settings are fixed:',
      '  PORT: Use a port number such as 8787.',
      '  DATABASE_URL: Use an address that starts with postgres://',
      '  DEMO: Use 1 for on or 0 for off.',
      '  APP_URL: Use a full address such as https://society.example.com',
      '  SETUP_KEY: Use at least 8 characters.',
    ])
    expect(problem({ DATABASE_URL: 'postgres://app:pa/ss@db:5432/chowk' })).toContain('DATABASE_URL: This is not a complete address. If the password has signs')
    expect(problem({ VAPID_PRIVATE_KEY: 'x' })).toContain('VAPID_PUBLIC_KEY: The two VAPID keys go together.')
  })
})
