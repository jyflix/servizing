const ROUNDS = 120_000
const enc = new TextEncoder()
const hex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b as ArrayBuffer), (x) => x.toString(16).padStart(2, '0')).join('')
const unhex = (s: string) => new Uint8Array(s.match(/../g)!.map((h) => parseInt(h, 16)))

async function derive(pin: string, salt: Uint8Array, rounds: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: rounds }, key, 256))
}

export async function hashPin(pin: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return `${ROUNDS}.${hex(salt)}.${await derive(pin, salt, ROUNDS)}`
}

/** Looks like a stored PIN and belongs to nobody. */
const NOBODYS = `${ROUNDS}.${'0'.repeat(32)}.${'0'.repeat(64)}`

/**
 * `stored` is missing when nobody has the number, or when they never set a PIN. The work is done all the same: an answer that
 * came back sooner would say which numbers belong to residents.
 */
export async function checkPin(pin: string, stored: string | null | undefined): Promise<boolean> {
  const [rounds = '0', salt = '', want = ''] = (stored ?? NOBODYS).split('.')
  const got = await derive(pin, unhex(salt), Number(rounds))
  // Same length every time, so comparing every character leaks nothing useful.
  let diff = got.length ^ want.length
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i % Math.max(1, want.length))
  return stored ? diff === 0 : false
}

/** The PINs people try first: 1111, 1122, 1212, 1234 and 4321, and every year somebody could have been born in. */
export const isEasyPin = (pin: string): boolean => /^(\d)\1(\d)\2$|^(\d\d)\3$|^(19|20)\d\d$/.test(pin) || '01234567890'.includes(pin) || '09876543210'.includes(pin)
