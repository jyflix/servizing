import { CrownSimple, IdentificationBadge, Link as LinkIcon, PencilSimple, SignOut, UserPlus } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { fmtPhone } from '@shared/format'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useAct, useApi, type Out } from '@/lib/api'
import { useParam } from '@/lib/nav'
import { Avatar } from '@/ui/Avatar'
import { Button, ButtonLink } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Tag } from '@/ui/Lamp'
import { Menu } from '@/ui/Menu'
import { Confirm } from '@/ui/Sheet'
import { Section } from '@/ui/Surface'
import type { Flat } from './FlatPage'
import { InviteSheet } from './InviteSheet'
import { MoveOutSheet } from './MoveOutSheet'
import { PersonSheet } from './PersonSheet'
import { claims, first, relationWords } from './words'

export type FlatPerson = Flat['people'][number]

/** Who lives behind this door, and an owner who lives elsewhere. Everything the office can do for each is on their line. */
export function FlatPeople({ flat }: { flat: Flat }) {
  const base = useBase()
  const manage = useMe().can('people.manage')
  const [edit, setEdit] = useState<FlatPerson | 'new' | null>(null)
  const [leaving, setLeaving] = useState<string[] | null>(null)
  const [move, setMove] = useParam('move')
  // A finished moving permit leads straight here: everyone who lives in the flat is leaving.
  useEffect(() => {
    if (move !== 'out') return
    setLeaving(flat.people.filter((p) => p.livesHere).map((p) => p.id))
    setMove(null)
  }, [move]) // eslint-disable-line react/exhaustive-deps
  const here = flat.people.filter((p) => p.livesHere)
  const away = flat.people.filter((p) => !p.livesHere)
  const line = (p: FlatPerson) => <PersonLine key={p.id} person={p} flat={flat} manage={manage} onEdit={() => setEdit(p)} onLeave={() => setLeaving([p.id])} />
  return (
    <Section
      title={here.length ? 'Who lives here' : 'Nobody lives here'}
      action={manage ? (
        <span className="flex gap-2">
          {here.length > 0 && <Button size="s" tone="ghost" icon={SignOut} className="max-[619px]:hidden" onClick={() => setLeaving(here.map((p) => p.id))}>Moving out</Button>}
          <Button size="s" tone="slab" icon={UserPlus} onClick={() => setEdit('new')}>Add</Button>
        </span>
      ) : undefined}
    >
      {flat.waiting.map((w) => (
        <div key={w.id} className="mb-3 flex flex-wrap items-center gap-3 rounded-card bg-bay-soft p-4 text-bay-text">
          <p className="min-w-0 flex-1 basis-56"><span className="font-[700]">{w.name} has asked to join</span><span className="block t-label">{first(w.name)} {claims[w.relation]}.</span></p>
          <ButtonLink to={`${base}/requests?id=${w.id}`} tone="bay" size="s">Answer</ButtonLink>
        </div>
      ))}
      {here.length ? <ul className="card @container ruled">{here.map(line)}</ul> : (
        <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="min-w-0 flex-1 basis-60 text-ink-2">When a family moves in, add them here. They can answer the gate the same minute.</p>
          {manage && <Button icon={UserPlus} onClick={() => setEdit('new')}>Add someone</Button>}
        </div>
      )}
      {away.length > 0 && (
        <>
          <h3 className="mb-2 mt-5 px-1 t-label text-ink-2">Linked to the flat, living elsewhere</h3>
          <ul className="card @container ruled">{away.map(line)}</ul>
        </>
      )}
      {/* On a phone there is no room for this beside the heading. */}
      {manage && here.length > 0 && <Button full tone="slab" icon={SignOut} className="mt-3 min-[620px]:hidden" onClick={() => setLeaving(here.map((p) => p.id))}>They are moving out</Button>}
      <PersonSheet open={edit !== null} onClose={() => setEdit(null)} person={edit === 'new' ? null : edit} flat={flat} />
      <MoveOutSheet leaving={leaving} onClose={() => setLeaving(null)} flat={flat} />
    </Section>
  )
}

function PersonLine({ person: p, flat, manage, onEdit, onLeave }: { person: FlatPerson; flat: Flat; manage: boolean; onEdit: () => void; onLeave: () => void }) {
  const api = useApi()
  const me = useMe()
  const [link, setLink] = useState<Out['people']['inviteResident'] | null>(null)
  const [seat, setSeat] = useState(false)
  const invite = useAct(api.people.inviteResident.mutationOptions(), { onDone: setLink })
  const main = useAct(api.people.updateResident.mutationOptions(), { touch: ['people'], done: `${first(p.name)} is the main contact now` })
  const committee = useAct(api.people.setCommittee.mutationOptions(), { touch: ['people'], done: (_, i) => (i.on ? `${first(p.name)} is on the committee` : `${first(p.name)} is off the committee`), onDone: () => setSeat(false) })
  const app = p.child ? '' : p.onApp ? 'Uses the app' : p.phone ? 'Has not signed in yet' : 'No mobile number'
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Avatar name={p.name} size={44} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-[640] leading-snug [overflow-wrap:anywhere]">{p.name}</span>
          {p.primary && <Tag tone="enamel">Main contact</Tag>}
          {p.committee && <Tag tone="bay">Committee</Tag>}
          {p.senior && <Tag>Senior</Tag>}
        </p>
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 t-small text-ink-2">
          {p.phone && <span className="select-all text-[0.9375rem] font-[600] text-ink t-num">{fmtPhone(p.phone)}</span>}
          <span>{[p.child ? 'Child' : relationWords[p.relation].en, app].filter(Boolean).join('. ')}</span>
        </p>
      </div>
      {manage && p.phone && !p.onApp && <Button size="s" tone="slab" icon={LinkIcon} busy={invite.busy} onClick={() => void invite.run({ residentId: p.id })} className="@max-[30rem]:hidden">Joining link</Button>}
      <CallButton phone={p.phone} name={p.name} />
      {manage && (
        <Menu
          label={`More about ${p.name}`}
          items={[
            { label: 'Change details', icon: PencilSimple, onClick: onEdit },
            { label: p.onApp ? 'Send a new joining link' : 'Send the joining link', icon: LinkIcon, hidden: !p.phone, onClick: () => void invite.run({ residentId: p.id }) },
            { label: 'Make the main contact', icon: IdentificationBadge, hidden: p.primary || p.child || !p.livesHere, onClick: () => void main.run({ residentId: p.id, primary: true }) },
            { label: p.committee ? 'Take off the committee' : 'Put on the committee', icon: CrownSimple, hidden: !me.can('society.settings') || !p.phone || p.child, onClick: () => setSeat(true) },
            { label: p.livesHere ? 'Moved out' : 'No longer linked', icon: SignOut, tone: 'stop', onClick: onLeave },
          ]}
        />
      )}
      <InviteSheet link={link} onClose={() => setLink(null)} />
      <Confirm
        open={seat}
        onClose={() => setSeat(false)}
        tone="enamel"
        title={p.committee ? `Take ${first(p.name)} off the committee?` : `Put ${first(p.name)} on the committee?`}
        body={p.committee ? 'They go back to seeing their own flat only. What they approved before stays approved.' : `They will see the society's money, complaints without names, and can approve spending. ${flat.label} stays theirs as before.`}
        yes={p.committee ? 'Take off' : 'Put on'}
        busy={committee.busy}
        onYes={() => void committee.run({ residentId: p.id, on: !p.committee })}
      />
    </li>
  )
}
