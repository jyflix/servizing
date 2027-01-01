import { splitHats } from '@shared/links'
import { can, roleInfo, type Role } from '@shared/roles'

interface Hat {
  id: string
  role: Role
}
/** Where a link leads with the role that is on, or else which other roles of this person it is for: none, when they have no such role. */
export type Leads<H> = { to: string; others?: undefined } | { to?: undefined; others: H[] }

/**
 * Links in messages leave the role out ("/people/requests"), because several roles are told the same, and say for somebody with more than
 * one of them which it is for. A link without that is for whoever has a page there.
 */
export function leads<H extends Hat>(link: string, me: { active: Hat; hats: H[] }): Leads<H> {
  const { to, hats } = splitHats(link)
  const { home } = roleInfo[me.active.role]
  const area = `/${to.split(/[/?]/)[1]}`
  const here = { to: area === home ? to : to === '/' ? home : home + to }
  // A call for help is there for the person, whatever they are doing at the moment. Only head office has no page for it.
  if (area === '/sos' && can(me.active.role, 'sos.raise')) return here
  const meant = me.hats.filter((h) => hats.includes(h.id))
  if (meant.length) return meant.some((h) => h.id === me.active.id) ? here : { others: meant }
  const theirs = area !== home && Object.values(roleInfo).some((r) => r.home === area)
  return theirs ? { others: me.hats.filter((h) => roleInfo[h.role].home === area) } : here
}
