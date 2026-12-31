const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz'

/** A sortable, prefixed id such as `tkt_01jq8m3k7wz4r9`. Works in Node and in the browser. */
export function newId(prefix: string): string {
  let time = Date.now()
  let head = ''
  for (let i = 0; i < 9; i++) {
    head = ALPHABET[time % 32] + head
    time = Math.floor(time / 32)
  }
  const bytes = crypto.getRandomValues(new Uint8Array(9))
  let tail = ''
  for (const b of bytes) tail += ALPHABET[b % 32]
  return `${prefix}_${head}${tail}`
}

/** A numeric code with no leading zero, for gate passes and sign-in. */
export function numericCode(digits: number): string {
  const [n = 0] = crypto.getRandomValues(new Uint32Array(1))
  const min = 10 ** (digits - 1)
  return String(min + (n % (9 * min)))
}

/** An unguessable token for sessions and invite links. */
export function secretToken(bytes = 32): string {
  let s = ''
  for (const b of crypto.getRandomValues(new Uint8Array(bytes))) s += ALPHABET[b % 32]
  return s
}

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}
