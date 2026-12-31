import { istDay } from '../shared/time'
import { expect, fresh, test } from './people'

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
  await phone.waitForURL(/\/crew\/upkeep\/[^/]+$/)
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
