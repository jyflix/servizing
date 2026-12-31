import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useMe, useSociety } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Chips, Choice, Field, Input } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { relationWords, type Relation } from './words'

/** Asks the office to link a second flat to the same person. */
export function AnotherFlat({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useWords()
  return (
    <Sheet open={open} onClose={onClose} title={t('Your other flat', 'आपका दूसरा फ्लैट')} sub={t('The office checks it, usually the same day.', 'ऑफिस अक्सर उसी दिन जांच लेता है।')} width={440}>
      <AskForm onDone={onClose} />
    </Sheet>
  )
}

function AskForm({ onDone }: { onDone: () => void }) {
  const api = useApi()
  const me = useMe()
  const society = useSociety()
  const { t } = useWords()
  const towers = useQuery(api.auth.societyTowers.queryOptions({ societyId: society.id }, { staleTime: 10 * 60_000 }))
  const [tower, setTower] = useState<string | null>(null)
  const [number, setNumber] = useState('')
  const [relation, setRelation] = useState<Relation>('owner')
  const ask = useAct(api.auth.joinFlat.mutationOptions(), { touch: ['me', 'people'], feel: 'yes', quiet: true, done: t('Sent to the office', 'ऑफिस को भेज दिया'), onDone })
  const name = tower ?? towers.data?.[0]?.name ?? ''
  return (
    <form className="space-y-5 pb-2" onSubmit={(e) => { e.preventDefault(); void ask.run({ societyId: society.id, unitLabel: `${name}-${number.trim()}`, name: me.user.name, relation }) }}>
      {(towers.data?.length ?? 0) > 1 && <Field label={t('Tower', 'टावर')}><Chips label={t('Tower', 'टावर')} value={name} onChange={(v) => { setTower(v); ask.reset() }} options={towers.data!.map((x) => ({ value: x.name, label: x.name }))} /></Field>}
      <Field label={t('Flat number', 'फ्लैट नंबर')} error={ask.error}><Input value={number} onChange={(e) => { setNumber(e.target.value.replace(/[^0-9A-Za-z]/g, '')); ask.reset() }} inputMode="numeric" autoComplete="off" maxLength={6} autoFocus className="text-lg font-[680] t-num" /></Field>
      <Field label={t('You are its', 'वहां आप हैं')}><Choice<Relation> label={t('You are its', 'वहां आप हैं')} columns={3} value={relation} onChange={setRelation} options={(['owner', 'tenant', 'family'] as const).map((r) => ({ value: r, label: t(relationWords[r].en, relationWords[r].hi) }))} /></Field>
      <Button type="submit" size="l" full busy={ask.busy} disabled={!name || number.trim().length < 2}>{t('Ask the office', 'ऑफिस से पूछें')}</Button>
    </form>
  )
}
