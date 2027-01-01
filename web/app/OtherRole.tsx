import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { roleInfo } from '@shared/roles'
import { useRinging } from '@/features/gate/ringing'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { session } from '@/lib/session'
import { toast } from '@/lib/toast'
import { useMe } from './me'

/** What the address keeps of a link that leads to the pages of another role. */
export interface Meant {
  meant: string
}

/**
 * Somebody with two roles has opened a message that is for the other one. A ring at their own gate is answered right here. For everything
 * else the other role is one tap away: to change it by itself would take away what they are working on.
 */
export function OtherRole() {
  const me = useMe()
  const api = useApi()
  const { t } = useWords()
  const navigate = useNavigate()
  const { pathname, search, state } = useLocation()
  const { list, ready, open } = useRinging()
  const link = (state as Meant | null)?.meant
  // A browser loads the page anew: nothing of the one role should be left in the other. A phone on the stage has only this one.
  const inPage = session.framed !== null || session.transport.virtual
  const switchTo = useAct(api.me.switchTo.mutationOptions(), { touch: ['me'] })
  useEffect(() => {
    if (!link || !ready) return
    void navigate(pathname + search, { replace: true, state: null })
    const visit = new URLSearchParams(link.split('?')[1]).get('visit')
    if (visit && list.some((v) => v.id === visit)) return open(visit)
    const hats = me.viaLink ? [] : me.hats.filter((h) => roleInfo[h.role].home === `/${link.split(/[/?]/)[1]}`)
    const [hat] = hats
    if (!hat) return
    if (hats.length > 1) return void toast(t('That is in another role of yours. You can switch the role in your account.', 'यह आपकी दूसरी भूमिका में है। अपने अकाउंट में भूमिका बदल सकते हैं।'), { ms: 9000 })
    const { label, labelHi } = roleInfo[hat.role]
    const place = hat.society ?? hat.org
    const go = async () => {
      if (!(await switchTo.run({ membershipId: hat.id }))) return
      if (inPage) void navigate(link)
      else window.location.assign(link)
    }
    toast(t(`That is in your other role: ${label}, ${place}`, `यह आपकी दूसरी भूमिका में है: ${labelHi}, ${place}`), { ms: 12_000, action: { label: t('Switch', 'बदलें'), run: () => void go() } })
  }, [link, ready]) // eslint-disable-line react/exhaustive-deps
  return null
}
