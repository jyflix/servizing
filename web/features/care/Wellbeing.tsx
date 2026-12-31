import { GearSix, Sun, UserPlus } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import type { TreeId } from '@shared/catalog'
import { plural } from '@shared/money'
import { fmtTime, MINUTE } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe, useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useHeld } from '@/features/team/useHeld'
import { useAct, useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Button, ButtonLink } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Row, Rows, Section } from '@/ui/Surface'
import { MorningWindows, type MorningTower } from './MorningWindows'
import { heardLately, ToCall, type How } from './ToCall'

type Board = Out['care']['board']
const FIRST = 12

/** Older residents tap "I am fine" each morning. This page is about the ones who have not, and the call that follows. */
export function Wellbeing() {
  const api = useApi()
  const me = useMe()
  const base = useBase()
  const { t } = useWords()
  const q = useQuery(api.care.board.queryOptions(undefined, { staleTime: 0, refetchInterval: 5 * MINUTE }))
  return (
    <Page title={t('Morning calls', 'सुबह के फ़ोन')} wide actions={<TopActions />}>
      <Await query={q} skeleton={<div className="space-y-6"><Skeleton className="h-60 rounded-card" /><SkeletonRows rows={5} /></div>}>
        {(b) =>
          !b.on ? (
            <Empty icon={Sun} title={t('Morning calls are off here', 'यहां सुबह के फ़ोन बंद हैं')} action={me.can('society.settings') ? <ButtonLink to={`${base}/settings`} icon={GearSix}>{t('Turn it on in settings', 'सेटिंग में चालू करें')}</ButtonLink> : undefined}>
              {t('Older residents tap once each morning to say they are fine. Whoever has not by 10:30 gets a call.', 'बुज़ुर्ग निवासी हर सुबह एक बार बताते हैं कि वे ठीक हैं। जो 10:30 तक नहीं बताते उन्हें फ़ोन किया जाता है।')}
            </Empty>
          ) : !b.counts.total ? (
            <Empty icon={UserPlus} title={t('Nobody is on the morning list', 'सूची में अभी कोई नहीं')} action={<ButtonLink to={`${base}/people`}>{t('Open flats', 'फ्लैट खोलें')}</ButtonLink>}>
              {t('Open a flat and mark a resident as senior. They get the morning button in their app.', 'फ्लैट खोलें और निवासी को बुज़ुर्ग के रूप में चुनें।')}
            </Empty>
          ) : (
            <Morning board={b} />
          )
        }
      </Await>
    </Page>
  )
}

function Morning({ board: b }: { board: Board }) {
  const api = useApi()
  const society = useSociety()
  const { t } = useWords()
  const now = useNow(30_000)
  const [many, setMany] = useState(FIRST)
  const flats = useQuery(api.people.flats.queryOptions(undefined, { staleTime: 10 * MINUTE }))
  const send = useAct(api.care.markOk.mutationOptions(), { touch: ['care'], feel: 'none' })
  const { held, hold, undo, drop } = useHeld<How>(b.day, (residentId, how) => send.run({ residentId, via: how.via, note: how.note }))
  useEffect(() => {
    for (const d of b.done) if (held[d.residentId]?.sent) drop(d.residentId)
  }, [b.done, held, drop])

  const overdue = now >= b.dueBy.getTime()
  // Whoever was not heard from yesterday either comes first.
  const toCall = useMemo(() => [...b.waiting].sort((x, y) => Number(heardLately(x, b.day)) - Number(heardLately(y, b.day))), [b])
  const towers = useMemo((): MorningTower[] => {
    const at = new Map((flats.data ?? []).map((f) => [f.id, f]))
    const by = new Map<string, MorningTower>()
    for (const f of flats.data ?? []) {
      const x = by.get(f.tower) ?? { name: f.tower, floors: 0, perFloor: 0, homes: [] }
      by.set(f.tower, { ...x, floors: Math.max(x.floors, f.floor), perFloor: Math.max(x.perFloor, f.place) })
    }
    const put = (unitId: string, id: string, done: boolean) => {
      const f = at.get(unitId)
      if (f) by.get(f.tower)!.homes.push({ id, floor: f.floor, place: f.place, done })
    }
    // Two people in one flat share a window. It stays dark until both have said they are fine.
    const dark = new Set(b.waiting.map((w) => w.unitId))
    for (const w of b.waiting) put(w.unitId, w.residentId, false)
    for (const d of b.done) if (!dark.has(d.unitId)) put(d.unitId, d.residentId, true)
    return [...by.values()].slice(0, 8)
  }, [flats.data, b])

  const { total, waiting, done } = b.counts
  const headline = !waiting ? t('Everyone is fine today', 'आज सब ठीक हैं') : overdue ? t(`${waiting} still to call`, `${waiting} को फ़ोन करना है`) : t(`${done} of ${total} so far`, `अब तक ${total} में से ${done}`)
  const sub = !waiting
    ? t(`All ${total} have said so or were reached.`, `सभी ${total} ने बताया या उनसे बात हुई।`)
    : overdue
      ? t(`${done} of ${total} are fine. Their windows are lit.`, `${total} में से ${done} ठीक हैं। उनकी खिड़की रोशन है।`)
      : t(`Calls begin at ${fmtTime(b.dueBy)}. Until then there is nothing to do.`, `फ़ोन ${fmtTime(b.dueBy)} से। तब तक कुछ करना नहीं है।`)
  const unwell = b.done.filter((d) => d.note && isUnwell(d.note))
  const busy = waiting > 0 || unwell.length > 0
  return (
    <>
      <MorningWindows towers={towers} tree={society.tree as TreeId} at={now} overdue={overdue} label={`${society.name}: ${headline}. ${sub}`} className="h-60 rounded-card min-[900px]:h-64">
        <div className="max-w-md p-5 min-[900px]:p-7">
          <p className="t-display !text-[clamp(1.75rem,1.3rem+1.6vw,2.6rem)]">{headline}</p>
          <p className="mt-2 max-w-[34ch] font-[560] opacity-90">{sub}</p>
        </div>
      </MorningWindows>
      <div className={cx('grid items-start gap-6', busy && 'min-[1100px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]')}>
        {busy && <div className="min-w-0 space-y-6">
          {waiting > 0 && (
            <Section title={overdue ? t('Call them now', 'अभी फ़ोन करें') : t('Not yet this morning', 'आज अभी तक नहीं')} count={waiting}>
              <ul className="card ruled overflow-clip">
                <AnimatePresence initial={false}>
                  {toCall.slice(0, many).map((w) => (
                    <motion.li key={w.residentId} exit={{ opacity: 0, x: 60, transition: { duration: 0.16 } }} transition={spring.calm}>
                      <ToCall person={w} day={b.day} early={!overdue} held={held[w.residentId]} onHow={(how) => hold(w.residentId, how)} onUndo={() => undo(w.residentId)} />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
              {b.waiting.length > many && <Button tone="ghost" full className="mt-2" onClick={() => setMany(many + 24)}>{t(`Show ${Math.min(24, b.waiting.length - many)} more`, `${Math.min(24, b.waiting.length - many)} और दिखाएं`)}</Button>}
            </Section>
          )}
          {unwell.length > 0 && (
            <Section title={t('Look in again today', 'आज फिर हाल पूछें')} count={unwell.length}>
              <Rows>{unwell.map((d) => <Row key={d.residentId} lead={<Plate label={d.unit} size="s" />} title={d.name} sub={`${d.note}. ${d.by ?? ''}, ${fmtTime(d.at)}`} end={<CallButton phone={d.phone ?? d.homePhone} name={d.name} />} />)}</Rows>
            </Section>
          )}
        </div>}
        <Fine list={b.done.filter((d) => !unwell.includes(d))} spread={!busy} />
      </div>
    </>
  )
}

const isUnwell = (note: string) => /^(not feeling well|unwell)/i.test(note)

/** Those who are fine, said quietly: a name, a time and how it is known. */
function Fine({ list, spread }: { list: Board['done']; spread: boolean }) {
  const { t, time } = useWords()
  const [many, setMany] = useState(FIRST * 2)
  if (!list.length) return null
  const newest = [...list].sort((a, b) => b.at.getTime() - a.at.getTime())
  return (
    <Section title={<span className="text-ink-2">{t('Fine this morning', 'आज सुबह ठीक')}</span>} count={list.length}>
      <ul className={cx('card overflow-clip', spread ? 'grid min-[900px]:grid-cols-2 min-[1300px]:grid-cols-3' : '')}>
        {newest.slice(0, many).map((d) => (
          <li key={d.residentId} className="-mt-px flex items-center gap-3 border-t border-line px-4 py-2.5">
            <Plate label={d.unit} size="s" />
            <span className="min-w-0 flex-1 leading-snug"><span className="block truncate t-label">{d.name}</span>{d.via !== 'app' && <span className="block truncate t-small text-ink-3">{d.via === 'call' ? t(`${d.by ?? 'Office'} called`, `${d.by ?? 'ऑफिस'} ने फ़ोन किया`) : t(`${d.by ?? 'Office'} looked in`, `${d.by ?? 'ऑफिस'} मिलने गए`)}{d.note && `. ${d.note}`}</span>}</span>
            <span className="shrink-0 t-small text-ink-3 t-num">{time(d.at)}</span>
          </li>
        ))}
      </ul>
      {list.length > many && <Button tone="ghost" full className="mt-2" onClick={() => setMany(list.length)}>{t(`Show all ${plural(list.length, 'person', 'people')}`, `सभी ${list.length} दिखाएं`)}</Button>}
    </Section>
  )
}
