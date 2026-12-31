import { EVERYONE, expect, homeOf, settled, test } from './people'

/** Opens everything a role can reach from its menu, on a phone and on a desk, and makes sure each page has something to say. */
for (const who of EVERYONE)
  for (const size of ['phone', 'desk'] as const)
    test(`${who} can open every page in the menu on a ${size}`, async ({ as }) => {
      test.setTimeout(120_000)
      const { page, open } = await as(who, size)
      await open(homeOf(who))
      const menu = page.getByRole('navigation', { name: 'Main' })
      const links = async () => menu.getByRole('link').evaluateAll((all) => all.map((a) => a.getAttribute('href')!))
      const paths = new Set(await links())
      const more = menu.getByRole('button', { name: /More|और/ })
      if (await more.count()) {
        await more.click()
        for (const href of await page.getByRole('dialog').getByRole('link').evaluateAll((all) => all.map((a) => a.getAttribute('href')!))) paths.add(href)
      }
      expect(paths.size).toBeGreaterThan(3)
      for (const path of paths)
        await test.step(path, async () => {
          await open(path)
          await settled(page)
          const main = page.locator('main')
          await expect(main).not.toContainText(/is not built yet|stopped working|nothing at this address|Something went wrong/i)
          expect((await main.innerText()).trim().length, `${path} is empty`).toBeGreaterThan(20)
          const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
          expect(sideways, `${path} scrolls sideways`).toBeLessThanOrEqual(1)
          const broken = await page.evaluate(() => document.body.innerText.match(/\b(NaN|undefined|Invalid Date|\[object Object\])\b/)?.[0] ?? null)
          expect(broken, `${path} shows a raw value`).toBeNull()
        })
    })

test('every message a person has received opens a real page', async ({ as }) => {
  test.setTimeout(180_000)
  for (const who of EVERYONE) {
    const person = await as(who)
    const { items } = await person.context.request
      .get(`/api/trpc/me.notifications?input=${encodeURIComponent(JSON.stringify({ json: {} }))}`)
      .then((r) => r.json())
      .then((b) => b.result.data.json as { items: { link: string; title: string }[] })
    for (const link of new Set(items.map((i) => i.link).filter(Boolean)))
      await test.step(`${who} opens ${link}`, async () => {
        await person.open(link)
        await expect(person.page.locator('main')).not.toContainText(/nothing at this address|stopped working/i)
      })
  }
})
