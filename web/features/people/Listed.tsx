import { useState } from 'react'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { Switch } from '@/ui/Form'

/** Whether neighbours find me in the directory. */
export function Listed({ person: me }: { person: { id: string; inDirectory: boolean } }) {
  const api = useApi()
  const { t } = useWords()
  // Moves under the finger at once, and goes back if the office's server says no.
  const [want, setWant] = useState<boolean | null>(null)
  const set = useAct(api.people.setListed.mutationOptions(), { touch: ['people'], done: (_, i) => (i.listed ? t('Neighbours can find you now', 'अब पड़ोसी आपको ढूंढ सकते हैं') : t('You are off the list', 'आप सूची से हट गए')) })
  return (
    <div className="card px-4 py-2">
      <Switch
        checked={want ?? me.inDirectory}
        disabled={set.busy}
        onChange={(listed) => { setWant(listed); void set.run({ residentId: me.id, listed }).then(() => setWant(null)) }}
        label={t('Neighbours can find me', 'पड़ोसी मुझे ढूंढ सकते हैं')}
        sub={t('They see your name and flat. Never your number.', 'उन्हें नाम और फ्लैट दिखेगा, नंबर कभी नहीं।')}
      />
    </div>
  )
}
