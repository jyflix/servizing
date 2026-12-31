import { ArrowUUpLeft, Broom, CaretRight, Hammer, ListNumbers, Minus, Plus, ShoppingCart, SmileySad, Ticket, type Icon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useMe } from '@/app/me'
import { type In, useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { toast } from '@/lib/toast'
import { Button } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Choice, Input } from '@/ui/Form'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Level } from './Level'
import { type Item, OUT_REASONS, undoOf, WHY_COUNTED } from './store'
import { useUpkeepWords } from './words'

export type Way = 'out' | 'in' | 'count'
export interface MoveAsk {
  item: Item
  way: Way
}

/** Something goes out or comes in. How many is one already, so the second tap, the reason, is also the last. */
export function MoveSheet({ ask, items, onClose }: { ask: MoveAsk | null; /** The shelves as they are now: somebody else may take from them while this is open. */ items: readonly Item[]; onClose: () => void }) {
  const { t, item } = useUpkeepWords()
  const [kept, setKept] = useState<{ ask: MoveAsk; n: number } | null>(null)
  if (ask && ask !== kept?.ask) setKept({ ask, n: (kept?.n ?? 0) + 1 })
  const x = kept && (items.find((i) => i.id === kept.ask.item.id) ?? kept.ask.item)
  const title = kept ? { out: t('Give out', 'स्टोर से दें'), in: t('Take in', 'स्टोर में रखें'), count: t('Count again', 'फिर से गिनें') }[kept.ask.way] : ''
  return (
    <Sheet open={Boolean(ask)} onClose={onClose} width={460} title={title} sub={x && <span className="text-[1.0625rem] font-[620] text-ink">{item(x.name)}</span>}>
      {kept && x && (kept.ask.way === 'count' ? <Count key={kept.n} item={x} onDone={onClose} /> : <Pass key={kept.n} item={x} way={kept.ask.way} onDone={onClose} />)}
    </Sheet>
  )
}

/** What was taken back on this phone. The notice offers it and so does the line in the history, and twice would be a wrong count. */
const takenBack = new Set<string>()
/** The way back for a slip of the thumb. */
export function useTakeBack(itemId: string) {
  const api = useApi()
  const { t } = useUpkeepWords()
  const back = useAct(api.stock.move.mutationOptions(), { touch: ['stock'], done: t('Taken back', 'वापस कर दिया') })
  const run = async (move: { id: string; delta: number }) => {
    if (takenBack.has(move.id)) return
    takenBack.add(move.id)
    if (!(await back.run({ itemId, ...undoOf(move.delta) }))) takenBack.delete(move.id)
  }
  return { run, busy: back.busy }
}

/** One change of the count. */
function useMove(item: Item, onDone: () => void) {
  const api = useApi()
  const { t, counted } = useUpkeepWords()
  const back = useTakeBack(item.id)
  return useAct(api.stock.move.mutationOptions(), {
    touch: ['stock'],
    feel: 'yes',
    onDone: (now) => {
      onDone()
      const id = now.moveId
      if (!id) return toast(t('The count was right already.', 'गिनती पहले से सही थी।'), { tone: 'good' })
      const n = `${Math.abs(now.delta)} ${counted(item.unit)}`
      toast(now.delta < 0 ? t(`${n} out, ${now.qty} left`, `${n} गए, ${now.qty} बाकी`) : t(`${n} in, ${now.qty} on the shelf`, `${n} आए, अब ${now.qty}`), {
        tone: 'good',
        action: { label: t('Undo', 'वापस लें'), run: () => void back.run({ id, delta: now.delta }) },
      })
    },
  })
}

function Pass({ item: x, way, onDone }: { item: Item; way: 'out' | 'in'; onDone: () => void }) {
  const { t, counted } = useUpkeepWords()
  const me = useMe()
  const [n, setN] = useState(1)
  const [going, setGoing] = useState<string | null>(null)
  const [forJob, setForJob] = useState(false)
  const move = useMove(x, onDone)
  const most = way === 'out' ? x.qty : 100_000
  const ok = n > 0 && n <= most
  const run = (key: string, input: Omit<In['stock']['move'], 'itemId'>) => {
    if (!ok || move.busy) return
    setGoing(key)
    void move.run({ itemId: x.id, ...input })
  }
  if (forJob) return <ForJob item={x} qty={n} onDone={onDone} />
  const after = way === 'out' ? x.qty - n : x.qty + n
  return (
    <div className="space-y-5 pb-2">
      <HowMany value={n} onChange={setN} max={most} unit={counted(x.unit)} />
      <div>
        <Level item={{ ...x, qty: ok ? after : x.qty, low: (ok ? after : x.qty) <= x.reorderAt }} tall />
        <p className={cx('mt-1.5 text-center t-label', !ok && n > most ? 'text-stop-text' : 'text-ink-2')} aria-live="polite">
          {n > most ? t(`There are only ${x.qty} ${x.unit}`, `सिर्फ़ ${x.qty} ${counted(x.unit)} हैं`) : t(`${after} ${x.unit} on the shelf after this`, `इसके बाद ${after} ${counted(x.unit)} रहेंगे`)}
        </p>
      </div>
      <div className="grid gap-2.5" role="group" aria-label={t('Why', 'क्यों')}>
        {way === 'in' ? (
          <>
            <Why icon={ShoppingCart} busy={move.busy && going === 'bought'} disabled={!ok || move.busy} onClick={() => run('bought', { reason: 'bought', qty: n })}>{t('Bought', 'खरीदा')}</Why>
            <Why icon={ArrowUUpLeft} busy={move.busy && going === 'returned'} disabled={!ok || move.busy} onClick={() => run('returned', { reason: 'returned', qty: n })}>{t('Brought back unused', 'बचा हुआ वापस आया')}</Why>
          </>
        ) : (
          <>
            {me.can('ticket.work') && <Why icon={Ticket} next disabled={!ok || move.busy} onClick={() => setForJob(true)}>{t('For a complaint', 'किसी शिकायत के लिए')}</Why>}
            {OUT_REASONS.map(([en, hi], i) => <Why key={en} icon={[Broom, Hammer, SmileySad][i]!} busy={move.busy && going === en} disabled={!ok || move.busy} onClick={() => run(en, { reason: 'given', qty: n, note: en })}>{t(en, hi)}</Why>)}
          </>
        )}
      </div>
    </div>
  )
}

function Why({ icon: I, children, busy, disabled, next, onClick }: { icon: Icon; children: string; busy?: boolean; disabled?: boolean; next?: boolean; onClick: () => void }) {
  return (
    <button type="button" disabled={disabled} aria-busy={busy || undefined} onClick={() => { haptic('tap'); onClick() }} className={cx('flex min-h-14 items-center gap-3.5 rounded-control bg-card px-4 text-left text-[1.0625rem] font-[640] shadow-[inset_0_0_0_1.5px_var(--slab-2)] transition-[transform,background-color] duration-100 enabled:hover:bg-slab/60 enabled:active:scale-[0.985] disabled:opacity-50', busy && '!bg-enamel-soft !opacity-100')}>
      <I size={24} weight="duotone" className="shrink-0 text-enamel-text" aria-hidden />
      <span className="flex-1">{children}</span>
      {next && <CaretRight size={16} weight="bold" className="text-ink-3" aria-hidden />}
    </button>
  )
}

/** One, or tap for more, or type it: a box of fifty is not fifty taps. */
function HowMany({ value, onChange, max, min = 1, unit }: { value: number; onChange: (n: number) => void; max: number; min?: number; unit: string }) {
  const { t } = useUpkeepWords()
  const set = (n: number) => { haptic('tap'); onChange(Math.max(min, Math.min(max, n))) }
  const btn = 'grid size-14 shrink-0 place-items-center rounded-2xl bg-slab transition-transform active:scale-90 disabled:opacity-35'
  return (
    <div className="flex items-center gap-3" role="group" aria-label={t('How many', 'कितने')}>
      <button type="button" aria-label={t('Fewer', 'कम')} className={btn} disabled={value <= min} onClick={() => set(value - 1)}><Minus size={24} weight="bold" /></button>
      <label className="flex min-w-0 flex-1 items-baseline justify-center gap-2 rounded-2xl bg-card px-3 py-2 shadow-[inset_0_0_0_1.5px_var(--slab-2)] focus-within:shadow-[inset_0_0_0_2.5px_var(--enamel-text)]">
        <input inputMode="numeric" aria-label={t('How many', 'कितने')} value={String(value)} onFocus={(e) => e.target.select()} onChange={(e) => onChange(Math.min(100_000, Number(e.target.value.replace(/\D/g, '')) || 0))} style={{ width: `${Math.max(1, String(value).length) + 0.35}ch` }} className="min-w-0 bg-transparent text-center text-[2rem] outline-none t-figure t-num" />
        <span className="shrink-0 font-[600] text-ink-2">{unit}</span>
      </label>
      <button type="button" aria-label={t('More', 'ज़्यादा')} className={btn} disabled={value >= max} onClick={() => set(value + 1)}><Plus size={24} weight="bold" /></button>
    </div>
  )
}

/** A part for a complaint goes through the complaint, so that it is on the flat's bill and in its story. */
function ForJob({ item: x, qty, onDone }: { item: Item; qty: number; onDone: () => void }) {
  const api = useApi()
  const { t, counted, place, raised } = useUpkeepWords()
  const q = useQuery(api.tickets.board.queryOptions())
  const [going, setGoing] = useState<string | null>(null)
  const add = useAct(api.tickets.addPart.mutationOptions(), { touch: ['tickets', 'stock'], feel: 'yes', done: (r) => t(`${qty} ${x.unit} put down to complaint #${r.number}`, `${qty} ${counted(x.unit)} शिकायत #${r.number} में लिखा`), onDone })
  return (
    <Await query={q}>
      {({ items }) => {
        const jobs = items.filter((j) => j.status === 'in_progress' || j.status === 'on_hold')
        if (!jobs.length) return <Empty compact icon={Ticket} title={t('No job is going on', 'अभी कोई काम नहीं चल रहा')}>{t('A part can be put down to a complaint once somebody has started on it.', 'काम शुरू होने के बाद ही पुर्ज़ा शिकायत में लिख सकते हैं।')}</Empty>
        return (
          <div className="pb-2">
            <p className="mb-2 px-1 t-label">{t('Which job is it for?', 'किस काम के लिए?')}</p>
            <ul className="card ruled max-h-[52dvh] overflow-y-auto">
              {jobs.map((j) => (
                <li key={j.id}>
                  <button type="button" disabled={add.busy} aria-busy={going === j.id && add.busy} onClick={() => { setGoing(j.id); void add.run({ ticketId: j.id, itemId: x.id, qty }) }} className={cx('flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slab/50 disabled:opacity-60', going === j.id && add.busy && '!bg-enamel-soft !opacity-100')}>
                    <span className="min-w-0 flex-1">
                      <span className="block font-[640] leading-snug">{raised(j.title)}</span>
                      <span className="block text-ink-2 t-small">#{j.number}{j.assignee && `, ${j.assignee.name}`}</span>
                    </span>
                    {j.unit ? <Plate label={j.unit} size="s" /> : <span className="shrink-0 text-ink-2 t-small">{place(j.place)}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      }}
    </Await>
  )
}

/** What is really there. The difference is worked out and kept, with the reason. */
function Count({ item: x, onDone }: { item: Item; onDone: () => void }) {
  const { t, lang, counted } = useUpkeepWords()
  const [n, setN] = useState(x.qty)
  const [why, setWhy] = useState('')
  const move = useMove(x, onDone)
  const known = WHY_COUNTED.some(([en]) => en === why)
  const gap = n - x.qty
  return (
    <form className="space-y-5 pb-2" onSubmit={(e) => { e.preventDefault(); if (gap && why.trim().length > 1 && !move.busy) void move.run({ itemId: x.id, reason: 'corrected', qty: n, note: why.trim() }) }}>
      <HowMany value={n} onChange={setN} min={0} max={100_000} unit={counted(x.unit)} />
      <p className={cx('-mt-2 text-center font-[600]', gap < 0 ? 'text-stop-text' : gap > 0 ? 'text-go-text' : 'text-ink-2')} aria-live="polite">{!gap ? t('The same as on record', 'रिकॉर्ड के बराबर') : gap < 0 ? t(`${-gap} fewer than on record`, `रिकॉर्ड से ${-gap} कम`) : t(`${gap} more than on record`, `रिकॉर्ड से ${gap} ज़्यादा`)}</p>
      <Choice label={t('Why it is different', 'फ़र्क क्यों है')} value={known ? why : null} onChange={setWhy} options={WHY_COUNTED.map(([en, hi]) => ({ value: en, label: t(en, hi) }))} />
      <Input value={known ? '' : why} onChange={(e) => setWhy(e.target.value)} maxLength={200} lang={lang} autoComplete="off" placeholder={t('Or write why', 'या कारण लिखें')} aria-label={t('Why it is different', 'फ़र्क क्यों है')} />
      <Button type="submit" size="l" full icon={ListNumbers} busy={move.busy} disabled={!gap || why.trim().length < 2}>{gap ? t(`Put it right: ${n} ${x.unit}`, `सही करें: ${n} ${counted(x.unit)}`) : t('Nothing to change', 'कुछ बदलना नहीं')}</Button>
    </form>
  )
}
