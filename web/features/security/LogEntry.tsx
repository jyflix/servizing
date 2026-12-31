import { CaretDown } from '@phosphor-icons/react'
import { useState } from 'react'
import { fmtVehicle } from '@shared/format'
import { count } from '@shared/money'
import { LOG_FIELDS, LOG_KINDS, type LogField, type LogKind } from '@shared/security'
import { useApi, type Out } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Chips, Field, Input, Textarea } from '@/ui/Form'
import { Segmented } from '@/ui/Segmented'
import { Sheet } from '@/ui/Sheet'
import { useDraft } from './draft'
import { useOnce } from './once'

type Log = Out['security']['log']
export type EntryKind = Exclude<LogKind, 'key_in'>
type Detail = Partial<Record<LogField, string>>

const LITRES = ['5000', '10000', '12000', '20000']
/** The newest different answers first, so yesterday's tanker is one tap away today. */
const recent = (log: Log, field: LogField, kinds: LogKind[], most: number) => [...new Set(log.items.flatMap((e) => (kinds.includes(e.kind) && e.detail?.[field] ? [e.detail[field]] : [])))].slice(0, most)

/** One thing to write down, asking only for what that thing needs. */
export function EntrySheet({ kind, onClose, log, gate }: { kind: EntryKind | null; onClose: () => void; log: Log; gate: string }) {
  const { t } = useWords()
  // Held while the sheet slides away, so its words do not change first.
  const [kept, setKept] = useState(kind)
  if (kind && kind !== kept) setKept(kind)
  const title = { tanker: t('Water tanker', 'पानी का टैंकर'), material_in: t('Material coming in', 'सामान अंदर आ रहा है'), material_out: t('Material going out', 'सामान बाहर जा रहा है'), key_out: t('Key', 'चाबी'), note: t('Note', 'नोट'), handover: t('For the next shift', 'अगली शिफ्ट के लिए') }
  return (
    <Sheet open={kind !== null} onClose={onClose} title={kept ? title[kept] : ''} sub={kept === 'handover' ? t('They have to read it and sign before they start.', 'उन्हें शुरू करने से पहले पढ़कर साइन करना होगा।') : undefined} width={460}>
      {kept && <EntryForm key={kept} kind={kept} log={log} gate={gate} onDone={onClose} />}
    </Sheet>
  )
}

function EntryForm({ kind: start, log, gate, onDone }: { kind: EntryKind; log: Log; gate: string; onDone: () => void }) {
  const api = useApi()
  const { t, pick } = useWords()
  const [kind, setKind] = useState<LogKind>(start)
  const [detail, setDetail] = useState<Detail>({})
  // A tanker is typed again in a moment. What the next shift has to know is not.
  const [note, setNote, sent] = useDraft(LOG_KINDS[start].fields.length ? null : `log ${start}`, '')
  const [more, setMore] = useState(false)
  const save = useOnce(api.security.addLog.mutationOptions(), { touch: ['security'], feel: 'yes', done: t('Written down', 'लिख लिया'), onDone: () => { sent(); onDone() } })
  const { fields, required } = LOG_KINDS[kind]
  const isKey = kind === 'key_out' || kind === 'key_in'
  const words = !fields.length
  const set = (f: LogField, v: string) => setDetail((d) => ({ ...d, [f]: v }))
  // The server says the same, but in English and only after a round trip.
  const plate = (detail.vehicle ?? '').replace(/[^0-9A-Za-z]/g, '')
  const badPlate = plate.length > 0 && (plate.length < 4 || plate.length > 11)
  const [tried, setTried] = useState(false)
  const ready = words ? note.trim().length > 1 : required.every((f) => detail[f]?.trim())

  const offers: Record<LogField, string[]> = {
    key: kind === 'key_in' ? log.keysOut.map((k) => k.key) : recent(log, 'key', ['key_out', 'key_in'], 6),
    person: recent(log, 'person', ['key_out'], 5),
    item: recent(log, 'item', [kind], 5),
    litres: [...new Set([...recent(log, 'litres', ['tanker'], 3), ...LITRES])].slice(0, 5).sort((a, b) => Number(a) - Number(b)),
    vehicle: recent(log, 'vehicle', [kind], 4),
  }
  const asks: Record<LogField, string> = {
    key: t('Which key', 'कौन सी चाबी'),
    person: kind === 'key_in' ? t('Who brought it', 'कौन लाया') : t('Who is taking it', 'कौन ले जा रहा है'),
    item: t('What is it', 'क्या सामान है'),
    litres: t('How many litres', 'कितने लीटर'),
    vehicle: pick(LOG_FIELDS.vehicle),
  }

  return (
    <form
      className="space-y-5 pb-2"
      onSubmit={(e) => {
        e.preventDefault()
        setTried(true)
        if (ready && !badPlate && !save.busy) void save.run({ kind, note: note.trim(), detail, post: gate })
      }}
    >
      {isKey && <Segmented label={t('Key', 'चाबी')} value={kind} onChange={(k) => { setKind(k); setDetail({}) }} options={[{ value: 'key_out', label: t('Giving it', 'दे रहे हैं') }, { value: 'key_in', label: t('It came back', 'वापस आई') }]} />}
      {fields.map((f) => (
        <Field key={f} label={asks[f]} optional={!required.includes(f)} error={f === 'vehicle' && tried && badPlate ? t('Check the vehicle number', 'गाड़ी नंबर फिर से देखें') : null}>
          {offers[f].length > 0 && (
            <Chips
              className="mb-2.5"
              label={asks[f]}
              value={detail[f] ?? ''}
              onChange={(v) => {
                set(f, detail[f] === v ? '' : v)
                if (f === 'key' && kind === 'key_in') set('person', log.keysOut.find((k) => k.key === v)?.person ?? '')
              }}
              options={offers[f].map((v) => ({ value: v, label: f === 'litres' ? count(Number(v)) : f === 'vehicle' ? fmtVehicle(v) : v }))}
            />
          )}
          <Input
            value={detail[f] ?? ''}
            onChange={(e) => set(f, f === 'litres' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value)}
            inputMode={f === 'litres' ? 'numeric' : undefined}
            autoCapitalize={f === 'vehicle' ? 'characters' : 'sentences'}
            maxLength={{ key: 60, person: 80, item: 120, litres: 6, vehicle: 14 }[f]}
            autoComplete="off"
            placeholder={offers[f].length ? t('Or write it', 'या लिखें') : undefined}
            className="h-14 text-lg font-[620] placeholder:font-[450]"
          />
        </Field>
      ))}
      {words && <Textarea value={note} onChange={(e) => setNote(e.target.value)} autoFocus rows={5} maxLength={600} aria-label={pick(LOG_KINDS[kind])} placeholder={kind === 'handover' ? t('What must they know?', 'उन्हें क्या पता होना चाहिए?') : t('What happened?', 'क्या हुआ?')} className="min-h-40 text-lg" />}
      {!words &&
        (more ? (
          <Field label={t('Note', 'नोट')} optional>
            <Input value={note} onChange={(e) => setNote(e.target.value)} autoFocus maxLength={300} autoComplete="off" className="h-14" />
          </Field>
        ) : (
          <button type="button" onClick={() => setMore(true)} className="flex min-h-11 items-center gap-1.5 rounded-xl px-1 t-label text-ink-2">
            {t('Add a note', 'नोट जोड़ें')}
            <CaretDown size={16} weight="bold" aria-hidden />
          </button>
        ))}
      <Button type="submit" size="xl" full busy={save.busy} disabled={!ready}>
        {t('Write it down', 'लिख लें')}
      </Button>
    </form>
  )
}
