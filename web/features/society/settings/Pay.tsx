import { upiLink } from '@shared/billing'
import { Field, Input } from '@/ui/Form'
import { Qr } from '@/ui/Qr'
import { Changes, Group, useDraft, useSave, type Saved } from './frame'

const looksRight = (id: string) => /^[\w.-]{2,64}@[a-z][a-z0-9]{1,63}$/i.test(id)

/** Where the money goes. A wrong letter here sends a month of bills to a stranger, so it can be tried before it is saved. */
export function Pay({ saved: { settings: s } }: { saved: Saved }) {
  const d = useDraft({ upiId: s.billing.upiId, payee: s.billing.payee })
  const save = useSave(d.undo)
  const { v, set } = d
  const id = v.upiId.trim()
  const wrong = id && !looksRight(id) ? 'A UPI ID looks like name@bank.' : null
  const [first] = upiLink({ upiId: id, payee: v.payee.trim() || 'Society' }, 100, '', '').split('&am=')
  return (
    <Group
      title="How residents pay"
      line="Every bill and the payment page send money straight to this UPI ID. The app never holds it."
      dirty={d.dirty} busy={save.busy} error={save.error} ready={!wrong && (!id || Boolean(v.payee.trim()))}
      onUndo={() => { d.undo(); save.reset() }}
      onSave={() => save.run({ billing: { ...s.billing, upiId: id, payee: v.payee.trim() } })}
      review={{
        title: id ? 'Send every payment here?' : 'Take UPI away?',
        yes: id ? 'Yes, save it' : 'Take it away',
        body: (
          <>
            <Changes list={[...(d.changed('upiId') ? [{ label: 'UPI ID', from: s.billing.upiId || 'none', to: id || 'none' }] : []), ...(d.changed('payee') ? [{ label: 'Name on the account', from: s.billing.payee || 'none', to: v.payee.trim() || 'none' }] : [])]} />
            <p className="mt-3 text-ink-2">{id ? 'It counts from the next payment. Money already sent to the old ID is not affected.' : 'Residents will only be able to pay at the office.'}</p>
          </>
        ),
      }}
    >
      <div className="grid items-start gap-6 min-[620px]:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-4">
          <Field label="UPI ID" error={wrong} hint="From the society's own bank account"><Input value={v.upiId} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => set('upiId', e.target.value)} placeholder="society@bank" /></Field>
          <Field label="Name on the account" hint="Exactly as the bank writes it. People look for it before they pay." error={id && !v.payee.trim() ? 'Enter the name, so people know who they are paying.' : null}><Input value={v.payee} maxLength={60} autoComplete="off" onChange={(e) => set('payee', e.target.value)} /></Field>
        </div>
        {id && !wrong && (
          <div className="flex items-center gap-4 min-[620px]:w-52 min-[620px]:flex-col min-[620px]:items-start">
            <Qr text={`${first}&cu=INR`} size={140} label="A payment code for this UPI ID" />
            <p className="t-small text-ink-2">Scan this with your own phone before you save. The name that comes up has to be the society's.</p>
          </div>
        )}
      </div>
    </Group>
  )
}
