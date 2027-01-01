import { describe, expect, it } from 'vitest'
import { splitHats, withHats } from '@shared/links'
import { leads } from './leads'

const hats = [
  { id: 'mem_flat', role: 'resident' as const },
  { id: 'mem_office', role: 'admin' as const },
  { id: 'mem_other', role: 'resident' as const },
]
const on = (id: string) => ({ active: hats.find((h) => h.id === id)!, hats })
const ids = (link: string, id: string) => leads(link, on(id)).others?.map((h) => h.id)

describe('a link in a message', () => {
  it('carries the roles it is for, and its page never sees them', () => {
    expect(withHats('/people/requests?id=req_1', ['mem_1'])).toBe('/people/requests?id=req_1&hat=mem_1')
    expect(withHats('/notices/n1', ['mem_1', 'mem_2'])).toBe('/notices/n1?hat=mem_1&hat=mem_2')
    expect(withHats('/duty', [])).toBe('/duty')
    expect(splitHats('/notices/n1?hat=mem_1&hat=mem_2')).toEqual({ to: '/notices/n1', hats: ['mem_1', 'mem_2'] })
    expect(splitHats('/gate-log?visit=v1&hat=mem_1&q=a%20b')).toEqual({ to: '/gate-log?visit=v1&q=a%20b', hats: ['mem_1'] })
  })

  it('opens in the role that is on when it is for that one, also when it is for others as well', () => {
    expect(leads('/people/requests?id=r1&hat=mem_office', on('mem_office'))).toEqual({ to: '/admin/people/requests?id=r1' })
    expect(leads('/notices/n1?hat=mem_flat&hat=mem_office', on('mem_office'))).toEqual({ to: '/admin/notices/n1' })
    expect(leads('/resident/gate?visit=v1&hat=mem_flat', on('mem_flat'))).toEqual({ to: '/resident/gate?visit=v1' })
  })

  it('says whose it is when it is for another role, or for the same one in another society', () => {
    expect(ids('/people/requests?id=r1&hat=mem_office', 'mem_flat')).toEqual(['mem_office'])
    expect(ids('/resident/bills?hat=mem_other', 'mem_flat')).toEqual(['mem_other'])
    expect(ids('/resident/bills?hat=mem_other', 'mem_office')).toEqual(['mem_other'])
  })

  it('goes by its page when it names nobody, or a role this person has no longer', () => {
    expect(leads('/people/requests', on('mem_office'))).toEqual({ to: '/admin/people/requests' })
    expect(leads('/people/requests?hat=mem_gone', on('mem_office'))).toEqual({ to: '/admin/people/requests' })
    expect(ids('/resident/bills', 'mem_office')).toEqual(['mem_flat', 'mem_other'])
    expect(ids('/guard/parcels', 'mem_office')).toEqual([])
    expect(leads('/', on('mem_office'))).toEqual({ to: '/admin' })
  })

  it('about a call for help opens in every role that can call', () => {
    expect(leads('/sos/s1?hat=mem_flat', on('mem_office'))).toEqual({ to: '/admin/sos/s1' })
    const head = { id: 'mem_head', role: 'hq' as const }
    expect(leads('/sos/s1?hat=mem_flat', { active: head, hats: [...hats, head] }).others?.map((h) => h.id)).toEqual(['mem_flat'])
  })
})
