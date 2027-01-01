import { beforeEach, describe, expect, it } from 'vitest'
import { World } from '../test/harness'
import { notify, type Audience } from './notify'

let w: World
let soc: Awaited<ReturnType<World['society']>>
beforeEach(async () => {
  w = await World.create()
  soc = await w.society()
})
type Person = Awaited<ReturnType<World['person']>>
const tell = (to: Audience, link: string, societyId = soc.id) => notify(w.services, { orgId: w.orgId, societyId, to, kind: 'notice', params: { title: link, body: '' }, link })
const links = async (p: Person) => (await p.api.me.notifications({})).items.map((n) => n.link).toReversed()

describe('a message for somebody with more than one role', () => {
  it('says which of them it is for, by how they were found', async () => {
    const farah = await w.person('admin', soc.id)
    const flat = await w.hat(farah, 'resident', soc.id, { unitIds: [soc.units[0]!.id] })
    await tell({ roles: ['helpdesk', 'admin'] }, '/people/requests?id=r1')
    await tell({ unitIds: [soc.units[0]!.id] }, '/complaints/t1')
    await tell({ unitIds: [soc.units[1]!.id], roles: ['admin'] }, '/complaints/t2')
    // Everybody has this page, so it opens in either.
    await tell({ userIds: [farah.userId] }, '/notices/n1')
    await tell({ userIds: [farah.userId] }, '/resident/bills')
    const office = farah.membershipId
    expect(await links(farah)).toEqual([`/people/requests?id=r1&hat=${office}`, `/complaints/t1?hat=${flat}`, `/complaints/t2?hat=${office}`, `/notices/n1?hat=${office}&hat=${flat}`, `/resident/bills?hat=${flat}`])
  })

  it('leads the crew to the role they work in, and passes over whoever works there no longer', async () => {
    const ravi = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    const crew = await w.hat(ravi, 'technician', soc.id)
    const meera = await w.person('resident', soc.id, { unitIds: [soc.units[1]!.id] })
    await tell({ staffIds: [ravi.userId, meera.userId] }, '/complaints/t1')
    expect(await links(ravi)).toEqual([`/complaints/t1?hat=${crew}`])
    expect(await links(meera)).toEqual([])
  })

  it('tells two homes in two societies apart', async () => {
    const other = await w.society('AMA')
    const arun = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    const there = await w.hat(arun, 'resident', other.id, { unitIds: [other.units[0]!.id] })
    await tell({ unitIds: [other.units[0]!.id] }, '/resident/bills', other.id)
    await tell({ unitIds: [soc.units[0]!.id] }, '/resident/bills')
    expect(await links(arun)).toEqual([`/resident/bills?hat=${there}`, `/resident/bills?hat=${arun.membershipId}`])
  })

  it('is as short as ever for everybody else, and can still be told apart once the second role comes', async () => {
    const farah = await w.person('admin', soc.id)
    await tell({ roles: ['admin'] }, '/licences?id=l1')
    expect(await links(farah)).toEqual(['/licences?id=l1'])
    await w.hat(farah, 'resident', soc.id, { unitIds: [soc.units[0]!.id] })
    expect(await links(farah)).toEqual([`/licences?id=l1&hat=${farah.membershipId}`])
  })

  it('opens the same page from the alert on their phone', async () => {
    const opened: string[] = []
    w.platform.sendPush = async (_, m) => {
      opened.push(m.link)
      return 'sent'
    }
    const farah = await w.person('admin', soc.id)
    await farah.api.me.subscribePush({ endpoint: 'https://push.example/farah', p256dh: 'k', auth: 'a' })
    await tell({ roles: ['admin'] }, '/licences?id=l1')
    await w.hat(farah, 'resident', soc.id, { unitIds: [soc.units[0]!.id] })
    await tell({ roles: ['admin'] }, '/licences?id=l1')
    await expect.poll(() => opened).toEqual(['/licences?id=l1', `/licences?id=l1&hat=${farah.membershipId}`])
  })
})

it('leads head office into the society a message is about', async () => {
  const arjun = await w.person('hq', null)
  await tell({ roles: ['admin', 'hq'] }, '/licences?id=l1')
  await tell({ roles: ['hq'] }, '/hq/people')
  expect(await links(arjun)).toEqual([`/hq/society/${soc.id}/licences?id=l1`, '/hq/people'])
  // Whoever also runs this one has the page at hand.
  const own = await w.hat(arjun, 'admin', soc.id)
  await tell({ roles: ['admin', 'hq'] }, '/licences?id=l2')
  expect((await links(arjun)).at(-1)).toBe(`/licences?id=l2&hat=${own}`)
})
