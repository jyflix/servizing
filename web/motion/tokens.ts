import type { Transition } from 'motion/react'

/**
 * Springs for anything that moves in space; they never feel late and can be interrupted.
 * Most of what people touch all day uses `press` and `quick`, which are over before they are noticed.
 * `lively` and `stamp` overshoot, and are kept for moments that deserve it.
 */
export const spring = {
  /** Buttons and toggles under the finger. */
  press: { type: 'spring', visualDuration: 0.15, bounce: 0 },
  /** Small parts: chips, lamps, tab markers. */
  quick: { type: 'spring', stiffness: 1400, damping: 67 },
  /** Cards, rows, things changing place. */
  base: { type: 'spring', stiffness: 700, damping: 48 },
  /** Sheets, panels, whole pages. */
  calm: { type: 'spring', stiffness: 300, damping: 31 },
  /** A little life: the tab plate, an arriving card. */
  lively: { type: 'spring', stiffness: 380, damping: 27 },
  /** A rubber stamp landing. */
  stamp: { type: 'spring', visualDuration: 0.35, bounce: 0.45 },
  /** The barrier arm: heavy, with one settle at the top. */
  barrier: { type: 'spring', stiffness: 90, damping: 11, mass: 1.1 },
} as const satisfies Record<string, Transition>

export const fade = { duration: 0.14, ease: 'easeOut' } as const satisfies Transition
export const easeOut = [0.05, 0.7, 0.1, 1] as const
export const easeMove = [0.2, 0, 0, 1] as const

/** Entrance for the first few things on a page. Keep it under six items. */
export const rise = (i = 0) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { ...spring.calm, delay: 0.03 + i * 0.045 },
})
