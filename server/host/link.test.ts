import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { wrapPglite } from '../db/client'
import { message, World } from '../test/harness'
import { headOfficeLink } from './link'

describe('a way in for head office from the server itself', () => {
  let w: World
  beforeAll(async () => {
    w = await World.create({ fresh: true })
  })

  it('says what to do while there is no head office yet', async () => {
    expect(await message(headOfficeLink(w.db, '9811100001'))).toContain('it prints a setup key')
    // A database that no server has started on.
    expect(await message(headOfficeLink(wrapPglite(new PGlite()), '9811100001'))).toContain('it prints a setup key')
  })

  it('opens everything for the one person there is, and only for somebody at head office', async () => {
    w.platform.setupKey = 'let-me-in'
    const nobody = await w.as(null)
    const arjun = { name: 'Arjun Mehta', phone: '9811100001' }
    const his = await w.as((await nobody.auth.setup({ setupKey: 'let-me-in', orgName: 'Vriksha Homes', ...arjun, pin: '4826' })).token)
    w.orgId = (await w.db.query.orgs.findFirst())!.id
    const soc = await w.society()
    await (await w.as((await w.person('admin', soc.id)).token)).people.addResident({ ...arjun, unitId: soc.units[0]!.id, relation: 'owner' })
    // The phone with his sign-in is lost, and so is the PIN. No codes are sent.
    for (const wrong of ['', '9811100002', 'Arjun']) expect(await message(headOfficeLink(w.db, wrong))).toMatch(/At head office are:\n {2}98111 00001 {2}Arjun Mehta$/)
    const { name, token, expiresAt } = await headOfficeLink(w.db, '+91 98111 00001', w.clock)
    expect([name, expiresAt > w.clock]).toEqual(['Arjun Mehta', true])
    const back = await w.as((await nobody.auth.acceptInvite({ token })).token)
    expect(await message(his.me.get())).toBe('Please sign in again.')
    const me = await back.me.get()
    expect([me.active!.role, me.viaLink, me.hats.length]).toEqual(['hq', false, 2])
    await back.auth.setPin({ pin: '7391' })
    expect((await back.org.audit({})).items[0]!.summary).toBe('A joining link for Arjun Mehta at head office was made on the server')
  })
})
