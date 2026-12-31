import type { Icon } from '@phosphor-icons/react'
import { useWide } from '@/lib/hooks'
import { Button, IconButton } from '@/ui/Button'

/** An action beside the title: words on a desk, the picture alone on a phone, where the title needs the room. */
export function HeadAction({ icon, label, onClick, quiet }: { icon: Icon; label: string; onClick: () => void; quiet?: boolean }) {
  return useWide() ? <Button size="s" tone={quiet ? 'line' : 'enamel'} icon={icon} onClick={onClick}>{label}</Button> : <IconButton icon={icon} label={label} tone="slab" onClick={onClick} />
}
