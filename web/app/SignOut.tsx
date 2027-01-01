import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { stopCalling, useCall } from '@/features/care/calling'
import { forgetHelpLines } from '@/features/care/NotSent'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { session } from '@/lib/session'
import { Confirm } from '@/ui/Sheet'
import { useMeQuery } from './me'
import { usePush } from './push'

/** What somebody has to know before they leave: a call for help that is still on its way ends with the session, and without a PIN or codes they do not get back in alone. */
type Why = 'unsent' | 'locked'

/** Leaving silences the phone as well. Whoever signs in on it next must not hear about somebody else's flat. */
export function useSignOut() {
  const api = useApi()
  const { data } = useQuery(api.auth.status.queryOptions(undefined, { staleTime: Infinity }))
  const { data: me } = useMeQuery()
  const push = usePush(data?.pushKey)
  const [busy, setBusy] = useState(false)
  const unsent = useCall() !== null
  const [asked, ask] = useState(false)
  const why: Why | null = unsent ? 'unsent' : data && !data.canSendCodes && me?.hats.length && !me.user.hasPin ? 'locked' : null
  const logout = useAct(api.auth.logout.mutationOptions(), {
    feel: 'none',
    always: () => {
      session.keep(null)
      stopCalling()
      forgetHelpLines()
      window.location.assign('/login')
    },
  })
  const leave = async () => {
    setBusy(true)
    await push.turnOff().catch(() => {})
    await logout.run()
    setBusy(false)
  }
  return { busy, run: () => (why ? ask(true) : void leave()), /** For `LeaveAnyway`, which has to stand beside the button. */ sure: { why, open: asked && why !== null, busy, onClose: () => ask(false), onYes: () => void leave() } }
}

export function LeaveAnyway({ why, ...rest }: ReturnType<typeof useSignOut>['sure']) {
  const { t } = useWords()
  const [title, body] =
    why === 'locked'
      ? [t('You have no PIN yet', 'आपका PIN अभी नहीं बना है'), t('Only a new joining link from the office would let you in again.', 'दोबारा साइन इन करने के लिए ऑफिस से नया लिंक लेना पड़ेगा।')]
      : [t('Your SOS has not been sent yet', 'आपका SOS अभी नहीं भेजा गया'), t('If you sign out, this phone stops trying and nobody is told.', 'साइन आउट करने पर यह फ़ोन कोशिश बंद कर देगा और किसी को खबर नहीं जाएगी।')]
  return <Confirm {...rest} title={title} body={body} yes={t('Sign out all the same', 'फिर भी साइन आउट करें')} />
}
