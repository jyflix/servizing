import { AddressBook, MagnifyingGlass } from '@phosphor-icons/react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useMe, useSociety } from '@/app/me'
import { useApi, type Out } from '@/lib/api'
import { useSettled } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { SearchInput } from '@/ui/Form'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Segmented } from '@/ui/Segmented'
import { Listed } from './Listed'
import { household } from './words'

type Neighbour = Out['people']['directory']['items'][number]
const MOST = 60

/** The name board by the lift. Only people who said yes are on it, and it says a name and a flat, nothing else. */
export function Directory() {
  const api = useApi()
  const me = useMe()
  const society = useSociety()
  const { t } = useWords()
  const [text, setText] = useState('')
  const search = useSettled(text.trim(), 200)
  const all = useQuery(api.people.directory.queryOptions({}))
  const found = useQuery(api.people.directory.queryOptions({ search }, { enabled: search.length > 0, placeholderData: keepPreviousData }))
  const mine = useQuery(api.people.myHome.queryOptions())
  const mineNow = me.homes.filter((h) => h.status === 'active')
  const home = mineNow.find((h) => h.livesHere) ?? mineNow[0]
  // The server sends 300 people at most. A society with more is asked for one tower at a time, or its last towers would be missing.
  const big = all.data?.more ?? false
  const every = useQuery(api.auth.societyTowers.queryOptions({ societyId: society.id }, { enabled: big, staleTime: 10 * 60_000 }))
  const towers = useMemo(() => (big ? (every.data ?? []).map((x) => x.name) : [...new Set((all.data?.items ?? []).map((n) => n.tower))]), [big, every.data, all.data])
  const [chosen, setChosen] = useState<string | null>(null)
  const tower = chosen ?? (home && towers.includes(home.tower) ? home.tower : (towers[0] ?? ''))
  const one = useQuery(api.people.directory.queryOptions({ search: `${tower}-` }, { enabled: big && tower !== '' }))
  const waits = <Skeleton className="h-[28rem] rounded-card" />
  const board = ({ items, more }: Out['people']['directory']) => (
    <>
      <Board key={tower} items={items.filter((n) => n.tower === tower)} title={t(`Tower ${tower}`, `टावर ${tower}`)} mine={home?.label} />
      {more && <p className="px-1 t-label text-ink-2">{t('This board shows the first 300 people. Search to find the others.', 'यहां पहले 300 लोग हैं। बाकी के लिए नाम खोजें।')}</p>}
    </>
  )
  // Children are never on the board, and a grown-up decides who is.
  const person = me.can('gate.approve') ? mine.data?.find((f) => f.livesHere)?.people.find((p) => p.isMe) : undefined
  // Whoever is not on the board yet is asked before they read it. The switch stays where it was found until the page is left.
  const [first, setFirst] = useState<boolean | null>(null)
  if (person && first === null) setFirst(!person.inDirectory)
  return (
    <Page title={t('Neighbours', 'पड़ोसी')} back="/resident/society" className="min-[900px]:max-w-4xl">
      {person && first && <Listed person={person} />}
      <SearchInput value={text} onChange={setText} placeholder={t('Name or flat', 'नाम या फ्लैट')} />
      {search ? (
        <Await query={found} skeleton={<Skeleton className="h-60 rounded-card" />} isEmpty={(d) => !d.items.length} empty={<Empty icon={MagnifyingGlass} title={t(`Nobody listed matches “${search}”`, `“${search}” से कोई नहीं मिला`)}>{t('They may have chosen not to be listed. The office can pass on a message.', 'हो सकता है उन्होंने सूची में न रहना चुना हो। ऑफिस संदेश पहुंचा सकता है।')}</Empty>}>
          {(d) => <Board items={d.items} title={t('Found', 'मिले')} />}
        </Await>
      ) : (
        <Await query={all} skeleton={waits} isEmpty={(d) => !d.items.length} empty={<Empty icon={AddressBook} title={t('Nobody is listed yet', 'अभी कोई सूची में नहीं')}>{person ? t('Turn on “Neighbours can find me” and you are the first.', '“पड़ोसी मुझे ढूंढ सकते हैं” चालू करें, पहले आप होंगे।') : t('Neighbours show here once they say yes.', 'जो पड़ोसी हां कहेंगे, वे यहां दिखेंगे।')}</Empty>}>
          {(d) => (
            <div className="space-y-4">
              {towers.length > 1 && towers.length < 7 && <Segmented label={t('Tower', 'टावर')} value={tower} onChange={setChosen} options={towers.map((x) => ({ value: x, label: x }))} />}
              {towers.length >= 7 && (
                <div className="scroll-x -mx-4 -mt-[5px] flex gap-2 px-4 py-[5px]" role="group" aria-label={t('Tower', 'टावर')}>
                  {towers.map((x) => <button key={x} type="button" aria-pressed={x === tower} onClick={() => setChosen(x)} className={x === tower ? 'min-h-11 min-w-12 shrink-0 rounded-full bg-ink px-4 t-label text-paper' : 'min-h-11 min-w-12 shrink-0 rounded-full bg-card px-4 t-label shadow-[inset_0_0_0_1.5px_var(--slab-2)]'}>{x}</button>)}
                </div>
              )}
              {big ? <Await query={one} skeleton={waits}>{board}</Await> : board(d)}
            </div>
          )}
        </Await>
      )}
      {person && first === false && <Listed person={person} />}
    </Page>
  )
}

/** White letters on a dark board, one line for each door, the top floor first. */
function Board({ items, title, mine }: { items: Neighbour[]; title: string; mine?: string }) {
  const { t } = useWords()
  const [shown, setShown] = useState(MOST)
  const doors = useMemo(() => {
    const by = new Map<string, string[]>()
    for (const n of items) by.set(n.unit, [...(by.get(n.unit) ?? []), n.name])
    return [...by].toReversed()
  }, [items])
  return (
    <section className="scheme-dark rounded-card bg-[#6b4526] p-2 shadow-[inset_0_1px_0_rgb(255_255_255/0.25),inset_0_-2px_0_rgb(0_0_0/0.3),0_8px_24px_-12px_rgb(10_18_14/0.5)]">
      <div className="rounded-[0.8rem] bg-[#17211c] px-4 pb-3 pt-4 shadow-[inset_0_2px_6px_rgb(0_0_0/0.5)]">
        <header className="mb-2 flex items-baseline justify-between gap-3 border-b-2 border-[#d9b25c]/60 pb-2.5">
          <h2 className="t-title text-[#f3ead2]">{title}</h2>
          <span className="t-small text-[#c5b48b]">{t(items.length === 1 ? '1 person' : `${items.length} people`, `${items.length} लोग`)}</span>
        </header>
        <ul className="min-[720px]:columns-2 min-[720px]:gap-8">
          {doors.slice(0, shown).map(([unit, people]) => (
            <li key={unit} className="flex min-h-12 break-inside-avoid items-center gap-3.5 border-b border-white/8 py-2">
              <span className="w-[4.1rem] shrink-0"><Plate label={unit} size="s" className="!text-[0.9375rem]" /></span>
              <span className="min-w-0 flex-1 font-[580] leading-snug tracking-[0.01em] text-[#f6f1e2] [overflow-wrap:anywhere]">
                {household(people, t)}
                {unit === mine && <span className="ml-1.5 font-[500] text-[#c5b48b]">{t('(your door)', '(आपका दरवाज़ा)')}</span>}
              </span>
            </li>
          ))}
        </ul>
        {!doors.length && <p className="py-4 text-[#c5b48b]">{t('Nobody in this tower is listed yet.', 'इस टावर से अभी कोई सूची में नहीं है।')}</p>}
        {doors.length > shown && <button type="button" onClick={() => setShown(shown + MOST)} className="mt-1 min-h-11 w-full rounded-xl font-[640] text-[#f0d690] hover:bg-white/5">{t(`Show ${doors.length - shown} more`, `${doors.length - shown} और दिखाएं`)}</button>}
      </div>
    </section>
  )
}
