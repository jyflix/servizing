import type { Page } from '@playwright/test'
import { expect, test } from './people'

/** At a point: the code under the sticker's square, for when the camera will not focus. */
async function read(page: Page, code: string) {
  await page.getByRole('button', { name: 'Scan the sticker' }).click()
  await page.getByRole('button', { name: 'Type the code instead' }).click()
  await page.getByLabel('Code on the sticker').fill(code)
  await page.getByRole('button', { name: 'Check this code' }).click()
  await expect(page.getByRole('heading', { name: 'Look around. Is all well here?' })).toBeVisible()
}

test('a round finds a broken light, leaves one point out, and the supervisor reads why', async ({ as }) => {
  const guard = await as('guard')
  const supervisor = await as('supervisor')
  const [phone, office] = [guard.page, supervisor.page]
  // An earlier try may have been left in the middle of its round.
  const mine = await guard.read<{ round: unknown }>('security.myPatrol')
  if (mine.round) await guard.call('security.endPatrol', { reason: 'Left by an earlier test' })
  const points = await supervisor.read<{ name: string; code: string }[]>('security.checkpoints')
  const [first, second, ...rest] = points
  const last = rest.pop()!
  await supervisor.open('/supervisor/patrols')
  await guard.open('/guard/patrol')
  await phone.getByRole('button', { name: 'Start a round' }).click()
  await expect(office.getByRole('button', { name: /Suresh is on a round now/ })).toBeVisible()

  await read(phone, first!.code)
  await phone.getByRole('button', { name: 'Yes, all fine' }).click()
  await expect(phone.getByText(`1 of ${points.length} points`)).toBeVisible()
  await read(phone, second!.code)
  await phone.getByRole('button', { name: 'Something is wrong' }).click()
  await phone.getByRole('button', { name: 'Light is off' }).click()
  await phone.getByRole('button', { name: 'Report it and carry on' }).click()
  await expect(phone.getByText(`2 of ${points.length} points`)).toBeVisible()
  // The rest of the walk is more of the same, up to the last point.
  for (const p of rest) await guard.call('security.scan', { code: p.code })
  await expect(phone.getByText(`${points.length - 1} of ${points.length} points`)).toBeVisible()

  await phone.getByRole('button', { name: 'End the round early' }).click()
  const ending = phone.getByRole('dialog', { name: 'One point is left' })
  await expect(ending.getByRole('listitem')).toHaveText(last.name)
  await ending.getByRole('button', { name: 'The way was locked' }).click()
  await ending.getByRole('button', { name: 'End the round' }).click()
  await expect(phone.getByText('Round ended')).toBeVisible()
  await expect(phone.getByRole('main').getByRole('listitem').filter({ hasText: last.name })).toContainText('Not checked')

  // The newest is on top.
  await office.getByRole('button', { name: /^Light is off .* just now$/ }).first().click()
  const round = office.getByRole('dialog', { name: 'Suresh Yadav' })
  await expect(round).toContainText(`${points.length - 1} of ${points.length} points`)
  await expect(round).toContainText('The way was locked')
  await expect(round.getByRole('listitem').filter({ hasText: second!.name })).toContainText('Light is off')
  await expect(round.getByRole('listitem').filter({ hasText: last.name })).toContainText('Not checked')
  // So many points in a few seconds: nobody has walked there.
  await expect(round.getByText(/The stickers may have been photographed/)).toBeVisible()
})
