import { CurrencyInr, IdentificationCard, Megaphone, Package, Siren, Wrench, type Icon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { count, plural } from '@shared/money'
import { fmtAgo } from '@shared/time'
import { useBase } from '@/app/base'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { goto } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { Plate } from '@/ui/Plate'
import { Section } from '@/ui/Surface'

type Item = Out['society']['feed']['items'][number]
const icons: Record<Item['kind'], Icon> = { ticket: Wrench, visit: IdentificationCard, payment: CurrencyInr, parcel: Package, sos: Siren, notice: Megaphone }
const FEW = 8

/** A flat in the middle of a sentence is a number plate there too. Brackets round it stay with it at the end of a line. */
export function withPlates(text: string): ReactNode {
  return text.split(/(\(?\b[A-Z0-9]{1,3}-\d{3,4}\b\)?)/).map((part, i) =>
    i % 2 ? (
      <span key={i} className="whitespace-nowrap">
        {part.startsWith('(') && '('}
        <Plate label={part.replace(/[()]/g, '')} size="s" className="relative -top-px mx-px align-middle" />
        {part.endsWith(')') && ')'}
      </span>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  )
}

/** What just happened, newest on top. New lines push in by themselves while the page is open. */
export function Feed({ overview: o }: { overview?: Out['society']['overview'] }) {
  const api = useApi()
  const q = useQuery(api.society.feed.queryOptions())
  const [all, setAll] = useState(false)
  // Lines that were there when the page opened just stand there. Only what comes after them arrives.
  const seen = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (q.data) seen.current ??= new Set(q.data.items.map((i) => i.id))
  }, [q.data])
  const now = o && [o.gate.inside > 0 && `${plural(o.gate.inside, 'visitor')} inside`, o.gate.parcelsHeld > 0 && `${plural(o.gate.parcelsHeld, 'parcel')} at the gate`, o.staff.onDuty > 0 && `${count(o.staff.onDuty)} staff on duty`].filter(Boolean).join(', ')
  return (
    <Section title={<>Just now{now && <span className="mt-0.5 block font-[500] [font-stretch:100%] t-small text-ink-2">{now}</span>}</>}>
      <Await query={q} skeleton={<SkeletonRows rows={6} />} isEmpty={(d) => !d.items.length} empty={<div className="card"><Empty compact title="Quiet so far">What people do at the gate, on complaints and with bills shows here as it happens.</Empty></div>}>
        {(d) => (
          <div className="card overflow-clip">
            <ul className="ruled" aria-live="polite" aria-relevant="additions">
              <AnimatePresence initial={false} mode="popLayout">
                {d.items.slice(0, all ? 40 : FEW).map((i) => (
                  <motion.li key={i.id} layout={all ? false : 'position'} layoutDependency={d.items[0]?.id} initial={seen.current?.has(i.id) === false ? { opacity: 0, y: -26 } : false} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={spring.calm} className="relative">
                    <Line item={i} fresh={seen.current?.has(i.id) === false} />
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
            {!all && d.items.length > FEW && <Button tone="ghost" size="s" full className="rounded-none border-t border-line" onClick={() => setAll(true)}>Show more</Button>}
          </div>
        )}
      </Await>
    </Section>
  )
}

function Line({ item: i, fresh }: { item: Item; fresh: boolean }) {
  const base = useBase()
  const now = useNow(30_000)
  const I = icons[i.kind]
  return (
    // `/sos` is where help is called. What became of a call for help stands in the history, and one that is still going on at its top.
    <Link to={base + (i.kind === 'sos' ? '/sos-history' : i.link)} viewTransition onClick={() => goto('push')} className="relative flex gap-3 px-4 py-3 transition-colors duration-100 hover:bg-slab/50 active:bg-slab">
      {fresh && <motion.span aria-hidden initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 2.4, ease: 'easeIn' }} className="absolute inset-0 bg-enamel-soft" />}
      <I size={20} weight="duotone" className={cx('relative mt-0.5 shrink-0', i.tone === 'good' ? 'text-go-text' : i.tone === 'bad' ? 'text-stop-text' : 'text-ink-3')} aria-hidden />
      <span className="relative min-w-0 flex-1">
        <span className="block text-[0.9375rem] leading-snug [overflow-wrap:anywhere]">{withPlates(i.text)}</span>
        <span className="mt-0.5 block t-small text-ink-3">{fmtAgo(i.at, now)}</span>
      </span>
    </Link>
  )
}
