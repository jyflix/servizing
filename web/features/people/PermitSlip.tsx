import { ArrowRight, Copy } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { fmtVehicle } from '@shared/format'
import { fmtDate, fmtWeekday } from '@shared/time'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { IconButton } from '@/ui/Button'
import { Status } from '@/ui/Lamp'
import { Stamp } from '@/ui/Moments'
import { Plate } from '@/ui/Plate'
import { Qr } from '@/ui/Qr'
import { useCopy } from './share'
import { dated, low, permitFace, permitState, type Permit } from './words'

const holes = {
  up: '[mask:radial-gradient(circle_10px_at_0_100%,#0000_98%,#000)_left/51%_100%_no-repeat,radial-gradient(circle_10px_at_100%_100%,#0000_98%,#000)_right/51%_100%_no-repeat]',
  down: '[mask:radial-gradient(circle_10px_at_0_0,#0000_98%,#000)_left/51%_100%_no-repeat,radial-gradient(circle_10px_at_100%_0,#0000_98%,#000)_right/51%_100%_no-repeat]',
}

/** A leaf off the wall calendar. */
export function DayLeaf({ day, faint }: { day: string; faint?: boolean }) {
  const { t, day: named } = useWords()
  const [date, month] = dated(fmtDate(day, { year: false }), t).split(' ')
  return (
    <span className={cx('flex w-[3.6rem] shrink-0 flex-col overflow-hidden rounded-xl bg-card text-center shadow-[inset_0_0_0_1px_var(--line),0_1px_2px_rgb(10_18_14/0.12)]', faint && 'opacity-80')} title={dated(named(day), t)}>
      <span className="bg-stop pb-0.5 pt-1 text-[0.8125rem] font-[680] leading-none text-white">{month}</span>
      <span className="pt-1 text-[1.625rem] font-[780] leading-none t-num">{date}</span>
      <span className="pb-1.5 pt-0.5 leading-none text-ink-3 t-small">{dated(fmtWeekday(day, false), t)}</span>
    </span>
  )
}

/** Who brings what: "Agarwal Packers, 4 people, HR 55 K 4821". */
export function crewLine(p: Pick<Permit, 'contractor' | 'workers' | 'vehicleNo'>, t: (en: string, hi: string) => string): string {
  return [p.contractor, p.workers > 0 && t(p.workers === 1 ? '1 worker' : `${p.workers} workers`, `${p.workers} लोग`), p.vehicleNo && fmtVehicle(p.vehicleNo)].filter(Boolean).join(', ')
}

/** The permit itself: what, when, and below the perforation either the code the guard wants or where the request has got to. */
export function PermitSlip({ permit: p, foot, land, office }: { permit: Permit; foot?: ReactNode; land?: boolean; office?: boolean }) {
  const { t, ago, day } = useWords()
  const copy = useCopy()
  const face = permitFace[p.kind]
  const s = permitState(p)
  return (
    <article style={{ filter: 'drop-shadow(0 6px 14px rgb(10 18 14 / 0.12))' }}>
      <div className={cx('rounded-t-[1.375rem] bg-card px-5 pb-5 pt-4', holes.up)}>
        <div className="flex items-start justify-between gap-3">
          <h2 className="flex min-w-0 items-center gap-2 text-xl font-[740] leading-tight [font-stretch:106%]"><face.icon size={24} weight="duotone" className="shrink-0 text-ink-2" aria-hidden />{t(face.en, face.hi)}</h2>
          <Plate label={p.unit} />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <DayLeaf day={p.fromDay} />
          {p.toDay !== p.fromDay && <><ArrowRight size={18} weight="bold" className="shrink-0 text-ink-3" aria-label={t('to', 'से')} /><DayLeaf day={p.toDay} /></>}
          <div className="min-w-0 flex-1 basis-32 pl-1 t-label text-ink-2">
            {p.days > 1 && <p className="font-[640] text-ink">{t(`${p.days} days`, `${p.days} दिन`)}</p>}
            {crewLine(p, t) && <p className="[overflow-wrap:anywhere]">{crewLine(p, t)}</p>}
          </div>
        </div>
        {p.detail && <p className="mt-3.5 t-label text-ink-2 [overflow-wrap:anywhere]">{p.detail}</p>}
      </div>
      <div className={cx('relative rounded-b-[1.375rem] border-t-2 border-dashed border-slab-2 bg-card px-5 pb-4 pt-4', holes.down)}>
        {p.code ? (
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="t-small text-ink-2">{t('Code for the guard', 'गार्ड के लिए कोड')}</p>
              <p className="mt-1 flex items-center gap-1">
                <span className="select-all text-[2.125rem] font-[800] leading-none tracking-[0.02em] [font-stretch:90%] t-num">{p.code.slice(0, 3)} {p.code.slice(3)}</span>
                <IconButton icon={Copy} label={t('Copy the code', 'कोड कॉपी करें')} className="text-ink-3" onClick={() => void copy(p.code!)} />
              </p>
              <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                <Stamp size="s" land={land} className="!text-[0.875rem]">{t('Approved', 'मंज़ूर')}</Stamp>
                <span className={s.live ? 't-label text-go-text' : 't-label text-ink-2'}>{s.live ? t('Going on now', 'अभी चल रहा है') : t(`Starts ${low(day(p.fromDay))}`, `${dated(day(p.fromDay), t)} से`)}</span>
              </p>
            </div>
            {/* Nothing may touch the code: a stamp across it and no scanner reads it. */}
            <Qr text={p.code} size={82} label={t('The code as a QR', 'कोड का QR')} />
          </div>
        ) : (
          <div>
            <Status tone={s.tone} live={s.live}>{t(s.en, s.hi)}</Status>
            <p className="mt-2 t-label text-ink-2">
              {p.status === 'asked' && office ? `Asked ${low(ago(p.createdAt))} by ${p.askedBy}.` : p.status === 'asked' ? t(`Asked ${low(ago(p.createdAt))}. You get a message when they answer.`, `${dated(ago(p.createdAt), t)} मांगा था। जवाब आते ही सूचना मिलेगी।`) : p.decisionNote}
            </p>
          </div>
        )}
        {p.code && p.decisionNote && !office && <p className="mt-3.5 border-l-[3px] border-slab-2 pl-3 t-label [overflow-wrap:anywhere]"><span className="block t-small text-ink-3">{t('From the office', 'ऑफिस की ओर से')}</span>{p.decisionNote}</p>}
        {foot && <div className="mt-3.5 border-t border-line pt-3">{foot}</div>}
      </div>
    </article>
  )
}
