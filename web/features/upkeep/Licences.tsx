import { Archive, ArrowCounterClockwise, Certificate as Seal, Plus } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { useLayoutEffect, useRef, useState } from 'react'
import { plural } from '@shared/money'
import { istDay } from '@shared/time'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useAct, useApi } from '@/lib/api'
import { useNow, useWide } from '@/lib/hooks'
import { useParam } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Certificate } from './Certificate'
import { ExpiryLine } from './ExpiryLine'
import { HeadAction } from './HeadAction'
import { LicenceForm } from './LicenceForm'
import { LicencePanel } from './LicencePanel'
import { useUpkeepWords, type Licence } from './words'

/** Every paper the society has to keep valid, on one wall, in the order they run out. */
export function Licences() {
  const [gone, setGone] = useParam('gone')
  return gone === null ? <Wall onGone={() => setGone('1')} /> : <Gone onBack={() => setGone(null)} />
}

function Wall({ onGone }: { onGone: () => void }) {
  const api = useApi()
  const me = useMe()
  const { t } = useUpkeepWords()
  const q = useQuery(api.assets.licences.queryOptions())
  const [id, setId] = useParam('id')
  const [add, setAdd] = useState(false)
  const runs = me.can('asset.manage')
  const items = q.data?.items ?? []
  const open = items.find((l) => l.id === id) ?? null
  return (
    <Page wide title={t('Licences', 'लाइसेंस')} actions={<>{runs && <HeadAction icon={Plus} label={t('Add a licence', 'लाइसेंस जोड़ें')} onClick={() => setAdd(true)} />}<TopActions /></>}>
      <Await
        query={q}
        skeleton={<div className="space-y-6"><Skeleton className="h-10 w-96 max-w-full" /><Skeleton className="h-96 rounded-card" /></div>}
        isEmpty={(d) => !d.items.length}
        empty={<Empty icon={Seal} title={t('The wall is empty', 'अभी कोई लाइसेंस नहीं')} action={runs && <Button icon={Plus} onClick={() => setAdd(true)}>{t('Put up the first one', 'पहला जोड़ें')}</Button>}>{t('Fire, lift, generator, pollution, insurance. Write down the last day of each, and you are told in time.', 'फ़ायर, लिफ्ट, जनरेटर, प्रदूषण, बीमा। हर एक की आखिरी तारीख लिखें, समय पर खबर मिलेगी।')}</Empty>}
      >
        {(d) => (
          <>
            <Headline items={d.items} />
            <Papers items={d.items} onOpen={setId} />
            {runs && <Button tone="ghost" size="s" icon={Archive} onClick={onGone}>{t('Taken down', 'हटाए गए')}</Button>}
          </>
        )}
      </Await>
      <LicencePanel licence={open} missing={id !== null && !open && !q.isPending} onClose={() => setId(null)} />
      <LicenceForm open={add} have={items.map((l) => l.title)} onClose={() => setAdd(false)} onSaved={setId} />
    </Page>
  )
}

const inWords = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s)
function Headline({ items }: { items: Licence[] }) {
  const { t, dated } = useUpkeepWords()
  const over = items.filter((l) => l.state === 'expired')
  const soon = items.filter((l) => l.state === 'soon')
  const next = items.find((l) => l.state !== 'expired')
  const [first] = over
  const say =
    over.length === 1 ? t(`The ${inWords(first!.title)} is over`, `${first!.title} खत्म हो गया`)
    : over.length ? t(`${over.length} licences are over`, `${over.length} लाइसेंस खत्म हो गए`)
    : soon.length ? t(next!.daysLeft === 0 ? `The ${inWords(next!.title)} ends today` : `The ${inWords(next!.title)} ends in ${plural(next!.daysLeft, 'day')}`, next!.daysLeft === 0 ? `${next!.title} आज खत्म होगा` : `${next!.title} ${next!.daysLeft} दिन में खत्म होगा`)
    : t('Every licence is in order', 'सभी लाइसेंस ठीक हैं')
  const then = over.length && next ? t(`Next is the ${inWords(next.title)}, on ${dated(next.expiresOn)}`, `अगला ${next.title}, ${dated(next.expiresOn)} को`) : soon.length > 1 ? t(`${plural(soon.length - 1, 'more ends', 'more end')} within sixty days`, `${soon.length - 1} और साठ दिन में`) : !over.length && !soon.length && next ? t(`The first to end is the ${inWords(next.title)}, on ${dated(next.expiresOn)}`, `सबसे पहले ${next.title}, ${dated(next.expiresOn)} को`) : t('The others have more than sixty days', 'बाकी साठ दिन से ज़्यादा चलेंगे')
  return (
    <div>
      <h2 className="t-display text-[clamp(1.75rem,1.2rem+2vw,2.5rem)]">{say}</h2>
      {items.length > 1 && <p className="mt-2 text-lg text-ink-2">{then}</p>}
    </div>
  )
}

const TILTS = [-0.9, 0.7, -0.4, 1, -0.7, 0.5]
/** The papers under their line. As many as fit in one row are tied to their day; the rest come after them, and have time. */
function Papers({ items, onOpen }: { items: Licence[]; onOpen: (id: string) => void }) {
  const { t } = useUpkeepWords()
  const wide = useWide()
  const today = istDay(useNow(60_000))
  const box = useRef<HTMLDivElement>(null)
  const [{ width, letter }, setSize] = useState({ width: 0, letter: 16 })
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => setSize({ width: el.clientWidth, letter: parseFloat(getComputedStyle(document.documentElement).fontSize) })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const pad = wide ? 24 : 14
  const inner = Math.max(0, width - pad * 2)
  const gap = wide ? 22 : 14
  // Two beside each other on a phone, unless large letters leave no room for the words of one.
  const cols = wide ? Math.max(3, Math.min(6, Math.floor((inner + gap) / (172 + gap)))) : inner - gap < 15.2 * letter ? 1 : 2
  const row = items.slice(0, wide ? cols : items.length)
  const slot = (inner - gap * (cols - 1)) / cols
  return (
    <div ref={box} className="overflow-clip rounded-card bg-[light-dark(#dde5d8,#161e19)] shadow-[inset_0_0_0_1px_var(--line)]" style={{ padding: `${pad / 2}px ${pad}px ${pad}px` }}>
      {width > 0 && (
        <>
          <ExpiryLine list={row} today={today} width={inner} slots={wide ? row.map((_, i) => i * (slot + gap) + slot / 2) : null} height={wide ? 118 : 62} todayWord={t('Today', 'आज')} />
          <ul className="grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: wide ? `26px ${gap}px` : gap }}>
            {items.map((l, i) => (
              <motion.li key={l.id} layout transition={spring.calm} className={cols === 2 && i === 0 ? 'col-span-2' : undefined}>
                <Certificate licence={l} pinned={wide && i < cols} tilt={wide ? TILTS[i % TILTS.length] : 0} large={!wide && i === 0} onOpen={() => onOpen(l.id)} />
              </motion.li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function Gone({ onBack }: { onBack: () => void }) {
  const api = useApi()
  const me = useMe()
  const { t, dated } = useUpkeepWords()
  const q = useQuery(api.assets.licences.queryOptions({ archived: true }))
  const [going, setGoing] = useState<string | null>(null)
  const back = useAct(api.assets.archive.mutationOptions(), { touch: ['assets', 'society'], feel: 'yes', done: t('Back on the wall', 'फिर लगा दिया') })
  return (
    <Page title={t('Taken down', 'हटाए गए')} actions={<Button size="s" tone="line" onClick={onBack}>{t('Back to the wall', 'सभी लाइसेंस')}</Button>} className="!max-w-3xl">
      <Await query={q} skeleton={<SkeletonRows />} isEmpty={(d) => !d.items.length} empty={<Empty icon={Archive} title={t('Nothing has been taken down', 'कुछ नहीं हटाया गया')}>{t('A paper that is no longer needed can be taken down. It stays here, and can be put back.', 'जो कागज़ अब ज़रूरी नहीं, उसे हटा सकते हैं। वह यहां रहेगा और वापस आ सकता है।')}</Empty>}>
        {(d) => (
          <ul className="card ruled">
            {d.items.map((l) => (
              <li key={l.id} className="flex min-h-16 items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1"><span className="block font-[640]">{l.title}</span><span className="block text-ink-2 t-label">{t(`Valid till ${dated(l.expiresOn)}`, `${dated(l.expiresOn)} तक`)}</span></span>
                {me.can('asset.manage') && <Button size="s" tone="slab" icon={ArrowCounterClockwise} busy={back.busy && going === l.id} onClick={() => { setGoing(l.id); void back.run({ what: 'licence', id: l.id, archived: false }) }}>{t('Put it back', 'वापस लगाएं')}</Button>}
              </li>
            ))}
          </ul>
        )}
      </Await>
    </Page>
  )
}
