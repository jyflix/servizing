import { looksLikeAccount, looksLikeIfsc, upiLink } from '@shared/billing'
import { Field, Input } from '@/ui/Form'
import { Qr } from '@/ui/Qr'
import { Changes, Group, useDraft, useSave, type Saved } from './frame'

const looksRight = (id: string) => /^[\w.-]{2,64}@[a-z][a-z0-9]{1,63}$/i.test(id)

/** Where the money goes. A wrong letter here sends a month of bills to a stranger, so it can be tried before it is saved. */
export function Pay({ saved: { settings: s } }: { saved: Saved }) {
  const d = useDraft({ upiId: s.billing.upiId, payee: s.billing.payee, account: s.billing.bank?.account ?? '', ifsc: s.billing.bank?.ifsc ?? '' })
  const save = useSave(s, d.undo)
  const { v, set } = d
  const id = v.upiId.trim()
  const wrong = id && !looksRight(id) ? 'A UPI ID looks like name@bank.' : null
  const account = v.account.replace(/\D/g, '')
  const ifsc = v.ifsc.trim().toUpperCase()
  const badAccount = account && !looksLikeAccount(account) ? 'An account number has 9 to 18 digits.' : ifsc && !account ? 'Enter the account number as well.' : null
  const badIfsc = ifsc && !looksLikeIfsc(ifsc) ? 'An IFSC has 11 characters, such as SBIN0001234.' : account && !ifsc ? 'Enter the IFSC as well. It is on the cheque book.' : null
  const bank = account && ifsc ? { account, ifsc } : null
  const some = Boolean(id || bank)
  const [first] = upiLink({ upiId: id, payee: v.payee.trim() || 'Society' }, 100, '', '').split('&am=')
  return (
    <Group
      title="How residents pay"
      line="Every bill and the payment page send money straight to the society's own account. The app never holds it."
      dirty={d.dirty} busy={save.busy} error={save.error} ready={!wrong && !badAccount && !badIfsc && (!some || Boolean(v.payee.trim()))}
      onUndo={() => { d.undo(); save.reset() }}
      onSave={() => save.run({ billing: { ...s.billing, upiId: id, payee: v.payee.trim(), bank } })}
      review={{
        title: some ? 'Send every payment here?' : 'Take these away?',
        yes: some ? 'Yes, save it' : 'Take them away',
        body: (
          <>
            <Changes list={[...(d.changed('upiId') ? [{ label: 'UPI ID', from: s.billing.upiId || 'none', to: id || 'none' }] : []), ...(d.changed('payee') ? [{ label: 'Name on the account', from: s.billing.payee || 'none', to: v.payee.trim() || 'none' }] : []), ...(d.changed('account') || d.changed('ifsc') ? [{ label: 'Bank account', from: s.billing.bank ? `${s.billing.bank.account}, ${s.billing.bank.ifsc}` : 'none', to: bank ? `${bank.account}, ${bank.ifsc}` : 'none' }] : [])]} />
            <p className="mt-3 text-ink-2">{some ? 'It counts from the next payment. Money already sent to the old account is not affected.' : 'Residents will only be able to pay at the office.'}</p>
          </>
        ),
      }}
    >
      <div className="grid items-start gap-6 @min-[40rem]:grid-cols-[minmax(0,1fr)_auto]">
        <div className="@container space-y-4">
          <Field label="UPI ID" error={wrong} hint="From the society's own bank account"><Input value={v.upiId} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => set('upiId', e.target.value)} placeholder="society@bank" /></Field>
          <Field label="Name on the account" hint="Exactly as the bank writes it. People look for it before they pay." error={some && !v.payee.trim() ? 'Enter the name, so people know who they are paying.' : null}><Input value={v.payee} maxLength={60} autoComplete="off" onChange={(e) => set('payee', e.target.value)} /></Field>
          <div className="grid gap-4 @min-[25rem]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Field label="Account number" error={badAccount} hint="For people who pay from their bank" optional><Input value={v.account} inputMode="numeric" maxLength={24} autoComplete="off" className="t-num" onChange={(e) => set('account', e.target.value)} /></Field>
            <Field label="IFSC" error={badIfsc} optional><Input value={v.ifsc} maxLength={11} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="uppercase" onChange={(e) => set('ifsc', e.target.value)} /></Field>
          </div>
        </div>
        {id && !wrong && (
          <div className="flex items-center gap-4 @min-[40rem]:w-52 @min-[40rem]:flex-col @min-[40rem]:items-start">
            <Qr text={`${first}&cu=INR`} size={140} label="A payment code for this UPI ID" />
            <p className="t-small text-ink-2">Scan this with your own phone before you save. The name that comes up has to be the society's.</p>
          </div>
        )}
      </div>
    </Group>
  )
}
