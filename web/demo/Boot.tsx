import { ArrowClockwise } from '@phosphor-icons/react'
import { motion, MotionConfig } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SocietyPortrait } from '@/art/Skyline'
import { Wordmark } from '@/art/Logo'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { startBackend } from './backend'

/** While the in-page server starts, the society goes up floor by floor. The floors are the real progress. */
export function Boot({ children }: { children: () => ReactNode }) {
  const [share, setShare] = useState(0)
  const [doing, setDoing] = useState('Bringing the society server')
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    window.__stage ??= { seats: {} }
    startBackend((s, d) => {
      setShare((x) => Math.max(x, s))
      setDoing(d)
    }).then(
      (transport) => {
        window.__stage!.transport = transport
        setTimeout(() => setReady(true), 250)
      },
      (e: Error) => {
        console.error(e)
        setError(e.message)
      },
    )
  }, [])
  if (ready) return <>{children()}</>
  const grown = [10, 13, 12, 9].map((full) => Math.max(1, Math.round(full * share)))
  return (
    <MotionConfig reducedMotion="user">
      <div className="relative grid min-h-dvh place-items-end overflow-hidden">
        <SocietyPortrait className="absolute inset-0 size-full" tree="gulmohar" seed="boot" towers={grown.map((floors, i) => ({ name: 'ABCD'[i]!, floors, perFloor: 4 }))} />
        <div className="relative w-full p-5 sm:p-10">
          <div className="mx-auto max-w-md rounded-sheet bg-paper p-6 shadow-lift">
            <Wordmark size={24} />
            {error ? (
              <div className="mt-5" role="alert">
                <p className="font-[600]">The demo could not start here.</p>
                <p className="mt-1 text-ink-2">{error}</p>
                <Button className="mt-4" icon={ArrowClockwise} onClick={() => window.location.reload()}>Try again</Button>
              </div>
            ) : (
              <>
                <p className="mt-5 text-ink-2" role="status">{doing}</p>
                <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slab" role="progressbar" aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Loading">
                  <motion.div className="h-full origin-left rounded-full bg-enamel" animate={{ scaleX: share }} transition={spring.calm} />
                </div>
                <p className="mt-3 t-small text-ink-3">The whole app, server and database included, is starting inside this page. About 7 MB, once.</p>
              </>
            )}
          </div>
        </div>
      </div>
    </MotionConfig>
  )
}
