import { ArrowsClockwise, LinkSimple, UserMinus, UserPlus } from '@phosphor-icons/react'
import { useId, useState } from 'react'
import { phone as phoneRule } from '@shared/forms'
import { fmtPhone } from '@shared/format'
import { useAct, useApi, type Out } from '@/lib/api'
import { useNow } from '@/lib/hooks'
import { toast } from '@/lib/toast'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Field, Input, PhoneInput, useFields } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Row, Rows, Tile } from '@/ui/Surface'
import { useKnownPhone } from './InviteAdmin'
import { JoinLink, type Seat } from './JoinLink'
import { seen } from './words'

type Colleague = Out['org']['colleagues'][number]
const first = (name: string) => name.split(' ')[0]

/** Whoever is at head office alone is told what that means, before it happens. */
export function OnlyYou({ onAdd }: { onAdd: () => void }) {
  return (
    <section aria-label="Head office" className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card bg-bay-soft p-4 text-bay-text">
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="t-heading">Only you can open head office</h2>
        <p className="mt-1 max-w-[34rem] t-label">If your phone is lost or you forget your PIN, nobody else here can let you back in. Add one more person.</p>
      </div>
      <Button icon={UserPlus} onClick={onAdd} className="max-[480px]:w-full">Add a colleague</Button>
    </section>
  )
}

/** The people who open every society. */
export function Colleagues({ people, onAdd }: { people: Colleague[]; onAdd: () => void }) {
  const heading = useId()
  const now = useNow(60_000)
  const [open, setOpen] = useState<string | null>(null)
  return (
    <section aria-labelledby={heading}>
      <div className="flex items-center justify-between gap-3 px-1">
        <h2 id={heading} className="t-heading">Head office</h2>
        <Button size="s" tone="ghost" icon={UserPlus} onClick={onAdd} className="-mr-3.5 shrink-0">Add a colleague</Button>
      </div>
      <p className="mb-2.5 px-1 t-small text-ink-2">They open every society, the same as you.</p>
      <Rows>
        {people.map((p) => (
          <Row
            key={p.membershipId}
            lead={<Avatar name={p.name} size={42} />}
            title={p.name}
            sub={[p.title, p.you ? 'you' : p.lastSeenAt && `last here ${seen(p.lastSeenAt, now)}`].filter(Boolean).join(', ')}
            end={p.joining === 'joined' ? undefined : <Status tone={p.joining === 'invited' ? 'enamel' : 'stop'}>{p.joining === 'invited' ? 'Not opened yet' : 'Link ran out'}</Status>}
            onClick={p.you ? undefined : () => setOpen(p.membershipId)}
            chevron={!p.you}
          />
        ))}
      </Rows>
      <OneSheet person={people.find((p) => p.membershipId === open) ?? null} onClose={() => setOpen(null)} />
    </section>
  )
}

/** What one colleague can do for another: ring them, let them back in, or end their access. */
function OneSheet({ person, onClose }: { person: Colleague | null; onClose: () => void }) {
  const api = useApi()
  const [p, setKept] = useState(person)
  const [seat, setSeat] = useState<Seat | null>(null)
  const [ask, setAsk] = useState(false)
  if (person && person !== p) {
    setKept(person)
    if (person.membershipId !== p?.membershipId) setSeat(null)
  }
  const renew = useAct(api.org.inviteColleague.mutationOptions(), { touch: ['org'], feel: 'yes', onDone: setSeat })
  const remove = useAct(api.org.removeColleague.mutationOptions(), { touch: ['org'], onDone: () => { setAsk(false); onClose(); if (p) toast(`${first(p.name)} is off head office`, { tone: 'good' }) } })
  const close = () => {
    onClose()
    setTimeout(() => setSeat(null), 300)
  }
  return (
    <>
      <Sheet open={person !== null} onClose={close} title={seat ? `A new link for ${first(seat.name)}` : (p?.name ?? '')} sub={seat ? 'The one before it has stopped working.' : p && `${p.title ? `${p.title}, ` : ''}+91 ${fmtPhone(p.phone)}`}>
        {p && (seat ? (
          <div className="space-y-6 pb-2"><JoinLink seat={seat} society={null} /><Button tone="slab" full onClick={close}>Done</Button></div>
        ) : (
          <div className="space-y-4 pb-2">
            <CallButton phone={p.phone} name={p.name} full />
            <Rows className="!shadow-none ring-1 ring-line">
              <Row lead={<Tile icon={p.joining === 'invited' ? LinkSimple : ArrowsClockwise} tone="enamel" />} title={renew.busy ? 'Making it…' : 'Make a new joining link'} sub="For a lost phone or a forgotten PIN. Opening it signs them out everywhere else." onClick={() => void renew.run({ name: p.name, phone: p.phone })} chevron />
              <Row lead={<Tile icon={UserMinus} tone="stop" />} title="Take them off head office" sub="What they are in a society itself stays as it is." onClick={() => setAsk(true)} chevron />
            </Rows>
          </div>
        ))}
      </Sheet>
      <Confirm open={ask} onClose={() => setAsk(false)} title={p ? `Take ${p.name} off head office?` : ''} body="They are signed out at once, and no society opens for them from here any more." yes="Take them off" busy={remove.busy} onYes={() => p && void remove.run({ membershipId: p.membershipId })} />
    </>
  )
}

/** One more person for head office. It ends with the link that lets them in. */
export function AddColleague({ open, onClose, people }: { open: boolean; onClose: () => void; people: Colleague[] }) {
  const api = useApi()
  const [seat, setSeat] = useState<Seat | null>(null)
  const [tried, setTried] = useState(false)
  const f = useFields({ name: '', phone: '' })
  const invite = useAct(api.org.inviteColleague.mutationOptions(), { touch: ['org'], feel: 'yes', quiet: true, open })
  const digits = phoneRule.safeParse(f.v.phone).data
  const here = people.find((p) => p.phone === digits)
  const known = useKnownPhone(f.v.phone)
  const badName = f.v.name.trim().length < 2 && !known
  const close = () => {
    onClose()
    setTimeout(() => setSeat(null), 300)
  }
  const submit = async () => {
    setTried(true)
    if (badName || !digits || here) return
    const made = await invite.run({ name: f.v.name.trim() || known!.name, phone: f.v.phone })
    if (!made || invite.left()) return
    setSeat(made)
    setTried(false)
    f.reset()
  }
  return (
    <Sheet open={open} onClose={close} title={seat ? `${first(seat.name)} is at head office now` : 'Someone for head office'} sub={seat ? undefined : 'They see and change everything in every society, the same as you.'}>
      {seat ? (
        <div className="space-y-6 pb-2"><JoinLink seat={seat} society={null} /><Button tone="slab" full onClick={close}>Done</Button></div>
      ) : (
        <form className="space-y-4 pb-2" onSubmit={(e) => { e.preventDefault(); void submit() }}>
          <Field label="Mobile number" error={tried && !digits ? 'Enter a 10-digit mobile number.' : here ? (here.you ? 'That is your own number.' : `${here.name} is at head office already.`) : invite.error} hint={known ? `${known.name} runs ${known.runs.join(' and ')}. They will see the others as well.` : undefined}>
            <PhoneInput {...f.bind('phone')} autoFocus />
          </Field>
          <Field label="Name" error={tried && badName ? 'Enter a name.' : null}>
            <Input {...f.bind('name')} autoComplete="off" placeholder={known?.name} />
          </Field>
          <Button type="submit" size="l" full busy={invite.busy}>Add to head office</Button>
        </form>
      )}
    </Sheet>
  )
}
