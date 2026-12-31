import { CalendarBlank, Check, FilePdf, MapPin } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'
import { brand } from '@shared/brand'
import type { TreeId } from '@shared/catalog'
import { clip } from '@shared/format'
import { dayPart, fmtTime, fmtWeekday, istDay } from '@shared/time'
import { lights } from '@/art/light'
import { Mark } from '@/art/Logo'
import { Tree } from '@/art/parts'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { spring } from '@/motion/tokens'
import { Buildings, frame, groupCells } from './buildings'
import type { Society } from './measures'
import { noticeKinds, startOf, whenWords, type Message } from './message'

/** What arrives on a resident's phone, word for word: first on the lock screen, then opened. */
export function LockScreen({ message: m, home }: { message: Message; home?: Society }) {
  const now = useNow(30_000)
  const light = lights[dayPart(now)]
  const [clock] = fmtTime(now).split(' ')
  const cell = home ? Math.min(8.5, 190 / groupCells(home.towers).across, 120 / groupCells(home.towers).up) : 0
  return (
    <Phone label="On the lock screen">
      <div className="absolute inset-0 flex flex-col items-center px-2.5 pt-10" style={{ background: `linear-gradient(${light.sky[0]}, ${light.sky[1]} 60%, ${light.sky[2]})`, color: light.dark ? '#fff' : '#14201a' }}>
        <p className="text-[2.6rem] font-[760] leading-none t-num">{clock}</p>
        <p className="mt-1 text-[0.8125rem] font-[600]">{fmtWeekday(istDay(now))}</p>
        {home && (
          <svg viewBox="0 0 220 150" className="absolute inset-x-0 bottom-0 w-full" aria-hidden>
            <rect y={122} width={220} height={28} fill={light.ground} />
            <svg x={110 - (groupCells(home.towers).across * cell) / 2} y={124 - groupCells(home.towers).up * cell} width={groupCells(home.towers).across * cell} height={groupCells(home.towers).up * cell} viewBox={frame(home.towers)}>
              <Buildings id={home.id} towers={home.towers} tree={home.tree as TreeId} light={light} lights={{ lit: light.dark ? home.occupied : 0 }} />
            </svg>
            <g transform="translate(14 126)"><Tree x={0} kind={home.tree as TreeId} size={0.6} light={light} seed={3} sway={false} /></g>
            <g transform="translate(206 126)"><Tree x={0} kind={home.tree as TreeId} size={0.52} light={light} seed={7} sway={false} /></g>
          </svg>
        )}
        <Alert message={m} className="relative mt-5 w-full" />
      </div>
    </Phone>
  )
}

/** The alert itself. Phones show about a hundred and forty letters of it. */
export function Alert({ message: m, className }: { message: Message; className?: string }) {
  const urgent = m.kind === 'urgent'
  return (
    <div className={cx('scheme-light rounded-2xl bg-white/95 p-3 text-left text-ink shadow-lift', className)}>
      <p className="flex items-center gap-1.5 text-[0.75rem] font-[600] text-ink-2">
        <Mark size={14} />
        {brand.name}
        <span className="ml-auto font-[500]">now</span>
      </p>
      <p className="mt-1.5 text-[0.875rem] font-[720] leading-tight [overflow-wrap:anywhere]">{m.title.trim() || <Blank w="70%" />}</p>
      <p className="mt-1 line-clamp-4 text-[0.8125rem] leading-snug text-ink-2 [overflow-wrap:anywhere]">{m.body.trim() ? clip(m.body.trim(), 140) : <><Blank w="95%" /><Blank w="60%" /></>}</p>
      <AnimatePresence initial={false}>
        {urgent && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-2 text-[0.75rem] font-[680] text-stop-text">Rings out loud</motion.p>}
      </AnimatePresence>
    </div>
  )
}

export function Opened({ message: m, from, bare }: { message: Message; from: string; bare?: boolean }) {
  const k = noticeKinds[m.kind]
  const at = startOf(m)
  const paper = (
    <div className={cx('flex flex-col', bare ? 'card p-4' : 'absolute inset-0 overflow-hidden bg-paper px-3.5 pt-10')}>
      <p className={cx('flex items-center gap-1.5 text-[0.8125rem] font-[640]', m.kind === 'urgent' ? 'text-stop-text' : 'text-ink-2')}><k.icon size={16} weight="fill" aria-hidden />{k.label}</p>
      <p className="mt-1.5 text-[1.125rem] font-[760] leading-[1.12] [overflow-wrap:anywhere]">{m.title.trim() || <Blank w="80%" />}</p>
      <p className="mt-1 text-[0.75rem] text-ink-3">From head office, {from}</p>
      {(at || (m.venue.trim() && (m.kind === 'event' || m.kind === 'meeting'))) && (
        <div className="mt-2.5 space-y-1 border-y border-line py-2 text-[0.8125rem] font-[600]">
          {at && <p className="flex items-center gap-1.5"><CalendarBlank size={15} weight="bold" aria-hidden />{whenWords(at)}</p>}
          {m.venue.trim() && <p className="flex items-center gap-1.5"><MapPin size={15} weight="bold" aria-hidden />{m.venue.trim()}</p>}
        </div>
      )}
      <p className={cx('mt-2.5 whitespace-pre-line text-[0.8125rem] leading-[1.45] text-ink-2 [overflow-wrap:anywhere]', bare ? 'line-clamp-[12]' : 'min-h-0 flex-1 overflow-hidden')}>{m.body.trim() || <><Blank w="100%" /><Blank w="92%" /><Blank w="55%" /></>}</p>
      {m.file && <p className="mt-2 flex items-center gap-1.5 text-[0.8125rem] font-[620]"><FilePdf size={17} weight="duotone" aria-hidden /><span className="truncate">{m.file.name}</span></p>}
      <motion.div layout transition={spring.calm} className={cx('space-y-1.5 pt-3', !bare && 'mt-auto bg-paper pb-4')}>
        {m.rsvp && at && <div className="grid grid-cols-2 gap-1.5"><Fake tone="bg-slab text-ink">Not coming</Fake><Fake tone="bg-enamel text-white">Coming</Fake></div>}
        {m.needsAck && <Fake tone="bg-go text-white"><Check size={15} weight="bold" aria-hidden />I have read this</Fake>}
      </motion.div>
    </div>
  )
  return bare ? paper : <Phone label="When it is opened">{paper}</Phone>
}

const Fake = ({ tone, children }: { tone: string; children: ReactNode }) => <span className={cx('flex h-9 items-center justify-center gap-1.5 rounded-xl text-[0.8125rem] font-[660]', tone)}>{children}</span>
const Blank = ({ w }: { w: string }) => <span className="my-1 block h-2.5 rounded-full bg-slab" style={{ width: w }} aria-hidden />

function Phone({ children, label }: { children: ReactNode; label: string }) {
  return (
    <figure className="w-full max-w-[15rem]">
      <div className="relative aspect-[9/18.6] overflow-hidden rounded-[2rem] bg-black shadow-[0_0_0_7px_#10151b,0_0_0_8.5px_#39414b,0_18px_40px_-16px_rgb(0_0_0/0.5)]">
        {children}
        <span className="absolute left-1/2 top-2.5 h-[1.15rem] w-16 -translate-x-1/2 rounded-full bg-black" aria-hidden />
      </div>
      <figcaption className="mt-4 text-center t-small text-ink-2">{label}</figcaption>
    </figure>
  )
}
