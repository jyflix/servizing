import { ArrowCounterClockwise, CheckCircle, ClipboardText, DownloadSimple, FileCsv, PaperPlaneTilt } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { count, plural } from '@shared/money'
import { useBase } from '@/app/base'
import { useCodes, useSociety } from '@/app/me'
import { sayError, useApi, useApiClient, type Out } from '@/lib/api'
import { download } from '@/lib/download'
import { haptic } from '@/lib/haptics'
import { useWide } from '@/lib/hooks'
import { toast } from '@/lib/toast'
import { Button, ButtonLink } from '@/ui/Button'
import { Await, Skeleton } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import type { FlatLine } from './Flats'
import { ColumnPicker, SheetGrid, type RowState } from './SheetGrid'
import { findPlaces, judge, pick, splitText, toCsv, type Cells, type Editable, type Line, type Places } from './readSheet'
import type { Relation } from './words'

type Result = Out['people']['importResidents']
const BATCH = 400

/** A sheet with rows still to add. */
interface Table {
  raw: Line[]
  places: Places
  headed: boolean
  everyoneIs: Relation | null
  rows: Cells[]
  added: Result['added']
  listed: Result['rejected']
  refused: Map<Cells, string>
}
/** One for each society, kept while the app is open: somebody who goes to look at a flat finds their corrections when they come back. */
const unfinished = new Map<string, Table>()

/** A sheet of residents, pasted or picked. Every row is judged while it can still be put right, and nothing is half done. */
export function ImportResidents() {
  const api = useApi()
  const base = useBase()
  const flats = useQuery(api.people.flats.queryOptions())
  return (
    <Page title="Import a sheet" sub="Residents from Excel, Google Sheets or a CSV file" back={`${base}/people`} wide>
      <Await query={flats} skeleton={<Skeleton className="h-96 rounded-card" />}>{(list) => <Import flats={list} />}</Await>
    </Page>
  )
}

function Import({ flats }: { flats: FlatLine[] }) {
  const client = useApiClient()
  const queryClient = useQueryClient()
  const society = useSociety()
  const [before] = useState(() => unfinished.get(society.id))
  const [raw, setRaw] = useState<Line[] | null>(before?.raw ?? null)
  const [places, setPlaces] = useState<Places>(before?.places ?? { tower: null, flat: null, name: null, phone: null, relation: null })
  const [headed, setHeaded] = useState(before?.headed ?? false)
  const [everyoneIs, setEveryoneIs] = useState<Relation | null>(before?.everyoneIs ?? null)
  const [rows, setRows] = useState<Cells[]>(before?.rows ?? [])
  const [mapping, setMapping] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  /** Everyone added so far, over one or several goes. */
  const [added, setAdded] = useState<Result['added']>(before?.added ?? [])
  const [listed, setListed] = useState<Result['rejected']>(before?.listed ?? [])
  /** What the server said about the rows still here. */
  const [refused, setRefused] = useState<Map<Cells, string>>(before?.refused ?? new Map())
  useEffect(() => {
    if (raw && rows.length) unfinished.set(society.id, { raw, places, headed, everyoneIs, rows, added, listed, refused })
    else unfinished.delete(society.id)
  }, [society.id, raw, places, headed, everyoneIs, rows, added, listed, refused])
  const judged = useMemo(() => judge(rows, flats), [rows, flats])
  const ready = judged.filter((j, i) => !j.problem && !refused.has(rows[i]!)).length
  const wrong = rows.length - ready
  const sent = added.length + listed.length > 0

  const read = (text: string) => {
    const table = splitText(text)
    if (!table.length || (table.length === 1 && table[0]!.cells.length < 2)) {
      toast('We could not see any rows in that. Copy the cells with the flat, name and mobile.', { tone: 'bad' })
      return
    }
    const found = findPlaces(table, flats.map((f) => f.label), [...new Set(flats.map((f) => f.tower))])
    setRaw(table)
    setPlaces(found.places)
    setHeaded(found.headed)
    setRows(pick(table, found.places, found.headed, null))
    setMapping(found.places.flat === null || found.places.name === null || found.places.relation === null)
    setEveryoneIs(null)
    setAdded([])
    setListed([])
    setRefused(new Map())
    haptic('light')
  }
  // Paste anywhere on the page. A cell being edited keeps its own paste.
  const latest = useRef(read)
  latest.current = read
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return
      const text = e.clipboardData?.getData('text/plain')
      if (text?.trim()) latest.current(text)
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  }, [])

  const remap = (next: Places, head = headed, all = everyoneIs) => {
    setPlaces(next)
    setHeaded(head)
    setEveryoneIs(all)
    setRows(pick(raw!, next, head, all))
    setRefused(new Map())
  }
  const change = (i: number, key: Editable, value: string) => {
    setRows((list) => list.map((r, n) => (n === i ? { ...r, [key]: value } : r)))
  }
  const send = async () => {
    const going = rows.map((r, i) => ({ r, j: judged[i]! })).filter((x) => !x.j.problem && !refused.has(x.r))
    const left = rows.filter((r) => !going.some((x) => x.r === r))
    const sentBack = new Map<Cells, string>()
    let done = 0
    setProgress(0)
    try {
      for (let at = 0; at < going.length; at += BATCH) {
        const batch = going.slice(at, at + BATCH)
        const out = await client.people.importResidents.mutate({ rows: batch.map(({ j: { send: s } }) => ({ flat: s.flat, name: s.name, phone: s.phone, relation: s.relation })) })
        setAdded((a) => [...a, ...out.added])
        setListed((l) => [...l, ...out.rejected.filter((x) => x.already)])
        for (const x of out.rejected.filter((x) => !x.already)) sentBack.set(batch[x.row - 1]!.r, x.reason.replace(/\.$/, ''))
        done = at + batch.length
        setProgress(done)
      }
      haptic('yes')
    } catch (e) {
      toast(sayError(e), { tone: 'bad' })
    } finally {
      // Rows the server never saw stay, ready to go again.
      setRows([...left, ...going.filter((x, i) => i >= done || sentBack.has(x.r)).map((x) => x.r)])
      setRefused(new Map([...refused, ...sentBack]))
      setProgress(null)
      for (const area of ['people', 'society', 'gate']) void queryClient.invalidateQueries({ queryKey: [[area]] })
    }
  }
  const restart = () => {
    setRaw(null)
    setRows([])
    setAdded([])
    setListed([])
    setRefused(new Map())
  }
  const wrongRows = () => rows.flatMap((r, i) => { const why = refused.get(r) ?? judged[i]!.problem; return why ? [[r.flat, r.name, r.phone, r.relation, why]] : [] })
  const save = () => download('rows-to-fix.csv', toCsv([['Flat', 'Name', 'Mobile', 'Owner, tenant or family', 'What is wrong'], ...wrongRows()]))

  if (!raw) return <PasteHere flats={flats} onText={read} />
  const states: RowState[] = rows.map((r, i) => ({ problem: refused.get(r) ?? judged[i]!.problem, where: refused.has(r) ? null : judged[i]!.where, readAs: judged[i]!.readAs }))
  return (
    <div className="space-y-5">
      {sent && <Summary added={added} listed={listed} left={wrong} waiting={ready} busy={progress !== null} flats={flats} onAgain={restart} />}
      {rows.length > 0 && (
        <>
          <ColumnPicker raw={raw} places={places} headed={headed} everyoneIs={everyoneIs} open={mapping} onOpen={() => setMapping(!mapping)} onChange={remap} locked={sent} />
          <SheetGrid
            rows={rows}
            states={states}
            onChange={(i, key, value) => {
              const before = rows[i]!
              if (refused.has(before)) setRefused((m) => { const next = new Map(m); next.delete(before); return next })
              change(i, key, value)
            }}
            onDrop={(i) => setRows((list) => list.filter((_, n) => n !== i))}
          />
          <div data-action-bar="wide" className="sticky bottom-[var(--tabbar)] z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-line bg-paper/95 px-4 py-3 md:-mx-6 md:px-6 min-[900px]:bottom-0">
            <p className="min-w-0 flex-1 basis-56 font-[600]" aria-live="polite">
              {ready ? `${plural(ready, 'row is', 'rows are')} ready` : 'No row is ready yet'}
              {wrong > 0 && <span className="text-bay-text">{`, ${count(wrong)} ${wrong === 1 ? 'needs' : 'need'} a look`}</span>}
            </p>
            {wrong > 0 && <Button tone="slab" icon={DownloadSimple} onClick={save}>Save those as a file</Button>}
            {!sent && <Button tone="slab" icon={ArrowCounterClockwise} onClick={restart}>Another sheet</Button>}
            <Button size="l" icon={PaperPlaneTilt} busy={progress !== null} disabled={!ready} onClick={() => void send()}>
              {progress !== null ? (ready > BATCH ? `Adding, ${count(progress)} done` : 'Adding') : ready ? `Add ${plural(ready, 'person', 'people')}` : 'Nothing to add yet'}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

/** What went in, to the last person, and what did not. */
function Summary({ added, listed, left, waiting, busy, flats, onAgain }: { added: Result['added']; listed: Result['rejected']; left: number; waiting: number; busy: boolean; flats: FlatLine[]; onAgain: () => void }) {
  const base = useBase()
  const codes = useCodes()
  const [all, setAll] = useState(false)
  const fresh = added.filter((a) => !a.already)
  const numbered = added.length - fresh.length
  const homes = [...new Set(added.map((a) => a.unitId))]
  const order = new Map(flats.map((f, i) => [f.id, i]))
  const by = homes.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)).map((id) => ({ id, unit: added.find((a) => a.unitId === id)!.unit, names: added.filter((a) => a.unitId === id).map((a) => a.name) }))
  return (
    <section className="card p-5" aria-live="polite">
      <div className="flex flex-wrap items-start gap-4">
        <CheckCircle size={40} weight="duotone" className="shrink-0 text-go-text" aria-hidden />
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="t-title">{added.length ? `${plural(fresh.length, 'person', 'people')} added to ${plural(homes.length, 'flat')}` : 'Nobody new in this sheet'}</h2>
          <ul className="mt-2 space-y-0.5 t-label text-ink-2">
            {numbered > 0 && <li>{plural(numbered, 'person was', 'people were')} listed before and now {numbered === 1 ? 'has' : 'have'} a mobile number.</li>}
            {listed.length > 0 && <li>{plural(listed.length, 'person was', 'people were')} listed already. Nothing to do.</li>}
            {waiting > 0 && !busy && <li className="font-[640] text-bay-text">{plural(waiting, 'row has', 'rows have')} not been sent yet. {waiting === 1 ? 'It is' : 'They are'} below, ready to add.</li>}
            {left > 0 && <li className="font-[640] text-bay-text">{plural(left, 'row', 'rows')} could not be added. {left === 1 ? 'It is' : 'They are'} below with the reason: put {left === 1 ? 'it' : 'them'} right here and add again, or save {left === 1 ? 'it' : 'them'} as a file.</li>}
            {!left && !waiting && !busy && <li>Nothing was left out.</li>}
            {fresh.length > 0 && <li>{codes ? 'Everyone with a number can sign in with it now. Send joining links from a flat’s page to those who need one.' : 'Codes cannot be texted here, so a number alone lets nobody in. Open a flat to send each person a joining link of their own.'}</li>}
          </ul>
        </div>
        <span className="flex flex-wrap gap-2.5"><Button tone="slab" icon={ArrowCounterClockwise} onClick={onAgain}>Another sheet</Button><ButtonLink to={`${base}/people`} tone={left || waiting ? 'slab' : 'enamel'}>See the flats</ButtonLink></span>
      </div>
      {by.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="min-h-10 font-[640] text-enamel-text">{all ? 'Hide who was added' : 'See who was added'}</button>
          {all && <ul className="mt-2 grid gap-x-6 gap-y-1 t-label min-[700px]:grid-cols-2 min-[1200px]:grid-cols-3">{by.map((f) => <li key={f.id} className="flex items-center gap-3 py-0.5"><span className="w-14 shrink-0"><Plate label={f.unit} size="s" /></span><span className="text-ink-2">{f.names.join(', ')}</span></li>)}</ul>}
        </div>
      )}
    </section>
  )
}

function PasteHere({ flats, onText }: { flats: FlatLine[]; onText: (text: string) => void }) {
  const society = useSociety()
  const codes = useCodes()
  const wide = useWide()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const some = [flats[0], flats[1], flats[Math.floor(flats.length / 2)], flats.at(-1)].map((f) => f?.label ?? 'A-101')
  const example = [[some[0], 'Ritu Malhotra', '98110 54321', 'Owner'], [some[0], 'Karan Malhotra', '98110 54322', 'Family'], [some[1], 'Joseph Mathew', '94470 12345', 'Tenant'], [some[2], 'Shabnam Khan', '', 'Owner'], [some[3], 'Harpreet Singh', '98140 76543', 'Owner']]
  const open = async (file: File | undefined) => {
    if (!file) return
    const start = new Uint8Array(await file.slice(0, 4).arrayBuffer())
    // An Excel workbook is a zip file, and an old one starts with D0 CF.
    if ((start[0] === 0x50 && start[1] === 0x4b) || (start[0] === 0xd0 && start[1] === 0xcf)) {
      toast('That is an Excel workbook. Open it, copy the cells and paste them here, or save it as CSV first.', { tone: 'bad', ms: 9000 })
      return
    }
    onText(await file.text())
  }
  const blank = () => download(`residents-${society.code.toLowerCase()}.csv`, toCsv([['Flat', 'Name', 'Mobile', 'Owner, tenant or family'], ...flats.filter((f) => f.occupancy === 'vacant').map((f) => [f.label, '', '', ''])]))
  return (
    <div className="@container">
      {/* The example says what goes into which column, so beside something else it needs room for all four. */}
      <div className="grid grid-cols-1 items-start gap-6 @min-[57rem]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true) }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void open(e.dataTransfer.files[0]) }}
          className={over ? 'relative overflow-hidden rounded-card bg-enamel-soft shadow-[inset_0_0_0_2.5px_var(--enamel-text)]' : 'card relative overflow-hidden'}
        >
          <div className="overflow-hidden" aria-hidden>
            <table className="w-full min-w-[34rem] border-collapse text-left t-label">
              <thead><tr className="bg-slab/60 text-ink-3">{['', 'A', 'B', 'C', 'D'].map((c) => <th key={c} className="border-b border-r border-line px-3 py-1.5 text-center font-[560] last:border-r-0">{c}</th>)}</tr></thead>
              <tbody className="text-ink-3">
                {[['Flat', 'Name', 'Mobile', 'Owner, tenant or family'], ...example, ...Array.from({ length: 6 }, () => ['', '', '', ''])].map((r, i) => <tr key={i} className={i === 0 ? 'font-[680]' : 'opacity-70'}><td className="w-10 border-b border-r border-line bg-slab/60 px-2 py-2 text-center t-small">{i + 1}</td>{r.map((c, j) => <td key={j} className="h-9 border-b border-r border-line px-3 py-2 last:border-r-0">{c}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
          <label className="absolute inset-0 grid place-items-center bg-gradient-to-t from-card from-35% via-card/85 to-card/20">
            <span className="sr-only">Paste the cells here</span>
            <textarea className="absolute inset-0 size-full cursor-text resize-none bg-transparent p-4 text-transparent caret-enamel-text outline-none rounded-card focus-visible:shadow-[inset_0_0_0_2.5px_var(--enamel-text)]" autoFocus={wide} value="" onChange={(e) => e.target.value.trim() && onText(e.target.value)} onPaste={(e) => { e.preventDefault(); const text = e.clipboardData.getData('text/plain'); if (text.trim()) onText(text) }} spellCheck={false} />
            <span className="pointer-events-none relative mt-28 flex flex-col items-center gap-2 px-6 text-center">
              <ClipboardText size={44} weight="duotone" className="text-enamel-text" aria-hidden />
              <span className="t-title">Paste the cells here</span>
              <span className="max-w-[38ch] text-ink-2">Copy them in Excel or Google Sheets, then {wide ? `press ${/Mac/.test(navigator.userAgent) ? 'Cmd' : 'Ctrl'} V` : 'press and hold here and choose Paste'}. Headings and extra columns are fine.</span>
            </span>
          </label>
        </div>
        <div className="space-y-5">
          <div className="space-y-2.5">
            <Button tone="slab" size="l" full icon={FileCsv} onClick={() => input.current?.click()}>Pick a CSV file</Button>
            <Button tone="ghost" full icon={DownloadSimple} onClick={blank}>Get an empty sheet with the vacant flats</Button>
            <input ref={input} type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} />
          </div>
          <section>
            <h2 className="mb-2 t-heading">What happens</h2>
            <ol className="list-decimal space-y-2 pl-5 t-label text-ink-2 marker:font-[700] marker:text-ink-3">
              <li>You see every row first, and can put mistakes right on the spot.</li>
              <li>{codes ? 'People with a mobile number can sign in with it at once.' : 'People with a mobile number can use the app once you have sent them a joining link from their flat’s page.'} The others are listed as part of the household.</li>
              <li>A row is added whole or not at all, and you get the rest back with the reason. Importing the same sheet again adds nobody twice.</li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  )
}
