import type { Icon } from '@phosphor-icons/react'
import { useWide } from '@/lib/hooks'
import { useGo } from '@/lib/nav'
import { Button, IconButton } from '@/ui/Button'

/** The page's main action beside its title: words on a desk, and the icon alone on a phone, where the title needs the room. */
export function HeadAction({ icon, label, to, onClick, quiet }: { icon: Icon; label: string; to?: string; onClick?: () => void; quiet?: boolean }) {
  const wide = useWide()
  const go = useGo()
  const act = () => (to ? go(to) : onClick?.())
  return wide ? <Button size="s" tone={quiet ? 'line' : 'enamel'} icon={icon} onClick={act}>{label}</Button> : <IconButton icon={icon} label={label} tone="slab" onClick={act} />
}
