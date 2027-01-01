import { expect, ringFlat, test } from './people'

const FLAT = 'B-904'

test('a delivery rings the flat, the resident says yes, and the barrier opens', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  await guard.open('/guard')
  await ringFlat(guard.page, FLAT, 'Swiggy')

  const ring = resident.page.getByRole('dialog', { name: 'Someone is at the gate' })
  await expect(ring).toContainText('Swiggy')
  await expect(ring).toContainText(FLAT)
  await expect(guard.page.getByText('is looking at it').first()).toBeVisible()
  await ring.getByRole('button', { name: 'Let in' }).click()

  const verdict = guard.page.getByRole('dialog', { name: 'Let in' })
  await expect(verdict).toContainText('answered')
  await verdict.getByRole('button', { name: 'Open the gate' }).click()
  await expect(verdict).toBeHidden()
  await expect(ring).toBeHidden()
  await guard.open('/guard/inside')
  await expect(guard.page.locator('main')).toContainText('Swiggy')
  await resident.open('/resident/gate')
  await expect(resident.page.locator('main')).toContainText('Swiggy')
})

test('a refusal cannot be missed at the gate, whatever page is open by then', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  await guard.open('/guard')
  await ringFlat(guard.page, FLAT, 'Blinkit')
  // Meanwhile the guard looks for somebody's parcel.
  await guard.page.getByRole('link', { name: 'Parcels' }).click()
  await expect(guard.page.getByRole('heading', { level: 1, name: 'Parcels' })).toBeVisible()
  await resident.page.getByRole('dialog', { name: 'Someone is at the gate' }).getByRole('button', { name: 'No', exact: true }).click()
  const verdict = guard.page.getByRole('dialog', { name: 'Do not let in' })
  await expect(verdict).toBeVisible()
  // The Back gesture of a phone asks the same as Escape. A browser lets a page say no to it only so many times.
  for (let i = 0; i < 4; i++) {
    await guard.page.keyboard.press('Escape')
    await expect(verdict).toBeVisible()
  }
  await verdict.getByRole('button', { name: 'I have sent them back' }).click()
  await expect(verdict).toBeHidden()
  // Nor does it stand in the list any more.
  await guard.page.getByRole('link', { name: 'Gate' }).click()
  await expect(guard.page.getByRole('button', { name: 'Delivery', exact: true })).toBeVisible()
  await expect(guard.page.getByText('Blinkit')).toBeHidden()
})

test('a yes can wait, a no that comes after it still reaches the gate, and no key pressed for something else answers it', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  await guard.open('/guard')
  await ringFlat(guard.page, FLAT, 'Zepto')
  await resident.page.getByRole('dialog', { name: 'Someone is at the gate' }).getByRole('button', { name: 'Let in' }).click()
  const yes = guard.page.getByRole('dialog', { name: 'Let in' })
  // They have gone back to the scooter for the bag.
  await yes.getByRole('button', { name: 'Not now' }).click()
  await expect(yes).toBeHidden()
  const card = guard.page.getByRole('article').filter({ hasText: 'Zepto' })
  await expect(card.getByRole('button', { name: 'Let in' })).toBeVisible()
  await expect(card.getByRole('button', { name: 'Gone' })).toBeVisible()

  // Somebody else at home has a look, and says no.
  const { id } = (await guard.read<{ waiting: { id: string; company: string }[] }>('gate.board')).waiting.find((v) => v.company === 'Zepto')!
  await resident.call('gate.decide', { visitId: id, answer: 'deny' })
  const no = guard.page.getByRole('dialog', { name: 'Do not let in' })
  await expect(no).toContainText('Zepto')
  for (const key of ['Enter', ' ', 'Enter']) await guard.page.keyboard.press(key)
  await guard.page.waitForTimeout(1000)
  for (const key of ['Enter', ' ']) await guard.page.keyboard.press(key)
  await expect(no).toBeVisible()
  await no.getByRole('button', { name: 'I have sent them back' }).click()
  await expect(no).toBeHidden()
  await expect(card).toBeHidden()
})

test('a child goes out only when the family says so, and is on the list of those who are out until they are back', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  const ring = resident.page.getByRole('dialog', { name: 'Someone is at the gate' })
  const ask = async () => {
    await expect(ring).toBeHidden()
    await guard.open('/guard')
    await guard.page.getByRole('button', { name: 'Child going out' }).click()
    await guard.page.getByLabel("Child's first name").fill('Tara')
    await guard.page.getByRole('tab', { name: FLAT.split('-')[0]!, exact: true }).click()
    await guard.page.getByRole('button', { name: new RegExp(`^${FLAT},`) }).click()
    await guard.page.getByRole('button', { name: `Ring ${FLAT}` }).click()
    await expect(ring).toContainText('Tara')
  }
  await ask()
  await ring.getByRole('button', { name: 'No', exact: true }).click()
  await expect(ring).toContainText('Not allowed out')
  const no = guard.page.getByRole('dialog', { name: 'Do not let out' })
  await no.getByRole('button', { name: 'I have kept them in' }).click()
  await expect(no).toBeHidden()

  await ask()
  await ring.getByRole('button', { name: 'Allow' }).click()
  const yes = guard.page.getByRole('dialog', { name: 'Let out' })
  await yes.getByRole('button', { name: 'Open the gate' }).click()
  await expect(yes).toBeHidden()
  await guard.open('/guard/inside')
  const out = guard.page.locator('section', { hasText: 'Children who went out' }).getByRole('listitem').filter({ hasText: 'Tara' })
  await out.getByRole('button', { name: 'Back' }).click()
  await expect(out).toBeHidden()
  await resident.open('/resident/gate')
  await expect(resident.page.getByRole('listitem').filter({ hasText: 'Tara' }).first()).toContainText('Back')
})

test('two deliveries are kept one after the other, and what was written about the first is not lost in between', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  await guard.open('/guard')
  await ringFlat(guard.page, FLAT, 'Myntra')
  await ringFlat(guard.page, FLAT, 'DTDC')
  const ring = resident.page.getByRole('dialog', { name: 'Someone is at the gate' })
  const answer = async () => {
    const which = (await ring.innerText()).includes('Myntra') ? 'Myntra' : 'DTDC'
    await ring.getByRole('button', { name: 'Keep at the gate' }).click()
    return which
  }
  await expect(ring).toBeVisible()
  const first = await answer()
  const second = first === 'Myntra' ? 'DTDC' : 'Myntra'
  const verdict = guard.page.getByRole('dialog', { name: 'Keep it here' })
  await expect(verdict).toContainText(first)
  await verdict.getByRole('button', { name: 'Keep the parcel' }).click()
  const form = guard.page.getByRole('dialog', { name: `Parcel for ${FLAT}` })
  await form.getByRole('button', { name: 'More' }).click()
  await form.getByRole('button', { name: 'More' }).click()
  // One form slides away while the next comes up.
  const pieces = form.last().getByRole('group', { name: 'Pieces' })
  await expect(pieces).toContainText('3')

  await expect(ring).toContainText(second)
  await answer()
  await expect(verdict).toContainText(second)
  await verdict.getByRole('button', { name: 'Keep the parcel' }).click()
  await expect(verdict).toBeHidden()
  await expect(pieces).toContainText('3')
  await form.getByRole('button', { name: /^Keep for/ }).click()
  await expect(pieces).toContainText('1')
  await form.last().getByRole('button', { name: /^Keep for/ }).click()
  await expect(form).toHaveCount(0)
  const held = (await guard.read<{ courier: string; pieces: number; unit: string }[]>('gate.parcels', { status: 'held' })).filter((p) => p.unit === FLAT)
  expect(held).toEqual(expect.arrayContaining([expect.objectContaining({ courier: first, pieces: 3 }), expect.objectContaining({ courier: second, pieces: 1 })]))
})

test('a guest with a pass walks in with six digits, and the pass is then used up', async ({ as }) => {
  const resident = await as('resident')
  await resident.open('/resident')
  await resident.page.getByRole('button', { name: 'Invite', exact: true }).click()
  const invite = resident.page.getByRole('dialog')
  await invite.getByLabel('Their name').fill('Rohan Bhatia')
  await invite.getByRole('button', { name: 'Make the pass' }).click()
  await expect(invite).toContainText('Rohan Bhatia')
  const code = (await resident.read<{ name: string; code: string }[]>('gate.passes')).find((p) => p.name === 'Rohan Bhatia')!.code

  const guard = await as('guard')
  await guard.open('/guard')
  const enter = async () => {
    await guard.page.getByRole('button', { name: 'Pass code' }).click()
    for (const digit of code) await guard.page.getByRole('dialog').getByRole('button', { name: digit, exact: true }).click()
  }
  await enter()
  const box = guard.page.getByRole('dialog')
  await expect(box).toContainText('Rohan Bhatia')
  await box.getByRole('button', { name: /^Let in/ }).click()
  await expect(box).toBeHidden()
  await enter()
  await expect(guard.page.getByRole('dialog')).toContainText(/already|used/i)
})
