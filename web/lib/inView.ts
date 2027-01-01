/** Looks without a code, about a second of them, until it counts as taken away. A hand is never quite still, and glare hides it for a moment. */
const GONE = 6

/** Takes what one look has found, and gives back what has not been told yet. */
export type InView = (seen: readonly string[]) => string | undefined

/**
 * What a camera sees, told once. A square for payments hangs at every gate, and a code that was refused is still being held up: neither may
 * be read over and over, and neither may hide the pass that is held beside it. Taken away and shown again, it counts again.
 */
export function inView(): InView {
  const told = new Map<string, number>()
  return (seen) => {
    for (const [text, missed] of told) {
      if (seen.includes(text)) told.set(text, 0)
      else if (missed + 1 >= GONE) told.delete(text)
      else told.set(text, missed + 1)
    }
    const fresh = seen.find((text) => text && !told.has(text))
    if (fresh) told.set(fresh, 0)
    return fresh
  }
}

/** Our own passes, cards and permits hold six digits and nothing else. The number of a parcel can have six digits in it as well. */
export const sixDigits = (text: string): string | null => /^\d{3}[ -]?\d{3}$/.exec(text.trim())?.[0].replace(/\D/g, '') ?? null
