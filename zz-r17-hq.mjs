import { arrive, list, look, start, stop } from './zz-r17-kit.mjs'
await start()
for (const size of [{ width: 1366, height: 860 }, { width: 390, height: 844 }]) {
  const hq = await arrive('hq', { lang: 'en', size })
  const h = hq.page
  await hq.open('/hq/new')
  const fields = await h.locator('main input, main select').evaluateAll((all) => all.map((e) => `${e.labels?.[0]?.innerText ?? e.getAttribute('aria-label') ?? e.placeholder}`))
  if (size.width > 600) console.log('fields:', fields.join(' | '))
  const fill = async (label, v) => { const f = h.getByLabel(label).first(); if (await f.count()) await f.fill(v).catch(() => f.selectOption({ label: v }).catch(() => {})) }
  await fill(/name/i, 'Second Gulmohar'); await fill(/city/i, 'Jaipur'); await fill(/code/i, 'GUL'); await fill(/address/i, 'Sector 4'); await fill(/state/i, 'Rajasthan'); await fill(/PIN/i, '302017')
  for (let i = 0; i < 3; i++) { await h.locator('main form button[type=submit], main button[type=submit]').last().click().catch(() => {}); await h.waitForTimeout(700) }
  await look(`hq-code-taken-${size.width}`, hq, async () => { await h.getByRole('button', { name: /create|make|set up|build/i }).last().click() })
  await hq.close()
}
await stop()
