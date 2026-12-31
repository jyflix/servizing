import { ChatCircleText, CheckCircle, Heartbeat, PhoneCall } from '@phosphor-icons/react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { plural } from '@shared/money'
import { fmtDate, fmtWhen } from '@shared/time'
import { PULSE_COUNTS_FROM } from '@shared/sla'
import { useAsLeft } from '@/app/asLeft'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useAct, useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { ChartCard, Lines } from '@/ui/charts'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Chips, Field, Select, Textarea } from '@/ui/Form'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Section } from '@/ui/Surface'
import { useDraft } from '@/lib/draft'
import { midWhen, quarterEnd, quarterWords } from './words'

type Results = Out['community']['pulseResults']
type Answer = Results['answers'][number]
type Quarter = Results['quarters'][number]
/** A quarter with too few answers to count yet. The page opens on the one before, which is also the one head office is reading. */
const justBegun = (quarters: Quarter[]): Quarter | null => (quarters.length > 1 && quarters.at(-1)!.answers < PULSE_COUNTS_FROM ? quarters.at(-1)! : null)
type Group = 'all' | 'happy' | 'between' | 'unhappy'
const signed = (n: number) => (n > 0 ? `+${n}` : String(n).replace('-', '−'))
const groupOf = (score: number): Exclude<Group, 'all'> => (score >= 9 ? 'happy' : score <= 6 ? 'unhappy' : 'between')
const english = (en: string) => en
const fill = { happy: 'bg-go', between: 'bg-ink-3', unhappy: 'bg-stop' }
const chip = { happy: 'bg-go-soft text-go-text', between: 'bg-slab text-ink-2', unhappy: 'bg-stop-soft text-stop-text' }

/** What residents would tell a friend about living here, and which of the unhappy ones still need a call. */
export function PulseResults() {
  const api = useApi()
  const me = useMe()
  const wide = useWide()
  const [id, setId] = useParam('id')
  const [asked, setAsked] = useParam('quarter')
  const latest = useQuery(api.community.pulseResults.queryOptions({}))
  const opens = latest.data && justBegun(latest.data.quarters) && !id ? latest.data.quarters.at(-2)!.quarter : undefined
  const chosen = useQuery(api.community.pulseResults.queryOptions({ quarter: asked ?? opens }, { placeholderData: asked ? keepPreviousData : undefined, enabled: Boolean(asked) || latest.isSuccess }))
  const q = latest.isError ? latest : chosen
  const d = q.data
  const found = d?.answers.find((a) => a.id === id) ?? null
  // A message can point at an answer from an earlier quarter, so look back until it turns up.
  const at = d ? d.quarters.findIndex((x) => x.quarter === d.quarter) : -1
  const back = id && d && !found && !q.isPlaceholderData && at > 0 ? d.quarters[at - 1]!.quarter : null
  useEffect(() => {
    if (back) setAsked(back)
  }, [back]) // eslint-disable-line react/exhaustive-deps

  // Which quarter the page opens on depends on whether it was sent to one answer. Once somebody opens or closes one here, it stays where it is.
  const show = (answer: string | null) => {
    if (!asked && d) setAsked(d.quarter)
    setId(answer)
  }

  const which = d && d.quarters.length > 1 && (
    <Select aria-label="Which quarter" value={d.quarter} onChange={(e) => { setId(null); setAsked(e.target.value) }} className={wide ? '!h-11 min-w-64' : ''}>
      {d.quarters.toReversed().map((x) => <option key={x.quarter} value={x.quarter}>{quarterWords(x.quarter, english)}</option>)}
    </Select>
  )
  return (
    <Page wide title="Resident pulse" actions={wide ? which : <TopActions />}>
      {!wide && which}
      <Await
        query={q}
        skeleton={<div className="grid gap-5 min-[900px]:grid-cols-[1.35fr_1fr]"><Skeleton className="h-80 !rounded-card" /><Skeleton className="h-80 !rounded-card" /></div>}
        isEmpty={(r) => !r.quarters.length}
        empty={<Empty icon={Heartbeat} title="Nobody has answered yet">Once a quarter, residents are asked whether they would tell a friend to live here. The answers come in on this page.</Empty>}
      >
        {(r) => {
          const calls = r.answers.filter((a) => a.toCall)
          const early = justBegun(r.quarters)
          const past = r.quarters.filter((x) => x !== early)
          return (
            <div className={wide ? 'grid grid-cols-[minmax(0,1.35fr)_minmax(20rem,1fr)] items-start gap-7' : 'space-y-7'}>
              <div className="space-y-6">
                {early && early.quarter !== r.quarter && (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-card bg-slab px-4 py-3">
                    <span className="min-w-0 flex-1 basis-56"><b className="font-[660]">{quarterWords(early.quarter, english)} has just begun:</b> {plural(early.answers, 'answer')} so far{early.toCall > 0 && `, ${early.toCall} to call back`}.</span>
                    <Button size="s" tone="line" onClick={() => { setId(null); setAsked(early.quarter) }}>See {early.answers === 1 ? 'it' : 'them'}</Button>
                  </p>
                )}
                <Score results={r} early={early?.quarter === r.quarter} />
                {past.length > 1 && (
                  <ChartCard title="Quarter by quarter" sub="From −100, when everyone would warn a friend off, to +100" table={{ head: ['Quarter', 'Score', 'Answers'], rows: past.map((x) => [quarterWords(x.quarter, english), x.nps === null ? 'none' : signed(x.nps), x.answers]) }}>
                    <Lines labels={past.map((x) => quarterEnd(x.quarter))} fullLabels={past.map((x) => quarterWords(x.quarter, english))} lines={[{ name: 'Score', values: past.map((x) => x.nps) }]} format={signed} />
                  </ChartCard>
                )}
                {!wide && <ToCall list={calls} named={me.can('people.manage')} onOpen={show} />}
                <Said key={r.quarter} answers={r.answers} more={r.more} onOpen={show} picked={id} />
              </div>
              {wide && <div className="sticky top-[calc(5rem+var(--strip,0px))] max-h-[calc(100dvh-6rem)] overflow-y-auto pb-2"><ToCall list={calls} named={me.can('people.manage')} onOpen={show} /></div>}
            </div>
          )
        }}
      </Await>
      <AnswerSheet answer={found} onClose={() => show(null)} />
    </Page>
  )
}

function Score({ results: r, early }: { results: Results; early: boolean }) {
  const at = r.quarters.findIndex((x) => x.quarter === r.quarter)
  const now = r.quarters[at]
  const before = r.quarters[at - 1]
  if (!now || now.nps === null) return <div className="card"><Empty compact icon={Heartbeat} title="No answers in this quarter yet" /></div>
  const change = before && before.nps !== null ? now.nps - before.nps : null
  const against = early ? `The score counts from the fifth answer. ${quarterWords(before!.quarter, english)} ended at ${before!.nps === null ? 'none' : signed(before!.nps)}.` : change === null ? 'The first quarter with answers.' : change === 0 ? `The same as ${quarterWords(before!.quarter, english)}.` : `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)} from ${quarterWords(before!.quarter, english)}.`
  return (
    <section className="card p-5 min-[900px]:p-6">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <p className="text-[4.5rem] font-[800] leading-[0.85] t-num [font-stretch:112%]">{signed(now.nps)}</p>
        <p className="min-w-0 flex-1 basis-64 leading-snug">
          <span className="block font-[680]">{now.happy} of {now.answers} would tell a friend to move in. {now.unhappy ? `${now.unhappy} would not.` : 'Nobody would warn one off.'}</span>
          <span className="mt-0.5 block text-ink-2 t-label">{against}</span>
        </p>
      </div>
      <div className="mt-7"><Spread spread={now.spread} /></div>
    </section>
  )
}

/** How many people gave each score, from never to for sure. */
function Spread({ spread }: { spread: number[] }) {
  const most = Math.max(1, ...spread)
  return (
    <>
      <ol className="grid grid-cols-11 gap-1 min-[520px]:gap-1.5" aria-label="How many people gave each score">
        {spread.map((n, s) => (
          <li key={s} className="flex flex-col items-stretch text-center" aria-label={`${s}: ${plural(n, 'person', 'people')}`}>
            <span className="flex h-28 flex-col justify-end">
              <span className={cx('mb-1 leading-none t-small t-num', n ? 'font-[680]' : 'text-ink-3')}>{n || ''}</span>
              <span className={cx('block rounded-t-[5px]', n ? fill[groupOf(s)] : 'bg-slab')} style={{ height: n ? `${Math.max(5, (n / most) * 82)}%` : 3 }} />
            </span>
            <span className="mt-1.5 border-t border-line pt-1 text-ink-2 t-label t-num">{s}</span>
          </li>
        ))}
      </ol>
      <div className="mt-1 grid grid-cols-11 gap-1 text-center leading-tight t-small min-[520px]:gap-1.5" aria-hidden>
        <span className="col-span-7 text-stop-text">Unhappy</span><span className="col-span-2 text-ink-2">So-so</span><span className="col-span-2 text-go-text">Happy</span>
      </div>
    </>
  )
}

const ScoreChip = ({ score, big }: { score: number; big?: boolean }) => <span className={cx('grid shrink-0 place-items-center rounded-xl font-[760] t-num', chip[groupOf(score)], big ? 'size-16 text-[2rem]' : 'size-10 text-lg')} aria-label={`${score} out of 10`}>{score}</span>

function ToCall({ list, named, onOpen }: { list: Answer[]; named: boolean; onOpen: (id: string) => void }) {
  const [shown, setShown] = useState(12)
  return (
    <Section title="Still to call back" count={list.length || undefined}>
      {list.length ? (
        <ul className="ruled card overflow-clip">
          {list.slice(0, shown).map((a) => (
            <li key={a.id} className="flex items-start gap-3 px-4 py-3.5">
              <ScoreChip score={a.score} />
              <button type="button" onClick={() => onOpen(a.id)} className="min-w-0 flex-1 text-left">
                <span className="flex flex-wrap items-center gap-2 font-[660]">{a.name ?? 'A resident'}{a.unit && <Plate label={a.unit} size="s" />}</span>
                <span className="mt-0.5 line-clamp-3 text-ink-2 t-label">{a.comment || 'No reason given.'}</span>
                {named && <span className="mt-1.5 inline-block font-[640] text-enamel-text t-label">Mark as called</span>}
              </button>
              <CallButton phone={a.phone} name={a.name ?? ''} />
            </li>
          ))}
          {list.length > shown && <li><button type="button" onClick={() => setShown(shown + 30)} className="w-full py-4 font-[640] text-enamel-text hover:bg-slab/50">Show more</button></li>}
        </ul>
      ) : (
        <div className="card flex items-center gap-3.5 p-4"><CheckCircle size={30} weight="duotone" className="shrink-0 text-go-text" aria-hidden /><p><span className="block font-[660]">Everyone unhappy has been called</span><span className="block text-ink-2 t-label">A score of 6 or less puts a name here.</span></p></div>
      )}
    </Section>
  )
}

function Said({ answers, more, onOpen, picked }: { answers: Answer[]; more: boolean; onOpen: (id: string) => void; picked: string | null }) {
  const [asked, ask] = useParam('group')
  const group: Group = asked === 'unhappy' || asked === 'between' || asked === 'happy' ? asked : 'all'
  const [shown, setShown] = useAsLeft('pulse words', 20)
  const spoke = answers.filter((a) => a.comment).sort((a, b) => b.at.getTime() - a.at.getTime())
  const list = group === 'all' ? spoke : spoke.filter((a) => groupOf(a.score) === group)
  const n = (g: Group) => spoke.filter((a) => groupOf(a.score) === g).length
  return (
    <Section title="What people said" count={spoke.length || undefined}>
      {spoke.length ? (
        <>
          <Chips<Group> label="Which answers" className="mb-3" value={group} onChange={(g) => { ask(g === 'all' ? null : g); setShown(20) }} options={[{ value: 'all', label: 'All' }, { value: 'unhappy', label: 'Unhappy', count: n('unhappy') }, { value: 'between', label: 'So-so', count: n('between') }, { value: 'happy', label: 'Happy', count: n('happy') }]} />
          <ul className="ruled card overflow-clip">
            {list.slice(0, shown).map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => onOpen(a.id)} className={cx('flex w-full items-start gap-3.5 px-4 py-3.5 text-left hover:bg-slab/50', picked === a.id && 'bg-enamel-soft')}>
                  <ScoreChip score={a.score} />
                  <span className="min-w-0 flex-1">
                    <span className="block leading-snug [overflow-wrap:anywhere]">{a.comment}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-3 t-small">{a.unit && <Plate label={a.unit} size="s" />}{a.name && <span>{a.name}</span>}<span>{fmtDate(a.at)}</span></span>
                    {a.calledAt && <span className="mt-1.5 block text-ink-2 t-small [overflow-wrap:anywhere]"><PhoneCall size={15} weight="fill" className="mr-1.5 inline text-go-text" aria-hidden /><span className="font-[650] text-go-text">{a.calledBy ? `${a.calledBy.split(' ')[0]} called` : 'Called back'}{a.callNote && ':'}</span> {a.callNote}</span>}
                  </span>
                </button>
              </li>
            ))}
            {!list.length && <li className="px-4 py-7 text-center text-ink-2">Nobody in this group left a word.</li>}
            {list.length > shown && <li><button type="button" onClick={() => setShown(shown + 40)} className="w-full py-4 font-[640] text-enamel-text hover:bg-slab/50">Show more</button></li>}
          </ul>
          {more && <p className="mt-3 text-ink-3 t-small">200 answers are listed, the unhappy ones first. The score above counts every one.</p>}
        </>
      ) : (
        <div className="card"><Empty compact icon={ChatCircleText} title="Scores only, no words yet" /></div>
      )}
    </Section>
  )
}

function AnswerSheet({ answer, onClose }: { answer: Answer | null; onClose: () => void }) {
  const [kept, setKept] = useState(answer)
  if (answer && answer !== kept) setKept(answer)
  return <Sheet open={Boolean(answer)} onClose={onClose} kind="side" width={460} title={kept?.name ?? 'A resident'}>{kept && <AnswerBody key={kept.id} answer={kept} onDone={onClose} />}</Sheet>
}

function AnswerBody({ answer: a, onDone }: { answer: Answer; onDone: () => void }) {
  const api = useApi()
  const me = useMe()
  const [{ note }, set, sent] = useDraft(`call ${a.id}`, { note: '' })
  const follow = useAct(api.community.followUp.mutationOptions(), { touch: ['community'], feel: 'yes', done: 'Noted. They are off the list.', onDone: () => { sent(); onDone() } })
  return (
    <div className="space-y-6 pb-2">
      <div className="flex items-center gap-4">
        <ScoreChip score={a.score} big />
        <div className="min-w-0 flex-1">{a.unit && <Plate label={a.unit} />}<p className="mt-1.5 text-ink-2 t-label">{fmtWhen(a.at)}</p></div>
        <CallButton phone={a.phone} name={a.name ?? ''} />
      </div>
      <p className={cx('text-lg leading-snug [overflow-wrap:anywhere]', !a.comment && 'text-ink-3')}>{a.comment || 'They gave a score and no reason.'}</p>
      {a.calledAt ? (
        <div className="rounded-2xl bg-go-soft px-4 py-3.5 text-go-text"><p className="flex items-center gap-2 font-[660]"><PhoneCall size={19} weight="fill" aria-hidden />{a.calledBy ?? 'Someone'} called back {midWhen(a.calledAt)}</p>{a.callNote && <p className="mt-1.5 text-ink">{a.callNote}</p>}</div>
      ) : (
        a.toCall && me.can('people.manage') && (
          <form className="space-y-4 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); void follow.run({ pulseId: a.id, note: note.trim() }) }}>
            <Field label="What came out of the call?" hint="The rest of the office can read this."><Textarea rows={3} maxLength={300} value={note} onChange={(e) => set({ note: e.target.value })} placeholder="Lift was out twice in November. Told her the new motor comes on the 12th." /></Field>
            <Button type="submit" size="l" full busy={follow.busy} disabled={note.trim().length < 3}>I have called them</Button>
          </form>
        )
      )}
    </div>
  )
}
