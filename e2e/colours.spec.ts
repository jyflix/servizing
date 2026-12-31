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
      // The last one is how lib/dayNight.ts writes a pair of colours in code.
      box.innerHTML = '<p class="card text-ink">Words</p><i style="color: var(--day, rgb(20, 32, 26)) var(--night, rgb(232, 239, 234))"></i>'
      document.body.append(box)
      const [p, i] = [...box.children].map((e) => getComputedStyle(e))
      return { ink: p!.color, card: p!.backgroundColor, inCode: i!.color }
    }, inside)
    expect(seen).toEqual({ ink, card, inCode: ink })
  })
