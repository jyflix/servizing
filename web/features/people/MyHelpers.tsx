import { Broom, CaretRight, Plus, Prohibit } from '@phosphor-icons/react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { fmtDate, fmtMonth } from '@shared/time'
import { useMe } from '@/app/me'
import { useApi, type Out } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { MonthGrid, MonthNav } from '@/ui/Calendar'
import { CallButton } from '@/ui/Call'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { AddHelper } from './AddHelper'
import { countDays, DayDot, firstMonth, PoliceCheck, thisMonth, useWhere, usualWords } from './helperBits'
import { MyHelperSheet } from './MyHelperSheet'
import { dated, helperWords } from './words'

export type MyHelper = Out['helpers']['mine']['items'][number]

/** Who works in my home: here or not right now, and the days they came, because that is what I pay for. */
export function MyHelpers() {
  const api = useApi()
  const me = useMe()
  const { t } = useWords()
  const [month, setMonth] = useState(thisMonth())
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useParam('id')
  const q = useQuery(api.helpers.mine.queryOptions({ month }, { placeholderData: keepPreviousData }))
  const lives = me.homes.filter((h) => h.status === 'active' && h.livesHere)
  const grown = me.can('gate.approve')
  const picked = q.data?.items.find((h) => h.linkId === open || h.helperId === open) ?? null
  const add = <Button icon={Plus} onClick={() => setAdding(true)}>{t('Add a helper', 'सहायक जोड़ें')}</Button>
  if (!lives.length)
    return (
      <Page title={t('House help', 'घरेलू सहायक')} back="/resident">
        <Empty icon={Broom} title={t('This is for whoever lives in the flat', 'यह फ्लैट में रहने वालों के लिए है')}>{t('You do not live in the flat yourself. Whoever does looks after its helpers.', 'आप खुद फ्लैट में नहीं रहते। वहां रहने वाले ही अपने घरेलू सहायक देखते हैं।')}</Empty>
      </Page>
    )
  return (
    <Page title={t('House help', 'घरेलू सहायक')} back="/resident" className="min-[900px]:max-w-5xl">
      <Await
        query={q}
        skeleton={<div className="grid gap-4 min-[900px]:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-72 rounded-card" />)}</div>}
        isEmpty={(d) => !d.items.length}
        empty={
          <Empty icon={Broom} title={t('Nobody on your list yet', 'आपकी सूची में अभी कोई नहीं')} action={grown && add}>
            {grown ? t('The guard gives every helper a card with six digits. Type them here to see when they come and count their days.', 'गार्ड हर सहायक को छह अंकों का कार्ड देता है। वह कोड यहां लिखें, फिर आने का समय और दिन यहां दिखेंगे।') : t('A grown-up at home can add the people who work for you.', 'घर का कोई बड़ा यहां काम करने वालों को जोड़ सकता है।')}
          </Empty>
        }
      >
        {(d) => (
          <div className="space-y-4">
            <MonthNav month={month} onChange={setMonth} min={firstMonth()} max={thisMonth()} className="-mx-2 min-[600px]:mx-0 min-[600px]:w-fit" />
            <ul className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 min-[900px]:grid-cols-2">
              <AnimatePresence initial={false} mode="popLayout">
                {d.items.map((h) => (
                  <motion.li key={h.linkId} layout="position" initial={{ opacity: 0, y: -18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 60, transition: { duration: 0.16 } }} transition={spring.calm}>
                    <HelperCard helper={h} month={d.month} plate={lives.length > 1} onOpen={() => setOpen(h.linkId)} />
                  </motion.li>
                ))}
              </AnimatePresence>
              {grown && <li className="min-[900px]:h-full">
                <button type="button" onClick={() => setAdding(true)} className="flex min-h-24 w-full items-center gap-4 rounded-card border-2 border-dashed border-slab-2 p-4 text-left text-ink-2 transition-colors duration-100 hover:bg-slab/50 active:bg-slab min-[900px]:h-full min-[900px]:flex-col min-[900px]:justify-center min-[900px]:text-center">
                  <span className="grid size-12 shrink-0 place-items-center rounded-[34%] bg-enamel text-white enamelled"><Plus size={24} weight="bold" aria-hidden /></span>
                  <span><span className="block font-[680] text-ink">{t('Add a helper', 'सहायक जोड़ें')}</span><span className="mt-0.5 block t-small">{t('Type the six digits on their card', 'उनके कार्ड के छह अंक लिखें')}</span></span>
                </button>
              </li>}
            </ul>
          </div>
        )}
      </Await>
      <AddHelper open={adding} onClose={() => setAdding(false)} />
      <MyHelperSheet helper={picked} onClose={() => setOpen(null)} />
    </Page>
  )
}

function HelperCard({ helper: h, month, plate, onOpen }: { helper: MyHelper; month: string; plate: boolean; onOpen: () => void }) {
  const { t } = useWords()
  const where = useWhere()
  const now = where(h)
  const blocked = h.status === 'blocked'
  const { came, without, from } = countDays(month, h.days)
  const days = new Map(h.days.map((x) => [x.day, x]))
  const sofar = !came ? t('No entry this month', 'इस महीने एंट्री नहीं') : without ? t(`No entry on ${without}`, `${without} दिन एंट्री नहीं`) : t('Every day so far', 'अब तक हर दिन')
  return (
    <article className="relative overflow-hidden rounded-card bg-card shadow-[inset_0_0_0_1px_var(--line)]">
      <div className="flex items-start gap-3.5 p-4 pb-3.5">
        <Avatar name={h.name} photoId={h.photoId} size={60} />
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-[720] leading-tight [overflow-wrap:anywhere]">{h.name}</h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 t-label text-ink-2">{t(helperWords[h.kind].en, helperWords[h.kind].hi)}{plate && <Plate label={h.unit} size="s" />}</p>
          <p className="mt-2">{blocked ? <Status tone="stop">{t('Not allowed in', 'आने की मनाही')}</Status> : <Status tone={now.tone} live={now.live}>{now.text}</Status>}</p>
        </div>
        <CallButton phone={h.phone} name={h.name} className="relative z-10" />
      </div>
      {blocked && <p className="mx-4 mb-3.5 flex items-start gap-2 rounded-control bg-stop-soft p-3 t-label text-stop-text"><Prohibit size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden />{t('The office has stopped them at the gate. Ask the helpdesk why.', 'ऑफिस ने इन्हें गेट पर रोका है। कारण हेल्पडेस्क से पूछें।')}</p>}
      {/* It reaches up over the name and the face, because that is where people tap. The phone stays above it. */}
      <button type="button" onClick={onOpen} aria-label={[`${h.name}: ${came} ${t(came === 1 ? 'day came' : 'days came', 'दिन आए')}`, sofar, usualWords(h.usualAt, t), t('Days, rating and more', 'दिन, रेटिंग और बाकी')].filter(Boolean).join('. ')} className="relative block w-full border-t border-line text-left transition-colors duration-100 before:absolute before:inset-x-0 before:bottom-full before:h-60 before:content-[''] hover:bg-slab/40 active:bg-slab">
        <span className="flex items-center gap-4 px-4 pb-3.5 pt-3.5">
        <span className="min-w-0 flex-1">
          <span className="block text-[clamp(2.75rem,15vw,3.75rem)] t-figure t-num">{came}</span>
          <span className="mt-1.5 block font-[600] leading-snug">{t(came === 1 ? 'day came' : 'days came', 'दिन आए')}</span>
          <span className="mt-1 block t-small text-ink-3">{sofar}</span>
          {from && <span className="block t-small text-ink-3">{t('First came', 'पहली बार')} {dated(fmtDate(from), t)}</span>}
        </span>
        <span className="block w-[clamp(8.5rem,42vw,10.25rem)] shrink-0" aria-label={dated(fmtMonth(month), t)}>
          <MonthGrid month={month} cell={(day) => <DayDot day={day} came={days.get(day)} />} className="!gap-x-1.5 !gap-y-[0.3rem]" />
        </span>
        </span>
        <span className="flex items-center gap-3 border-t border-line/70 px-4 py-2.5 t-small text-ink-2">
          <span className="min-w-0 flex-1 truncate">{usualWords(h.usualAt, t)}</span>
          <PoliceCheck on={h.verifiedOn} short />
          <CaretRight size={14} weight="bold" className="shrink-0 text-ink-3" aria-hidden />
        </span>
      </button>
    </article>
  )
}
