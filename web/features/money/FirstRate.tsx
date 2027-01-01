import { useState } from 'react'
import { rupees } from '@shared/money'
import { useAct, useApi } from '@/lib/api'
import { Button } from '@/ui/Button'
import { Field } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { Effect, RateInput, toPaise, type Flat } from './ChangeRate'
import { type RatesData } from './rates'

/** Before the first bills go out the rate is only being set up. There is no year to compare it with, and nobody has to be told why. */
export function FirstRate({ open, onClose, rates, flats }: { open: boolean; onClose: () => void; rates: RatesData; flats: readonly Flat[] }) {
  return (
    <Sheet careful open={open} onClose={onClose} width={480} title="The rate for the first bills" sub="No bill has gone out yet, so nobody is told.">
      <RateForm rates={rates} flats={flats} onDone={onClose} />
    </Sheet>
  )
}

function RateForm({ rates: r, flats, onDone }: { rates: RatesData; flats: readonly Flat[]; onDone: () => void }) {
  const api = useApi()
  const [text, setText] = useState((r.perSqftPaise / 100).toFixed(2))
  const paise = toPaise(text)
  const save = useAct(api.billing.setFirstRate.mutationOptions(), { touch: ['billing', 'society'], feel: 'yes', done: (x) => `The first bills go out at ${rupees(x.perSqftPaise, { always2: true })} a square foot.`, onDone })
  return (
    <form
      className="space-y-6 pb-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (paise && !save.busy) void save.run({ perSqftPaise: paise })
      }}
    >
      <Field label="Upkeep, for each square foot every month"><RateInput value={text} onChange={setText} now={r.perSqftPaise} /></Field>
      {paise ? <Effect rates={r} flats={flats} to={paise} /> : null}
      <Button type="submit" size="l" full busy={save.busy} disabled={!paise}>{paise ? `Set it to ${rupees(paise, { always2: true })}` : 'Set the rate'}</Button>
    </form>
  )
}
