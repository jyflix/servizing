import { Key, Scales, UserPlus } from '@phosphor-icons/react'
import { Row, Rows, Tile } from '@/ui/Surface'

/** What a society needs between being created and its first family, in the order it needs it. */
export function FirstSteps({ societyId, flush }: { societyId: string; flush?: boolean }) {
  const inside = `/hq/society/${societyId}`
  return (
    <Rows flush={flush}>
      <Row className={flush ? '!px-0' : ''} lead={<Tile icon={UserPlus} tone="enamel" />} title="Bring in the owners" sub="Paste their names and numbers from a sheet" to={`${inside}/people/import`} />
      <Row className={flush ? '!px-0' : ''} lead={<Tile icon={Scales} tone="enamel" />} title="Set the monthly rate" sub="Before the first bills go out" to={`${inside}/settings?group=bills`} />
      <Row className={flush ? '!px-0' : ''} lead={<Tile icon={Key} tone="enamel" />} title="Plan the handovers" sub="A checklist for every flat, up to the keys and after" to={`/hq/handovers?plan=${societyId}`} />
    </Rows>
  )
}
