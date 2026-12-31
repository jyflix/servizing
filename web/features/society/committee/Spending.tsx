import { Wallet } from '@phosphor-icons/react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, type ReactNode } from 'react'
import { count, rupees } from '@shared/money'
import { fmtDate } from '@shared/time'
import { useBase } from '@/app/base'
import { useApiClient } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Chips } from '@/ui/Form'
import { Lamp } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Section } from '@/ui/Surface'
import { monthWord } from '../period'
import { ExpenseSheet } from './ExpenseSheet'
import { kindOfSpending, spendingStates, type Expense } from './words'

type Status = Expense['status']
const order: Status[] = ['pending', 'approved', 'paid', 'rejected']

/** One request in a list: what for and how much, and anything about it that somebody should look at. */
export function ExpenseLine({ expense: e, onOpen, showState }: { expense: Expense; onOpen: () => void; showState?: boolean }) {
  const { t, pick } = useWords()
  const s = spendingStates[e.status]
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-start gap-4 px-4 py-3.5 text-left transition-colors duration-100 hover:bg-slab/50 active:bg-slab">
      <span className="min-w-0 flex-1">
        <span className="block font-[620] leading-snug [overflow-wrap:anywhere]">{e.title}</span>
        <span className="mt-0.5 block t-small text-ink-2">{[pick(kindOfSpending(e.category)), e.vendor, e.status === 'pending' ? t(`asked by ${e.by}`, `${e.by} ने मांगा`) : fmtDate(e.on)].filter(Boolean).join(', ')}</span>
        {showState && <span className="mt-1 flex items-center gap-1.5 t-small text-ink-2"><Lamp tone={s.tone} />{pick(s)}{e.decidedBy && e.status !== 'pending' ? t(`, by ${e.decidedBy}`, `, ${e.decidedBy}`) : ''}</span>}
        {e.ownApproval && <span className="mt-1 block t-small font-[620] text-bay-text">{t('Asked for and approved by the same person', 'मांगने और मंज़ूर करने वाला एक ही है')}</span>}
      </span>
      <span className={cx('shrink-0 text-[1.1875rem] t-figure t-num pt-0.5', e.status === 'rejected' && 'text-ink-3 line-through decoration-2')}>{rupees(e.amountPaise)}</span>
    </button>
  )
}

export function ExpenseLines({ list, onOpen, showState }: { list: readonly Expense[]; onOpen: (id: string) => void; showState?: boolean }) {
  return (
    <ul className="card ruled overflow-clip">
      <AnimatePresence initial={false} mode="popLayout">
        {list.map((e) => (
          <motion.li key={e.id} layout={list.length < 20 ? 'position' : false} exit={{ opacity: 0, x: 60, transition: { duration: 0.18 } }} transition={spring.calm}>
            <ExpenseLine expense={e} onOpen={() => onOpen(e.id)} showState={showState} />
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  )
}

/** Every rupee spent, with who asked, who said yes and the bill behind it. */
export function Spending() {
  const client = useApiClient()
  const base = useBase()
  const { t, pick, lang } = useWords()
  const [id, setId] = useParam('id')
  const [asked, setAsked] = useParam('show')
  const show = order.includes(asked as Status) ? (asked as Status) : null
  const q = useInfiniteQuery({
    queryKey: [['expenses', 'list'], { input: { status: show }, type: 'pages' }],
    queryFn: ({ pageParam }) => client.expenses.list.query({ status: show ?? undefined, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.more ? all.reduce((n, p) => n + p.items.length, 0) : undefined),
  })
  const items = q.data?.pages.flatMap((p) => p.items) ?? []
  const totals = q.data?.pages[0]?.totals
  // A link may point at a bill from months ago. Go back page by page until it turns up.
  const lost = id !== null && items.length > 0 && !items.some((e) => e.id === id)
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q
  useEffect(() => {
    if (lost && hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }, [lost, hasNextPage, isFetchingNextPage, fetchNextPage])
  const months = [...new Set(items.map((e) => e.on.slice(0, 7)))]
  const waiting = items.filter((e) => e.status === 'pending')
  const rest = items.filter((e) => e.status !== 'pending')
  const empty: Record<Status | 'all', [string, ReactNode]> = {
    all: [t('Nothing has been spent yet', 'अभी कुछ खर्च नहीं हुआ'), t('Every bill the society pays will be listed here.', 'सोसाइटी का हर बिल यहां दिखेगा।')],
    pending: [t('Nothing is waiting', 'कुछ बाकी नहीं'), t('When the office asks to spend, it shows here for a yes or no.', 'ऑफ़िस खर्च की मंज़ूरी मांगेगा तो यहां दिखेगा।')],
    approved: [t('Everything approved has been paid', 'मंज़ूर हुए सभी बिल चुका दिए'), null],
    paid: [t('Nothing has been paid yet', 'अभी कोई भुगतान नहीं हुआ'), null],
    rejected: [t('Nothing has been turned down', 'अभी कुछ नामंज़ूर नहीं हुआ'), null],
  }
  return (
    <Page wide title={t('Spending', 'खर्च')} back={`${base}/committee`} className="!max-w-4xl">
      <Chips<Status | 'all'>
        scroll
        label={t('Show', 'दिखाएं')}
        value={show ?? 'all'}
        onChange={(v) => setAsked(v === 'all' || v === show ? null : v)}
        options={[{ value: 'all', label: t('All', 'सभी') }, ...order.map((s) => ({ value: s, label: pick(spendingStates[s]).replace(/, .*/, ''), count: totals?.[s].count }))]}
      />
      <Await query={q} isEmpty={() => !items.length} empty={<Empty icon={Wallet} title={empty[show ?? 'all'][0]}>{empty[show ?? 'all'][1]}</Empty>}>
        {() => (
          <div className="space-y-7">
            {waiting.length > 0 && (
              <Section title={t('Waiting for a yes or no', 'मंज़ूरी बाकी')} count={waiting.length}>
                <ExpenseLines list={waiting} onOpen={setId} />
              </Section>
            )}
            {months.map((m) => {
              const list = rest.filter((e) => e.on.startsWith(m))
              if (!list.length) return null
              const sum = list.filter((e) => e.status !== 'rejected').reduce((n, e) => n + e.amountPaise, 0)
              return (
                <Section key={m} title={monthWord(m, lang)} action={sum > 0 && <span className="t-label text-ink-2 t-num">{rupees(sum)}{hasNextPage && m === months[months.length - 1] ? t(' so far', ' अब तक') : ''}</span>}>
                  <ExpenseLines list={list} onOpen={setId} showState />
                </Section>
              )
            })}
            {hasNextPage && <Button tone="slab" full busy={isFetchingNextPage} onClick={() => void fetchNextPage()}>{t('Show older', 'और पुराने')}</Button>}
            {totals && show === 'paid' && <p className="px-1 t-small text-ink-3">{t(`${count(totals.paid.count)} bills, ${rupees(totals.paid.amountPaise)} in all`, `${count(totals.paid.count)} बिल, कुल ${rupees(totals.paid.amountPaise)}`)}</p>}
          </div>
        )}
      </Await>
      <ExpenseSheet id={id} expense={items.find((e) => e.id === id) ?? null} onClose={() => setId(null)} />
    </Page>
  )
}
