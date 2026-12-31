import { useState } from 'react'
import { fmtDate } from '@shared/time'
import type { Out } from '@/lib/api'
import { Sheet } from '@/ui/Sheet'
import { appAddress, SendMessage } from './share'
import { first } from './words'

type Invite = Out['people']['inviteResident']
/** A link that signs one person in, once. Made when asked for, and shown only here. */
export function InviteSheet({ link, onClose }: { link: Invite | null; onClose: () => void }) {
  const [kept, setKept] = useState(link)
  if (link && link !== kept) setKept(link)
  const url = kept ? `${appAddress()}/join/${kept.token}` : ''
  return (
    <Sheet open={Boolean(link)} onClose={onClose} title={kept ? `Send this to ${first(kept.name)}` : ''} sub={kept ? `It opens ${kept.unit} once, for one person, until ${fmtDate(kept.expiresAt)}. Any earlier link has stopped working.` : undefined} width={480}>
      {kept && <div className="pb-2"><SendMessage phone={kept.phone} copy={url} text={`Hello ${first(kept.name)}, this is your link to ${kept.society} for ${kept.unit}. Open it on your phone to answer the gate, see bills and raise complaints:\n${url}\n\nIt works once, until ${fmtDate(kept.expiresAt)}.`} /></div>}
    </Sheet>
  )
}
