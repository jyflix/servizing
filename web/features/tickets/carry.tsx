import { animate, motion, useMotionValue } from 'motion/react'
import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { haptic } from '@/lib/haptics'
import { spring } from '@/motion/tokens'
import type { Item } from './words'

const START = 6
/** Small, and hung below the pointer, so that the face it is meant for stays in sight. */
const SMALL = 0.74
const HANG = { x: -26, y: 20 }

/**
 * Carrying a card to a person. The card itself stays where it is, a little faded, and a copy follows the pointer above everything
 * else, so a long column or a scrolled page never cuts it off. Letting go over a face hands it over; anywhere else, or Escape,
 * and it goes back. Only for a mouse or a pen: a finger scrolls, and has the button on the card.
 */
export function useCarry(onDrop: (x: Item, userId: string) => void) {
  const [carrying, setCarrying] = useState<{ ticket: Item; width: number } | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const scale = useMotionValue(1)
  const fade = useMotionValue(1)
  const drop = useRef(onDrop)
  drop.current = onDrop

  const grab = (ticket: Item) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || e.pointerType === 'touch') return
    const box = e.currentTarget.getBoundingClientRect()
    const from = { x: e.clientX, y: e.clientY }
    let live = false
    let target: string | null = null

    const person = (at: { clientX: number; clientY: number }) => document.elementFromPoint(at.clientX, at.clientY)?.closest<HTMLElement>('[data-person]') ?? null
    const move = (m: globalThis.PointerEvent) => {
      if (!live) {
        if (Math.hypot(m.clientX - from.x, m.clientY - from.y) < START) return
        live = true
        x.set(box.left)
        y.set(box.top)
        scale.set(1)
        fade.set(1)
        void animate(scale, SMALL, spring.quick)
        document.body.style.cursor = 'grabbing'
        document.body.style.userSelect = 'none'
        haptic('light')
        setCarrying({ ticket, width: box.width })
      }
      x.set(m.clientX + HANG.x)
      y.set(m.clientY + HANG.y)
      const now = person(m)?.dataset.person ?? null
      if (now !== target) {
        target = now
        setOver(now)
      }
    }
    const end = (u?: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', key, true)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      if (!live) return
      // The click that follows a drag is not somebody opening the card.
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
      const face = u && target ? person(u) : null
      setOver(null)
      const settle = () => setCarrying(null)
      if (face && target) {
        const f = face.getBoundingClientRect()
        haptic('yes')
        void Promise.all([animate(x, f.left + 14, spring.quick), animate(y, f.top + 14, spring.quick), animate(scale, 0.12, spring.quick), animate(fade, 0, spring.quick)]).then(settle)
        drop.current(ticket, target)
      } else void Promise.all([animate(x, box.left, spring.base), animate(y, box.top, spring.base), animate(scale, 1, spring.base)]).then(settle)
    }
    const cancel = () => end()
    const key = (k: KeyboardEvent) => {
      if (k.key !== 'Escape') return
      k.stopPropagation()
      target = null
      end()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', key, true)
  }

  const layer = (draw: (ticket: Item) => ReactNode) =>
    createPortal(
      carrying && (
        <motion.div aria-hidden className="pointer-events-none fixed left-0 top-0 z-50 origin-top-left" style={{ x, y, scale, opacity: fade, width: carrying.width }}>
          {draw(carrying.ticket)}
        </motion.div>
      ),
      document.body,
    )
  return { carrying: carrying?.ticket ?? null, over, grab, layer }
}
const swallow = (e: MouseEvent) => {
  e.preventDefault()
  e.stopPropagation()
}
