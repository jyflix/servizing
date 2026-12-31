import { Bug, Drop, Elevator, Hammer, Lightbulb, Lightning, Pipe, Plant, Broom, Question, ShieldCheck, WarningCircle, WifiHigh, Wall, type Icon, type IconProps } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { categoryOf } from '@shared/catalog'
import type { Priority, TicketStatus } from '@shared/tickets'
import { isOpen } from '@shared/tickets'
import { useWords } from '@/lib/i18n'
import { useMorphRow } from '@/lib/nav'
import { Lamp, type Tone } from '@/ui/Lamp'
import { Plate } from '@/ui/Plate'
import { Row, Tile } from '@/ui/Surface'
import { placeHi } from '@/features/gate/placeWords'
import { TimeLeft } from './TimeLeft'
import { titleOf } from './words'

const icons: Record<string, Icon> = {
  electrical: Lightning, plumbing: Pipe, carpentry: Hammer, civil: Wall, lift: Elevator, cleaning: Broom, common_power: Lightbulb, water: Drop, garden: Plant, pest: Bug, security: ShieldCheck, internet: WifiHigh, other: Question,
}
export const categoryIcon = (id: string): Icon => icons[categoryOf(id).id] ?? WarningCircle
/** The same picture, ready to place. */
export function CategoryIcon({ id, ...rest }: { id: string } & IconProps) {
  const I = icons[id] ?? WarningCircle
  return <I weight="duotone" aria-hidden {...rest} />
}

export const statusWords: Record<TicketStatus, { tone: Tone; live?: boolean; en: string; hi: string }> = {
  new: { tone: 'bay', en: 'Waiting to be assigned', hi: 'किसी को सौंपा जाना है' },
  assigned: { tone: 'enamel', en: 'Assigned', hi: 'सौंपा गया' },
  accepted: { tone: 'enamel', en: 'Accepted', hi: 'मान लिया' },
  on_the_way: { tone: 'bay', live: true, en: 'On the way', hi: 'रास्ते में' },
  in_progress: { tone: 'enamel', live: true, en: 'Work going on', hi: 'काम चल रहा है' },
  on_hold: { tone: 'off', en: 'On hold', hi: 'रुका हुआ' },
  resolved: { tone: 'go', en: 'Done, please confirm', hi: 'काम हो गया, पुष्टि करें' },
  closed: { tone: 'go', en: 'Closed', hi: 'बंद' },
  cancelled: { tone: 'off', en: 'Cancelled', hi: 'रद्द' },
}

export const priorityWords: Record<Priority, { tone: Tone; en: string; hi: string }> = {
  emergency: { tone: 'stop', en: 'Emergency', hi: 'इमरजेंसी' },
  high: { tone: 'bay', en: 'High', hi: 'ज़रूरी' },
  normal: { tone: 'off', en: 'Normal', hi: 'सामान्य' },
  low: { tone: 'off', en: 'Low', hi: 'कम' },
}

export interface TicketLine {
  id: string
  number: number
  title: string
  category: string
  /** Names it in the reader's language when nobody gave it a name of its own. */
  sub?: string
  unit: string | null
  place: string
  priority: Priority
  status: TicketStatus
  resolveBy: Date
  heldAt: Date | null
  heldMs: number
  createdAt: Date
  resolvedAt: Date | null
  /** Raised, or last reopened. The clock counts from here. */
  clockFrom?: Date
}

/** One complaint in a list, the same wherever complaints are listed. `where` shows the flat or place, for people who see more than one. */
export function TicketRow({ ticket: x, to, where, sub, end }: { ticket: TicketLine; to: string; where?: boolean; sub?: ReactNode; end?: ReactNode }) {
  const { t } = useWords()
  const s = statusWords[x.status]
  const morph = useMorphRow(to)
  return (
    <Row
      to={to}
      style={morph}
      chevron={false}
      lead={<Tile icon={categoryIcon(x.category)} tone={x.priority === 'emergency' && isOpen(x.status) ? 'stop' : 'off'} />}
      title={
        <span className="flex min-w-0 items-center gap-2">
          {where && x.unit && <Plate label={x.unit} size="s" />}
          <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">{titleOf(x, t)}</span>
        </span>
      }
      sub={
        <span className="flex min-w-0 items-center gap-1.5">
          <Lamp tone={s.tone} live={s.live} />
          <span className="truncate">{sub ?? t(s.en, s.hi)}{where && !x.unit && x.place ? `, ${t(x.place, placeHi(x.place))}` : ''}</span>
        </span>
      }
      end={end ?? (isOpen(x.status) ? <TimeLeft ticket={x} /> : <span className="t-small text-ink-3 t-num">#{x.number}</span>)}
    />
  )
}
