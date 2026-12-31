import { CalendarPlus, MapPin } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { TreeId } from '@shared/catalog'
import { daysBetween, fmtDate, istDay, present } from '@shared/time'
import { lights } from '@/art/light'
import { Tree } from '@/art/parts'
import { useSociety } from '@/app/me'
import { cx } from '@/lib/cx'
import { dateHi, useWords } from '@/lib/i18n'
import { Button, IconButton } from '@/ui/Button'
import { Stamp } from '@/ui/Moments'
import { saveToCalendar } from './calendarFile'
import { FileRow } from './files'
import { forWhom, longWeekday, noticeFace, onDay, onDayHi, weekday, type Notice } from './words'

/** A page torn from a wall calendar: the quickest way to say when. */
export function DateLeaf({ at, size = 'm', className }: { at: Date | string; size?: 's' | 'm'; className?: string }) {
  const { t, day } = useWords()
  const on = typeof at === 'string' ? at : istDay(at)
  const [, month = ''] = fmtDate(on, { year: false }).split(' ')
  return (
    <span className={cx('grid shrink-0 overflow-hidden rounded-xl bg-card text-center leading-none shadow-[inset_0_0_0_1.5px_var(--slab-2)]', size === 's' ? 'w-12' : 'w-[3.75rem]', className)} aria-label={day(on)} role="img">
      <span className={cx('bg-stop font-[680] text-white t-small', size === 's' ? 'py-[0.2rem]' : 'py-1')}>{t(month, dateHi(month))}</span>
      <span className={cx('font-[780] t-num [font-stretch:94%]', size === 's' ? 'pb-1.5 pt-2 text-[1.375rem]' : 'pb-0.5 pt-2 text-[1.75rem]')}>{Number(on.slice(8))}</span>
      {size === 'm' && <span className="pb-1.5 pt-0.5 text-ink-3 t-small">{weekday(on, t)}</span>}
    </span>
  )
}

/** The society's own tree, standing at the head of its letters. */
export function SocietyMark({ size = 34 }: { size?: number }) {
  const { tree } = useSociety()
  return (
    <svg viewBox="-33 -72 66 74" width={size} height={size * 1.12} aria-hidden className="shrink-0">
      <Tree x={0} kind={tree as TreeId} light={lights.day} seed={4} sway={false} />
    </svg>
  )
}

const LINK = /((?:https?:\/\/|www\.)[^\s)]*[^\s).,;:!?।]|(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}\b)/g
/** Phone numbers and web addresses in a sentence become something to tap. The full stop after one is not part of it. */
function Line({ text }: { text: string }) {
  return (
    <>
      {text.split(LINK).map((part, i) => {
        if (i % 2 === 0) return part
        const phone = !/^(http|www)/.test(part)
        const href = phone ? `tel:+91${part.replace(/\D/g, '').slice(-10)}` : part.startsWith('www') ? `https://${part}` : part
        return <a key={i} href={href} target={phone ? undefined : '_blank'} rel="noreferrer" className="whitespace-nowrap font-[620] text-enamel-text underline decoration-1 underline-offset-[3px]">{part}</a>
      })}
    </>
  )
}
const BULLET = /^(?:[-•*]|(\d{1,2})[.)])\s+/

/** What the office typed, as something set to be read: paragraphs, and lines that start with a dash or a number as a list. */
export function Prose({ text, className }: { text: string; className?: string }) {
  const runs: { list: boolean; lines: string[] }[] = []
  let gap = true
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) {
      gap = true
      continue
    }
    const list = BULLET.test(line)
    const last = runs.at(-1)
    if (last && !gap && last.list === list) last.lines.push(line)
    else runs.push({ list, lines: [line] })
    gap = false
  }
  return (
    <div className={cx('space-y-3.5 text-[1.0625rem] leading-[1.58] [overflow-wrap:anywhere]', className)}>
      {runs.map((r, i) =>
        r.list ? (
          <ul key={i} className="space-y-2">
            {r.lines.map((l, k) => {
              const number = BULLET.exec(l)?.[1]
              return (
                <li key={k} className="grid grid-cols-[1.5rem_minmax(0,1fr)]">
                  <span className="font-[680] text-ink-3 t-num" aria-hidden={!number}>{number ? `${number}.` : <span className="mt-[0.68em] block size-1.5 rounded-full bg-ink-3" />}</span>
                  <span><Line text={l.replace(BULLET, '')} /></span>
                </li>
              )
            })}
          </ul>
        ) : (
          <p key={i}>{r.lines.map((l, k) => <span key={k}>{k > 0 && <br />}<Line text={l} /></span>)}</p>
        ),
      )}
    </div>
  )
}

/** The day, the time and the place of something people are asked to come to, or to plan around. */
export function WhenWhere({ notice: n, still }: { notice: Pick<Notice, 'id' | 'title' | 'body' | 'startsAt' | 'venue'>; still?: boolean }) {
  const { t, day, time } = useWords()
  if (!n.startsAt) return null
  const at = n.startsAt
  const near = Math.abs(daysBetween(istDay(), istDay(at))) < 2
  const ahead = !still && at.getTime() > present()
  const add = t('Add to my calendar', 'मेरे कैलेंडर में जोड़ें')
  const save = () => saveToCalendar({ id: n.id, title: n.title, startsAt: at, place: n.venue, detail: n.body })
  return (
    // With large letters on a small phone there is no room beside the words, so the button moves under them.
    <div className="@container">
      <div className="flex items-center gap-3.5">
        <DateLeaf at={at} />
        <div className="min-w-0 flex-1">
          <p className="t-heading">{near ? day(at) : longWeekday(at, t)}, <span className="whitespace-nowrap t-num">{time(at)}</span></p>
          {n.venue && <p className="mt-0.5 text-ink-2 [overflow-wrap:anywhere]"><MapPin size={17} weight="fill" className="mr-1 inline -translate-y-px text-ink-3" aria-hidden />{n.venue}</p>}
        </div>
        {ahead && <IconButton icon={CalendarPlus} tone="card" label={add} onClick={save} className="@max-[15rem]:hidden" />}
      </div>
      {ahead && <Button tone="line" full icon={CalendarPlus} onClick={save} className="mt-3 @min-[15rem]:hidden">{t('Add to calendar', 'कैलेंडर में जोड़ें')}</Button>}
    </div>
  )
}

/** What somebody gets for confirming. The foot of a long letter may be under the tabs, so a stamp that has just landed is brought into sight. */
function ReadStamp({ at }: { at: Date }) {
  const { t, day } = useWords()
  const spot = useRef<HTMLSpanElement>(null)
  const [fresh] = useState(() => present() - at.getTime() < 4000)
  useEffect(() => {
    if (fresh) spot.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [fresh])
  return (
    <span ref={spot} className="shrink-0 scroll-mb-32 pb-1 pr-1 text-right" aria-label={t(`You confirmed this ${onDay(day(at))}`, `आपने ${onDayHi(day(at))} पढ़कर पुष्टि की`)}>
      <Stamp size="m" land={fresh}>{t('Read', 'पढ़ लिया')}</Stamp>
    </span>
  )
}

/**
 * A notice as the society's own letter: its tree and name at the head, the words set to be read, and who sent it at the foot.
 * The reader, the office's preview and the page a message opens all draw this one.
 */
export function NoticePaper({ notice: n, children, still, className }: { notice: Notice; children?: ReactNode; still?: boolean; className?: string }) {
  const { t } = useWords()
  const society = useSociety()
  const face = noticeFace[n.kind]
  const urgent = n.kind === 'urgent'
  return (
    <article className={cx('card relative overflow-hidden', className)}>
      {urgent && <p className="flex items-center gap-2 bg-stop px-5 py-2.5 font-[680] text-white"><face.icon size={19} weight="fill" aria-hidden />{t(face.en, face.hi)}</p>}
      <div className="px-5 pb-6 pt-4 min-[520px]:px-7">
        <header className="flex items-center gap-3 border-b border-line pb-3.5">
          <SocietyMark />
          <p className="min-w-0 flex-1 leading-tight">
            <span className="block font-[700] [font-stretch:108%] [overflow-wrap:anywhere]">{society.name}</span>
            <span className="block truncate text-ink-3 t-small">{n.fromHeadOffice ? t('From head office', 'मुख्यालय से') : society.city}</span>
          </p>
          <time dateTime={n.createdAt.toISOString()} className="shrink-0 text-ink-2 t-small">{t(fmtDate(n.createdAt), dateHi(fmtDate(n.createdAt)))}</time>
        </header>
        <p className="mt-5 flex flex-wrap items-center gap-x-1.5 text-ink-2 t-label">
          {!urgent && <><face.icon size={17} weight="duotone" aria-hidden />{t(face.en, face.hi)}<span aria-hidden>·</span></>}
          {forWhom(n, t)}
        </p>
        <h2 className={cx('mt-1.5 font-[790] [font-stretch:112%] [overflow-wrap:anywhere]', n.title.length > 56 ? 'text-[1.375rem] leading-[1.18]' : 'text-[1.75rem] leading-[1.1] min-[520px]:text-[2rem]')}>{n.title || t('Title', 'शीर्षक')}</h2>
        {n.startsAt && <div className="mt-5 rounded-2xl bg-slab/55 p-3.5"><WhenWhere notice={n} still={still} /></div>}
        <Prose text={n.body} className="mt-5" />
        {n.file && <div className="mt-6"><FileRow file={n.file} title={n.title} still={still} /></div>}
        <footer className="mt-7 flex min-h-11 items-end justify-between gap-4">
          <p className="min-w-0 leading-snug">
            <span className="block font-[650]">{n.by}</span>
            <span className="block text-ink-3 t-small">{n.fromHeadOffice ? t('Head office', 'मुख्यालय') : t('Society office', 'सोसाइटी ऑफिस')}</span>
          </p>
          {n.ackAt && <ReadStamp at={n.ackAt} />}
        </footer>
        {children}
      </div>
    </article>
  )
}
