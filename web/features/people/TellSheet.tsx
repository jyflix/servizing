import { Copy, PhoneCall, WhatsappLogo } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import { fmtPhone } from '@shared/format'
import { useMe, useSociety } from '@/app/me'
import { useDraft } from '@/features/community/useDraft'
import { buttonClass, Button } from '@/ui/Button'
import { Chips, Field, Textarea } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import type { Flat } from './FlatPage'
import { useCopy, whatsapp } from './share'
import { first } from './words'

interface Someone {
  id: string
  label: string
  name: string
  phone: string
  lines: string[]
}

/** Passes on a message: to someone in the flat, to the crew on their complaint, or to the guard at the gate. */
export function TellSheet({ open, onClose, flat }: { open: boolean; onClose: () => void; flat: Flat }) {
  const society = useSociety()
  const people: Someone[] = [
    ...flat.people
      .filter((p) => p.phone && !p.child)
      .map((p) => ({ id: p.id, label: first(p.name), name: first(p.name), phone: p.phone!, lines: ['Please call the office when you are free.', 'A parcel is waiting for you at the gate.', 'Our crew is on the way to your flat.', 'Your visitor is with us at the front desk.', 'Water is leaking into the flat below. Please check your bathrooms.'] })),
    ...(flat.tickets ?? []).filter((x, i, all) => x.assignee && all.findIndex((y) => y.assignee?.id === x.assignee!.id) === i).map((x) => ({ id: x.assignee!.id, label: `${first(x.assignee!.name)}, on “${x.title}”`, name: first(x.assignee!.name), phone: x.assignee!.phone, lines: [`Please call ${flat.label} before you go up.`, `Somebody is at home in ${flat.label} now.`, `${flat.label} asks when you will come.`] })),
    ...(society.gatePhone ? [{ id: 'gate', label: 'The guard at the gate', name: '', phone: society.gatePhone, lines: [`A guest is coming to ${flat.label}. Please let them in.`, `Keep parcels for ${flat.label} at the gate today.`, `Movers are coming to ${flat.label} today.`] }] : []),
  ]
  return people.length ? <Tell key={String(open)} open={open} onClose={onClose} flat={flat} people={people} /> : null
}

function Tell({ open, onClose, flat, people }: { open: boolean; onClose: () => void; flat: Flat; people: Someone[] }) {
  const me = useMe()
  const society = useSociety()
  const copy = useCopy()
  const [picked, setPicked] = useState('')
  const [{ id, text }, keep, sent] = useDraft(`tell-${flat.id}`, { id: people[0]!.id, text: '' })
  const setText = (words: string) => keep({ text: words })
  const box = useRef<HTMLDivElement>(null)
  const to = people.find((p) => p.id === id) ?? people[0]!
  const gate = to.id === 'gate'
  const write = (line: string) => {
    setPicked(line)
    setText(gate ? line : `${to.name}, ${line.startsWith(flat.label) ? line : line.charAt(0).toLowerCase() + line.slice(1)}\n\n${me.user.name}, ${society.name} front desk`)
    // What will be sent has to be seen first, and the list above it is long.
    requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Let someone know"
      sub={`About ${flat.label}`}
      width={500}
      footer={
        <div className="grid grid-cols-[1fr_auto] gap-2.5">
          {gate ? (
            <a href={`tel:+91${to.phone}`} className={buttonClass('go', 'l')}><PhoneCall size={24} weight="bold" aria-hidden />Call the gate and tell them</a>
          ) : (
            <a href={text.trim() ? whatsapp(to.phone, text) : undefined} aria-disabled={!text.trim()} target="_blank" rel="noreferrer" onClick={() => { sent(); onClose() }} className={`${buttonClass('go', 'l')} aria-disabled:pointer-events-none aria-disabled:opacity-45`}><WhatsappLogo size={24} weight="bold" aria-hidden />Send on WhatsApp</a>
          )}
          <Button tone="slab" size="l" icon={Copy} disabled={!text.trim()} onClick={() => void copy(text)}>Copy</Button>
        </div>
      }
    >
      <div className="space-y-5">
        <Field label="Who">
          <Chips label="Who" value={to.id} onChange={(v) => { setPicked(''); keep({ id: v, text: '' }) }} options={people.map((p) => ({ value: p.id, label: p.label }))} className="[&_button]:max-w-full [&_button]:whitespace-normal [&_button]:text-left" />
        </Field>
        <a href={`tel:+91${to.phone}`} className="flex min-h-14 items-center gap-3 rounded-control bg-go-soft px-4 font-[640] text-go-text active:scale-[0.99]">
          <PhoneCall size={24} weight="fill" aria-hidden />
          <span className="flex-1">{gate ? 'The main gate' : `Call ${to.name}`}</span>
          <span className="select-all text-lg t-num">{fmtPhone(to.phone)}</span>
        </a>
        <Field label={gate ? 'What to say' : 'Or send a message'}>
          <Chips label="Usual messages" value={picked} onChange={write} options={to.lines.map((l) => ({ value: l, label: l }))} className="[&_button]:max-w-full [&_button]:whitespace-normal [&_button]:py-2 [&_button]:text-left" />
          <div ref={box} className="scroll-mb-4 pt-3"><Textarea value={text} onChange={(e) => { setText(e.target.value); setPicked('') }} placeholder="Or write it yourself" maxLength={400} aria-label="Message" /></div>
        </Field>
      </div>
    </Sheet>
  )
}
