import { SHIFTS, type Shift } from '../shared/duty'
import { istMinutes, minutesOf } from '../shared/time'
import { expect, follow, fresh, newPhone, test } from './people'

/** The shift that is running now and still has a while to go, so that it can be started and ended at any hour. */
function shiftNow(): Shift {
  const soon = (istMinutes() + 15) % (24 * 60)
  return (['A', 'B'] as const).find((s) => soon >= minutesOf(SHIFTS[s].from) && soon < minutesOf(SHIFTS[s].to)) ?? 'C'
}

test('somebody new starts duty at the gate and not before, is put on the roster, asks for leave and gets it', async ({ as, stranger }) => {
  const admin = await as('admin')
  const supervisor = await as('supervisor')
  const plumber = await stranger()
  const [office, phone] = [supervisor.page, plumber.page]
  const name = `Gopal ${fresh()}`
  const { token } = await admin.call<{ token: string }>('team.invite', { name, phone: newPhone(), role: 'technician', title: 'Plumber', skills: ['plumber'], shift: shiftNow() })
  await supervisor.open('/supervisor/team')
  await phone.goto(`/join/${token}`)
  await phone.getByRole('button', { name: 'Yes, that is me' }).click()
  await expect(phone.getByRole('navigation')).toBeVisible()
  await plumber.call('me.update', { lang: 'en' })
  await plumber.open('/crew/duty')

  // Nobody starts from two kilometres away. At the gate it works at once.
  const { society } = await plumber.read<{ society: { site: { lat: number; lng: number } } }>('me.get')
  const at = (north: number) => plumber.context.setGeolocation({ latitude: society.site.lat + north, longitude: society.site.lng })
  await at(0.02)
  await phone.getByRole('button', { name: 'Start duty' }).click()
  await expect(phone.getByText('You are 2.2 km away')).toBeVisible()
  await at(0)
  await phone.getByRole('button', { name: 'Try again' }).click()
  await expect(phone.getByText(/^On duty since \d/)).toBeVisible()
  await expect(office.getByRole('listitem').filter({ hasText: name })).toContainText(/Since \d/)

  await supervisor.open('/supervisor/roster')
  await office.getByRole('button', { name: 'Next week' }).click()
  await office.getByRole('tab', { name: 'By person' }).click()
  await office.getByRole('combobox', { name: 'Person' }).selectOption({ label: name })
  await office.getByRole('radio', { name: 'Day off' }).click()
  await office.getByRole('button', { name: /^Wed, / }).click()
  await expect(office.getByText('1 person will be told')).toBeVisible()
  await office.getByRole('button', { name: 'Save', exact: true }).click()
  await follow(phone, /^Your shifts have changed .*Wed, .*: day off/)

  await phone.getByRole('button', { name: 'Ask for leave' }).click()
  await phone.getByRole('radio', { name: 'Family function' }).click()
  await phone.getByRole('button', { name: 'Ask for 1 day off' }).click()
  const leave = phone.getByRole('listitem').filter({ hasText: 'Family function' })
  await expect(leave).toContainText('Waiting')
  await follow(office, `${name} asked for leave`)
  const request = office.getByRole('dialog', { name: 'Leave asked for' })
  await expect(request).toContainText('Family function')
  await request.getByRole('button', { name: 'Approve' }).click()
  await expect(leave).toContainText('Approved')

  await phone.getByRole('button', { name: 'End duty early' }).click()
  await phone.getByRole('dialog', { name: 'End duty now?' }).getByRole('button', { name: 'End duty' }).click()
  await expect(phone.getByText('Done for today')).toBeVisible()
  await expect(phone.getByRole('button', { name: /duty/i })).toBeHidden()
})
