import { ShieldWarning } from '@phosphor-icons/react'
import { useState } from 'react'
import { MINUTE } from '@shared/time'
import { MakeComplaint } from '@/features/tickets/MakeComplaint'
import { useWords } from '@/lib/i18n'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Empty, SkeletonRows } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Photo } from '@/ui/Photo'
import { Sheet } from '@/ui/Sheet'
import { median, tooQuick } from './nights'
import type { Round } from './PatrolReview'
import { RoundPath, type Stop } from './RoundPath'
import { sayAgain } from './words'

/** One round, walked again on paper: the same path the guard had, with the time it took from lamp to lamp. */
export function RoundPanel({ id, round, loading, onClose, onPoints }: { id: string | null; round: Round | null; loading: boolean; onClose: () => void; onPoints: () => void }) {
  const { t, day, time } = useWords()
  const [kept, setKept] = useState(round)
  if (round && round !== kept) setKept(round)
  const r = round ?? (kept && (!id || kept.id === id) ? kept : null)
  return (
    <Sheet
      open={Boolean(id)}
      onClose={onClose}
      kind="side"
      title={r ? <span className="flex items-center gap-3"><Avatar name={r.guard} photoId={r.guardPhotoId} size={44} />{r.guard}</span> : t('Round', 'गश्त')}
      sub={r ? `${day(r.startedAt)}, ${time(r.startedAt)}${r.endedAt ? ` ${t('to', 'से')} ${time(r.endedAt)}` : ''}` : undefined}
    >
      {r ? <Body round={r} onPoints={onPoints} /> : loading ? <SkeletonRows rows={6} /> : <Empty compact title={t('This round is further back', 'यह गश्त और पुरानी है')}>{t('Load earlier nights to see it.', 'देखने के लिए पहले की रातें खोलें।')}</Empty>}
    </Sheet>
  )
}

function Body({ round: r, onPoints }: { round: Round; onPoints: () => void }) {
  const { t, time, length } = useWords()
  const legs = r.scans.map((s, i) => (i ? s.at.getTime() - r.scans[i - 1]!.at.getTime() : s.at.getTime() - r.startedAt.getTime()))
  const usual = median(legs) ?? 0
  const quick = tooQuick(r.scans)
  const live = r.status === 'active'
  const spent = (r.endedAt ?? r.scans[r.scans.length - 1]?.at ?? r.startedAt).getTime() - r.startedAt.getTime()
  const stops: Stop[] = [
    ...r.scans.map((s, i): Stop => {
      const leg = legs[i]!
      const slow = leg > 10 * MINUTE && leg > usual * 3
      return {
        id: `${s.name}${i}`,
        state: s.ok ? 'done' : 'problem',
        title: s.name,
        sub: s.note || s.photoId ? (
          <>
            {s.note && <span className={s.ok ? undefined : 'font-[600] text-stop-text'}>{sayAgain(s.note, t)}</span>}
            {s.photoId && <Photo id={s.photoId} alt={`${s.name}: ${s.note}`} className="mt-2 aspect-[4/3] w-44" />}
            {!s.ok && <MakeComplaint place={s.name} words={s.note} since={s.at} className="mt-2" />}
          </>
        ) : undefined,
        end: (
          <>
            <span className="block font-[620] text-ink">{time(s.at)}</span>
            <span className={slow || (quick && i > 0) ? 'font-[650] text-bay-text' : 'text-ink-3'}>+{length(leg)}</span>
          </>
        ),
      }
    }),
    ...r.missed.map((name): Stop => ({ id: `missed-${name}`, state: 'missed', title: <span className="text-ink-2">{name}</span>, sub: t('Not checked', 'नहीं देखा') })),
  ]
  return (
    <div className="space-y-5 pb-4">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <p className="text-[1.75rem] t-figure t-num">{t(`${r.done} of ${r.total}`, `${r.total} में से ${r.done}`)} <span className="text-lg font-[620] text-ink-2">{t(`points in ${length(spent)}`, `पॉइंट, ${length(spent)} में`)}</span></p>
        {live ? <Status tone="enamel" live>{t('Walking now', 'अभी चल रही है')}</Status> : r.status === 'done' ? <Status tone="go">{t('Every point checked', 'सभी पॉइंट देखे')}</Status> : <Status tone="bay">{t(`${r.missed.length} left out`, `${r.missed.length} छूटे`)}</Status>}
      </div>
      {r.reason && (
        <p className="rounded-control bg-bay-soft px-4 py-3 font-[620] text-bay-text [overflow-wrap:anywhere]">
          <span className="block t-small font-[500]">{t('Why it was cut short', 'बीच में क्यों खत्म हुई')}</span>
          {sayAgain(r.reason, t)}
        </p>
      )}
      {quick && (
        <div className="rounded-control bg-stop-soft px-4 py-3.5 text-stop-text">
          <p className="flex items-start gap-2.5 font-[650] leading-snug">
            <ShieldWarning size={22} weight="fill" className="mt-px shrink-0" aria-hidden />
            {t(`Nobody can walk to ${r.scans.length} points in ${length(r.scans[r.scans.length - 1]!.at.getTime() - r.scans[0]!.at.getTime())}. The stickers may have been photographed.`, `${length(r.scans[r.scans.length - 1]!.at.getTime() - r.scans[0]!.at.getTime())} में ${r.scans.length} पॉइंट तक जाना संभव नहीं। हो सकता है स्टिकर की फ़ोटो ले ली गई हो।`)}
          </p>
          <Button tone="slab" className="mt-3" onClick={onPoints}>{t('Give new stickers', 'नए स्टिकर बनाएं')}</Button>
        </div>
      )}
      <RoundPath stops={stops} walked={r.scans.length} lit={r.status === 'done'} label={t('Points in the order they were walked', 'जिस क्रम में पॉइंट देखे गए')} foot={r.endedAt ? <span className="block py-1 font-[620] text-ink-2">{t(`Back at ${time(r.endedAt)}`, `${time(r.endedAt)} पर वापस`)}</span> : undefined} />
    </div>
  )
}
