import { describe, expect, it } from 'vitest'
import { MINUTE } from '@shared/time'
import { ownAlert } from './words'

const now = Date.parse('2027-01-01T10:00:00Z')
const alert = (minutes: number, over: { mine?: boolean; unitId?: string | null } = {}) => ({ id: `${minutes}`, mine: true, unitId: 'flat', createdAt: new Date(now - minutes * MINUTE), ...over })

describe('the alert that stands big on the page of the button', () => {
  it("is one's own, and takes the button from nobody once it says nothing about now", () => {
    expect(ownAlert([alert(3)], 'resident', now)?.id).toBe('3')
    expect(ownAlert([alert(31)], 'resident', now)).toBeUndefined()
    expect(ownAlert([alert(3, { mine: false })], 'resident', now)).toBeUndefined()
    expect(ownAlert(undefined, 'resident', now)).toBeUndefined()
  })

  it('is no more theirs when staff passed it on for a flat', () => {
    expect(ownAlert([alert(3)], 'guard', now)).toBeUndefined()
    expect(ownAlert([alert(3, { unitId: null })], 'guard', now)?.id).toBe('3')
  })
})
