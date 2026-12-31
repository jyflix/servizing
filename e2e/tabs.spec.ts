import type { Page } from '@playwright/test'
import { expect, fresh, settled, test } from './people'

/** A browser opens six connections to a plain http server and no more, and each open line to the server takes one. */
const TABS = 8

test('eight tabs of one person share one line, and every tab hears the news', async ({ as }) => {
  const admin = await as('admin')
  const resident = await as('resident')
  const lines: Page[] = []
  admin.context.on('request', (r) => {
    if (r.url().endsWith('/api/live')) lines.push(r.frame().page())
  })
  const tabs = [admin.page, ...(await Promise.all(Array.from({ length: TABS - 1 }, () => admin.context.newPage())))]
  await Promise.all(tabs.map(async (tab) => {
    await tab.goto('/admin/complaints')
    await settled(tab)
  }))
  expect(lines).toHaveLength(1)

  const complain = async () => {
    const title = `Tap ${fresh()} drips`
    await resident.call('tickets.raise', { category: 'plumbing', sub: 'leak', title, place: 'Tower B lobby' })
    return title
  }
  const first = await complain()
  for (const tab of tabs) await expect(tab.getByText(first)).toBeVisible()

  await test.step('when the tab with the line is closed, another one takes over', async () => {
    const [holder] = lines
    tabs.splice(tabs.indexOf(holder!), 1)
    await holder!.close()
    await expect.poll(() => lines.length).toBe(2)
    const second = await complain()
    for (const tab of tabs) await expect(tab.getByText(second)).toBeVisible()
  })

  await test.step('a tab that has been put to sleep loses the line to one that is awake', async () => {
    const holder = lines[1]!
    // A phone does this to a tab at the back. Here its script is stopped, so that it neither hears nor answers.
    const inside = await admin.context.newCDPSession(holder)
    await inside.send('Debugger.enable')
    await inside.send('Debugger.pause')
    await expect.poll(() => lines.length, { timeout: 15_000 }).toBeGreaterThan(2)
    const third = await complain()
    for (const tab of tabs) if (tab !== holder) await expect(tab.getByText(third)).toBeVisible()
  })
})
