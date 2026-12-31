import { ArrowsClockwise, CaretRight, Truck } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { fmtSpan } from '@shared/duty'
import { PERMIT_KINDS, type PermitKind } from '@shared/security'
import { istDay } from '@shared/time'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Row, Rows, Section, Tile } from '@/ui/Surface'
import { PermitArt } from './PermitArt'
import { PermitForm, permitNeeds, type Draft } from './PermitForm'
import { PermitSlip } from './PermitSlip'
import { dated, permitFace, permitState, type Permit } from './words'

const KINDS = Object.keys(PERMIT_KINDS) as PermitKind[]

/** Refused, or approved and then taken back. Either way the family has to do something else. */
const saidNo = (p: Permit) => p.status === 'rejected' || p.cancelledBy === 'office'

/** What still matters: arranged, waiting for an answer, or refused with the days still ahead and nothing asked since. */
function sortOut(items: Permit[]): { live: Permit[]; old: Permit[] } {
  const today = istDay()
  const askedSince = (p: Permit) => items.some((x) => x.kind === p.kind && x.unitId === p.unitId && x.createdAt > p.createdAt)
  const matters = (p: Permit) => ((p.status === 'asked' || p.status === 'approved') && !p.over) || (saidNo(p) && p.toDay >= today && !askedSince(p))
  return { live: items.filter(matters).sort((a, b) => a.fromDay.localeCompare(b.fromDay)), old: items.filter((p) => !matters(p)) }
}

/** Moving, big repairs, furniture leaving: what is arranged, and how to arrange it. */
export function MyPermits() {
  const api = useApi()
  const me = useMe()
  const { t, lang } = useWords()
  const [asking, setAsking] = useState<Draft | null>(null)
  const [id, setId] = useParam('id')
  const q = useQuery(api.security.permits.queryOptions({ only: 'all' }))
  const homes = me.homes.filter((h) => h.status === 'active').map((h) => ({ id: h.unitId, label: h.label }))
  // A child with a phone may see what is arranged. Asking the office is for the grown-ups.
  const grown = me.can('gate.approve')
  const { live, old } = useMemo(() => sortOut(q.data?.items ?? []), [q.data])
  const land = useJustApproved(q.data?.items)
  // A message leads to one permit. Those on top are brought into view, an earlier one opens. One that has just been asked for is shown the
  // same way: it takes its place above, and who asked from further down the page would see nothing happen.
  const [made, setMade] = useState<string | null>(null)
  const at = made ?? id
  const pointed = useRef<HTMLLIElement>(null)
  const there = live.some((p) => p.id === at)
  useEffect(() => {
    if (!there) return
    if (!made) return pointed.current?.scrollIntoView({ block: 'center' })
    // Only once the panel has gone: closing it gives the focus back to the button below, and that stops a page on its way.
    const timer = setTimeout(() => pointed.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300)
    return () => clearTimeout(timer)
  }, [at, there, made])
  return (
    <Page title={t('Moving and works', 'शिफ्टिंग और काम')} back="/resident/home" className="min-[900px]:max-w-5xl">
      <Await query={q} skeleton={<div className="space-y-4"><Skeleton className="h-56 rounded-card" /><Skeleton className="h-40 rounded-card" /></div>}>
        {() => (
          <div className={live.length ? 'grid items-start gap-6 min-[900px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]' : ''}>
            {live.length > 0 && (
              <ul className="min-w-0 space-y-5">
                <AnimatePresence initial={false} mode="popLayout">
                  {live.map((p) => (
                    <motion.li key={p.id} ref={p.id === at ? pointed : undefined} layout="position" initial={{ opacity: 0, y: -24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 60, transition: { duration: 0.16 } }} transition={spring.calm}>
                      <PermitSlip permit={p} land={land === p.id} foot={!grown ? null : saidNo(p) ? <Again onClick={() => setAsking(p)} /> : p.canCancel ? <Cancel permit={p} /> : null} />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
            <div className="min-w-0 space-y-6">
              {!grown && !live.length && <Empty icon={Truck} title={t('Nothing is planned', 'अभी कुछ तय नहीं')}>{t('A grown-up at home asks the office about moving and big repairs.', 'शिफ्टिंग और बड़ी मरम्मत के लिए घर का कोई बड़ा ऑफिस से अनुमति लेता है।')}</Empty>}
              {grown && <Section title={live.length ? t('Something else?', 'कुछ और?') : t('What is happening?', 'क्या होने वाला है?')}>
                <ul className={live.length ? 'card ruled overflow-clip' : 'grid grid-cols-2 gap-3 min-[900px]:gap-4'}>
                  {KINDS.map((kind) => {
                    const face = permitFace[kind]
                    return (
                      <li key={kind}>
                        {live.length ? (
                          <button type="button" onClick={() => setAsking({ kind })} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-100 hover:bg-slab/50 active:bg-slab">
                            <Tile icon={face.icon} />
                            <span className="min-w-0 flex-1"><span className="block font-[660] leading-snug">{t(face.en, face.hi)}</span><span className="mt-0.5 block t-small text-ink-2">{permitNeeds(kind, t)}</span></span>
                            <CaretRight size={16} weight="bold" className="-mr-1 shrink-0 text-ink-3" aria-hidden />
                          </button>
                        ) : (
                          <button type="button" onClick={() => setAsking({ kind })} className="card flex h-full w-full flex-col overflow-hidden text-left transition-transform duration-100 active:scale-[0.98]">
                            <PermitArt kind={kind} className="aspect-[168/92] w-full" />
                            <span className="block flex-1 px-3.5 pb-3.5 pt-3 min-[900px]:px-4"><span className="block font-[700] leading-snug">{t(face.en, face.hi)}</span><span className="mt-1 block t-small text-ink-2">{permitNeeds(kind, t)}</span></span>
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>
                {!live.length && <p className="mt-3 px-1 t-label text-ink-2">{t('The office keeps the lift and a guard ready for you, and you get a code for the gate.', 'ऑफिस आपके लिए लिफ्ट और गार्ड तैयार रखेगा, और आपको गेट का कोड मिलेगा।')}</p>}
              </Section>}
              {old.length > 0 && (
                <Section title={<span className="text-ink-2">{t('Earlier', 'पहले के')}</span>}>
                  <Rows>
                    {old.slice(0, 20).map((p) => {
                      const s = permitState(p)
                      const face = permitFace[p.kind]
                      return <Row key={p.id} lead={<Tile icon={face.icon} />} title={t(face.en, face.hi)} sub={dated(fmtSpan(p.fromDay, p.toDay, lang), t)} end={<span className="flex items-center gap-2">{homes.length > 1 && <Plate label={p.unit} size="s" />}<Status tone={s.tone} bare>{t(s.en, s.hi)}</Status></span>} onClick={() => setId(p.id)} />
                    })}
                  </Rows>
                </Section>
              )}
            </div>
          </div>
        )}
      </Await>
      <Sheet open={Boolean(asking)} onClose={() => setAsking(null)} title={asking ? t(permitFace[asking.kind].en, permitFace[asking.kind].hi) : ''} width={520}>
        {asking && <PermitForm kind={asking.kind} from={asking} flats={homes} onDone={(permitId) => { setAsking(null); setMade(permitId) }} />}
      </Sheet>
      <PastSheet permit={old.find((p) => p.id === id) ?? null} onClose={() => setId(null)} onAgain={grown ? (p) => { setId(null); setAsking(p) } : undefined} />
    </Page>
  )
}

/** The permit that changed from asked to approved while this page was open. Its stamp lands; the others were stamped before. */
function useJustApproved(items: Permit[] | undefined): string | null {
  const [before, setBefore] = useState(items)
  const [fresh, setFresh] = useState<string | null>(null)
  // Worked out while drawing and not after it: a stamp that is on the page already cannot land any more.
  if (items !== before) {
    setBefore(items)
    const found = items?.find((p) => p.status === 'approved' && before?.find((x) => x.id === p.id)?.status === 'asked')
    if (found) setFresh(found.id)
  }
  return fresh
}

function Again({ onClick, quiet }: { onClick: () => void; quiet?: boolean }) {
  const { t } = useWords()
  return <Button tone={quiet ? 'slab' : 'enamel'} full icon={ArrowsClockwise} onClick={onClick}>{t('Ask again with other days', 'दूसरे दिनों के लिए फिर पूछें')}</Button>
}

function Cancel({ permit: p }: { permit: Permit }) {
  const api = useApi()
  const { t } = useWords()
  const [ask, setAsk] = useState(false)
  const cancel = useAct(api.security.cancelPermit.mutationOptions(), { touch: ['security'], done: t('Cancelled', 'रद्द कर दिया'), onDone: () => setAsk(false) })
  if (!p.canCancel) return null
  return (
    <>
      <Button tone="ghost" size="s" className="-ml-3.5 min-h-11 text-stop-text" onClick={() => setAsk(true)}>{p.status === 'asked' ? t('Take back the request', 'अनुरोध वापस लें') : t('Cancel this permit', 'यह परमिट रद्द करें')}</Button>
      <Confirm open={ask} onClose={() => setAsk(false)} title={t('Have your plans changed?', 'क्या प्लान बदल गया?')} body={p.status === 'approved' ? t('The code stops working at the gate. You can ask again for other days.', 'गेट पर कोड काम नहीं करेगा। दूसरे दिनों के लिए फिर पूछ सकते हैं।') : t('The office no longer has to decide. You can ask again for other days.', 'ऑफिस को अब फ़ैसला नहीं करना होगा। दूसरे दिनों के लिए फिर पूछ सकते हैं।')} yes={t('Yes, cancel', 'हां, रद्द करें')} busy={cancel.busy} onYes={() => void cancel.run({ permitId: p.id })} />
    </>
  )
}

function PastSheet({ permit, onClose, onAgain }: { permit: Permit | null; onClose: () => void; onAgain?: (d: Draft) => void }) {
  const { t } = useWords()
  const [kept, setKept] = useState(permit)
  if (permit && permit !== kept) setKept(permit)
  return (
    <Sheet open={Boolean(permit)} onClose={onClose} title={kept && saidNo(kept) ? t(permitState(kept).en, permitState(kept).hi) : t('Earlier permit', 'पुराना परमिट')} width={460}>
      {kept && (
        <div className="space-y-5 pb-2">
          <PermitSlip permit={kept} />
          {onAgain && <Again quiet={!saidNo(kept)} onClick={() => onAgain(kept)} />}
        </div>
      )}
    </Sheet>
  )
}
