import { shrink } from '@/lib/files'

/**
 * Photos taken where there is no signal. They wait here, small, until the check goes in. They are kept apart from the answers: a
 * picture that does not fit costs a picture, and never an answer.
 */
const NAME = 'snap-'
/** A browser gives us room for two and a half million letters at the least. Pictures may take this much of it, and the answers have the rest. */
const ROOM = 1_800_000
/** The longer side. Enough to see what is leaking, and still readable at the second size, which is for a phone that is nearly full. */
const SIZES = [900, 560] as const
/** All pictures of this visit, also those for which the phone had no room. */
const open = new Map<string, string>()

const names = (): string[] => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((key): key is string => key?.startsWith(NAME) ?? false)

function store(name: string, data: string): boolean {
  try {
    const others = names().reduce((n, key) => n + (key === name ? 0 : localStorage.getItem(key)!.length), 0)
    if (others + data.length > ROOM) return false
    localStorage.setItem(name, data)
    return true
  } catch {
    return false
  }
}

const asData = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const r = new FileReader()
    r.addEventListener('load', () => done(String(r.result)))
    r.addEventListener('error', () => fail(new Error('We could not read that photo. Please try another.')))
    r.readAsDataURL(blob)
  })

/** Puts a photo away under this name. `safe` is false when the phone is full: then it lasts only as long as the page is open. */
export async function keepPicture(owner: string, file: Blob): Promise<{ name: string; safe: boolean }> {
  const name = NAME + owner
  for (const size of SIZES) {
    const data = await asData(await shrink(file, size))
    if (size === SIZES[0]) open.set(name, data)
    if (store(name, data)) return { name, safe: true }
  }
  return { name, safe: false }
}

export function pictureOf(name: string | undefined): string | undefined {
  if (!name) return undefined
  const known = open.get(name)
  if (known) return known
  try {
    const found = localStorage.getItem(name)
    if (found) open.set(name, found)
    return found ?? undefined
  } catch {
    return undefined
  }
}

export function forgetPicture(name: string): void {
  open.delete(name)
  try {
    localStorage.removeItem(name)
  } catch {
    /* storage blocked: then it was only in memory */
  }
}

/** Takes one picture out of the phone's store, because something that matters more has to go in. It is still there while the page is open. */
export function makeRoom(): boolean {
  try {
    const [name] = names()
    if (!name) return false
    pictureOf(name)
    localStorage.removeItem(name)
    return true
  } catch {
    return false
  }
}

export function asBlob(data: string): Blob {
  const [head = '', body = ''] = data.split(',')
  const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
  return new Blob([bytes], { type: /data:([^;]+)/.exec(head)?.[1] ?? 'image/jpeg' })
}
