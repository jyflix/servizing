import { CalendarBlank, MagnifyingGlass, X } from '@phosphor-icons/react'
import { useState } from 'react'
import { fmtVehicle } from '@shared/format'
import { fmtDate, istDay } from '@shared/time'
import type { VisitKind } from '@shared/visits'
import { TopActions } from '@/app/Shell'
import { kindFace, visitorName, visitWords } from '@/features/gate/words'
import { useApiClient, usePages, type In, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow, useSettled, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { Chips, SearchInput } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Row, Rows, Section, Tile } from '@/ui/Surface'
import { Table, type Column } from '@/ui/Table'
import { GateFigures } from './GateFigures'
import { NoAnswer, reasonOf } from './NoAnswer'
import { answerOf, VisitPanel } from './VisitPanel'

export type Visit = Out['gate']['log']['items'][number]
type Only = NonNullable<In['gate']['log']['only']>
const VIEWS = ['inside', 'overrides', 'flagged'] as const
const KINDS: VisitKind[] = ['delivery', 'guest', 'cab', 'service', 'child_exit']

/** Everyone who came and went. First, apart from the rest, those the gate let in without a word from the flat. */
export function GateLog() {
  const client = useApiClient()
  const { t, pick, day } = useWords()
  const wide = useWide()
  const [visit, setVisit] = useParam('visit')
  const [only, setOnly] = useParam('only')
  const [on, setOn] = useState<string | null>(null)
  const [text, setText] = useState('')
  const search = useSettled(text.trim(), 300)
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
  const lookUp = (words: string) => {
    setVisit(null)
    setText(words)
  }

  return (
    <Page wide title={t('Gate log', 'गेट रजिस्टर')} actions={<TopActions />}>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-6 min-[1100px]:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0 max-[1099px]:contents min-[1100px]:space-y-6">
          <NoAnswer picked={visit} onOpen={setVisit} onAll={() => setOnly('overrides')} />
          <div className="max-[1099px]:order-3">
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
                  { value: 'inside', label: t('Inside now', 'अभी अंदर') },
                  ...KINDS.map((k) => ({ value: k as string, label: pick(kindFace[k]), icon: kindFace[k].icon })),
                  // These two are reached from the part above, or from head office's list. Then they show what is being looked at.
                  ...(only === 'overrides' ? [{ value: 'overrides', label: t('Let in without an answer', 'बिना जवाब अंदर आए') }] : []),
                  ...(only === 'flagged' ? [{ value: 'flagged', label: t('Not theirs', 'उनके नहीं थे') }] : []),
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
        <GateFigures className="max-[1099px]:order-2" />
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
    const s = visitWords[v.status]
    return <Status bare tone={s.tone} live={s.live}>{t(s.en, s.hi)}</Status>
  }
  if (v.status === 'inside') return <Status bare tone="go">{t(`Inside for ${length(now - v.enteredAt.getTime())}`, `${length(now - v.enteredAt.getTime())} से अंदर`)}</Status>
  return <span className="whitespace-nowrap t-label text-ink-2 t-num">{time(v.enteredAt)} {t('to', 'से')} {v.leftAt && v.leftVia !== 'system' ? time(v.leftAt) : t('not seen leaving', 'जाते नहीं दिखे')}</span>
}

type Words = ReturnType<typeof useWords>
const columnsIn = ({ t, pick, day, time }: Words): Column<Visit>[] => [
  { key: 'when', head: t('When', 'कब'), width: '6.75rem', cell: (v) => <span className="whitespace-nowrap t-num"><span className="font-[640]">{time(v.createdAt)}</span><span className="block t-small text-ink-3">{day(v.createdAt)}</span></span> },
  { key: 'flat', head: t('Flat', 'फ्लैट'), width: '5rem', cell: (v) => <Plate label={v.unit} size="s" /> },
  { key: 'who', head: t('Who', 'कौन'), width: '32%', cell: (v) => <><span className="font-[640] [overflow-wrap:anywhere]">{visitorName(v)}</span><span className="block t-small text-ink-3">{pick(kindFace[v.kind])}{v.people > 1 && t(`, ${v.people} people`, `, ${v.people} लोग`)}{v.vehicleNo && `, ${fmtVehicle(v.vehicleNo)}`}</span></> },
  { key: 'answer', head: t('Who answered, and how', 'किसने जवाब दिया, कैसे'), cell: (v) => <Answer visit={v} /> },
  { key: 'inout', head: t('In and out', 'आना और जाना'), align: 'right', width: '10.5rem', cell: (v) => <InOut visit={v} /> },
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
  const s = visitWords[v.status]
  const [who, how] = {
    app: [v.decidedBy ?? t('The flat', 'फ्लैट'), `${no ? t('Said no in the app', 'ऐप में मना किया') : t('In the app', 'ऐप में')}${after}`],
    call: [t('The flat', 'फ्लैट'), `${no ? t('Said no on the phone', 'फ़ोन पर मना किया') : t('On the phone', 'फ़ोन पर')}${after}`],
    pass: v.decidedBy ? [v.decidedBy, t('With a pass', 'पास से')] : [t('Standing rule', 'स्थायी नियम'), t('Set by the flat', 'फ्लैट ने तय किया')],
    override: [t(`${v.decidedBy}, guard`, `${v.decidedBy}, गार्ड`), reasonOf(v, t)],
    none: [t(s.en, s.hi), v.rings > 1 ? t(`Rung ${v.rings} times`, `${v.rings} बार घंटी`) : ''],
  }[v.decidedVia ?? 'none']!
  return (
    <>
      <span className={cx('[overflow-wrap:anywhere]', v.decidedVia && 'font-[560]', v.decidedVia === 'override' && 'text-bay-text', no && 'text-stop-text')}>{who}</span>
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

/** One day of the log, picked from the calendar the device already has. */
function DayPick({ value, onChange }: { value: string | null; onChange: (day: string | null) => void }) {
  const { t, day } = useWords()
  return (
    <span className="relative inline-flex h-[3.125rem] shrink-0 items-center gap-2 rounded-control bg-card px-4 font-[620] shadow-[inset_0_0_0_1.5px_var(--slab-2)] focus-within:shadow-[inset_0_0_0_2.5px_var(--enamel-text)]">
      <CalendarBlank size={20} weight="bold" className="text-ink-2" aria-hidden />
      <span className="max-[480px]:sr-only">{value ? day(value) : t('Any day', 'कोई भी दिन')}</span>
      {value && <span className="min-[481px]:hidden">{fmtDate(value)}</span>}
      <input type="date" aria-label={t('Day', 'दिन')} value={value ?? ''} max={istDay()} onClick={(e) => e.currentTarget.showPicker?.()} onChange={(e) => onChange(e.target.value || null)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
      {value && (
        <button type="button" aria-label={t('Any day', 'कोई भी दिन')} onClick={() => onChange(null)} className="relative -mr-2 grid size-8 place-items-center rounded-full hover:bg-slab">
          <X size={15} weight="bold" aria-hidden />
        </button>
      )}
    </span>
  )
}
