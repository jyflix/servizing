import { expect, test } from '@playwright/test'

/**
 * The build rewrites the day and night colours for older browsers. A dark picture on a light page, such as the ring at the gate,
 * has to keep its own colours after that, and so has a light card on a dark page.
 */
for (const [page_, inside, ink, card] of [
  ['light', 'scheme-dark', 'rgb(232, 239, 234)', 'rgb(21, 30, 26)'],
  ['dark', 'scheme-light', 'rgb(20, 32, 26)', 'rgb(255, 255, 255)'],
] as const)
  test(`${inside} keeps its colours on a ${page_} page`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: page_ })
    await page.goto('/login')
    await page.getByRole('group', { name: 'Language' }).waitFor()
    const seen = await page.evaluate((scheme) => {
      const box = document.createElement('div')
      box.className = scheme
      box.innerHTML = '<p class="card text-ink">Words</p>'
      document.body.append(box)
      const p = getComputedStyle(box.firstElementChild!)
      return { ink: p.color, card: p.backgroundColor }
    }, inside)
    expect(seen).toEqual({ ink, card })
  })
