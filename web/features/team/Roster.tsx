import { CaretLeft, CaretRight, CopySimple, LockSimple, UsersThree } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useBlocker } from 'react-router'
import { weekOf } from '@shared/duty'
import { plural } from '@shared/money'
import { addDays, istDay } from '@shared/time'
import { useMe, useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useAct, useApi } from '@/lib/api'
import { useWide } from '@/lib/hooks'
import { useParam } from '@/lib/nav'
import { toast } from '@/lib/toast'
import { IconButton } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Menu } from '@/ui/Menu'
import { Page } from '@/ui/Page'
import { Segmented } from '@/ui/Segmented'
import { Confirm } from '@/ui/Sheet'
import { KeptBySociety } from './Attendance'
import { batches, copyWeek, keyOf, warningsFor, whoIsTold, type Brush, type Warning, type Week } from './roster'
import { Checks, HistoryButtons, Palette, PostPick, SaveBar } from './RosterBar'
import { RosterGrid } from './RosterGrid'
import { RosterByDay, RosterByPerson } from './RosterPhone'
import { useRosterDraft } from './useRosterDraft'
import { useDays } from './words'

const AHEAD = 92
const BACK = 56

/** Who works when. Shifts are painted onto a week and saved in one go, so nobody gets seven messages about seven days. */
export function Roster() {
  const me = useMe()
  const { t } = useDays()
  return me.can('attendance.manage') ? <Board /> : <KeptBySociety title={t('Roster', 'रोस्टर')} />
}

function Board() {
  const api = useApi()
  const me = useMe()
  const wide = useWide()
  const society = useSociety()
  const cache = useQueryClient()
  const { t, span } = useDays()
  const today = istDay()
  const [asked, setAsked] = useParam('week')
  const monday = weekOf(asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today)[0]!
  const thisWeek = weekOf(today)[0]!
  const weekQuery = (day: string) => api.team.roster.queryOptions({ day })
  const q = useQuery(weekQuery(monday))
  const before = useQuery(weekQuery(addDays(monday, -7)))
  const after = useQuery(weekQuery(addDays(monday, 7)))
  const d = useRosterDraft()
  const [brush, setBrush] = useState<Brush>({ shift: 'A', post: null })
  const [by, setBy] = useState<'day' | 'person'>('day')
  const [day, setDay] = useState(today)
  const [person, setPerson] = useState<string | null>(null)
  const [drop, setDrop] = useState(false)
  const save = useAct(api.team.setRoster.mutationOptions(), { feel: 'yes' })
  const [saving, setSaving] = useState(false)
  const main = society.gates[0]
  const gate = main ?? t('the gate', 'गेट')
  const told = whoIsTold(d.draft, me.user.id).size
  const dirty = d.draft.size > 0
  const blocker = useBlocker(({ currentLocation: a, nextLocation: b }) => dirty && a.pathname !== b.pathname)
  useEffect(() => {
    if (!dirty) return
    const hold = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', hold)
    return () => window.removeEventListener('beforeunload', hold)
  }, [dirty])

  const week = q.data
  const list = week ? warningsFor(week, d.draft, today, main, { before: before.data, after: after.data }) : []
  const flagged = new Set(list.flatMap((w) => (w.kind === 'rest' ? [keyOf(w.userId!, w.day), keyOf(w.userId!, addDays(w.day, -1))] : [])))
  const posts = [...new Set([...society.gates, ...(week?.people.flatMap((p) => [p.post, ...p.cells.map((c) => c.post)]) ?? [])])].filter(Boolean)

  const send = async () => {
    setSaving(true)
    for (const cells of batches(d.draft)) if (!(await save.run({ cells }))) return setSaving(false)
    toast(told ? t(`Saved. ${plural(told, 'person has', 'people have')} been told.`, told === 1 ? 'सेव हो गया। 1 व्यक्ति को खबर दी।' : `सेव हो गया। ${told} लोगों को खबर दी।`) : t('Saved', 'सेव हो गया'), { tone: 'good' })
    // The painted cells stay until the book has come back, so nothing flickers to the old week in between.
    await cache.invalidateQueries({ queryKey: [['team']] })
    d.clear()
    setSaving(false)
  }
  const copy = () => {
    if (!week || !before.data) return
    const { draft: next, copied, kept } = copyWeek(d.draft, before.data, week, today)
    // Nothing is saved yet, and the painted days, the bar at the bottom and its undo say the rest.
    if (!copied) return toast(kept ? t('Every day that is left this week is already planned.', 'इस हफ़्ते के बाकी दिन पहले से तय हैं।') : t('Last week was not planned, so there is nothing to copy.', 'पिछला हफ़्ता तय नहीं था, दोहराने को कुछ नहीं।'))
    d.change(() => next)
    toast(t(`${plural(copied, 'day')} copied from last week.${kept ? ` ${kept} already planned ${kept === 1 ? 'was' : 'were'} left alone.` : ''}`, `पिछले हफ़्ते से ${copied} दिन लिए।${kept ? ` ${kept} पहले से तय थे।` : ''}`))
  }
  const goTo = (w: Warning) => {
    if (!wide) {
      setBy(w.userId ? 'person' : 'day')
      if (w.userId) setPerson(w.userId)
      else setDay(w.day)
      return
    }
    const cell = document.querySelector<HTMLElement>(w.userId ? `[aria-label^="${CSS.escape(w.name!)}"][data-at$=":${weekOf(w.day).indexOf(w.day)}"]` : `[data-at="0:${weekOf(w.day).indexOf(w.day)}"]`)
    cell?.scrollIntoView({ block: 'center' })
    cell?.focus({ preventScroll: true })
  }
  const move = (n: number) => {
    const to = addDays(monday, n * 7)
    setAsked(to === thisWeek ? null : to)
    setDay(to === thisWeek ? today : to)
  }
  const nav = (
    <div className="flex items-center gap-1">
      <IconButton icon={CaretLeft} label={t('Week before', 'पिछला हफ़्ता')} disabled={monday <= addDays(thisWeek, -BACK)} onClick={() => move(-1)} />
      <p className="text-center max-[899px]:min-w-0 max-[899px]:flex-1 min-[900px]:min-w-[13rem]" aria-live="polite">
        <span className="block t-heading">{monday === thisWeek ? t('This week', 'यह हफ़्ता') : monday === addDays(thisWeek, 7) ? t('Next week', 'अगला हफ़्ता') : monday === addDays(thisWeek, -7) ? t('Last week', 'पिछला हफ़्ता') : t('Week', 'हफ़्ता')}</span>
        <span className="block t-small text-ink-2">{span(monday, addDays(monday, 6))}</span>
      </p>
      <IconButton icon={CaretRight} label={t('Next week', 'अगला हफ़्ता')} disabled={addDays(monday, 7) > addDays(today, AHEAD)} onClick={() => move(1)} />
    </div>
  )
  const over = addDays(monday, 6) < today
  const bar = <SaveBar d={d} told={told} busy={saving} undo={!wide} onSave={() => void send()} onDiscard={() => setDrop(true)} className={wide ? 'pointer-events-auto mx-auto max-w-xl' : undefined} />
  const grid = (w: Week) => <RosterGrid week={w} d={d} brush={brush} onBrush={setBrush} gate={gate} flagged={flagged} />

  return (
    <Page title={t('Roster', 'रोस्टर')} wide actions={<>{wide ? <>{!over && <HistoryButtons d={d} onCopy={copy} copying={before.isPending} />}{nav}</> : !over && <Menu items={[{ label: t('Copy last week', 'पिछला हफ़्ता दोहराएं'), icon: CopySimple, onClick: copy }]} />}<TopActions /></>}>
      <Await query={q} skeleton={<Skeleton className="h-[32rem] rounded-card" />} isEmpty={(w) => !w.people.length} empty={<Empty icon={UsersThree} title={t('Nobody on the team yet', 'टीम में अभी कोई नहीं')}>{t('Add your staff first. Their shifts are planned here.', 'पहले स्टाफ़ जोड़ें। उनकी शिफ्ट यहां तय होगी।')}</Empty>}>
        {(w) => (
          <>
            <div className="space-y-3">
              {!wide && nav}
              {over && <p className="flex h-12 items-center gap-2.5 rounded-control bg-slab px-4 t-label text-ink-2"><LockSimple size={18} weight="fill" aria-hidden />{t('This week has passed and cannot be changed.', 'यह हफ़्ता बीत चुका है और बदला नहीं जा सकता।')}</p>}
              {!over && w.people.some((p) => p.role === 'guard') && <Checks list={list} gate={gate} onGo={goTo} />}
              {!wide && <Segmented label={t('Show', 'दिखाएं')} value={by} onChange={setBy} options={[{ value: 'day', label: t('By day', 'दिन से') }, { value: 'person', label: t('By person', 'व्यक्ति से') }]} />}
            </div>
            {wide ? (
              <div className="@container relative">
                {!over && (
                  <div className="sticky top-[calc(var(--strip,0px)+4rem)] z-20 -mx-2 flex items-center gap-4 bg-paper px-2 pb-3 pt-1">
                    <Palette brush={brush} onBrush={setBrush} />
                    <PostPick brush={brush} onBrush={setBrush} posts={posts} className="w-[12.5rem] shrink-0 @max-[57rem]:w-[9.5rem]" />
                  </div>
                )}
                {grid(w)}
                <p className="mt-3 px-1 t-small text-ink-3">{t('Pale cells are normal shifts nobody has planned. Keys: arrows move, M G E N O paint, Shift with an arrow paints along, Ctrl Z takes back.', 'हल्के खाने आम शिफ्ट हैं जो तय नहीं हुईं। कीबोर्ड: तीर से चलें, M G E N O से भरें, Shift और तीर से भरते जाएं, Ctrl Z से वापस।')}</p>
                <div className="pointer-events-none sticky bottom-5 z-20 mt-4">{bar}</div>
              </div>
            ) : (
              <>
                {by === 'day' ? <RosterByDay week={w} d={d} brush={brush} gate={gate} flagged={flagged} day={w.days.some((x) => x.day === day) ? day : w.from} onDay={setDay} /> : <RosterByPerson week={w} d={d} brush={brush} gate={gate} flagged={flagged} person={person} onPerson={setPerson} />}
                {!over && (
                  <div data-action-bar className="sticky bottom-[var(--tabbar)] z-10 -mx-4 space-y-2 bg-gradient-to-t from-paper from-80% to-transparent px-4 pb-2.5 pt-5">
                    {bar}
                    <div className="rounded-[1.35rem] bg-card p-2 shadow-lift"><Palette compact brush={brush} onBrush={setBrush} /></div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </Await>
      <Confirm open={drop} onClose={() => setDrop(false)} title={t(`Discard ${plural(d.draft.size, 'change')}?`, `${d.draft.size} बदलाव हटाएं?`)} body={t('The roster goes back to how it was last saved.', 'रोस्टर पहले जैसा हो जाएगा।')} yes={t('Discard', 'हटाएं')} onYes={() => { d.clear(); setDrop(false) }} />
      <Confirm open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()} title={t('Leave without saving?', 'बिना सेव किए जाएं?')} body={t(`${plural(d.draft.size, 'change')} to the roster ${d.draft.size === 1 ? 'is' : 'are'} not saved yet.`, `रोस्टर के ${d.draft.size} बदलाव अभी सेव नहीं हुए।`)} yes={t('Leave', 'जाएं')} onYes={() => blocker.proceed?.()} />
      <span className="sr-only" aria-live="polite">{list.length ? t(`${plural(list.length, 'thing')} worth a look`, `${list.length} ${list.length === 1 ? 'बात' : 'बातें'} ध्यान देने की`) : ''}</span>
    </Page>
  )
}
