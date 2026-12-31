import { EVERYONE, expect, homeOf, settled, test, type Person } from './people'

const FAILED = /is not built yet|stopped working|nothing at this address|Something went wrong|यह पेज रुक गया|यहां कुछ नहीं है|कुछ गड़बड़ हुई/i

/** The page that is open has something to say, fits the screen and shows nothing raw. */
async function isSound({ page }: Person, path: string) {
  await settled(page)
  await expect.soft(page.locator('main'), path).not.toContainText(FAILED)
  const { sideways, raw } = await page.evaluate(() => ({
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    raw: document.body.innerText.match(/\b(NaN|undefined|Invalid Date|\[object Object\])\b/)?.[0] ?? null,
  }))
  expect.soft(sideways, `${path} scrolls sideways`).toBeLessThanOrEqual(1)
  expect.soft(raw, `${path} shows a raw value`).toBeNull()
}

// Everything a role can reach from its menu: on a phone by its address, as from a message, and on a desk by the menu itself.
for (const who of EVERYONE) {
  // The gate and the crew start in Hindi, so that is how their phones are looked at.
  const lang = who === 'guard' || who === 'crew' ? 'hi' : 'en'
  test(`${who} can open every page in the menu on a phone${lang === 'hi' ? ', in Hindi' : ''}`, async ({ as }) => {
    test.setTimeout(120_000)
    const person = await as(who, 'phone', lang)
    const { page, open } = person
    await open(homeOf(who))
    const menu = page.getByRole('navigation', { name: /^(Main|मुख्य मेनू)$/ })
    const paths = new Set(await menu.getByRole('link').evaluateAll((all) => all.map((a) => a.getAttribute('href')!)))
    const more = menu.getByRole('button', { name: /More|और/ })
    if (await more.count()) {
      await more.click()
      for (const href of await page.getByRole('dialog').getByRole('link').evaluateAll((all) => all.map((a) => a.getAttribute('href')!))) paths.add(href)
    }
    expect(paths.size).toBeGreaterThan(3)
    for (const path of paths)
      await test.step(path, async () => {
        await open(path)
        await isSound(person, path)
        if (lang === 'hi') await expect.soft(page.locator('main').getByRole('heading').first(), `the heading of ${path}`).toHaveText(/[ऀ-ॿ]/)
      })
  })

  test(`${who} can reach every page from the menu on a desk`, async ({ as }) => {
    test.setTimeout(120_000)
    const person = await as(who, 'desk')
    await person.open(homeOf(who))
    const links = await person.page.getByRole('navigation', { name: 'Main' }).getByRole('link').all()
    expect(links.length).toBeGreaterThan(3)
    for (const link of links) {
      const path = (await link.getAttribute('href'))!
      await test.step(path, async () => {
        await link.click()
        await expect(link).toHaveAttribute('aria-current', 'page')
        await isSound(person, path)
      })
    }
  })
}

test('every kind of message a person has received opens a real page', async ({ as }) => {
  test.setTimeout(180_000)
  for (const who of EVERYONE) {
    const person = await as(who)
    const { items } = await person.read<{ items: { link: string }[] }>('me.notifications', {})
    // One of each kind: what tells two complaints apart is the end of the address.
    const kinds = new Map(items.filter((i) => i.link).map((i) => [i.link.replace(/_\w+/g, ''), i.link]))
    for (const link of kinds.values())
      await test.step(`${who} opens ${link}`, async () => {
        await person.open(link)
        await expect.soft(person.page.locator('main'), `${who} opens ${link}`).not.toContainText(FAILED)
      })
  }
})
