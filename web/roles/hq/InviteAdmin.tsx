import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { phone as phoneRule } from '@shared/forms'
import { useAct, useApi } from '@/lib/api'
import { Button } from '@/ui/Button'
import { Field, Input, PhoneInput, useFields } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { JoinLink, type Seat } from './JoinLink'

/** Makes somebody the admin of a society and gives back the link that lets them in. */
export function InviteSheet({ society, onClose }: { society: { id: string; name: string } | null; onClose: () => void }) {
  // Kept while the sheet slides away, so its words do not vanish first.
  const [kept, setKept] = useState(society)
  const [seat, setSeat] = useState<Seat | null>(null)
  const f = useFields({ name: '', phone: '' })
  if (society && society !== kept) {
    setKept(society)
    if (society.id !== kept?.id) f.reset()
  }
  const close = () => {
    onClose()
    setTimeout(() => setSeat(null), 300)
  }
  return (
    <Sheet open={Boolean(society)} onClose={close} title={seat ? `${seat.name.split(' ')[0]} runs ${kept?.name} now` : `An admin for ${kept?.name ?? ''}`} sub={seat ? undefined : 'They see and change everything in this one society, and nothing in the others.'}>
      {kept && (seat ? <div className="space-y-6 pb-2"><JoinLink seat={seat} society={kept.name} /><Button tone="slab" full onClick={close}>Done</Button></div> : <InviteForm society={kept} fields={f} onDone={(s) => { setSeat(s); f.reset() }} />)}
    </Sheet>
  )
}

/** Who that number already belongs to, so that nobody is invited twice under two names. */
export function useKnownPhone(phone: string): { name: string; runs: string[] } | null {
  const api = useApi()
  const admins = useQuery(api.org.admins.queryOptions())
  const digits = phoneRule.safeParse(phone)
  if (!digits.success) return null
  const theirs = admins.data?.flatMap((s) => s.admins.filter((a) => a.phone === digits.data && a.status === 'active').map((a) => ({ name: a.name, society: s.society }))) ?? []
  return theirs[0] ? { name: theirs[0].name, runs: theirs.map((x) => x.society) } : null
}

function InviteForm({ society, fields: f, onDone }: { society: { id: string; name: string }; fields: ReturnType<typeof useFields<{ name: string; phone: string }>>; onDone: (seat: Seat) => void }) {
  const api = useApi()
  const [tried, setTried] = useState(false)
  const invite = useAct(api.org.inviteAdmin.mutationOptions(), { touch: ['org'], feel: 'yes', quiet: true })
  const known = useKnownPhone(f.v.phone)
  const already = known?.runs.includes(society.name)
  const badName = f.v.name.trim().length < 2 && !known
  const badPhone = !phoneRule.safeParse(f.v.phone).success
  const submit = async () => {
    setTried(true)
    if (badName || badPhone || already) return
    const seat = await invite.run({ societyId: society.id, name: f.v.name.trim() || known!.name, phone: f.v.phone })
    if (seat && !invite.left()) onDone(seat)
  }
  return (
    <form className="space-y-4 pb-2" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Field label="Mobile number" error={tried && badPhone ? 'Enter a 10-digit mobile number.' : already ? `${known!.name} already runs ${society.name}.` : invite.error} hint={known ? `${known.name} runs ${known.runs.join(' and ')}. They will get ${society.name} as well.` : undefined}>
        <PhoneInput {...f.bind('phone')} autoFocus />
      </Field>
      <Field label="Name" error={tried && badName ? 'Enter a name.' : null}>
        <Input {...f.bind('name')} autoComplete="off" placeholder={known?.name} />
      </Field>
      <Button type="submit" size="l" full busy={invite.busy}>Make them the admin</Button>
    </form>
  )
}
