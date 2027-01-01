import { MagnifyingGlass } from '@phosphor-icons/react'
import { useRef } from 'react'
import { fmtVehicle } from '@shared/format'
import { istDay } from '@shared/time'
import type { VisitKind } from '@shared/visits'
import { TopActions } from '@/app/Shell'
import { kindFace, reasonOf, visitorName, visitWord } from '@/features/gate/words'
import { useApiClient, usePages, type In, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useParam, useSearchBox } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { Chips, SearchInput } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Row, Rows, Section, Tile } from '@/ui/Surface'
import { Table, type Column } from '@/ui/Table'
import { DayPick } from './DayPick'
import { GateFigures } from './GateFigures'
import { NoAnswer } from './NoAnswer'
import { answerOf, VisitPanel } from './VisitPanel'

export type Visit = Out['gate']['log']['items'][number]
type Only = NonNullable<In['gate']['log']['only']>
const VIEWS = ['inside', 'overrides', 'flagged', 'unclear'] as const
const KINDS: VisitKind[] = ['delivery', 'guest', 'cab', 'service', 'child_exit']

/** Everyone who came and went. First, apart from the rest, those the guard let through without a word from the flat. */
export function GateLog() {
  const client = useApiClient()
  const { t, pick, day } = useWords()
  const wide = useWide()
  const [visit, setVisit] = useParam('visit')
  const [only, setOnly] = useParam('only')
  const [asked, setOn] = useParam('day')
  const on = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : null
  const { text, setText, query: search } = useSearchBox()
  const view = (VIEWS as readonly string[]).includes(only ?? '') ? (only as Only) : undefined
  const kind = KINDS.find((k) => k === only)
  const input = { search, ...(view ? { only: view } : {}), ...(kind ? { kind } : {}), ...(on ? { day: on } : {}) }
  const { query, items, more, loadMore, loadingMore } = usePages('gate', 'log', input, (before) => client.gate.log.query({ ...input, before }), (v) => v.createdAt)
  const plain = !search && !only && !on
  const clear = () => {
    setText('')
    setOn(null)
    setOnly(null)
  }
  // The list begins below the edge of most screens, and without this the button would seem to have done nothing.
  const log = useRef<HTMLDivElement>(null)
  const showBelow = (which: 'overrides' | 'flagged' | 'unclear') => {
    clear()
    setOnly(which)
    log.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
  const lookUp = (words: string) => {
    clear()
    setVisit(null)
    setText(words)
  }

  return (
    <Page wide title={t('Gate log', 'गेट रजिस्टर')} actions={<TopActions />}>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-6 min-[1320px]:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0 max-[1319px]:contents min-[1320px]:space-y-6">
          <NoAnswer picked={visit} onOpen={setVisit} onAll={showBelow} />
          <div ref={log} className="max-[1319px]:order-3">
            <Section title={t('Everyone who came', 'जो भी आए')}>
              <div className="mb-3 flex gap-2.5">
                <SearchInput className="min-w-0 flex-1 min-[900px]:max-w-md" value={text} onChange={setText} placeholder={t('Flat, name, company or vehicle', 'फ्लैट, नाम, कंपनी या गाड़ी')} />
                <DayPick value={on} onChange={setOn} />
              </div>
              <Chips
                scroll={!wide}
                className="mb-4"
                label={t('Show', 'दिखाएं')}
                value={only ?? 'all'}
                onChange={(v) => setOnly(v === 'all' ? null : v)}
                options={[
                  { value: 'all', label: t('Everyone', 'सभी') },
                  // These are reached from the part above, or from head office's list. Then they say what is being looked at, and at the
                  // end of the row a phone would not show them.
                  ...(only === 'overrides' ? [{ value: 'overrides', label: t('Let through without an answer', 'बिना जवाब के जाने दिए') }] : []),
                  ...(only === 'flagged' ? [{ value: 'flagged', label: t('Not theirs', 'उनके नहीं थे') }] : []),
                  ...(only === 'unclear' ? [{ value: 'unclear', label: t('Worth a look', 'इन्हें देख लें') }] : []),
                  { value: 'inside', label: t('Inside now', 'अभी अंदर') },
                  ...KINDS.map((k) => ({ value: k as string, label: pick(kindFace[k]), icon: kindFace[k].icon })),
                ]}
              />
              <Await
                query={query}
                skeleton={<SkeletonRows rows={8} />}
                isEmpty={() => !items.length}
                empty={
                  <div className="card">
                    <Empty icon={MagnifyingGlass} title={plain ? t('Nobody has come yet', 'अभी कोई नहीं आया') : t('Nobody matches', 'कोई नहीं मिला')} action={plain ? undefined : <Button tone="slab" onClick={clear}>{t('Show everyone', 'सभी दिखाएं')}</Button>}>
                      {plain ? t('Every visitor the gate lets in is written here.', 'गेट से आने वाले सभी यहां लिखे जाएंगे।') : on ? t(`On ${day(on)}, with what you chose.`, `${day(on)} को, आपकी पसंद के हिसाब से।`) : t('Try part of the name, or the last four digits of the vehicle.', 'नाम का हिस्सा या गाड़ी के आखिरी चार अंक लिखें।')}
                    </Empty>
                  </div>
                }
              >
                {() => (
                  <div className="space-y-4">
                    {wide ? <VisitTable list={items} picked={visit} onOpen={setVisit} /> : <VisitRows list={items} onOpen={setVisit} />}
                    {more && <Button tone="slab" full busy={loadingMore} onClick={loadMore}>{t('Show earlier', 'और पुराने')}</Button>}
                  </div>
                )}
              </Await>
            </Section>
          </div>
        </div>
        <GateFigures className="max-[1319px]:order-2" />
      </div>
      <VisitPanel id={visit} loaded={items} onClose={() => setVisit(null)} onLookUp={lookUp} />
    </Page>
  )
}

/** In and out, or where things stand when nobody has gone in. */
function InOut({ visit: v }: { visit: Visit }) {
  const { t, time, length } = useWords()
  const now = useNow(60_000)
  if (!v.enteredAt) {
    const s = visitWord(v)
    return <Status bare tone={s.tone} live={s.live}>{t(s.en, s.hi)}</Status>
  }
  const child = v.kind === 'child_exit'
  const since = length(now - v.enteredAt.getTime())
  if (v.status === 'inside') return <Status bare tone="go">{child ? t(`Out for ${since}`, `${since} से बाहर`) : t(`Inside for ${since}`, `${since} से अंदर`)}</Status>
  return <span className="t-label text-ink-2 t-num @min-[46rem]:whitespace-nowrap [&>span]:whitespace-nowrap"><span>{time(v.enteredAt)} {t('to', 'से')}</span> <span>{v.leftAt && v.leftVia !== 'system' ? time(v.leftAt) : child ? t('not seen coming back', 'लौटते नहीं दिखे') : t('not seen leaving', 'जाते नहीं दिखे')}</span></span>
}

type Words = ReturnType<typeof useWords>
const columnsIn = ({ t, pick, day, time }: Words): Column<Visit>[] => [
  { key: 'when', head: t('When', 'कब'), width: '6rem', cell: (v) => <span className="t-num"><span className="whitespace-nowrap font-[640]">{time(v.createdAt)}</span><span className="block t-small text-ink-3 @min-[46rem]:whitespace-nowrap">{day(v.createdAt)}</span></span> },
  { key: 'flat', head: t('Flat', 'फ्लैट'), width: '5rem', cell: (v) => <Plate label={v.unit} size="s" /> },
  { key: 'who', head: t('Who', 'कौन'), width: '32%', cell: (v) => <><span className="block min-w-32 font-[640] [overflow-wrap:anywhere]">{visitorName(v)}</span><span className="block t-small text-ink-3">{pick(kindFace[v.kind])}{v.people > 1 && t(`, ${v.people} people`, `, ${v.people} लोग`)}{v.vehicleNo && `, ${fmtVehicle(v.vehicleNo)}`}</span></> },
  { key: 'answer', head: t('Who answered, and how', 'किसने जवाब दिया, कैसे'), cell: (v) => <Answer visit={v} /> },
  { key: 'inout', head: t('In and out', 'आना और जाना'), align: 'right', width: '9rem', cell: (v) => <InOut visit={v} /> },
]
function VisitTable({ list, picked, onOpen }: { list: Visit[]; picked: string | null; onOpen: (id: string) => void }) {
  const words = useWords()
  return <Table rows={list} columns={columnsIn(words)} rowKey={(v) => v.id} onRow={(v) => onOpen(v.id)} selected={picked} limit={list.length} />
}

/** The head of the column asks two things, so the cell answers two: a name, and under it the way. */
function Answer({ visit: v }: { visit: Visit }) {
  const { t, length } = useWords()
  const { tookMs } = answerOf(v, t)
  const no = v.status === 'denied'
  const after = tookMs === null ? '' : t(`, after ${length(tookMs)}`, `, ${length(tookMs)} में`)
  const s = visitWord(v)
  const [who, how] = {
    app: [v.decidedBy ?? t('The flat', 'फ्लैट'), `${no ? t('Said no in the app', 'ऐप में मना किया') : t('In the app', 'ऐप में')}${after}`],
    call: [t('The flat', 'फ्लैट'), `${no ? t('Said no on the phone', 'फ़ोन पर मना किया') : t('On the phone', 'फ़ोन पर')}${after}`],
    pass: v.decidedBy ? [v.decidedBy, t('With a pass', 'पास से')] : [t('Standing rule', 'स्थायी नियम'), t('Set by the flat', 'फ्लैट ने तय किया')],
    override: [t(`${v.decidedBy}, guard`, `${v.decidedBy}, गार्ड`), reasonOf(v, t)],
    none: [t(s.en, s.hi), v.rings > 1 ? t(`Rung ${v.rings} times`, `${v.rings} बार घंटी`) : ''],
  }[v.decidedVia ?? 'none']!
  return (
    <>
      <span className={cx('block min-w-28 [overflow-wrap:anywhere]', v.decidedVia && 'font-[560]', v.decidedVia === 'override' && 'text-bay-text', no && 'text-stop-text')}>{who}</span>
      <span className="block t-small text-ink-3 [overflow-wrap:anywhere]">{v.flaggedAt ? <span className="text-stop-text">{t('The flat says this was not theirs', 'फ्लैट ने कहा उनके नहीं थे')}</span> : how}</span>
    </>
  )
}

function VisitRows({ list, onOpen }: { list: Visit[]; onOpen: (id: string) => void }) {
  const { t, day, time } = useWords()
  const days = [...new Set(list.map((v) => istDay(v.createdAt)))]
  return (
    <div className="space-y-5">
      {days.map((d) => (
        <section key={d} className="[content-visibility:auto] [contain-intrinsic-size:auto_40rem]">
          <h3 className="mb-2 px-1 font-[680] text-ink-2">{day(d)}</h3>
          <Rows>
            {list.filter((v) => istDay(v.createdAt) === d).map((v) => (
              <Row
                key={v.id}
                lead={<Tile icon={kindFace[v.kind].icon} tone={v.flaggedAt || v.status === 'denied' ? 'stop' : v.decidedVia === 'override' ? 'bay' : v.status === 'inside' ? 'go' : 'off'} />}
                title={visitorName(v)}
                sub={<><span className="t-num">{time(v.createdAt)}</span>, {answerOf(v, t).text}</>}
                end={<Plate label={v.unit} size="s" />}
                onClick={() => onOpen(v.id)}
              />
            ))}
          </Rows>
        </section>
      ))}
    </div>
  )
}
