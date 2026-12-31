import { PenNib } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useMe } from '@/app/me'
import { placeHi } from '@/features/gate/placeWords'
import { sayError, useApiClient } from '@/lib/api'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { easeOut, spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Seen } from '@/ui/Moments'
import { ActionBar } from '@/ui/Page'
import { MARGIN, PAPER } from './Register'
import type { LogEntry } from './words'

/** Lines a hand's width apart, with the words sitting on them. */
const RULED = 'repeating-linear-gradient(transparent 0 calc(2.125rem - 1px), var(--line) calc(2.125rem - 1px) 2.125rem)'

/**
 * What the last shift wrote for this one. It has the page to itself until somebody signs under it, because a note nobody
 * read is how a stuck lift stays stuck. Whoever wrote it cannot sign it, and goes straight to the register.
 */
export function SignOff({ notes, children }: { notes: LogEntry[]; children: ReactNode }) {
  const client = useApiClient()
  const queryClient = useQueryClient()
  const me = useMe()
  const { t, day, time } = useWords()
  // Held while the signature is drawn: the server's answer would take the page away first.
  const [signed, setSigned] = useState<LogEntry[] | null>(null)
  const shown = signed ?? notes

  const sign = async () => {
    if (signed) return
    setSigned(notes)
    haptic('yes')
    const drawn = new Promise((r) => setTimeout(r, 1100))
    const refresh = () => queryClient.invalidateQueries({ queryKey: [['security']] })
    try {
      for (const n of notes) await client.security.ackHandover.mutate({ entryId: n.id })
      await Promise.all([drawn, refresh()])
    } catch (e) {
      // Nothing was signed, so the name goes at once. Without a signal the refresh alone would take seconds.
      haptic('warn')
      toast(sayError(e), { tone: 'bad' })
      void refresh()
    }
    setSigned(null)
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      {shown.length ? (
        <motion.div key="sign" exit={{ y: -30, opacity: 0, transition: { duration: 0.18 } }} className="min-[900px]:max-w-2xl">
          <p className="mb-3 px-1 text-lg font-[640]">{t('Read this before you start', 'शुरू करने से पहले पढ़ें')}</p>
          <article className="card overflow-hidden" style={{ backgroundImage: PAPER }}>
            {shown.map((n) => (
              <div key={n.id} className="grid border-b-2 border-line pb-4 pt-3" style={{ gridTemplateColumns: `${MARGIN} minmax(0,1fr)` }}>
                <div className="pl-4 pr-2 pt-1.5 leading-tight">
                  <p className="t-label font-[680] t-num">{time(n.createdAt)}</p>
                  <p className="mt-0.5 t-small text-ink-3">{day(n.createdAt)}</p>
                </div>
                <div className="pl-4 pr-4">
                  <p className="whitespace-pre-line text-xl font-[560] [overflow-wrap:anywhere]" style={{ lineHeight: '2.125rem', backgroundImage: RULED }}>{n.note}</p>
                  <p className="mt-2 text-enamel-text font-[620]">{n.by}<span className="ml-2 t-small text-ink-3">{t(n.post, placeHi(n.post))}</span></p>
                </div>
              </div>
            ))}
            <div className="grid items-end pb-5 pt-9" style={{ gridTemplateColumns: `${MARGIN} minmax(0,1fr)` }}>
              <p className="pl-4 t-label text-ink-2">{t('Read by', 'पढ़ा')}</p>
              <div className="relative mx-4 h-12 border-b-2 border-ink-3">
                {signed && <Seen><Signature name={me.user.name} /></Seen>}
              </div>
            </div>
          </article>
          <ActionBar className="min-[900px]:!pt-5">
            <Button size="xl" full icon={PenNib} busy={Boolean(signed)} onClick={() => void sign()}>
              {t('I have read it. Sign', 'पढ़ लिया। साइन करें')}
            </Button>
          </ActionBar>
        </motion.div>
      ) : (
        <motion.div key="open" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={spring.calm}>
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** The guard's name in blue ink, written from left to right, with the line people draw under it. */
function Signature({ name }: { name: string }) {
  return (
    <span className="absolute inset-x-0 bottom-1.5 text-enamel-text" role="status">
      <motion.span initial={{ clipPath: 'inset(-20% 100% -40% 0)' }} animate={{ clipPath: 'inset(-20% 0% -40% 0)' }} transition={{ duration: 0.55, ease: 'linear' }} className="block w-fit -rotate-3 text-[1.75rem] font-[520] leading-none tracking-[-0.02em] [font-stretch:80%]">
        {name}
      </motion.span>
      <svg viewBox="0 0 200 20" className="absolute -bottom-2 left-2 h-4 w-40" fill="none" aria-hidden>
        <motion.path d="M4 12C50 4 110 2 176 6c-40 0-80 3-104 9" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ pathLength: { duration: 0.3, delay: 0.5, ease: easeOut }, opacity: { duration: 0.01, delay: 0.5 } }} />
      </svg>
    </span>
  )
}
