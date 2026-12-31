import { Key } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { HOUR } from '@shared/time'
import { useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useNow, useStored, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Skeleton } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Section } from '@/ui/Surface'
import { EntrySheet, type EntryKind } from './LogEntry'
import { useOnce } from './once'
import { Register } from './Register'
import { SignOff } from './SignOff'
import { logFace } from './words'

type Log = Out['security']['log']

/** The register at the guard post: what the last shift left, which keys are out, one tap to write something down, and the book itself. */
export function GuardLog() {
  const api = useApi()
  const { t } = useWords()
  const { gates } = useSociety()
  const [stored] = useStored('my-gate', gates[0] ?? '')
  const gate = gates.includes(stored) ? stored : (gates[0] ?? '')
  const wide = useWide()
  const [entry, setEntry] = useState<EntryKind | null>(null)
  const q = useQuery(api.security.log.queryOptions({}, { staleTime: 0 }))
  // A note left at the other gate is for whoever comes on there. It waits in the register, with its own place to sign.
  const forMe = (n: Log['unread'][number]) => n.canAck && (n.post === gate || !gates.includes(n.post))
  return (
    <Page title={t('Log book', 'रजिस्टर')} actions={<TopActions />} className={wide ? 'max-w-6xl' : undefined}>
      <Await query={q} skeleton={<Waiting />}>
        {(log) => (
          // A note that arrives while something is being written down waits until that is done.
          <SignOff notes={entry ? [] : log.unread.filter(forMe)}>
            <Open log={log} onEntry={setEntry} />
            <EntrySheet kind={entry} onClose={() => setEntry(null)} log={log} gate={gate} />
          </SignOff>
        )}
      </Await>
    </Page>
  )
}

function Open({ log, onEntry }: { log: Log; onEntry: (k: EntryKind) => void }) {
  const wide = useWide()
  const desk = (
    <div className="space-y-6">
      <Pad onPick={onEntry} />
      {log.keysOut.length > 0 && <KeysOut keys={log.keysOut} />}
    </div>
  )
  return wide ? (
    <div className="grid grid-cols-[22rem_minmax(0,1fr)] items-start gap-8">
      <div className="sticky top-[calc(5rem+var(--strip,0px))]">{desk}</div>
      <Register />
    </div>
  ) : (
    <div className="space-y-7">
      {desk}
      <Register />
    </div>
  )
}

const PAD: { kind: EntryKind; en: string; hi: string }[] = [
  { kind: 'tanker', en: 'Tanker', hi: 'टैंकर' },
  { kind: 'material_in', en: 'Material in', hi: 'सामान अंदर' },
  { kind: 'material_out', en: 'Material out', hi: 'सामान बाहर' },
  { kind: 'key_out', en: 'Key', hi: 'चाबी' },
  { kind: 'note', en: 'Note', hi: 'नोट' },
  { kind: 'handover', en: 'Next shift', hi: 'अगली शिफ्ट' },
]

/** One tap for each thing a guard writes down. */
function Pad({ onPick }: { onPick: (k: EntryKind) => void }) {
  const { t } = useWords()
  return (
    <div className="grid grid-cols-3 gap-2.5" role="group" aria-label={t('Write in the register', 'रजिस्टर में लिखें')}>
      {PAD.map((p) => {
        const Icon = logFace[p.kind]
        return (
          <button key={p.kind} type="button" onClick={() => { haptic('light'); onPick(p.kind) }} className="card flex min-h-[5.75rem] flex-col items-start justify-between p-3 text-left transition-[transform,background-color] duration-100 active:scale-[0.97] active:bg-slab">
            <Icon size={30} weight="duotone" className="text-enamel-text" aria-hidden />
            <span className="whitespace-nowrap font-[680] leading-tight [font-stretch:92%]">{t(p.en, p.hi)}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Every key that is not on its hook, and who has it. */
function KeysOut({ keys }: { keys: Log['keysOut'] }) {
  const api = useApi()
  const { t, ago } = useWords()
  const now = useNow(30_000)
  const [going, setGoing] = useState<string | null>(null)
  const back = useOnce(api.security.addLog.mutationOptions(), { touch: ['security'], feel: 'yes', done: (_, i) => t(`${i.detail?.key} key is back`, `${i.detail?.key} की चाबी वापस आई`) })
  return (
    <Section title={t('Keys that are out', 'बाहर दी हुई चाबियां')} count={keys.length}>
      <ul className="card ruled overflow-clip">
        <AnimatePresence initial={false}>
          {keys.map((k) => {
            const long = now - k.at.getTime() > 12 * HOUR
            return (
              <motion.li key={k.key} exit={{ x: '105%', opacity: 0 }} transition={spring.calm} className="flex items-center gap-3 px-4 py-3">
                <Key size={26} weight="duotone" className="shrink-0 -rotate-45 text-ink-2" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-[680] leading-snug [overflow-wrap:anywhere]">{k.key}</span>
                  <span className={cx('block t-label', long ? 'text-bay-text' : 'text-ink-2')}>{k.person}, {ago(k.at, now)}</span>
                </span>
                <Button tone="slab" size="l" busy={back.busy && going === k.key} disabled={back.busy} onClick={() => { setGoing(k.key); void back.run({ kind: 'key_in', detail: { key: k.key, person: k.person } }) }}>
                  {t('It is back', 'वापस आई')}
                </Button>
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ul>
    </Section>
  )
}

const Waiting = () => (
  <div className="space-y-7">
    <div className="grid grid-cols-3 gap-2.5">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[5.75rem] rounded-card" />)}</div>
    <Skeleton className="h-72 rounded-card" />
  </div>
)
