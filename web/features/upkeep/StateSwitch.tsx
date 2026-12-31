import { useState } from 'react'
import { useMe } from '@/app/me'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { toast } from '@/lib/toast'
import { Button } from '@/ui/Button'
import { Field, Textarea } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { PilotLamp } from './fittings'
import { useOnce } from './once'
import { STATES, stateFace, useUpkeepWords, type Detail, type State } from './words'

/** Three lamps, and only one of them is on. Touching another one is how the state of a machine is changed. */
export function StateSwitch({ machine: m, className }: { machine: Detail; className?: string }) {
  const { t } = useUpkeepWords()
  const me = useMe()
  const [asked, setAsked] = useState<State | null>(null)
  const may = (me.can('asset.manage') || me.can('upkeep.work')) && !m.archivedAt
  const tap = (s: State) => {
    if (s === m.status) return
    haptic('tap')
    // The crew may say that something is wrong. That it is right again is for the supervisor, who has looked at it.
    if (s === 'running' && !me.can('asset.manage')) return toast(t('Your supervisor marks it as running, after looking at it.', 'सुपरवाइज़र देखकर इसे चालू लिखेंगे।'))
    setAsked(s)
  }
  return (
    <>
      <div role="radiogroup" aria-label={t('State of the machine', 'मशीन की हालत')} className={cx('grid grid-cols-3 rounded-card bg-slab p-1.5', className)}>
        {STATES.map((s) => {
          const on = m.status === s
          return (
            <button key={s} type="button" role="radio" aria-checked={on} disabled={!may && !on} onClick={() => tap(s)} className={cx('flex min-h-[5.25rem] flex-col items-center justify-center gap-2 rounded-[0.9375rem] px-1 text-center transition-[background-color,transform] duration-100 enabled:active:scale-[0.97] disabled:opacity-60', on ? 'bg-card shadow-[0_1px_3px_rgb(0_0_0/0.14)]' : 'enabled:hover:bg-slab-2/60')}>
              <PilotLamp tone={stateFace[s].tone} lit={on} size={30} />
              <span className={cx('leading-tight', on ? 'font-[720]' : 'font-[560] text-ink-2')}>{t(stateFace[s].en, stateFace[s].hi)}</span>
            </button>
          )
        })}
      </div>
      <Sheet open={asked !== null} onClose={() => setAsked(null)} width={460} title={asked ? titleFor(asked, t) : ''} sub={asked === 'down' ? t('The supervisor and the admin are told at once.', 'सुपरवाइज़र और एडमिन को तुरंत खबर जाएगी।') : undefined}>
        {asked && <Change key={asked} machine={m} to={asked} onDone={() => setAsked(null)} />}
      </Sheet>
    </>
  )
}
const titleFor = (s: State, t: (en: string, hi: string) => string) =>
  ({ running: t('Is it running again?', 'क्या फिर चल रही है?'), attention: t('What needs attention?', 'किस पर ध्यान देना है?'), down: t('What has happened?', 'क्या हुआ है?') })[s]

function Change({ machine: m, to, onDone }: { machine: Detail; to: State; onDone: () => void }) {
  const api = useApi()
  const { t, lang } = useUpkeepWords()
  const [note, setNote] = useState(to === 'running' ? '' : m.note)
  const set = useOnce(api.assets.setStatus.mutationOptions(), { touch: ['assets', 'society'], feel: to === 'running' ? 'yes' : 'light', done: { running: t('Marked as running', 'चालू लिख दिया'), attention: t('Marked as needing attention', '"ध्यान देना है" लिख दिया'), down: t('Marked as not working', 'बंद लिख दिया') }[to], onDone })
  const need = to !== 'running'
  return (
    <form className="space-y-4 pb-2" onSubmit={(e) => { e.preventDefault(); if (!set.busy) void set.run({ assetId: m.id, status: to, note: note.trim() }) }}>
      {to === 'running' && m.note && <p className="rounded-card bg-slab/70 p-3.5 text-ink-2"><span className="block t-label">{t('It said until now', 'अब तक लिखा था')}</span><span className="block font-[600] text-ink">{m.note}</span></p>}
      <Field label={to === 'running' ? <>{t('What was done', 'क्या किया गया')} <span className="font-[450] text-ink-3">{t('if you like', 'चाहें तो')}</span></> : t('In a few words', 'कुछ शब्दों में')}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} lang={lang} placeholder={to === 'running' ? undefined : to === 'down' ? t('Such as: motor has burnt out', 'जैसे: मोटर जल गई') : t('Such as: seal is dripping', 'जैसे: सील टपक रही है')} />
      </Field>
      <Button type="submit" size="l" full tone={stateFace[to].tone === 'go' ? 'go' : stateFace[to].tone === 'bay' ? 'bay' : 'stop'} busy={set.busy} disabled={need && note.trim().length < 3}>{{ running: t('Yes, it is running', 'हां, चल रही है'), attention: t('It needs attention', 'ध्यान देना है'), down: t('It is not working', 'यह बंद है') }[to]}</Button>
    </form>
  )
}
