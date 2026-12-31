import { ArrowRight, Flag, MagnifyingGlass, WarningCircle } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { fmtPhone, fmtVehicle } from '@shared/format'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { decidedLine, kindFace, visitorName, visitWords } from '@/features/gate/words'
import { useApiClient } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { Button, ButtonLink } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Empty, SkeletonRows } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Photo } from '@/ui/Photo'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Facts } from '@/ui/Surface'
import type { Visit } from './GateLog'
import { reasonOf } from './NoAnswer'

/** Who answered and how, and how long the flat took when it was rung. */
export function answerOf(v: Visit, t: (en: string, hi: string) => string): { text: string; tookMs: number | null } {
  const s = visitWords[v.status]
  const rung = (v.decidedVia === 'app' || v.decidedVia === 'call') && v.askedAt && v.decidedAt
  return { text: decidedLine(v, t) ?? t(s.en, s.hi), tookMs: rung ? v.decidedAt!.getTime() - v.askedAt!.getTime() : null }
}

/** How far back a link may point. There is no call for one visit, so it is looked for page by page. */
const PAGES_BACK = 10
function useVisit(id: string | null, loaded: Visit[]) {
  const client = useApiClient()
  const here = loaded.find((v) => v.id === id)
  const q = useQuery({
    queryKey: [['gate', 'visitById'], { id }],
    enabled: Boolean(id) && !here,
    queryFn: async () => {
      let before: Date | undefined
      for (let n = 0; n < PAGES_BACK; n++) {
        const page = await client.gate.log.query({ before })
        const hit = page.items.find((v) => v.id === id)
        if (hit || !page.more) return hit ?? null
        before = page.items[page.items.length - 1]!.createdAt
      }
      // Older than that, only the ones set apart are still looked up.
      const apart = await Promise.all((['overrides', 'flagged'] as const).map((only) => client.gate.log.query({ only })))
      return apart.flatMap((p) => p.items).find((v) => v.id === id) ?? null
    },
  })
  return { visit: here ?? q.data ?? null, gone: !here && (q.data === null || q.isError) }
}

/** One visit from the first ring to the way out. */
export function VisitPanel({ id, loaded, onClose, onLookUp }: { id: string | null; loaded: Visit[]; onClose: () => void; onLookUp: (words: string) => void }) {
  const { t, pick } = useWords()
  const { visit, gone } = useVisit(id, loaded)
  const [kept, setKept] = useState<Visit | null>(null)
  if (visit && visit !== kept) setKept(visit)
  const v = visit ?? (kept && (!id || kept.id === id) ? kept : null)
  return (
    <Sheet open={Boolean(id)} onClose={onClose} kind="side" width={480} title={v ? visitorName(v) : gone ? t('Not found', 'नहीं मिला') : ' '} sub={v ? pick(kindFace[v.kind]) : undefined}>
      {v ? <Body visit={v} onLookUp={onLookUp} /> : gone ? <Empty compact title={t('We could not find this visit', 'यह एंट्री नहीं मिली')}>{t('It may be from long ago. Look for the name, or pick the day it was.', 'शायद बहुत पुरानी है। नाम से खोजें या उसका दिन चुनें।')}</Empty> : <SkeletonRows rows={5} />}
    </Sheet>
  )
}

function Body({ visit: v, onLookUp }: { visit: Visit; onLookUp: (words: string) => void }) {
  const me = useMe()
  const base = useBase()
  const { t, day, time, length } = useWords()
  const s = visitWords[v.status]
  const a = answerOf(v, t)
  // Supervisors look after the gate and the crew. Flats belong to the office.
  const opensFlats = me.can('people.manage')
  const steps: [Date, ReactNode][] = []
  if (v.askedAt) steps.push([v.askedAt, v.rings > 1 ? t(`Came to ${v.gate}. The flat was rung ${v.rings === 2 ? 'twice' : `${v.rings} times`}`, `${v.gate} पर आए। फ्लैट को ${v.rings} बार घंटी दी`) : v.rings ? t(`Came to ${v.gate}. The flat was rung`, `${v.gate} पर आए। फ्लैट को घंटी दी`) : t(`Came to ${v.gate}`, `${v.gate} पर आए`)])
  if (v.seenAt && v.seenBy) steps.push([v.seenAt, t(`${v.seenBy} saw it on the phone`, `${v.seenBy} ने फ़ोन पर देखा`)])
  if (v.decidedAt) steps.push([v.decidedAt, <>{a.text}{a.tookMs !== null && <span className="text-ink-2">{t(`, after ${length(a.tookMs)}`, `, ${length(a.tookMs)} में`)}</span>}</>])
  if (v.enteredAt) steps.push([v.enteredAt, v.kind === 'child_exit' ? t('Went out', 'बाहर गए') : t('Went in', 'अंदर गए')])
  if (v.leftAt) steps.push([v.leftAt, v.leftVia === 'system' ? t('Not seen leaving', 'जाते नहीं दिखे') : <>{t('Left', 'चले गए')}{v.enteredAt && <span className="text-ink-2">{t(`, after ${length(v.leftAt.getTime() - v.enteredAt.getTime())} inside`, `, ${length(v.leftAt.getTime() - v.enteredAt.getTime())} अंदर रहे`)}</span>}</>])
  return (
    <div className="space-y-5 pb-4">
      <div className="flex items-center justify-between gap-3">
        <Plate label={v.unit} size="l" />
        <Status tone={s.tone} live={s.live}>{t(s.en, s.hi)}</Status>
      </div>
      {v.flaggedAt && (
        <Notice tone="stop" icon={<Flag size={22} weight="fill" className="mt-px shrink-0" aria-hidden />} title={t('The flat says this visitor was not theirs', 'फ्लैट ने कहा यह मेहमान उनका नहीं था')} when={`${day(v.flaggedAt)}, ${time(v.flaggedAt)}`}>
          {v.flagNote}
        </Notice>
      )}
      {v.decidedVia === 'override' && (
        <Notice tone="bay" icon={<WarningCircle size={22} weight="fill" className="mt-px shrink-0" aria-hidden />} title={t(`${v.decidedBy} let them in without an answer`, `${v.decidedBy} ने बिना जवाब आने दिया`)} when={v.decidedAt ? `${day(v.decidedAt)}, ${time(v.decidedAt)}` : ''}>
          {reasonOf(v, t)}
        </Notice>
      )}
      {v.photoId && <Photo id={v.photoId} alt={t(`${visitorName(v)} at the gate`, `गेट पर ${visitorName(v)}`)} className="aspect-[4/3] w-full" />}
      <ol className="card ruled">
        {steps.map(([at, words], i) => (
          <li key={i} className="grid grid-cols-[5.25rem_minmax(0,1fr)] px-4 py-3">
            <time dateTime={at.toISOString()} className="t-label leading-[1.5] text-ink-2 t-num">{time(at)}</time>
            <span className="font-[560] [overflow-wrap:anywhere]">{words}</span>
          </li>
        ))}
      </ol>
      <Facts
        items={[
          [t('Day', 'दिन'), day(v.createdAt)],
          [t('Vehicle', 'गाड़ी'), v.vehicleNo && fmtVehicle(v.vehicleNo)],
          [t('People', 'लोग'), v.people > 1 ? v.people : null],
          [t('Mobile', 'मोबाइल'), v.phone && fmtPhone(v.phone)],
          [t('Guard', 'गार्ड'), v.guard],
          [t('Came with', 'कैसे आए'), v.passId ? t('A pass from the flat', 'फ्लैट का पास') : null],
          [t('Note', 'नोट'), v.note],
        ]}
      />
      <CallButton phone={v.phone} name={v.name} full />
      <div className="flex flex-wrap gap-2">
        {v.vehicleNo && <Button size="s" tone="slab" icon={MagnifyingGlass} onClick={() => onLookUp(v.vehicleNo)}>{t('This vehicle before', 'यह गाड़ी पहले')}</Button>}
        <Button size="s" tone="slab" icon={MagnifyingGlass} onClick={() => onLookUp(v.unit)}>{t(`Everyone for ${v.unit}`, `${v.unit} में सभी`)}</Button>
        {opensFlats && <ButtonLink size="s" tone="slab" icon={ArrowRight} to={`${base}/people/${v.unitId}`}>{t(`Open ${v.unit}`, `${v.unit} खोलें`)}</ButtonLink>}
      </div>
    </div>
  )
}

function Notice({ tone, icon, title, when, children }: { tone: 'stop' | 'bay'; icon: ReactNode; title: string; when: string; children: ReactNode }) {
  return (
    <div className={`flex items-start gap-3 rounded-control px-4 py-3.5 ${tone === 'stop' ? 'bg-stop-soft text-stop-text' : 'bg-bay-soft text-bay-text'}`}>
      {icon}
      <div className="min-w-0">
        <p className="t-label">{title}</p>
        {children && <p className="mt-0.5 text-[1.0625rem] font-[680] [overflow-wrap:anywhere]">{children}</p>}
        <p className="mt-1 t-small opacity-80">{when}</p>
      </div>
    </div>
  )
}
