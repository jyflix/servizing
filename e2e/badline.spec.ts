import { expect, fresh, ringFlat, test } from './people'

/*
 * The server has done what it was asked and its answer never arrives. The person can only tap again, and it must not be done twice.
 */

test('a flat is rung once, though the guard has to tap again', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  // A ring that nobody has answered can still be answered for a while, and would show next.
  for (const v of await resident.read<{ id: string }[]>('gate.ringing')) await guard.call('gate.cancel', { visitId: v.id })
  await resident.open('/resident')
  await guard.open('/guard')
  const before = (await guard.read<{ waiting: unknown[] }>('gate.board')).waiting.length
  const lost = await guard.loseAnswer('gate.askFlat')
  await ringFlat(guard.page, 'B-904', 'Zomato')
  await lost()
  await expect(guard.page.getByText('We could not reach the society server')).toBeVisible()
  await guard.page.getByRole('button', { name: 'Ring B-904' }).click()

  const ring = resident.page.getByRole('dialog', { name: 'Someone is at the gate' })
  await expect(ring).toContainText('Zomato')
  expect((await guard.read<{ waiting: unknown[] }>('gate.board')).waiting).toHaveLength(before + 1)
  await ring.getByRole('button', { name: 'Let in' }).click()
  await guard.page.getByRole('dialog', { name: 'Let in' }).getByRole('button', { name: 'Open the gate' }).click()
  // Nobody rings a second time.
  await expect(ring).toBeHidden()
  expect((await guard.read<{ waiting: unknown[] }>('gate.board')).waiting).toHaveLength(before)
})

test('an answer fills the screen of the guard, also when it is there before the question', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  await guard.open('/guard')
  // So slow a line that what goes on at the gate arrives only after the flat has answered.
  let arrive = () => {}
  const answered = new Promise<void>((resolve) => (arrive = resolve))
  await guard.page.route(/gate\.board/, async (route) => {
    await answered
    await route.continue()
  })
  await ringFlat(guard.page, 'B-904', 'BigBasket')
  const ring = resident.page.getByRole('dialog', { name: 'Someone is at the gate' })
  await ring.getByRole('button', { name: 'No', exact: true }).click()
  await expect(ring).toBeHidden()
  arrive()
  const verdict = guard.page.getByRole('dialog', { name: 'Do not let in' })
  await expect(verdict).toContainText('BigBasket')
  await verdict.getByRole('button', { name: 'I have sent them back' }).click()
  await expect(verdict).toBeHidden()
})

test('the barrier opens at once on a dead line, and the next refusal is not kept waiting behind it', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  await guard.open('/guard')
  await ringFlat(guard.page, 'B-904', 'Amazon')
  const ring = resident.page.getByRole('dialog', { name: 'Someone is at the gate' })
  await ring.getByRole('button', { name: 'Let in' }).click()
  const yes = guard.page.getByRole('dialog', { name: 'Let in' })
  await expect(yes).toContainText('Amazon')
  let arrive = () => {}
  const back = new Promise<void>((resolve) => (arrive = resolve))
  await guard.page.route(/gate\.letIn/, async (route) => {
    await back
    await route.continue()
  })
  await yes.getByRole('button', { name: 'Open the gate' }).click()
  await expect(yes).toBeHidden()
  await ringFlat(guard.page, 'B-904', 'Flipkart')
  await ring.getByRole('button', { name: 'No', exact: true }).click()
  const no = guard.page.getByRole('dialog', { name: 'Do not let in' })
  await expect(no).toContainText('Flipkart')
  await no.getByRole('button', { name: 'I have sent them back' }).click()
  await expect(no).toBeHidden()
  arrive()
  await expect(guard.page.getByRole('article').filter({ hasText: 'Amazon' })).toBeHidden()
  await guard.open('/guard/inside')
  await expect(guard.page.locator('main')).toContainText('Amazon')
})

test('a yes that has been taken back opens nothing, though nobody has told the phone at the gate', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  // The line that brings the news stays silent: this phone knows only what it asks for itself.
  await guard.page.route('**/api/live*', () => {})
  const towers = await guard.read<{ flats: { id: string; label: string }[] }[]>('gate.flats')
  const unitId = towers.flatMap((tower) => tower.flats).find((f) => f.label === 'B-904')!.id
  const [asked] = await guard.call<{ id: string }[]>('gate.askFlat', { unitIds: [unitId], kind: 'delivery', company: 'India Post', gate: 'Main gate' })
  await resident.call('gate.decide', { visitId: asked!.id, answer: 'approve' })
  await guard.open('/guard')
  const yes = guard.page.getByRole('dialog', { name: 'Let in' })
  await expect(yes).toContainText('India Post')
  await resident.call('gate.decide', { visitId: asked!.id, answer: 'deny' })
  await yes.getByRole('button', { name: 'Open the gate' }).click()
  await expect(guard.page.getByText('The flat has said no.')).toBeVisible()
  await guard.refused()
  // At once, and not only when it next asks by itself.
  const no = guard.page.getByRole('dialog', { name: 'Do not let in' })
  await expect(no).toContainText('India Post', { timeout: 4000 })
  await no.getByRole('button', { name: 'I have sent them back' }).click()
  await expect(no).toBeHidden()
})

test('a notice goes out once, though the admin has to send it again', async ({ as }) => {
  const admin = await as('admin')
  const title = `Lawn closed ${fresh()}`
  await admin.open('/admin/notices')
  const desk = admin.page
  await desk.getByRole('button', { name: 'Write a notice' }).click()
  await desk.getByLabel('Title').fill(title)
  await desk.getByRole('textbox', { name: 'The notice' }).fill('The new grass needs two weeks.')
  const lost = await admin.loseAnswer('community.publish')
  await desk.getByRole('button', { name: 'Publish for residents' }).click()
  const sure = desk.getByRole('dialog', { name: 'Publish it now?' }).getByRole('button', { name: 'Publish' })
  await sure.click()
  await lost()
  await expect(desk.getByText('We could not reach the society server')).toBeVisible()
  await expect(sure).toBeHidden()
  await desk.getByRole('button', { name: 'Publish for residents' }).click()
  await sure.click()
  await expect(sure).toBeHidden()
  const { items } = await admin.read<{ items: { title: string }[] }>('community.notices', { view: 'all' })
  expect(items.filter((n) => n.title === title)).toHaveLength(1)
})
