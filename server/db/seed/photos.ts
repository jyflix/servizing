import { ORG_ID, type Soc } from './people'
import { picture, type Scene } from './pictures'
import type { Row } from './save'

/** Which picture suits what people wrote. */
const SCENES: [says: RegExp, scene: Scene][] = [
  [/exhaust fan/i, 'fan'],
  [/flush|toilet/i, 'flush'],
  [/geyser/i, 'geyser'],
  [/sink is|under the wash basin|basin mixer/i, 'pipe'],
  [/tile/i, 'tile'],
  [/^MCB|power trips|switchboard/i, 'panel'],
  [/light is out|lights are off|tube light/i, 'light'],
  [/damp patch|paint is bubbling/i, 'damp'],
  [/cabinet door/i, 'cabinet'],
  [/^lift \d has stopped|^lift has stopped|lift doors/i, 'lift'],
]
/** Older complaints are hardly ever opened again, so they do without. */
const DAYS = 12

/** Puts photos on the newest complaints: the one that was sent in, and the one that shows the finished work. */
export async function takePhotos(soc: Soc): Promise<void> {
  const { rows, clock } = soc
  const meera = soc.flat('B-904').id
  const attach = async (ticketId: string, scene: Scene, stage: Row<'ticketPhotos'>['stage'], by: string, at: Date) => {
    const bytes = await picture(scene, stage === 'after')
    const fileId = soc.newId('fil')
    rows.files.push({ id: fileId, orgId: ORG_ID, societyId: soc.id, ownerId: by, kind: 'ticket', name: 'photo.png', mime: 'image/png', size: bytes.length, bytes, createdAt: at })
    rows.ticketPhotos.push({ id: soc.newId('pho'), ticketId, fileId, stage, byUserId: by, createdAt: at })
  }
  for (const t of rows.tickets) {
    const scene = SCENES.find(([says]) => says.test(t.title))?.[1]
    if (!scene || t.societyId !== soc.id || t.status === 'cancelled') continue
    if (t.createdAt! < clock.at(-DAYS, 0) && t.unitId !== meera && t.resolvedAt) continue
    if (t.source !== 'phone' && t.source !== 'walkin') await attach(t.id, scene, 'issue', t.raisedBy, t.createdAt!)
    if (t.resolvedAt && t.assigneeId) await attach(t.id, scene, 'after', t.assigneeId, t.resolvedAt)
  }
}
