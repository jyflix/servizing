import { ArrowsClockwise, CaretRight } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { fmtSpan } from '@shared/duty'
import { PERMIT_KINDS, type PermitKind } from '@shared/security'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Skeleton } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Row, Rows, Section, Tile } from '@/ui/Surface'
import { PermitArt } from './PermitArt'
import { PermitForm, permitNeeds, type Draft } from './PermitForm'
import { PermitSlip } from './PermitSlip'
import { permitFace, permitState, type Permit } from './words'

const KINDS = Object.keys(PERMIT_KINDS) as PermitKind[]

/** Moving, big repairs, furniture leaving: what is arranged, and how to arrange it. */
export function MyPermits() {
  const api = useApi()
  const me = useMe()
  const { t, lang } = useWords()
  const [asking, setAsking] = useState<Draft | null>(null)
  const [past, setPast] = useState<Permit | null>(null)
  const q = useQuery(api.security.permits.queryOptions({ only: 'all' }))
  const homes = me.homes.filter((h) => h.status === 'active').map((h) => ({ id: h.unitId, label: h.label }))
  const waiting = (p: Permit) => (p.status === 'asked' || p.status === 'approved') && !p.over
  const land = useJustApproved(q.data?.items)
  return (
    <Page title={t('Moving and works', 'शिफ्टिंग और काम')} back="/resident/home" className="min-[900px]:max-w-5xl">
      <Await query={q} skeleton={<div className="space-y-4"><Skeleton className="h-56 rounded-card" /><Skeleton className="h-40 rounded-card" /></div>}>
        {({ items }) => {
          const open = items.filter(waiting).sort((a, b) => a.fromDay.localeCompare(b.fromDay))
          const old = items.filter((p) => !waiting(p))
          return (
            <div className={open.length ? 'grid items-start gap-6 min-[900px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]' : ''}>
              {open.length > 0 && (
                <ul className="space-y-5">
                  <AnimatePresence initial={false} mode="popLayout">
                    {open.map((p) => (
                      <motion.li key={p.id} layout="position" initial={{ opacity: 0, y: -24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 60, transition: { duration: 0.16 } }} transition={spring.calm}>
                        <PermitSlip permit={p} land={land === p.id} foot={<Cancel permit={p} />} />
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              )}
              <div className="min-w-0 space-y-6">
                <Section title={open.length ? t('Something else?', 'कुछ और?') : t('What is happening?', 'क्या होने वाला है?')}>
                  <ul className={open.length ? 'card ruled overflow-clip' : 'grid grid-cols-2 gap-3 min-[900px]:gap-4'}>
                    {KINDS.map((kind) => {
                      const face = permitFace[kind]
                      return (
                        <li key={kind}>
                          {open.length ? (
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
                  {!open.length && <p className="mt-3 px-1 t-label text-ink-2">{t('The office keeps the lift and a guard ready for you, and you get a code for the gate.', 'ऑफिस आपके लिए लिफ्ट और गार्ड तैयार रखेगा, और आपको गेट का कोड मिलेगा।')}</p>}
                </Section>
                {old.length > 0 && (
                  <Section title={<span className="text-ink-2">{t('Earlier', 'पहले के')}</span>}>
                    <Rows>
                      {old.slice(0, 20).map((p) => {
                        const s = permitState(p)
                        const face = permitFace[p.kind]
                        return <Row key={p.id} lead={<Tile icon={face.icon} />} title={t(face.en, face.hi)} sub={fmtSpan(p.fromDay, p.toDay, lang)} end={<span className="flex items-center gap-2">{homes.length > 1 && <Plate label={p.unit} size="s" />}<Status tone={s.tone} bare>{t(s.en, s.hi)}</Status></span>} onClick={() => setPast(p)} />
                      })}
                    </Rows>
                  </Section>
                )}
              </div>
            </div>
          )
        }}
      </Await>
      <Sheet open={Boolean(asking)} onClose={() => setAsking(null)} title={asking ? t(permitFace[asking.kind].en, permitFace[asking.kind].hi) : ''} width={520}>
        {asking && <PermitForm kind={asking.kind} from={asking} flats={homes} onDone={() => setAsking(null)} />}
      </Sheet>
      <PastSheet permit={past} onClose={() => setPast(null)} onAgain={(p) => { setPast(null); setAsking(p) }} />
    </Page>
  )
}

/** The permit that changed from asked to approved while this page was open. Its stamp lands; the others were stamped before. */
function useJustApproved(items: Permit[] | undefined): string | null {
  const before = useRef<Map<string, string> | null>(null)
  const [fresh, setFresh] = useState<string | null>(null)
  useEffect(() => {
    if (!items) return
    const found = items.find((p) => p.status === 'approved' && before.current?.get(p.id) === 'asked')
    if (found) setFresh(found.id)
    before.current = new Map(items.map((p) => [p.id, p.status]))
  }, [items])
  return fresh
}

function Cancel({ permit: p }: { permit: Permit }) {
  const api = useApi()
  const { t } = useWords()
  const [ask, setAsk] = useState(false)
  const cancel = useAct(api.security.cancelPermit.mutationOptions(), { touch: ['security'], done: t('Cancelled', 'रद्द कर दिया'), onDone: () => setAsk(false) })
  if (!p.canCancel) return null
  return (
    <>
      <Button tone="ghost" size="s" className="-ml-3.5 text-stop-text" onClick={() => setAsk(true)}>{p.status === 'asked' ? t('Take back the request', 'अनुरोध वापस लें') : t('Cancel this permit', 'यह परमिट रद्द करें')}</Button>
      <Confirm open={ask} onClose={() => setAsk(false)} title={t('Have your plans changed?', 'क्या प्लान बदल गया?')} body={p.status === 'approved' ? t('The code stops working at the gate. You can ask again for other days.', 'गेट पर कोड काम नहीं करेगा। दूसरे दिनों के लिए फिर पूछ सकते हैं।') : t('The office no longer has to decide. You can ask again for other days.', 'ऑफिस को अब फ़ैसला नहीं करना होगा। दूसरे दिनों के लिए फिर पूछ सकते हैं।')} yes={t('Yes, cancel', 'हां, रद्द करें')} busy={cancel.busy} onYes={() => void cancel.run({ permitId: p.id })} />
    </>
  )
}

function PastSheet({ permit, onClose, onAgain }: { permit: Permit | null; onClose: () => void; onAgain: (d: Draft) => void }) {
  const { t } = useWords()
  const [kept, setKept] = useState(permit)
  if (permit && permit !== kept) setKept(permit)
  return (
    <Sheet open={Boolean(permit)} onClose={onClose} title={kept?.status === 'rejected' ? t('Not approved', 'मंज़ूर नहीं हुआ') : t('Earlier permit', 'पुराना परमिट')} width={460}>
      {kept && (
        <div className="space-y-5 pb-2">
          <PermitSlip permit={kept} />
          <Button tone={kept.status === 'rejected' ? 'enamel' : 'slab'} full icon={ArrowsClockwise} onClick={() => onAgain(kept)}>{t('Ask again with other days', 'दूसरे दिनों के लिए फिर पूछें')}</Button>
        </div>
      )}
    </Sheet>
  )
}
