import { PaperPlaneTilt } from '@phosphor-icons/react'
import { useState } from 'react'
import { fmtPhone } from '@shared/format'
import { messages } from '@shared/messages'
import { plural } from '@shared/money'
import { istDay } from '@shared/time'
import { useAct, useApi, type Out } from '@/lib/api'
import { Button } from '@/ui/Button'
import { Plate } from '@/ui/Plate'
import { Segmented } from '@/ui/Segmented'
import { Sheet } from '@/ui/Sheet'
import { useKept, useRound } from './hooks'
import { PhoneNote } from './PhoneNote'
import { whomToAsk, type Owing } from './words'

type Result = Out['billing']['remind']
export type ToRemind = Pick<Owing, 'unitId' | 'unit' | 'overduePaise' | 'checkingPaise' | 'remindedAt' | 'billedTo' | 'phone' | 'left'>

const heardToday = (f: ToRemind) => f.remindedAt !== null && istDay(f.remindedAt) === istDay()
/** Late, not reminded today, and not waiting for us to check what they paid. The server decides the same way; this only says it first. */
export const canRemind = (f: ToRemind): boolean => f.overduePaise > 0 && !f.checkingPaise && !heardToday(f)
/** Who would hear from us now, and who is left out and why. */
function sort(flats: readonly ToRemind[]) {
  const late = flats.filter((f) => f.overduePaise > 0)
  return { checking: late.filter((f) => f.checkingPaise > 0), heard: late.filter((f) => !f.checkingPaise && heardToday(f)), will: late.filter(canRemind) }
}

/** See the message exactly as it will arrive, and who gets it, before it goes. */
export function RemindSheet({ flats, everyone, onClose }: { flats: readonly ToRemind[] | null; everyone?: boolean; onClose: () => void }) {
  const kept = useKept(flats)
  const round = useRound(flats !== null)
  return kept && <Remind key={round} open={flats !== null} flats={kept} everyone={everyone} onClose={onClose} />
}

function Remind({ open, flats, everyone, onClose }: { open: boolean; flats: readonly ToRemind[]; everyone?: boolean; onClose: () => void }) {
  const api = useApi()
  const [lang, setLang] = useState<'en' | 'hi'>('en')
  const [result, setResult] = useState<Result | null>(null)
  // Held as they were when it opened: the list behind refreshes the moment the reminders go.
  const [{ checking, heard, will }] = useState(() => sort(flats))
  const send = useAct(api.billing.remind.mutationOptions(), { touch: ['billing'], feel: 'yes', onDone: setResult })
  const first = will[0] ?? heard[0] ?? checking[0]
  const one = flats.length === 1
  return (
    <Sheet
      open={open}
      onClose={onClose}
      width={480}
      title={result ? 'Reminders sent' : one ? `Remind ${flats[0]!.unit}` : 'Remind about late bills'}
      footer={
        result ? (
          <Button size="l" full onClick={onClose}>Done</Button>
        ) : (
          <Button size="l" full icon={PaperPlaneTilt} busy={send.busy} disabled={!will.length} onClick={() => void send.run(everyone ? {} : { unitIds: flats.map((f) => f.unitId) })}>
            {will.length ? (one ? 'Send it' : `Send to ${plural(will.length, 'flat')}`) : 'Nobody to remind now'}
          </Button>
        )
      }
    >
      {result ? (
        <Outcome result={result} flats={flats} />
      ) : (
        <div className="space-y-5">
          {first && <Preview flat={first} lang={lang} />}
          <Segmented label="Language" value={lang} onChange={setLang} options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'हिन्दी' }]} />
          <ul className="space-y-2 text-ink-2">
            <li>{one ? 'Each adult in the flat gets it in the language they have chosen, with their own amount.' : 'Each flat gets its own amount, in the language each person has chosen.'}</li>
            {heard.length > 0 && <li>{names(heard)} {heard.length === 1 ? 'was' : 'were'} reminded today already, so not again.</li>}
            {checking.length > 0 && <li>{names(checking)} {checking.length === 1 ? 'says it has' : 'say they have'} paid. Check that first; no reminder goes until you do.</li>}
          </ul>
        </div>
      )}
    </Sheet>
  )
}
const names = (list: readonly ToRemind[]) => (list.length <= 3 ? list.map((f) => f.unit).join(', ').replace(/, ([^,]*)$/, ' and $1') : plural(list.length, 'flat'))

/** The words come from the same place the server takes them. */
function Preview({ flat, lang }: { flat: ToRemind; lang: 'en' | 'hi' }) {
  return <PhoneNote {...messages.bill_reminder({ amount: flat.overduePaise, unit: flat.unit })[lang]} lang={lang} caption={`What ${flat.billedTo?.split(' ')[0] ?? flat.unit} sees`} />
}

/** The people an app cannot reach are the ones who need a call, so they are named with their numbers. */
function Outcome({ result: r, flats }: { result: Result; flats: readonly ToRemind[] }) {
  const missed = flats.filter((f) => r.notReached.includes(f.unit))
  return (
    <div className="space-y-5" role="status">
      <p className="text-[2.75rem] t-figure t-num">{r.reminded.length}<span className="ml-2.5 text-xl font-[620] text-ink-2">{r.reminded.length === 1 ? 'flat reminded' : 'flats reminded'}</span></p>
      {r.alreadyToday.length > 0 && <p className="text-ink-2">{plural(r.alreadyToday.length, 'flat')} heard from us today already, so not again.</p>}
      {r.checking.length > 0 && <p className="text-ink-2">{r.checking.length <= 3 ? r.checking.join(' and ') : plural(r.checking.length, 'flat')} {r.checking.length === 1 ? 'was' : 'were'} left out: they say they have paid, and that is still to be checked.</p>}
      {missed.length > 0 && (
        <section>
          <h3 className="mb-2 t-heading">Not on the app, or have turned bill messages off</h3>
          <ul className="card ruled px-4">
            {missed.map((f) => {
              const who = whomToAsk(f)
              return (
                <li key={f.unitId} className="flex min-h-14 items-center gap-3 py-2.5">
                  <Plate label={f.unit} size="s" />
                  <span className="min-w-0 flex-1 truncate font-[600]">{who?.name}</span>
                  {who?.phone && <a href={`tel:+91${who.phone}`} className="font-[640] text-enamel-text t-num">{fmtPhone(who.phone)}</a>}
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
