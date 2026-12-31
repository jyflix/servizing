import { animate } from 'motion/react'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { roundRupee, rupees, type Paise } from '@shared/money'
import { cx } from '@/lib/cx'
import { useCalm } from '@/lib/hooks'
import { easeMove } from '@/motion/tokens'

/**
 * A sum that matters. It stands still when the page opens, and runs to its new value only when it changes while you watch,
 * so nobody waits for a number they came to read.
 */
export function Amount({ paise, className, onSettled }: { paise: Paise; className?: string; onSettled?: () => void }) {
  const ref = useRef<HTMLSpanElement>(null)
  const from = useRef(paise)
  const settled = useRef(onSettled)
  settled.current = onSettled
  const calm = useCalm()
  useLayoutEffect(() => {
    const el = ref.current!
    const start = from.current
    from.current = paise
    if (start === paise) return
    if (calm) {
      settled.current?.()
      return
    }
    el.textContent = rupees(start)
    const run = animate(start, paise, {
      duration: 1.15,
      ease: easeMove,
      onUpdate: (n) => (el.textContent = rupees(roundRupee(n))),
      onComplete: () => {
        el.textContent = rupees(paise)
        settled.current?.()
      },
    })
    return () => {
      run.stop()
      el.textContent = rupees(paise)
    }
  }, [paise, calm])
  return (
    <span className={cx('leading-[inherit]', className)}>
      <span ref={ref} aria-hidden className="leading-[inherit] t-num">
        {rupees(paise)}
      </span>
      <span className="sr-only">{rupees(paise)}</span>
    </span>
  )
}

/** The largest type that still fits the line, whatever the sum. The parent sets the width. */
export function BigAmount({ paise, onSettled, className, most = 7, after }: { paise: Paise; onSettled?: () => void; className?: string; most?: number; after?: ReactNode }) {
  // A lakh is wider than a thousand: give each character its share of the line, and stop growing on a desk. The size is kept while
  // the sum runs down, so ₹36,331 does not swell past the edge on its way to nothing.
  const widest = useRef(5)
  widest.current = Math.max(widest.current, rupees(paise).length)
  return (
    <span className="block [container-type:inline-size]">
      <span className="flex items-center gap-5 whitespace-nowrap font-[790] leading-[0.95] tracking-[-0.03em] [font-stretch:104%]" style={{ fontSize: `min(${most}rem, ${(100 / widest.current / 0.57).toFixed(1)}cqw)` }}>
        <Amount paise={paise} onSettled={onSettled} className={className} />
        {after}
      </span>
    </span>
  )
}
