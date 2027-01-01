/**
 * A link in a message leaves the role out (`/people/requests`), because several roles are told the same. Somebody with more than one role
 * would open it in whichever is on, and find nothing there, or another society's page. So theirs also says in which of their roles it opens:
 * `?hat=`, once for each.
 */
export const withHats = (link: string, hats: readonly string[]): string => hats.reduce((to, hat) => `${to}${to.includes('?') ? '&' : '?'}hat=${hat}`, link)

/** The same link as its page knows it, and the roles it named. */
export function splitHats(link: string): { to: string; hats: string[] } {
  const [path = '', query = ''] = link.split('?')
  const hats: string[] = []
  const rest = query.split('&').filter((part) => {
    if (!part.startsWith('hat=')) return part !== ''
    hats.push(part.slice(4))
    return false
  })
  return { to: rest.length ? `${path}?${rest.join('&')}` : path, hats }
}
