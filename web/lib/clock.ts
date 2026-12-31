import { setClockTo } from '@shared/time'

/**
 * What time it is in the society. A phone whose own clock is wrong would take a ring at the gate for long over, or a late job for
 * one with hours to spare. So the server's clock decides: every answer it sends says when it was sent.
 */
let ahead = 0

/** Use this instead of `Date.now()` wherever a time from the server is compared with now. */
export const now = (): number => Date.now() - ahead
setClockTo(now)

/** Takes the `Date` of an answer. `asked` is when this phone sent the question, by its own clock. */
export function setClock(sent: string | null, asked: number, got = Date.now()): void {
  const at = Date.parse(sent ?? '')
  // An answer that took long could have been sent at any moment in between.
  if (Number.isNaN(at) || got - asked > 8000) return
  // The header counts whole seconds. What it leaves open is not worth a jump on every clock on the page.
  const least = asked - at - 2500
  const most = got - at + 1500
  if (ahead >= least && ahead <= most) return
  ahead = least <= 0 && most >= 0 ? 0 : Math.round((asked + got) / 2 - at - 500)
}
