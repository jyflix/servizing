import { Plus, X } from '@phosphor-icons/react'
import { useState } from 'react'
import { plural } from '@shared/money'
import { addDays, atTime, fmtWhen, istDay } from '@shared/time'
import { useAct, useApi } from '@/lib/api'
import { Button, IconButton } from '@/ui/Button'
import { Chips, Choice, Field, Input, Textarea } from '@/ui/Form'
import { Confirm, Sheet } from '@/ui/Sheet'

type Until = '3' | '7' | '14' | 'pick'
const MOST = 8

/** Puts a question to every flat. It cannot be edited once it is out, so it is read back before it goes. */
export function AskPoll({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0)
  return (
    <Sheet open={open} onClose={onClose} kind="side" width={560} title="Ask the flats">
      <Form key={step} onDone={() => { onClose(); setStep(step + 1) }} />
    </Sheet>
  )
}

function Form({ onDone }: { onDone: () => void }) {
  const api = useApi()
  const [question, setQuestion] = useState('')
  const [detail, setDetail] = useState('')
  const [answers, setAnswers] = useState(['Yes', 'No'])
  const [who, setWho] = useState<'flats' | 'owners'>('flats')
  const [show, setShow] = useState<'now' | 'later'>('now')
  const [until, setUntil] = useState<Until>('7')
  const [day, setDay] = useState(addDays(istDay(), 7))
  const [time, setTime] = useState('20:00')
  const [ask, setAsk] = useState(false)
  const create = useAct(api.community.createPoll.mutationOptions(), { touch: ['community'], feel: 'yes', done: (r) => `Out now. ${plural(r.reach, 'person has', 'people have')} been told.`, onDone })
  const clean = answers.map((a) => a.trim()).filter(Boolean)
  const closesAt = until === 'pick' ? (day && time ? atTime(day, time) : null) : atTime(addDays(istDay(), Number(until)), '20:00')
  const twins = new Set(clean.map((a) => a.toLowerCase())).size !== clean.length
  const missing = !question.trim() ? 'Write the question' : clean.length < 2 ? 'Give at least two answers' : twins ? 'Two answers are the same' : !closesAt || closesAt <= new Date() ? 'Choose when it closes' : null
  const change = (i: number, text: string) => setAnswers(answers.map((a, k) => (k === i ? text : a)))
  return (
    <div className="space-y-6 pb-2">
      <Field label="The question"><Textarea rows={2} value={question} maxLength={200} onChange={(e) => setQuestion(e.target.value)} className="!min-h-[4.5rem] text-lg font-[620]" placeholder="Should we put solar panels on the roofs?" /></Field>
      <Field label="What they should know first" optional hint="What it costs, who pays, and what happens if the answer is no."><Textarea rows={3} value={detail} maxLength={2000} onChange={(e) => setDetail(e.target.value)} /></Field>
      <Field label="Answers to choose from">
        <div className="space-y-2">
          {answers.map((a, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input aria-label={`Answer ${i + 1}`} value={a} maxLength={80} onChange={(e) => change(i, e.target.value)} />
              {answers.length > 2 && <IconButton icon={X} label={`Remove answer ${i + 1}`} size={40} onClick={() => setAnswers(answers.filter((_, k) => k !== i))} />}
            </div>
          ))}
          {answers.length < MOST && <Button size="s" tone="ghost" icon={Plus} onClick={() => setAnswers([...answers, ''])}>Another answer</Button>}
        </div>
      </Field>
      <Field label="Who may vote?"><Choice label="Who may vote" value={who} onChange={setWho} options={[{ value: 'flats', label: 'Every flat', sub: 'Any adult there, once per flat' }, { value: 'owners', label: 'Owners only', sub: 'For resolutions and big spending' }]} /></Field>
      <Field label="When do they see the count?"><Choice label="When do they see the count" value={show} onChange={setShow} options={[{ value: 'now', label: 'After they vote', sub: 'It keeps counting in the open' }, { value: 'later', label: 'When it closes', sub: 'So nobody follows the crowd' }]} /></Field>
      <Field label="Open for">
        <Chips<Until> label="Open for" value={until} onChange={setUntil} options={[{ value: '3', label: '3 days' }, { value: '7', label: 'A week' }, { value: '14', label: 'Two weeks' }, { value: 'pick', label: 'Until a day I choose' }]} />
        {until === 'pick' && <div className="mt-3 grid grid-cols-2 gap-3"><Input type="date" aria-label="Closing day" min={istDay()} value={day} onChange={(e) => setDay(e.target.value)} /><Input type="time" aria-label="Closing time" value={time} onChange={(e) => setTime(e.target.value)} /></div>}
      </Field>
      <Button size="l" full tone={missing ? 'slab' : 'enamel'} disabled={Boolean(missing)} onClick={() => setAsk(true)}>{missing ?? 'Send it to the flats'}</Button>
      <Confirm open={ask} onClose={() => setAsk(false)} tone="enamel" title={question} yes="Send it" busy={create.busy} onYes={() => void create.run({ question, detail, options: clean, ownersOnly: who === 'owners', hideUntilClosed: show === 'later', closesAt: closesAt! })}>
        <ul className="ruled my-1 rounded-2xl bg-slab/60 px-4">{clean.map((a) => <li key={a} className="py-2.5 font-[600]">{a}</li>)}</ul>
        <p className="mt-3 text-ink-2">{who === 'owners' ? 'Owners' : 'Residents'} get an alert now, and can vote until {closesAt && fmtWhen(closesAt)}. The question cannot be changed after this.</p>
      </Confirm>
    </div>
  )
}
