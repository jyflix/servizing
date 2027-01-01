import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { isSignedOut, useApi, useApiClient } from '@/lib/api'
import { sayHere, useWords } from '@/lib/i18n'
import { refresh } from '@/lib/refresh'
import { toast } from '@/lib/toast'
import { calling, callsOf, openLine } from './calling'

/** Long enough to be read by somebody who has just been in trouble. */
const READ_MS = 15_000

export const sayCalled = () => toast(sayHere('Help has been called', 'मदद बुला ली गई है'), { tone: 'good' })

/**
 * Gives calls for help their way to the server. It stands above every page, and is there before it is known who has opened the app: a call
 * that could not be sent goes on from any page, and from the one that says the society cannot be reached.
 */
export function useCallLine(who: string | undefined, signedOut: boolean): void {
  const api = useApi()
  const client = useApiClient()
  const cache = useQueryClient()
  const { time } = useWords()
  useEffect(
    () =>
      openLine({
        raise: ({ kind, role, unitId, tap }) =>
          client.care.raiseSos.mutate({ kind, role, unitId }, { context: { tap } }).catch((e: unknown) => {
            // Signed out from another phone. This one learns it here, and opens the page where one can sign in, with the numbers to call.
            if (isSignedOut(e)) void cache.invalidateQueries({ queryKey: api.me.get.queryKey() })
            throw e
          }),
        arrived: (alert) => {
          // From the answer itself, so that it stands there even if the line is dead again before anything else can be asked. What this
          // person had called for before is over with it, wherever that was.
          cache.setQueryData(api.care.mySos.queryKey(), (old) => ({ now: old?.now ?? alert.createdAt, ended: old?.ended ?? null, places: old?.places ?? [], open: [alert, ...(old?.open ?? []).filter((a) => a.id !== alert.id && !(a.own && alert.own))] }))
          const inside = cache.getQueryData(api.me.get.queryKey()) !== undefined
          refresh(cache, inside ? ['care'] : undefined)
          if (alert.again) toast(sayHere('Everyone has been alerted again', 'सबको फिर से खबर दी गई है'), { tone: 'good' })
          else if (!inside || !location.pathname.endsWith('/sos')) sayCalled()
        },
      }),
    [api, client, cache],
  )
  useEffect(() => {
    if (signedOut) {
      const lost = calling()
      callsOf(null)
      if (lost) toast(sayHere('Your SOS was not sent, because you are signed out. Please phone for help.', 'आपका SOS नहीं भेजा गया, क्योंकि आप साइन आउट हैं। मदद के लिए फ़ोन करें।'), { tone: 'bad', ms: READ_MS })
    } else if (who) {
      const at = callsOf(who)
      if (at) toast(sayHere(`Your SOS of ${time(at)} was not sent. Nobody was told.`, `${time(at)} का आपका SOS नहीं भेजा गया। किसी को खबर नहीं गई।`), { tone: 'bad', ms: READ_MS })
    }
  }, [who, signedOut]) // eslint-disable-line react/exhaustive-deps
}
