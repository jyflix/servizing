import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { splitHats } from '@shared/links'
import { roleInfo } from '@shared/roles'
import { useRinging } from '@/features/gate/ringing'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { useGo, useNavigateHere } from '@/lib/nav'
import { session } from '@/lib/session'
import { toast } from '@/lib/toast'
import { leads } from './leads'
import { useMe, useMeQuery, useOneRoleOnly } from './me'

/** What the address keeps of a link that is for another role. */
export interface Meant {
  meant: string
}

/** Opens a link from a message. With one for another role they stay where they are, and `OtherRole` says whose it is. */
export function useFollow(): (link: string) => void {
  const me = useMe()
  const go = useGo()
  const navigate = useNavigateHere()
  const { pathname, search } = useLocation()
  return (link) => {
    const { to } = leads(link, me)
    if (to) go(to)
    else navigate(pathname + search, { replace: true, preventScrollReset: true, state: { meant: link } satisfies Meant })
  }
}

/**
 * Somebody with two roles has opened a message that is for the other one. A ring at their own gate is answered right here. For everything
 * else the other role is one tap away: to change it by itself would take away what they are working on.
 */
export function OtherRole() {
  const me = useMe()
  const { refetch } = useMeQuery()
  const shut = useOneRoleOnly()
  const api = useApi()
  const { t } = useWords()
  const navigate = useNavigate()
  const { pathname, search, state } = useLocation()
  const at = useRef(pathname)
  at.current = pathname
  const { list, ready, open } = useRinging()
  const link = (state as Meant | null)?.meant
  // A browser loads the page anew: nothing of the one role should be left in the other. A phone on the stage has only this one.
  const inPage = session.framed !== null || session.transport.virtual
  const switchTo = useAct(api.me.switchTo.mutationOptions(), { touch: ['me'] })
  useEffect(() => {
    if (!link || !ready) return
    void navigate(pathname + search, { replace: true, preventScrollReset: true, state: null })
    const visit = new URLSearchParams(link.split('?')[1]).get('visit')
    if (visit && list.some((v) => v.id === visit)) return open(visit)
    const { others = [] } = leads(link, me)
    const [hat] = others
    if (!hat) return void toast(t('That was for a role you no longer have.', 'यह उस भूमिका के लिए था जो अब आपके पास नहीं है।'))
    // From an address alone nobody can tell which of two societies it was. A message says so.
    if (others.length > 1 && !splitHats(link).hats.length) return void toast(t('That is in another role of yours. You can switch the role in your account.', 'यह आपकी दूसरी भूमिका में है। अपने अकाउंट में भूमिका बदल सकते हैं।'), { ms: 9000 })
    const { label, labelHi } = roleInfo[hat.role]
    const place = hat.society ?? hat.org
    const whose = t(`That is in your other role: ${label}, ${place}`, `यह आपकी दूसरी भूमिका में है: ${labelHi}, ${place}`)
    if (shut) return void toast(`${whose}. ${shut}`, { ms: 12_000 })
    const go = async () => {
      if (!(await switchTo.run({ membershipId: hat.id }))) return
      // On a slow line they may be at the SOS button by now. The role changes there too, and the message can be opened again.
      if (at.current.endsWith('/sos')) return
      if (!inPage) return window.location.assign(link)
      // With the role from before it would lead here once more.
      await refetch()
      void navigate(link)
    }
    toast(whose, { ms: 12_000, action: { label: t('Switch', 'बदलें'), run: () => void go() } })
  }, [link, ready]) // eslint-disable-line react/exhaustive-deps
  return null
}
