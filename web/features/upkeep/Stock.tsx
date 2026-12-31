import { Archive, ArrowCounterClockwise, LockSimple, MagnifyingGlass, Minus, Package, Plus, ShoppingCart } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { rupees, rupeesShort } from '@shared/money'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useSettled, useWide } from '@/lib/hooks'
import { useParam } from '@/lib/nav'
import { Button, IconButton } from '@/ui/Button'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Chips, SearchInput } from '@/ui/Form'
import { Page } from '@/ui/Page'
import { Section } from '@/ui/Surface'
import { BuyList } from './BuyList'
import { useFind } from './find'
import { HeadAction } from './HeadAction'
import { ItemForm } from './ItemForm'
import { ItemPanel } from './ItemPanel'
import { Level } from './Level'
import { MoreRows } from './MoreRows'
import { MoveSheet, type MoveAsk, type Way } from './MoveSheet'
import { byNeed, levelOf, shelfOf, type Item } from './store'
import { useUpkeepWords } from './words'

const PAGE = 60
/** What runs out stands in front, but not so much of it that nothing else can be reached. */
const FEW = 8
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '')

/** The store room. What is running out stands in front, and everything can be given out or taken in from its own line. */
export function Stock() {
  const me = useMe()
  const { t } = useUpkeepWords()
  const [gone, setGone] = useParam('gone')
  if (!me.can('stock.use'))
    return (
      <Page wide title={t('Store room', 'स्टोर')} actions={<TopActions />}>
        <Empty icon={LockSimple} title={t('The society keeps its own store', 'स्टोर सोसाइटी खुद संभालती है')}>{t('What is on the shelves is seen by the supervisor and the society admin.', 'स्टोर का सामान सुपरवाइज़र और एडमिन देखते हैं।')}</Empty>
      </Page>
    )
  return gone === null ? <Shelves onGone={() => setGone('1')} /> : <Gone onBack={() => setGone(null)} />
}

function Shelves({ onGone }: { onGone: () => void }) {
  const api = useApi()
  const me = useMe()
  const { t, item } = useUpkeepWords()
  const q = useQuery(api.stock.items.queryOptions())
  const [id, setId] = useParam('item')
  const [text, setText] = useFind()
  const [onShelf, setShelf] = useParam('shelf')
  const [move, setMove] = useState<MoveAsk | null>(null)
  const [add, setAdd] = useState(false)
  const [buy, setBuy] = useState(false)
  const [shown, setShown] = useState(PAGE)
  const [lows, setLows] = useState(FEW)
  const runs = me.can('stock.manage')
  const items = useMemo(() => [...(q.data?.items ?? [])].sort(byNeed), [q.data])
  // A shelf that is not there, from an old link, shows the whole room.
  const shelf = items.some((x) => x.category === onShelf) ? onShelf! : 'all'
  const low = items.filter((x) => x.low)
  const find = plain(useSettled(text, 120))
  const list = items.filter((x) => (shelf === 'all' || x.category === shelf) && (!find || [x.name, item(x.name)].some((s) => plain(s).includes(find))))
  const shelves = [...new Set(items.map((x) => x.category))].map((c) => ({ value: c, label: t(shelfOf(c).en, shelfOf(c).hi), icon: shelfOf(c).icon })).sort((a, b) => a.label.localeCompare(b.label))
  const open = items.find((x) => x.id === id) ?? null
  const ask = (item: Item, way: Way) => setMove({ item, way })
  const filtered = Boolean(find) || shelf !== 'all'
  const front = filtered ? [] : low
  const rest = filtered ? list : list.filter((x) => !x.low)
  return (
    <Page wide title={t('Store room', 'स्टोर')} actions={<>{runs && <HeadAction icon={Plus} label={t('Add an item', 'सामान जोड़ें')} onClick={() => setAdd(true)} />}<TopActions /></>}>
      <Await
        query={q}
        skeleton={<div className="space-y-6"><Skeleton className="h-10 w-80 max-w-full" /><Skeleton className="h-12 w-full max-w-2xl" /><SkeletonRows rows={9} /></div>}
        isEmpty={(d) => !d.items.length}
        empty={<Empty icon={Package} title={t('The shelves are empty', 'स्टोर खाली है')} action={runs && <Button icon={Plus} onClick={() => setAdd(true)}>{t('Add the first item', 'पहला सामान जोड़ें')}</Button>}>{t('Start with what is used most: bulbs, tap washers, floor cleaner. The crew then takes parts from here on every job.', 'जो सबसे ज़्यादा लगता है उससे शुरू करें: बल्ब, वॉशर, फ़्लोर क्लीनर। फिर टीम हर काम में यहीं से पुर्ज़े लेगी।')}</Empty>}
      >
        {() => (
          <>
            <Headline items={items} low={low} />
            {front.length > 0 && (
              <Section title={t('Running out', 'खत्म होने वाला')} count={front.length} action={runs && <Button size="s" tone="line" icon={ShoppingCart} onClick={() => setBuy(true)}>{t('Make the buying list', 'खरीद की सूची')}</Button>}>
                <ShelfRows items={front.slice(0, lows)} runs={runs} onOpen={setId} onMove={ask} />
                <MoreRows shown={lows} total={front.length} step={PAGE} onMore={setLows} className="mt-1" />
              </Section>
            )}
            <div className="space-y-3">
              <SearchInput value={text} onChange={(v) => { setText(v); setShown(PAGE) }} placeholder={t('Find an item', 'सामान खोजें')} className="min-[900px]:max-w-96" />
              {shelves.length > 1 && <Chips label={t('Shelf', 'शेल्फ़')} scroll value={shelf} onChange={(v) => { setShelf(v === 'all' ? null : v); setShown(PAGE) }} options={[{ value: 'all', label: t('Everything', 'सब') }, ...shelves]} />}
            </div>
            {rest.length ? (
              <>
                <ShelfRows items={rest.slice(0, shown)} runs={runs} onOpen={setId} onMove={ask} />
                <MoreRows shown={shown} total={rest.length} step={PAGE} onMore={setShown} />
              </>
            ) : (
              filtered && <div className="card"><Empty compact icon={MagnifyingGlass} title={t('Nothing like that in the store', 'स्टोर में ऐसा कुछ नहीं')} action={runs && find ? <Button tone="slab" icon={Plus} onClick={() => setAdd(true)}>{t('Add it', 'जोड़ें')}</Button> : undefined} /></div>
            )}
            {runs && <Button tone="ghost" size="s" icon={Archive} onClick={onGone}>{t('Taken off the list', 'सूची से हटाया गया')}</Button>}
          </>
        )}
      </Await>
      <ItemPanel item={open} missing={id !== null && !open && !q.isPending} onClose={() => setId(null)} onMove={ask} />
      <MoveSheet ask={move} items={items} onClose={() => setMove(null)} />
      <ItemForm open={add} onClose={() => setAdd(false)} onSaved={setId} />
      <BuyList open={buy} items={low} onClose={() => setBuy(false)} />
    </Page>
  )
}

function Headline({ items, low }: { items: Item[]; low: Item[] }) {
  const { t, item } = useUpkeepWords()
  const empty = low.filter((x) => levelOf(x) === 'empty').length
  const worth = items.reduce((n, x) => n + x.qty * x.pricePaise, 0)
  const say = !low.length ? t('Nothing is running out', 'कुछ कम नहीं है') : low.length === 1 ? t(`${low[0]!.name} is running out`, `${item(low[0]!.name)} कम है`) : t(`${low.length} things are running out`, `${low.length} चीज़ें खत्म होने वाली हैं`)
  return (
    <div>
      <h2 className="t-display text-[clamp(1.75rem,1.2rem+2vw,2.5rem)]">{say}</h2>
      <p className="mt-2 text-lg text-ink-2">{[empty ? t(`${empty === 1 ? 'One' : empty} of them ${empty === 1 ? 'is' : 'are'} gone`, `${empty} खत्म हो चुकी`) : '', t(`${items.length} items on the shelves${worth ? `, worth ${rupeesShort(worth)}` : ''}`, `स्टोर में ${items.length} चीज़ें${worth ? `, कीमत ${rupeesShort(worth)}` : ''}`)].filter(Boolean).join(t('. ', '। '))}</p>
    </div>
  )
}

/** One line of the shelf: what it is, how full it stands, and a hand to give or to put back. */
function ShelfRows({ items, runs, onOpen, onMove }: { items: Item[]; runs: boolean; onOpen: (id: string) => void; onMove: (item: Item, way: Way) => void }) {
  const wide = useWide()
  const { t, item, counted } = useUpkeepWords()
  return (
    <ul className="card @container ruled overflow-clip">
      {items.map((x) => {
        const state = levelOf(x)
        const s = shelfOf(x.category)
        const ink = state === 'empty' ? 'text-stop-text' : state === 'low' ? 'text-bay-text' : ''
        const count = <span className={cx('whitespace-nowrap', ink)}><span className="text-xl font-[760] t-num">{x.qty}</span> <span className="t-label">{counted(x.unit)}</span></span>
        const hands = runs && (
          <span className="flex shrink-0 items-center gap-2">
            <IconButton icon={Minus} label={t(`Give out ${x.name}`, `${item(x.name)} दें`)} tone="slab" size={wide ? 44 : 46} disabled={x.qty < 1} onClick={() => onMove(x, 'out')} />
            <IconButton icon={Plus} label={t(`Take in ${x.name}`, `${item(x.name)} रखें`)} tone="slab" size={wide ? 44 : 46} onClick={() => onMove(x, 'in')} />
          </span>
        )
        return (
          <li key={x.id} className="flex items-center gap-3 pr-3 min-[900px]:gap-5 min-[900px]:pr-4">
            {wide ? (
              <button type="button" onClick={() => onOpen(x.id)} className="grid min-h-[4.25rem] min-w-0 flex-1 grid-cols-[minmax(0,1.3fr)_minmax(5rem,0.7fr)_5.5rem] items-center gap-4 px-5 py-2.5 text-left hover:bg-slab/45 @min-[44rem]:grid-cols-[minmax(0,1.3fr)_minmax(8rem,1fr)_6.5rem_5.5rem] @min-[44rem]:gap-6">
                <span className="flex min-w-0 items-center gap-3.5"><s.icon size={23} weight="duotone" className="shrink-0 text-ink-3" aria-hidden /><span className="min-w-0"><span className="line-clamp-2 font-[650] leading-snug">{item(x.name)}</span><span className="block text-ink-3 t-small">{t(s.en, s.hi)}</span></span></span>
                <Level item={x} />
                {count}
                <span className="hidden text-right text-ink-2 t-num @min-[44rem]:block">{x.pricePaise ? rupees(x.pricePaise) : ''}</span>
              </button>
            ) : (
              <button type="button" onClick={() => onOpen(x.id)} className="min-w-0 flex-1 py-3 pl-4 text-left active:opacity-70">
                <span className="block font-[650] leading-snug [overflow-wrap:anywhere]">{item(x.name)}</span>
                <span className="mt-1.5 flex items-center gap-3"><Level item={x} className="min-w-0 flex-1" /><span className="w-[4.75rem] shrink-0">{count}</span></span>
              </button>
            )}
            {hands}
          </li>
        )
      })}
    </ul>
  )
}

function Gone({ onBack }: { onBack: () => void }) {
  const api = useApi()
  const { t, item } = useUpkeepWords()
  const q = useQuery(api.stock.items.queryOptions({ archived: true }))
  const [going, setGoing] = useState<string | null>(null)
  const back = useAct(api.stock.archive.mutationOptions(), { touch: ['stock'], feel: 'yes', done: t('Back on the shelves', 'फिर सूची में') })
  return (
    <Page title={t('Taken off the list', 'सूची से हटाया गया')} actions={<Button size="s" tone="line" onClick={onBack}>{t('Back to the store', 'स्टोर पर वापस')}</Button>} className="!max-w-3xl">
      <Await query={q} skeleton={<SkeletonRows />} isEmpty={(d) => !d.items.length} empty={<Empty icon={Archive} title={t('Nothing has been taken off', 'कुछ नहीं हटाया गया')}>{t('Something that is no longer kept can go once its shelf is empty. What came and went stays on record.', 'जो सामान अब नहीं रखते, उसे शेल्फ़ खाली होने पर हटा सकते हैं। हिसाब दर्ज रहता है।')}</Empty>}>
        {(d) => (
          <ul className="card ruled">
            {d.items.map((x) => (
              <li key={x.id} className="flex min-h-16 items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1"><span className="block font-[640]">{item(x.name)}</span><span className="block text-ink-2 t-label">{t(shelfOf(x.category).en, shelfOf(x.category).hi)}</span></span>
                <Button size="s" tone="slab" icon={ArrowCounterClockwise} busy={back.busy && going === x.id} onClick={() => { setGoing(x.id); void back.run({ itemId: x.id, archived: false }) }}>{t('Bring back', 'वापस लाएं')}</Button>
              </li>
            ))}
          </ul>
        )}
      </Await>
    </Page>
  )
}
