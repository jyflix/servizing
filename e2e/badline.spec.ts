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

test('what somebody has answered does not ring a second time, however long the line takes to say so', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  await guard.open('/guard')
  const ring = resident.page.getByRole('dialog', { name: 'Someone is at the gate' })
  await ringFlat(guard.page, 'B-904', 'Swiggy')
  await expect(ring).toContainText('Swiggy')
  // From here on the phone in the lift hears nothing but the news: no list, and no answer to its own tap.
  let arrive = () => {}
  const back = new Promise<void>((resolve) => (arrive = resolve))
  await resident.page.route(/gate\.ringing/, async (route) => {
    await back
    await route.continue()
  })
  const reply = await resident.holdAnswer('gate.decide')
  await ring.getByRole('button', { name: 'Let in' }).click()
  await expect(ring).toContainText('The guard has your answer')
  await guard.page.getByRole('dialog', { name: 'Let in' }).getByRole('button', { name: 'Not now' }).click()
  await expect(ring).toBeHidden()
  await resident.page.waitForTimeout(3000)
  await expect(ring).toBeHidden()
  await expect(resident.page.getByText('Swiggy is at the gate')).toBeHidden()
  arrive()
  // Long enough for somebody to be told that there is no answer. Here that would not be true.
  await resident.page.waitForTimeout(4000)
  await expect(resident.page.getByText('No answer yet. Still trying.')).toBeHidden()
  await reply()
  await expect(ring).toBeHidden()
  await guard.page.getByRole('article').filter({ hasText: 'Swiggy' }).getByRole('button', { name: 'Let in' }).click()
})

test('a no that is long on its way still counts, though somebody else at home has said yes meanwhile', async ({ as, stranger }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  const husband = await stranger()
  const dev = { phone: '5000000011' }
  const { shown } = await husband.call<{ shown: string }>('auth.requestCode', dev)
  await husband.call('auth.verifyCode', { ...dev, code: shown })
  await resident.open('/resident')
  await guard.open('/guard')
  await ringFlat(guard.page, 'B-904', 'Myntra')
  const ring = resident.page.getByRole('dialog', { name: 'Someone is at the gate' })
  await expect(ring).toContainText('Myntra')
  const [visit] = await resident.read<{ id: string }[]>('gate.ringing')

  let arrive = () => {}
  const back = new Promise<void>((resolve) => (arrive = resolve))
  await resident.page.route('**/api/trpc/gate.decide', async (route) => {
    await back
    await route.continue()
  }, { times: 1 })
  await ring.getByRole('button', { name: 'No', exact: true }).click()
  await husband.call('gate.decide', { visitId: visit!.id, answer: 'approve' })
  const yes = guard.page.getByRole('dialog', { name: 'Let in', exact: true })
  await expect(yes).toContainText('Myntra')
  // Her phone has heard of the yes. Until the line has carried her no, it has nothing to say about it.
  await resident.page.waitForTimeout(700)
  await expect(ring).not.toContainText('Dev')

  arrive()
  const no = guard.page.getByRole('dialog', { name: 'Do not let in' })
  await expect(no).toContainText('Myntra')
  await expect(yes).toBeHidden()
  await no.getByRole('button', { name: 'I have sent them back' }).click()
  await expect(ring).toBeHidden()
  expect((await husband.read<{ items: { id: string; status: string }[] }>('gate.history', {})).items.find((v) => v.id === visit!.id)).toMatchObject({ status: 'denied' })
})

test('an answer that hangs holds up neither the screen nor the next visitor', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  await guard.open('/guard')
  const ring = resident.page.getByRole('dialog', { name: 'Someone is at the gate' })
  let arrive = () => {}
  const back = new Promise<void>((resolve) => (arrive = resolve))
  await resident.page.route('**/api/trpc/gate.decide', async (route) => {
    await back
    await route.continue()
  }, { times: 1 })
  await ringFlat(guard.page, 'B-904', 'Blinkit')
  await expect(ring).toContainText('Blinkit')
  await ring.getByRole('button', { name: 'Let in' }).click()
  // Whoever wants to get to the SOS button now gets there.
  await ring.getByRole('button', { name: 'Not now' }).click()
  await expect(ring).toBeHidden()
  await ringFlat(guard.page, 'B-904', 'Zepto')
  await expect(ring).toContainText('Zepto')
  await ring.getByRole('button', { name: 'No', exact: true }).click()
  const no = guard.page.getByRole('dialog', { name: 'Do not let in' })
  await expect(no).toContainText('Zepto')
  await no.getByRole('button', { name: 'I have sent them back' }).click()
  await expect(ring).toBeHidden()
  arrive()
  await expect(resident.page.getByText('Blinkit: The guard has your answer')).toBeVisible()
  await guard.page.getByRole('dialog', { name: 'Let in' }).filter({ hasText: 'Blinkit' }).getByRole('button', { name: 'Open the gate' }).click()
  await expect(ring).toBeHidden()
})

test('whoever does not put away a question that hangs is asked about the next visitor all the same', async ({ as }) => {
  const guard = await as('guard')
  const resident = await as('resident')
  await resident.open('/resident')
  await guard.open('/guard')
  const ring = resident.page.getByRole('dialog', { name: 'Someone is at the gate' })
  await resident.page.route('**/api/trpc/gate.decide', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 9000))
    await route.abort('connectionreset')
  }, { times: 1 })
  await ringFlat(guard.page, 'B-904', 'DTDC')
  await ring.getByRole('button', { name: 'Let in' }).click()
  await ringFlat(guard.page, 'B-904', 'Myntra')
  await expect(ring).toContainText('DTDC')
  await expect(ring).toContainText('1 more waiting after this')
  // One screen slides away while the next comes up, so for a moment there are two. What became of an answer stands on whichever is there.
  const about = (name: string) => ring.filter({ has: resident.page.getByRole('heading', { name }) })
  await expect(about('Myntra')).toBeVisible()
  await expect(about('DTDC')).toBeHidden()
  // It says whose answer it was that did not arrive, and asks again when the screen is free.
  await expect(resident.page.getByText('DTDC: We could not reach the society server')).toBeVisible()
  const noted = () => resident.trouble.findIndex((t) => /net::ERR_CONNECTION_RESET/.test(t))
  await expect.poll(noted).toBeGreaterThanOrEqual(0)
  resident.trouble.splice(noted(), 1)
  await about('Myntra').getByRole('button', { name: 'No', exact: true }).click()
  await about('DTDC').getByRole('button', { name: 'No', exact: true }).click()
  const no = guard.page.getByRole('dialog', { name: 'Do not let in' })
  for (const name of ['Myntra', 'DTDC']) await no.filter({ hasText: name }).getByRole('button', { name: 'I have sent them back' }).click()
  await expect(no).toBeHidden()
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

test('a tap after a quiet while goes straight to the server, and does not wait until the service worker is awake', async ({ as }) => {
  const { page, context, open } = await as('guard')
  await open('/guard')
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  // A page of the same place that asks for nothing by itself.
  await page.goto('/icon-192.png')
  const browser = await context.newCDPSession(page)
  let worker = ''
  browser.on('ServiceWorker.workerVersionUpdated', ({ versions }) => versions.forEach((v) => (worker = v.runningStatus)))
  await browser.send('ServiceWorker.enable')
  await expect.poll(() => worker).not.toBe('')
  // A browser does this by itself after half a minute in which nobody needs it.
  await browser.send('ServiceWorker.stopAllWorkers')
  await expect.poll(() => worker).toBe('stopped')
  expect(await page.evaluate(() => fetch('/api/health').then((r) => r.ok))).toBe(true)
  // Long enough for one that was called to have come.
  await page.waitForTimeout(500)
  expect(worker).toBe('stopped')
})
