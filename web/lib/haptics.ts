/** Android only: iPhones ignore this, so touch is never the only signal. */
const patterns = { tap: 8, light: 15, heavy: 35, yes: [30, 60, 40], warn: [40, 100, 40], no: [60, 50, 60, 50, 90] } as const

export function haptic(kind: keyof typeof patterns = 'tap'): void {
  try {
    navigator.vibrate?.(patterns[kind] as number | number[])
  } catch {
    /* not allowed before the first touch */
  }
}
