import { Archive, ArrowCounterClockwise, ArrowUUpLeft, HandArrowUp, type Icon, ListNumbers, Minus, PencilSimple, Plus, ShoppingCart, SmileySad, Toolbox } from '@phosphor-icons/react'
import { useQueries } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { rupees } from '@shared/money'
import { istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow } from '@/lib/hooks'
import { goto } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Empty, SkeletonRows } from '@/ui/Feedback'
import { Menu } from '@/ui/Menu'
import { Plate } from '@/ui/Plate'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Section } from '@/ui/Surface'
import { ItemForm } from './ItemForm'
import { Level } from './Level'
import type { Way } from './MoveSheet'
import { canTakeBack, type Item, lastsFor, levelOf, MISTAKE, type Move, OUT_REASONS, shelfOf, undoOf, WHY_COUNTED } from './store'
import { first, useUpkeepWords } from './words'

/** One item: how much there is, how long that lasts, and where every piece of it went. */
export function ItemPanel({ item, missing, onClose, onMove }: { item: Item | null; missing: boolean; onClose: () => void; onMove: (item: Item, way: Way) => void }) {
  const { t, item: named } = useUpkeepWords()
  const [kept, setKept] = useState(item)
  if (item && item !== kept) setKept(item)
  return (
    <Sheet open={Boolean(item) || missing} onClose={onClose} kind="side" width={520} title={missing ? t('Not on the shelves', 'स्टोर में नहीं है') : kept && named(kept.name)} sub={!missing && kept ? t(shelfOf(kept.category).en, shelfOf(kept.category).hi) : undefined}>
      {missing ? <Empty icon={Archive} title={t('We could not find that item', 'यह सामान नहीं मिला')}>{t('It may have been taken off the list.', 'शायद सूची से हटा दिया गया है।')}</Empty> : kept && <Body key={kept.id} item={kept} onClose={onClose} onMove={(way) => onMove(kept, way)} />}
    </Sheet>
  )
}

function Body({ item: x, onClose, onMove }: { item: Item; onClose: () => void; onMove: (way: Way) => void }) {
  const api = useApi()
  const { t, item, counted } = useUpkeepWords()
  const now = useNow(300_000)
  const [pages, setPages] = useState(1)
  const got = useQueries({ queries: Array.from({ length: pages }, (_, page) => api.stock.history.queryOptions({ itemId: x.id, page })) })
  const moves = got.flatMap((q) => q.data?.items ?? [])
  const more = got.at(-1)?.data?.more ?? false
  const [edit, setEdit] = useState(false)
  const [off, setOff] = useState(false)
  const remove = useAct(api.stock.archive.mutationOptions(), { touch: ['stock'], done: t('Taken off the list', 'सूची से हटा दिया'), onDone: () => { setOff(false); onClose() } })
  const back = useAct(api.stock.move.mutationOptions(), { touch: ['stock'], done: t('Taken back', 'वापस कर दिया') })
  const me = useMe()
  const state = levelOf(x)
  const lasts = lastsFor(x.qty, moves, now)
  // Each line shows what was left after it, counted back from what is there now.
  const left: number[] = []
  moves.reduce((qty, m) => { left.push(qty); return qty - m.delta }, x.qty)
  return (
    <div className="space-y-6 pb-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={cx('leading-none', state !== 'fine' && (state === 'empty' ? 'text-stop-text' : 'text-bay-text'))}><span className="text-[3rem] t-figure">{x.qty}</span><span className="ml-2 text-xl font-[640]">{counted(x.unit)}</span></p>
          <p className="mt-2 text-ink-2">{state === 'empty' ? t('Nothing left', 'खत्म हो गया') : state === 'low' ? t(`Running out. More is bought at ${x.reorderAt}.`, `कम है। ${x.reorderAt} पर और मंगाते हैं।`) : x.reorderAt ? t(`More is bought at ${x.reorderAt}`, `${x.reorderAt} पर और मंगाते हैं`) : t('No level is set for buying more', 'और मंगाने का लेवल तय नहीं')}</p>
        </div>
        <Menu
          items={[
            { label: t('Change this item', 'बदलें'), icon: PencilSimple, onClick: () => setEdit(true) },
            { label: t('Count again', 'फिर से गिनें'), icon: ListNumbers, onClick: () => onMove('count') },
            { label: t('Take off the list', 'सूची से हटाएं'), icon: Archive, tone: 'stop', onClick: () => setOff(true) },
          ]}
        />
      </div>
      <Level item={x} tall />
      <div className="grid grid-cols-2 gap-3">
        <Button size="l" tone="slab" icon={Minus} disabled={x.qty < 1} onClick={() => onMove('out')}>{t('Give out', 'दें')}</Button>
        <Button size="l" icon={Plus} onClick={() => onMove('in')}>{t('Take in', 'रखें')}</Button>
      </div>
      <dl className="grid grid-cols-2 gap-px overflow-clip rounded-card bg-line shadow-[inset_0_0_0_1px_var(--line)]">
        <Fact label={t('Price of one', 'एक का दाम')}>{x.pricePaise ? rupees(x.pricePaise) : t('Not set', 'नहीं लिखा')}</Fact>
        <Fact label={t('Worth on the shelf', 'कुल कीमत')}>{x.pricePaise ? rupees(x.pricePaise * x.qty) : '-'}</Fact>
        {lasts !== null && x.qty > 0 && <Fact wide label={t('At the pace of the last weeks it lasts', 'पिछले हफ़्तों की रफ़्तार से चलेगा')}>{lasts > 365 ? t('more than a year', 'एक साल से ज़्यादा') : lasts > 60 ? t(`about ${Math.round(lasts / 30)} months`, `करीब ${Math.round(lasts / 30)} महीने`) : lasts > 13 ? t(`about ${Math.round(lasts / 7)} weeks`, `करीब ${Math.round(lasts / 7)} हफ़्ते`) : t(`about ${Math.max(1, lasts)} ${lasts > 1 ? 'days' : 'day'}`, `करीब ${Math.max(1, lasts)} दिन`)}</Fact>}
      </dl>
      <Section title={t('What came and went', 'क्या आया, क्या गया')}>
        {got[0]?.isPending ? <SkeletonRows rows={5} /> : !moves.length ? <p className="card px-4 py-6 text-center text-ink-2">{t('Nothing has moved yet.', 'अभी तक कुछ नहीं हुआ।')}</p> : (
          <>
            <ul className="card ruled">{moves.map((m, i) => <MoveRow key={m.id} move={m} left={left[i]!} busy={back.busy} onBack={i === 0 && canTakeBack(m, me.user.name, now) ? () => void back.run({ itemId: x.id, ...undoOf(m.delta) }) : undefined} />)}</ul>
            {more && <Button tone="ghost" full busy={got.at(-1)?.isPending} onClick={() => setPages(pages + 1)}>{t('Earlier', 'इससे पहले')}</Button>}
          </>
        )}
      </Section>
      <ItemForm open={edit} item={x} onClose={() => setEdit(false)} />
      <Confirm open={off} onClose={() => setOff(false)} title={t(`Take ${x.name} off the list?`, `${item(x.name)} को सूची से हटाएं?`)} body={x.qty > 0 ? t(`There are still ${x.qty} ${x.unit} on the shelf. Give them out or count the shelf to zero first.`, `अभी ${x.qty} ${counted(x.unit)} बाकी हैं। पहले इन्हें दें या गिनती शून्य करें।`) : t('It leaves the store list. What came and went stays on record, and you can bring it back.', 'यह सूची से हट जाएगा। पुराना हिसाब रहेगा और इसे वापस ला सकते हैं।')} yes={x.qty > 0 ? t('Count the shelf', 'गिनती करें') : t('Take it off', 'हटाएं')} tone={x.qty > 0 ? 'enamel' : 'stop'} busy={remove.busy} onYes={() => { if (x.qty > 0) { setOff(false); onMove('count') } else void remove.run({ itemId: x.id }) }} />
    </div>
  )
}

const Fact = ({ label, children, wide }: { label: string; children: string; wide?: boolean }) => (
  <div className={cx('bg-card px-4 py-3', wide && 'col-span-2')}>
    <dt className="text-ink-2 t-small">{label}</dt>
    <dd className="m-0 mt-0.5 text-lg font-[700]">{children}</dd>
  </div>
)

const icons: Record<Move['reason'], Icon> = { bought: ShoppingCart, returned: ArrowUUpLeft, given: HandArrowUp, corrected: ListNumbers, used: Toolbox }
const phrases = new Map([...OUT_REASONS, ...WHY_COUNTED, [MISTAKE, 'गलती से लिखा था'], ['Opening count', 'शुरुआती गिनती'], ['Monthly purchase', 'महीने की खरीद'], ['Added to a job by mistake', 'काम में गलती से लिखा था']].map(([en, hi]) => [en, hi]))

function MoveRow({ move: m, left, busy, onBack }: { move: Move; left: number; busy: boolean; onBack?: () => void }) {
  const { t, date, hi } = useUpkeepWords()
  const base = useBase()
  const said = hi ? (phrases.get(m.note) ?? m.note) : m.note
  const slip = m.note === MISTAKE
  const I = slip ? ArrowCounterClockwise : m.reason === 'given' && m.note.startsWith('Broken') ? SmileySad : icons[m.reason]
  const what = slip ? t('Taken back', 'वापस लिया') : { bought: t('Bought', 'खरीदा'), returned: t('Brought back', 'वापस आया'), given: t('Given out', 'स्टोर से दिया'), corrected: said || t('Counted again', 'फिर से गिना'), used: t('Used on a job', 'काम में लगा') }[m.reason]
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <I size={21} weight="duotone" className="mt-0.5 shrink-0 text-ink-3" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-[620] leading-snug">{what}</p>
        {m.ticketId && (
          <Link to={`${base}/complaints/${m.ticketId}`} viewTransition onClick={() => goto('push')} className="mt-0.5 flex flex-wrap items-center gap-2 text-ink-2 t-label underline decoration-slab-2 underline-offset-4 hover:decoration-enamel-text">
            {m.flat && <Plate label={m.flat} size="s" />}<span className="min-w-0">{m.ticketTitle}</span>
          </Link>
        )}
        {(slip || m.reason !== 'corrected') && said && <p className="text-ink-2 t-label">{said}</p>}
        <p className="mt-0.5 text-ink-3 t-small">{date(istDay(m.createdAt))}{m.by && `, ${first(m.by)}`}</p>
        {onBack && <Button size="s" tone="slab" icon={ArrowCounterClockwise} busy={busy} className="mt-2" onClick={onBack}>{t('Take it back', 'वापस लें')}</Button>}
      </div>
      <p className="shrink-0 text-right leading-tight">
        <span className={cx('block font-[720] t-num', m.delta > 0 ? 'text-go-text' : '')}>{m.delta > 0 ? `+${m.delta}` : `−${-m.delta}`}</span>
        <span className="block text-ink-3 t-small t-num">{t(`${left} left`, `${left} बाकी`)}</span>
      </p>
    </li>
  )
}
