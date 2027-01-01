import { istDay } from '../shared/time'
import { expect, fresh, test, type Person } from './people'

/** A check for today that is with the plumber by name. Returns its title and its id. */
async function checkFor(crew: Person, supervisor: Person): Promise<{ id: string; title: string }> {
  const { user } = await crew.read<{ user: { id: string } }>('me.get')
  const title = `Meter reading ${fresh()}`
  await supervisor.call('assets.savePlan', { title, everyDays: 7, skill: 'plumber', assigneeId: user.id, nextOn: istDay(), checklist: [{ label: 'The seal is whole', kind: 'tick' }] })
  const { items } = await crew.read<{ items: { id: string; title: string }[] }>('assets.myWork')
  return { id: items.find((x) => x.title === title)!.id, title }
}
const handedBack = (supervisor: Person, workId: string) => supervisor.read<{ back: { reason: string } | null; status: string }>('assets.workOrder', { workId }).then((w) => w.back?.reason ?? null)

test('a check that finds a weak pump raises a complaint, and the supervisor has it at once', async ({ as }) => {
  const crew = await as('crew')
  const supervisor = await as('supervisor')
  const [phone, office] = [crew.page, supervisor.page]
  // A pump that runs well, and a check of it for today that is Ramesh's.
  const machines = await supervisor.read<{ items: { id: string; name: string }[] }>('assets.list', {})
  const pump = machines.items.find((a) => a.name === 'Borewell pump')!
  await supervisor.call('assets.setStatus', { assetId: pump.id, status: 'running' })
  const { user } = await crew.read<{ user: { id: string } }>('me.get')
  const title = `Pressure test ${fresh()}`
  await supervisor.call('assets.savePlan', {
    assetId: pump.id, title, everyDays: 7, skill: 'plumber', assigneeId: user.id, nextOn: istDay(),
    checklist: [{ label: 'Delivery pressure', kind: 'number', min: 2, max: 4, unit: 'bar' }, { label: 'No leaks at the joints', kind: 'tick' }],
  })
  await supervisor.open('/supervisor')
  await crew.open('/crew/upkeep')

  await phone.getByRole('link', { name: `${pump.name} ${title}` }).click()
  // The list has a Start button of its own, for the first check on it.
  await expect(phone.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await phone.getByRole('button', { name: 'Start', exact: true }).click()
  for (const key of ['1', 'Point', '2']) await phone.getByRole('button', { name: key, exact: true }).click()
  await expect(phone.getByText('Too low. It should be 2 to 4 bar')).toBeVisible()
  await phone.getByRole('button', { name: 'That is what it says' }).click()
  await phone.getByRole('button', { name: 'I read it twice' }).click()
  await phone.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(phone.getByRole('heading', { name: 'No leaks at the joints' })).toBeVisible()
  await phone.getByRole('button', { name: 'OK', exact: true }).click()
  await expect(phone.getByRole('heading', { name: 'One thing is not right' })).toBeVisible()
  await phone.getByRole('button', { name: 'Hand it in' }).click()
  await expect(phone.getByRole('heading', { name: 'Reported' })).toBeVisible()
  await expect(phone.getByText('Delivery pressure: 1.2 bar, should be 2 to 4 bar')).toBeVisible()
  const [, number] = /#(\d+)/.exec(await phone.getByRole('link', { name: /^Complaint #\d+ is with the supervisor now/ }).innerText())!

  const problem = `${pump.name}, Delivery pressure: 1.2 bar, should be 2 to 4 bar`
  await office.getByRole('button', { name: new RegExp(`^#${number}, .*${problem}`) }).click()
  await expect(office.getByRole('heading', { name: `Complaint #${number}` })).toBeVisible()
  await expect(office.getByText(`Ramesh Kumar found this during "${title}".`)).toBeVisible()
  await supervisor.open(`/supervisor/equipment/${pump.id}`)
  await expect(office.getByRole('radio', { name: 'Needs attention' })).toBeChecked()
  await expect(office.getByRole('link', { name: `Complaint #${number} is open` })).toBeVisible()
})

test('what a plumber could not do stays with the supervisor, also when his phone goes a page back or was without a signal', async ({ as }) => {
  const crew = await as('crew')
  const supervisor = await as('supervisor')
  const phone = crew.page
  const giveUp = async () => {
    await phone.getByRole('button', { name: 'More actions' }).click()
    await phone.getByRole('menuitem', { name: 'I cannot do this one' }).click()
    await phone.getByRole('dialog').getByRole('radio', { name: 'The room is locked' }).click()
    await phone.getByRole('button', { name: 'Hand it back' }).click()
  }
  const first = await checkFor(crew, supervisor)
  await crew.open('/crew/upkeep')
  await phone.getByRole('link', { name: first.title }).click()
  await expect(phone.getByRole('heading', { level: 1, name: first.title })).toBeVisible()
  await phone.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(phone.getByRole('heading', { name: 'The seal is whole' })).toBeVisible()
  await giveUp()
  await expect.poll(() => handedBack(supervisor, first.id)).toBe('The room is locked')
  await phone.goBack()
  await phone.waitForTimeout(1500)
  expect(await handedBack(supervisor, first.id)).toBe('The room is locked')

  // The same in a cellar: begun and handed back with no signal, and sent when he is upstairs again.
  const second = await checkFor(crew, supervisor)
  await crew.open('/crew/upkeep')
  await phone.getByRole('link', { name: second.title }).click()
  await expect(phone.getByRole('heading', { level: 1, name: second.title })).toBeVisible()
  await expect(phone.getByRole('button', { name: 'Start', exact: true })).toBeVisible()
  await crew.signal(false)
  await phone.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(phone.getByRole('heading', { name: 'The seal is whole' })).toBeVisible()
  await giveUp()
  await expect(phone.getByText('Kept on this phone').first()).toBeVisible({ timeout: 20_000 })
  await crew.signal(true)
  await expect.poll(() => handedBack(supervisor, second.id), { timeout: 15_000 }).toBe('The room is locked')
  await phone.waitForTimeout(2500)
  expect(await handedBack(supervisor, second.id)).toBe('The room is locked')
})
