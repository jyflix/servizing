import { expect, follow, movesIn, settled, test } from './people'

/*
 * Several roles are told the same, and one person can have two of them. A message opens in the one it is for, and the app changes its role
 * only when it is asked to: somebody may be in the middle of something.
 */
test('a message about work, opened while the app is on the flat, says whose it is and offers to change', async ({ as }) => {
  const admin = await as('admin')
  const desk = await as('helpdesk')
  const resident = await as('resident')
  const { home, leave } = await movesIn(admin, desk)
  await desk.call('me.switchTo', { membershipId: home })
  const raise = (title: string) => resident.call<{ id: string }>('tickets.raise', { category: 'cleaning', sub: 'lobby', title, place: 'Tower B lobby' })
  const whose = desk.page.getByText('That is in your other role: Helpdesk, Gulmohar Greens')

  const first = await raise('Lobby floor is wet')
  await desk.open('/resident/society')
  await follow(desk.page, /New complaint/)
  await expect(whose).toBeVisible()
  await expect(desk.page).toHaveURL(/\/resident\/society$/)
  await desk.page.getByRole('button', { name: 'Switch', exact: true }).click()
  await expect(desk.page).toHaveURL(new RegExp(`/desk/complaints/${first.id}$`))
  await expect(desk.page.getByText('Lobby floor is wet').first()).toBeVisible()
  // What the page still asks for as the office, it must not ask for as somebody at home.
  await settled(desk.page)

  // The same from the alert on a locked phone, which opens an address. Here the flat has a page of that name too, and it would be the wrong one.
  await desk.call('me.switchTo', { membershipId: home })
  const { items } = await desk.read<{ items: { kind: string; link: string }[] }>('me.notifications', {})
  await desk.page.goto(items.find((n) => n.kind === 'ticket_new')!.link)
  await expect(whose).toBeVisible()
  await expect(desk.page).toHaveURL(/\/resident$/)

  // And what is for everybody opens where they are.
  const { id: notice } = await admin.call<{ id: string }>('community.publish', { kind: 'maintenance', title: 'Water tank cleaning', body: 'On Sunday from 10 am.', audience: 'everyone' })
  await desk.open('/resident')
  await follow(desk.page, 'Water tank cleaning')
  await expect(desk.page).toHaveURL(new RegExp(`/resident/(society/)?notices/${notice}$`))
  await leave()
})
