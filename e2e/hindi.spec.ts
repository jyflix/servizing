import { addPhoto, expect, slide, test } from './people'

// The gate and the crew start in Hindi, and most of them stay there. This is the work of their first pages the way they see it.

test('the guard rings a flat and opens the barrier in Hindi, while the flat answers in English', async ({ as }) => {
  const guard = await as('guard', 'phone', 'hi')
  const resident = await as('resident')
  const gate = guard.page
  await resident.open('/resident')
  await guard.open('/guard')

  await gate.getByRole('button', { name: 'डिलीवरी' }).click()
  await gate.getByRole('button', { name: 'Zepto' }).click()
  await gate.getByRole('tab', { name: 'B', exact: true }).click()
  await gate.getByRole('button', { name: /^B-904,/ }).click()
  await gate.getByRole('button', { name: 'B-904 की घंटी बजाएं' }).click()
  await expect(gate.getByRole('heading', { name: /^बैरियर पर/ })).toBeVisible()
  await resident.page.getByRole('dialog', { name: 'Someone is at the gate' }).getByRole('button', { name: 'Let in' }).click()
  const answer = gate.getByRole('dialog', { name: 'आने दें' })
  await answer.getByRole('button', { name: 'गेट खोलें' }).click()
  await expect(answer).toBeHidden()
})

test('the plumber takes a job from his first page and has it signed with the code, in Hindi', async ({ as }) => {
  const resident = await as('resident')
  const supervisor = await as('supervisor')
  const plumber = await as('crew', 'phone', 'hi')
  const crew = plumber.page
  await plumber.open('/crew')
  await expect(crew.getByRole('heading', { name: 'काम', exact: true })).toBeVisible()

  const { unitId } = await resident.read<{ unitId: string }>('billing.myBills', {})
  const { id: ticketId } = await resident.call<{ id: string }>('tickets.raise', { category: 'plumbing', sub: 'leak', unitId })
  const { user } = await plumber.read<{ user: { id: string } }>('me.get')
  await supervisor.call('tickets.assign', { ticketId, userId: user.id })
  await crew.getByRole('button', { name: /^नया काम B-904/ }).click()
  await slide(crew, 'निकलते समय खिसकाएं')
  await slide(crew, 'खिसकाकर काम शुरू करें')
  await crew.getByRole('button', { name: 'काम पूरा हुआ' }).click()
  await addPhoto(crew, 'फ़ोटो लें')
  await crew.getByRole('button', { name: 'आगे', exact: true }).click()
  await crew.getByRole('button', { name: 'जोड़ कस दिया' }).click()
  await crew.getByRole('button', { name: 'आगे', exact: true }).click()
  const { closeCode } = await resident.read<{ closeCode: string }>('tickets.get', { ticketId })
  for (const digit of closeCode) await crew.getByRole('dialog').getByRole('button', { name: digit, exact: true }).click()
  await expect(crew.getByText('निवासी ने पुष्टि कर दी')).toBeVisible()
  await crew.getByRole('button', { name: 'मेरे काम पर वापस' }).click()
  await expect(crew.getByRole('button', { name: /^आज .* काम पूर[ाे]$/ })).toBeVisible()
})
