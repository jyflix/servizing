import type { Page } from '@playwright/test'
import { personaById } from '../shared/personas'
import { expect, ringFlat, test, type Person } from './people'

const button = (page: Page) => page.getByRole('button', { name: 'Press and hold to call for help' })
const alarm = (page: Page) => page.getByRole('dialog', { name: 'SOS' })
/** Holds the button until the seconds begin to run. */
async function press(page: Page): Promise<void> {
  await expect(button(page)).toBeVisible()
  const box = (await button(page).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await expect(page.getByText('Calling for help in')).toBeVisible()
  await page.mouse.up()
}

/** Whatever is still open is closed: by a test that is done, and before one that counts. */
async function closeAll(guard: Person): Promise<void> {
  const { alerts } = await guard.read<{ alerts: { id: string }[] }>('care.active')
  for (const a of alerts) await guard.call('care.resolveSos', { alertId: a.id, outcome: 'Person is safe' })
}

test('an SOS sounds on every phone on duty, the first to answer is named, and it ends with what happened', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  const supervisor = await as('supervisor')
  await guard.open('/guard')
  await supervisor.open('/supervisor')
  await resident.open('/resident/sos')

  const hold = resident.page.getByRole('button', { name: 'Press and hold to call for help' })
  const box = (await hold.boundingBox())!
  await resident.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  // A tap is not enough: it must be meant.
  await resident.page.mouse.down()
  await resident.page.waitForTimeout(200)
  await resident.page.mouse.up()
  await expect(resident.page.getByText('Calling for help in')).toBeHidden()
  await resident.page.mouse.down()
  await expect(resident.page.getByText('Calling for help in')).toBeVisible()
  await resident.page.mouse.up()
  await resident.page.getByRole('radio', { name: 'Medical' }).click()
  await expect(resident.page.getByRole('heading', { name: 'Help has been called' })).toBeVisible({ timeout: 12_000 })

  await expect(alarm(guard.page)).toContainText('Medical')
  await expect(alarm(guard.page)).toContainText('B-904')
  await expect(alarm(supervisor.page)).toBeVisible()
  // Also on a phone that lies on its side nobody has to look for the button.
  const go = alarm(guard.page).getByRole('button', { name: 'I am going' })
  for (const size of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) {
    await guard.page.setViewportSize(size)
    await expect(go).toBeInViewport({ ratio: 1 })
  }
  await go.click()
  await expect(resident.page.getByRole('heading', { name: 'is coming' })).toBeVisible()
  await expect(alarm(supervisor.page)).toBeHidden()

  // Whoever runs there has to know where exactly, and whom to phone. Both are behind the strip that is left.
  await guard.page.getByRole('link', { name: 'Suresh is on it' }).click()
  await expect(guard.page.getByRole('main')).toContainText('Tower B, 9th floor')
  await expect(guard.page.getByRole('link', { name: 'Call Meera Krishnan' })).toHaveAttribute('href', /^tel:\d/)

  await guard.page.getByRole('button', { name: 'It is over' }).click()
  await guard.page.getByRole('button', { name: 'Person is safe' }).click()
  await guard.page.getByRole('button', { name: 'Close this alert' }).click()
  await expect(resident.page.getByRole('button', { name: 'Press and hold to call for help' })).toBeVisible()
  await expect(guard.page.getByRole('button', { name: 'It is over' })).toBeHidden()
})

test('a hand that was busy with something else answers no alarm, and whoever has said that they go can take it back', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  const helpdesk = await as('helpdesk')
  await closeAll(guard)
  await guard.open('/guard')
  await guard.page.getByRole('button', { name: 'Pass code' }).click()
  await helpdesk.open('/desk')
  await helpdesk.page.getByRole('combobox').first().focus()
  await resident.open('/resident/sos')
  await resident.call('care.raiseSos', { kind: 'medical' })

  // She goes on typing, and his thumb is where the next number was. None of that is an answer.
  const going = { name: 'I am going' }
  await expect(alarm(helpdesk.page)).toBeVisible()
  await helpdesk.page.keyboard.type('b 904 ')
  await helpdesk.page.keyboard.press('Enter')
  await expect(alarm(guard.page)).toBeVisible()
  const box = (await alarm(guard.page).getByRole('button', { ...going, includeHidden: true }).boundingBox())!
  await guard.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(alarm(helpdesk.page)).toBeVisible()
  await expect(alarm(guard.page)).toBeVisible()
  await expect(resident.page.getByRole('heading', { name: 'Help has been called' })).toBeVisible()

  // A wrong tap after that says what it has done, and can be taken back. The one who waits has to know, and everybody else is asked again.
  await alarm(guard.page).getByRole('button', going).click()
  await expect(resident.page.getByRole('heading', { name: 'Suresh is coming' })).toBeVisible()
  await expect(alarm(helpdesk.page)).toBeHidden()
  await expect(guard.page.getByRole('status').filter({ hasText: 'Meera Krishnan has been told that you are coming' })).toBeVisible()
  await guard.page.getByRole('button', { name: 'I cannot go' }).click()
  await expect(resident.page.getByRole('heading', { name: 'Suresh cannot come' })).toBeVisible()
  await expect(resident.page.getByRole('link', { name: /Main gate/ })).toHaveAttribute('href', /^tel:/)
  await expect(alarm(helpdesk.page)).toContainText('Suresh cannot go')
  await expect(alarm(guard.page)).toBeHidden()

  // Later as well, where he would say how it ended.
  await guard.page.getByRole('dialog', { name: 'Pass code' }).getByRole('button', { name: 'Close' }).click()
  await guard.page.getByRole('button', going).click()
  await expect(resident.page.getByRole('heading', { name: 'Suresh is coming' })).toBeVisible()
  await guard.page.getByRole('button', { name: 'It is over' }).click()
  await guard.page.getByRole('button', { name: 'It is not over, and I cannot go' }).click()
  await expect(resident.page.getByRole('heading', { name: 'Suresh cannot come' })).toBeVisible()
  await closeAll(guard)
  await expect(button(resident.page)).toBeVisible()
})

test('a visitor does not stand in front of somebody who waits for help, and is answered from there', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  await closeAll(guard)
  await guard.open('/guard')
  await resident.open('/resident/sos')
  await press(resident.page)
  await alarm(guard.page).getByRole('button', { name: 'I am going' }).click({ timeout: 12_000 })
  const coming = resident.page.getByRole('heading', { name: 'Suresh is coming' })
  await expect(coming).toBeVisible()
  await ringFlat(guard.page, 'B-904', 'Amazon')
  const visitor = resident.page.getByRole('button', { name: 'Amazon is at the gate. Answer' })
  const ring = resident.page.getByRole('dialog', { name: 'Someone is at the gate' })
  await expect(visitor).toBeVisible()
  await expect(ring).toBeHidden()
  await visitor.click()
  await ring.getByRole('button', { name: 'Let in' }).click()
  await expect(guard.page.getByRole('dialog', { name: 'Let in' })).toBeVisible()
  await guard.page.getByRole('button', { name: 'Open the gate' }).click()
  await expect(coming).toBeVisible()
  await closeAll(guard)
})

test('an SOS pressed in a window that is closed goes out from the other one', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  await closeAll(guard)
  await guard.open('/guard')
  await resident.open('/resident/sos')
  const other = await resident.context.newPage()
  await other.goto('/resident')
  await expect(other.getByRole('link', { name: 'Home' })).toBeVisible()
  await press(resident.page)
  await resident.page.close()
  await expect(alarm(guard.page)).toContainText('B-904', { timeout: 14_000 })
  await expect(other.getByRole('link', { name: /Your SOS/ })).toContainText('no answer yet')
  await closeAll(guard)
})

test('on a line on which nothing ever comes back the numbers are there, and the SOS goes out once it lives', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  await closeAll(guard)
  await guard.open('/guard')
  await resident.open('/resident/sos')
  // From the second visit on, the app opens by itself.
  await resident.page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await resident.open('/resident')
  // Worse than no signal: every request goes out, and the phone goes on waiting.
  await resident.page.route('**/api/**', () => {})
  await resident.page.reload()
  const gate = resident.page.getByRole('link', { name: /Main gate/ })
  await expect(resident.page.getByText('No answer yet. Still trying.')).toBeVisible({ timeout: 12_000 })
  await expect(gate).toHaveAttribute('href', /^tel:/)
  await resident.page.unroute('**/api/**')
  await resident.open('/resident/sos')
  await resident.page.route('**/api/**', () => {})
  await press(resident.page)
  const nobody = resident.page.getByRole('heading', { name: 'Nobody has been told yet' })
  await expect(nobody).toBeVisible({ timeout: 16_000 })
  await resident.page.reload()
  await expect(nobody).toBeVisible()
  await expect(gate).toHaveAttribute('href', /^tel:/)
  await resident.page.unroute('**/api/**')
  await expect(alarm(guard.page)).toContainText('B-904', { timeout: 20_000 })
  await closeAll(guard)
})

test('an SOS whose answer gets lost is one alarm, stays taken back, and the next one is heard again', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  // No page is so much about SOS that one could stay silent on it.
  await guard.open('/guard/sos')
  await resident.open('/resident/sos')
  const lost = await resident.loseAnswer('care.raiseSos')
  await press(resident.page)
  await lost()
  await expect(alarm(guard.page)).toBeVisible()
  await expect(resident.page.getByRole('heading', { name: 'Help has been called' })).toBeVisible({ timeout: 12_000 })
  await resident.page.getByRole('button', { name: /It was a mistake/ }).click()
  await expect(alarm(guard.page)).toBeHidden()
  await expect(button(resident.page)).toBeVisible()

  // The phone was still trying a moment ago. It does not go on with something that is over.
  await resident.page.waitForTimeout(6500)
  await expect(button(resident.page)).toBeVisible()
  expect((await guard.read<{ alerts: unknown[] }>('care.active')).alerts).toHaveLength(0)
  // And this is another emergency, not the first one once more.
  await press(resident.page)
  await expect(alarm(guard.page)).toBeVisible({ timeout: 12_000 })
  // Taken back, and with the answer the line goes dead. The page must not go on saying that somebody is on the way.
  await resident.page.route(/care\.mySos/, (route) => route.abort('connectionfailed'))
  await resident.page.getByRole('button', { name: /It was a mistake/ }).click()
  await expect(alarm(guard.page)).toBeHidden()
  await expect(button(resident.page)).toBeVisible()
  await resident.page.unroute(/care\.mySos/)
  expect(resident.trouble.splice(0).filter((t) => !/ERR_CONNECTION_FAILED/.test(t))).toEqual([])
})

test('an SOS without a signal says that nobody knows, on every page, and goes out by itself when the signal is back', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  await guard.open('/guard')
  await resident.open('/resident/sos')
  await resident.signal(false)
  await press(resident.page)
  await expect(resident.page.getByRole('heading', { name: 'Nobody has been told yet' })).toBeVisible({ timeout: 14_000 })
  await resident.page.getByRole('link', { name: 'Home' }).click()
  const strip = resident.page.getByRole('link', { name: /SOS: nobody has been told yet/ })
  await expect(strip).toBeVisible()
  await resident.signal(true)
  await expect(alarm(guard.page)).toBeVisible({ timeout: 12_000 })
  await expect(alarm(guard.page)).toContainText('B-904')
  await expect(strip).toBeHidden()
  await resident.open('/resident/sos')
  await resident.page.getByRole('button', { name: /It was a mistake/ }).click()
  await expect(alarm(guard.page)).toBeHidden()

  // Wanted no more before it got out, it never goes out.
  await resident.signal(false)
  await press(resident.page)
  await expect(resident.page.getByRole('heading', { name: 'Nobody has been told yet' })).toBeVisible({ timeout: 14_000 })
  await resident.page.getByRole('button', { name: 'I am safe now' }).click()
  await resident.signal(true)
  await expect(button(resident.page)).toBeVisible()
  await resident.page.waitForTimeout(6500)
  await expect(button(resident.page)).toBeVisible()
  expect((await guard.read<{ alerts: unknown[] }>('care.active')).alerts).toHaveLength(0)
})

test('an SOS outlives the page: loaded again without a signal it says so, has the numbers, and still goes out', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  await guard.open('/guard')
  await resident.open('/resident/sos')
  // From the second visit on, the app opens without a signal.
  await resident.page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await resident.open('/resident/sos')
  await resident.signal(false)
  await press(resident.page)
  const nobody = resident.page.getByRole('heading', { name: 'Nobody has been told yet' })
  await expect(nobody).toBeVisible({ timeout: 14_000 })
  await resident.page.reload()
  await expect(nobody).toBeVisible()
  await expect(resident.page.getByRole('link', { name: /Main gate/ })).toHaveAttribute('href', /^tel:/)
  await expect(alarm(guard.page)).toBeHidden()
  await resident.signal(true)
  await expect(alarm(guard.page)).toContainText('B-904', { timeout: 14_000 })
  await expect(resident.page.getByRole('heading', { name: 'Help has been called' })).toBeVisible({ timeout: 14_000 })
  // It stands big on this page, so it is not said a second time above it.
  await expect(resident.page.getByText('Your SOS: no answer yet')).toBeHidden()
  await resident.page.getByRole('button', { name: /It was a mistake/ }).click()
  await expect(alarm(guard.page)).toBeHidden()
  expect((await guard.read<{ alerts: unknown[] }>('care.active')).alerts).toHaveLength(0)
})

test('whoever pressed sees what becomes of it on every page, and hears who closed it', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  await closeAll(guard)
  await guard.open('/guard')
  await resident.open('/resident/sos')
  await press(resident.page)
  // The page is loaded again while the seconds run. Help is wanted all the same.
  await resident.page.reload()
  await expect(alarm(guard.page)).toContainText('B-904', { timeout: 14_000 })
  await expect(resident.page.getByRole('heading', { name: 'Help has been called' })).toBeVisible()
  await resident.page.getByRole('link', { name: 'Home' }).click()
  const own = resident.page.getByRole('link', { name: /Your SOS/i })
  await expect(own).toContainText('no answer yet')

  // That somebody else goes is a hope. The guard still sees that nobody does.
  await alarm(guard.page).getByRole('button', { name: 'Someone else can' }).click()
  await expect(alarm(guard.page)).toBeHidden()
  await expect(guard.page.getByText('nobody has answered')).toBeVisible()
  await guard.page.getByRole('button', { name: 'I am going' }).click()
  await expect(own).toContainText('Suresh is coming')
  await own.click()
  await expect(resident.page.getByRole('heading', { name: 'Suresh is coming' })).toBeVisible()

  await guard.page.getByRole('button', { name: 'It is over' }).click()
  await guard.page.getByRole('button', { name: 'It was a false alarm' }).click()
  await expect(resident.page.getByText('Suresh Yadav closed your alert: Pressed by mistake.')).toBeVisible()
  await expect(button(resident.page)).toBeVisible()
})

test('several calls for help at the same time: each has its turn, and none is out of sight after that', async ({ as }) => {
  const helpdesk = await as('helpdesk')
  const guard = await as('guard')
  await closeAll(guard)
  await guard.open('/guard')
  // Three flats phone the office.
  const flats = (await helpdesk.read<{ id: string; label: string }[]>('people.flats')).slice(0, 3)
  for (const [i, kind] of ['fire', 'medical', 'lift'].entries()) await helpdesk.call('care.raiseSos', { kind, unitId: flats[i]!.id })
  await expect(alarm(guard.page)).toContainText('2 more alerts are waiting')
  for (const flat of flats) {
    const one = alarm(guard.page).filter({ has: guard.page.getByRole('alert').filter({ hasText: flat.label }) })
    await one.getByRole('button', { name: 'Someone else can' }).click()
    await expect(one).toBeHidden()
  }
  const go = guard.page.getByRole('button', { name: 'I am going' })
  await expect(go).toHaveCount(2)
  await guard.page.getByRole('button', { name: `1 more: ${flats[2]!.label}, Stuck in lift` }).click()
  await expect(go).toHaveCount(3)
  await closeAll(guard)
  await expect(go).toHaveCount(0)
})

test('somebody with two homes says in which of them help is needed, also in the last seconds', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  const helpdesk = await as('helpdesk')
  const flats = await helpdesk.read<{ id: string; label: string; occupancy: string; primary: unknown }[]>('people.flats')
  const other = flats.findLast((f) => f.occupancy === 'vacant' && !f.primary)!
  await closeAll(guard)
  const { id } = await helpdesk.call<{ id: string }>('people.addResident', { unitId: other.id, name: 'Meera Krishnan', phone: personaById('resident')!.phone, relation: 'owner' })
  await guard.open('/guard')
  await resident.open('/resident/sos')
  const where = resident.page.getByRole('radiogroup', { name: 'Where are you?' })
  await expect(where.getByRole('radio', { name: 'B-904' })).toBeChecked()
  await press(resident.page)
  await where.getByRole('radio', { name: other.label }).click()
  await expect(alarm(guard.page)).toContainText(other.label, { timeout: 12_000 })
  await expect(resident.page.getByRole('main')).toContainText(other.label)
  await resident.page.getByRole('button', { name: /It was a mistake/ }).click()
  await expect(alarm(guard.page)).toBeHidden()
  await helpdesk.call('people.moveOut', { unitId: other.id, residentIds: [id] })
})

test('whoever has said the wrong place can still put it right when somebody is already on the way', async ({ as }) => {
  const resident = await as('resident')
  const guard = await as('guard')
  const helpdesk = await as('helpdesk')
  const flats = await helpdesk.read<{ id: string; label: string; occupancy: string; primary: unknown }[]>('people.flats')
  const other = flats.findLast((f) => f.occupancy === 'vacant' && !f.primary)!
  await closeAll(guard)
  const { id } = await helpdesk.call<{ id: string }>('people.addResident', { unitId: other.id, name: 'Meera Krishnan', phone: personaById('resident')!.phone, relation: 'owner' })
  await guard.open('/guard')
  await resident.open('/resident/sos')
  await press(resident.page)
  const medical = resident.page.getByRole('radio', { name: 'Medical' })
  await medical.click()
  await expect(alarm(guard.page)).toContainText('B-904', { timeout: 12_000 })
  // She sees that it is not where she is. In the same moment the guard says that he is going.
  await resident.page.getByRole('button', { name: 'I am somewhere else' }).click()
  await expect(medical).toBeChecked()
  await alarm(guard.page).getByRole('button', { name: 'I am going' }).click()
  await expect(guard.page.getByRole('button', { name: 'It is over' })).toBeVisible()
  await resident.page.getByRole('radiogroup', { name: 'Where are you?' }).getByRole('radio', { name: other.label }).click()
  // It sounds again, with everything he has to know, and nothing leads to the first place any more.
  await expect(alarm(guard.page)).toContainText(other.label, { timeout: 12_000 })
  await expect(alarm(guard.page)).toContainText('Medical')
  await expect(resident.page.getByRole('heading', { name: 'Help has been called' })).toBeVisible()
  await expect(resident.page.getByRole('main')).toContainText(other.label)
  await alarm(guard.page).getByRole('button', { name: 'I am going' }).click()
  await expect(guard.page.getByRole('button', { name: 'It is over' })).toHaveCount(1)
  await expect(resident.page.getByRole('heading', { name: 'is coming' })).toBeVisible()
  await closeAll(guard)
  await helpdesk.call('people.moveOut', { unitId: other.id, residentIds: [id] })
})
