import { useState } from 'react'
import { Chips, Field, Textarea } from '@/ui/Form'
import { Confirm } from '@/ui/Sheet'

/** A no needs a reason the family can live with. The usual ones are a tap; anything else can be typed. */
export function AskWhy({ open, onClose, title, body, reasons, yes, busy, onYes }: { open: boolean; onClose: () => void; title: string; body?: string; reasons: string[]; yes: string; busy: boolean; onYes: (reason: string) => void }) {
  const [why, setWhy] = useState('')
  const [short, setShort] = useState(false)
  return (
    <Confirm open={open} onClose={onClose} title={title} body={body} yes={yes} busy={busy} onYes={() => (why.trim().length > 2 ? onYes(why.trim()) : setShort(true))}>
      <Field label="Tell them why" className="mt-4" error={short && why.trim().length <= 2 ? 'Write a few words, so the family knows.' : null}>
        <Chips label="Usual reasons" value={why} onChange={setWhy} options={reasons.map((r) => ({ value: r, label: r }))} className="mb-3 [&>button]:whitespace-normal [&>button]:text-left" />
        <Textarea rows={2} maxLength={160} value={why} onChange={(e) => setWhy(e.target.value)} className="!min-h-[4.5rem]" aria-label="Reason" />
      </Field>
    </Confirm>
  )
}
