import { CheckCircle, Flag, Hash, Truck, UsersThree } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { PERMIT_KINDS } from '@shared/security'
import { daysBetween, fmtDate, istDay } from '@shared/time'
import { TopActions } from '@/app/Shell'
import { useApi, type Out } from '@/lib/api'
import { now } from '@/lib/clock'
import { useNow, useStored, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Confirm } from '@/ui/Sheet'
import { Section } from '@/ui/Surface'
import { CodeCheck } from './CodeCheck'
import { NumberPlate } from './NumberPlate'
import { useOnce } from './once'
import { dated, permitFace } from './words'

export type Permit = Out['security']['todayPermits'][number]

/** Who is moving or bringing workers today. The guard compares the truck in front of him with what the office approved. */
export function TodayPermits() {
  const api = useApi()
  const { t, day } = useWords()
  const wide = useWide()
  const today = istDay(useNow(60_000))
  const q = useQuery(api.security.todayPermits.queryOptions(undefined, { staleTime: 0 }))
  const [check, setCheck] = useState<Permit | null>(null)
  const [finish, setFinish] = useState<Permit | null>(null)
  // Codes this phone has checked today. It only saves asking the same truck twice.
  const [checked, setChecked] = useStored<Record<string, number>>(`codes-${today}`, {})
  const done = useOnce(api.security.finishPermit.mutationOptions(), { touch: ['security'], feel: 'yes', done: t('Marked as finished', 'पूरा लिख दिया'), onDone: () => setFinish(null) })
  // The office may take a permit back, or the other gate may finish it, while this guard is asking about it.
  const { data } = q
  const asking = check ?? finish
  useEffect(() => {
    if (!data || !asking || data.some((x) => x.id === asking.id)) return
    setCheck(null)
    setFinish(null)
    toast(t(`The permit for ${asking.unit} has just been closed`, `${asking.unit} का परमिट अभी बंद हो गया`))
  }, [data, asking]) // eslint-disable-line react/exhaustive-deps
  const group = (list: Permit[]) => (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,21rem),1fr))] items-start gap-3 min-[900px]:gap-4">
      <AnimatePresence initial={false} mode="popLayout">
        {list.map((p) => (
          <motion.li key={p.id} layout exit={{ opacity: 0, x: 80, transition: { duration: 0.18 } }} transition={spring.calm} className="card p-4">
            <PermitCard permit={p} today={today} checkedAt={checked[p.id] ?? null} onCheck={() => setCheck(p)} onFinish={() => setFinish(p)} />
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  )
  const lastDay = finish ? finish.toDay <= today : true
  return (
    <Page title={t('Moving and works', 'शिफ्टिंग और काम')} sub={`${day(today)}, ${dated(fmtDate(today), t)}`} actions={<TopActions />} className={wide ? 'max-w-6xl' : undefined}>
      <Await
        query={q}
        skeleton={<div className="grid gap-3 min-[900px]:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-64 rounded-card" />)}</div>}
        empty={
          <Empty icon={Truck} title={t('Nobody is moving today', 'आज कोई शिफ्टिंग नहीं')}>
            {t('When the office approves a move or a renovation, it shows here on its day.', 'ऑफिस जब शिफ्टिंग या काम मंज़ूर करेगा, तो उस दिन यहां दिखेगा।')}
          </Empty>
        }
      >
        {(list) => {
          const works = list.filter((p) => p.kind === 'renovation')
          const moves = list.filter((p) => p.kind !== 'renovation')
          return (
            <div className="space-y-6">
              {moves.length > 0 && (works.length ? <Section title={t('Moving and goods', 'शिफ्टिंग और सामान')}>{group(moves)}</Section> : group(moves))}
              {works.length > 0 && (moves.length ? <Section title={t('Work inside flats', 'फ्लैट के अंदर काम')}>{group(works)}</Section> : group(works))}
            </div>
          )
        }}
      </Await>
      <CodeCheck permit={check} onClose={() => setCheck(null)} onRight={(p) => setChecked({ ...checked, [p.id]: now() })} />
      <Confirm
        open={Boolean(finish)}
        onClose={() => setFinish(null)}
        tone="enamel"
        title={finish ? t(`Has ${finish.unit} finished?`, `क्या ${finish.unit} का काम पूरा हो गया?`) : ''}
        body={lastDay ? t('Their code stops working after this.', 'इसके बाद उनका कोड काम नहीं करेगा।') : t(`They have permission until ${fmtDate(finish!.toDay, { weekday: true })}. Say yes only if all the work is over, not just for today. Their code stops working.`, `उनके पास ${dated(fmtDate(finish!.toDay), t)} तक इजाज़त है। हां तभी कहें जब पूरा काम खत्म हो, सिर्फ़ आज का नहीं। उनका कोड बंद हो जाएगा।`)}
        yes={t('Yes, finished', 'हां, पूरा हुआ')}
        busy={done.busy}
        onYes={() => finish && void done.run({ permitId: finish.id })}
      />
    </Page>
  )
}

function PermitCard({ permit: p, today, checkedAt, onCheck, onFinish }: { permit: Permit; today: string; checkedAt: number | null; onCheck: () => void; onFinish: () => void }) {
  const { t, pick, time } = useWords()
  const Icon = permitFace[p.kind]
  const nth = daysBetween(p.fromDay, today) + 1
  return (
    <>
      <div className="flex items-start gap-3.5">
        <Plate label={p.unit} size="l" />
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 className="text-xl font-[740] leading-tight">{pick(PERMIT_KINDS[p.kind])}</h2>
          <p className="mt-1 t-label text-ink-2">{p.days > 1 ? t(`Day ${nth} of ${p.days}, until ${dated(fmtDate(p.toDay), t)}`, `दिन ${nth}/${p.days}, ${dated(fmtDate(p.toDay), t)} तक`) : t('Today only', 'सिर्फ़ आज')}</p>
        </div>
        <Icon size={32} weight="duotone" className="shrink-0 text-ink-3" aria-hidden />
      </div>
      {(p.vehicleNo || p.workers > 0) && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
          {p.vehicleNo && <NumberPlate no={p.vehicleNo} />}
          {p.workers > 0 && (
            <span className="flex items-center gap-2 text-xl font-[720]">
              <UsersThree size={28} weight="duotone" className="text-ink-2" aria-hidden />
              {p.workers === 1 ? t('1 person', '1 आदमी') : t(`${p.workers} people`, `${p.workers} लोग`)}
            </span>
          )}
        </div>
      )}
      {(p.contractor || p.detail) && (
        <p className="mt-3.5 leading-snug [overflow-wrap:anywhere]">
          {p.contractor && <span className="font-[680]">{p.contractor}{p.detail ? '. ' : ''}</span>}
          {p.detail}
        </p>
      )}
      {p.decisionNote && (
        <p className="mt-3.5 rounded-control bg-bay-soft px-3.5 py-3 font-[640] text-bay-text [overflow-wrap:anywhere]">
          <span className="block t-small font-[500]">{t('From the office', 'ऑफिस से')}</span>
          {p.decisionNote}
        </p>
      )}
      {checkedAt && (
        <p className="mt-4 flex items-center gap-2 font-[660] text-go-text">
          <CheckCircle size={24} weight="fill" aria-hidden />
          {t(`Code checked at ${time(checkedAt)}`, `${time(checkedAt)} पर कोड देख लिया`)}
        </p>
      )}
      <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(8.75rem,1fr))] gap-2.5">
        <Button size="l" tone={checkedAt ? 'slab' : 'enamel'} icon={Hash} className="!gap-2 !px-2.5 whitespace-nowrap" onClick={onCheck}>
          {checkedAt ? t('Check again', 'फिर जांचें') : t('Check code', 'कोड जांचें')}
        </Button>
        {p.canFinish && (
          <Button size="l" tone={checkedAt ? 'enamel' : 'slab'} icon={Flag} className="!gap-2 !px-2.5 whitespace-nowrap" onClick={onFinish}>
            {t('Finished', 'पूरा हुआ')}
          </Button>
        )}
      </div>
    </>
  )
}
