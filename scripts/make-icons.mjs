// Redraws the PNG icons from web/public/icon.svg. Run it after changing the mark: `node scripts/make-icons.mjs`.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const dir = fileURLToPath(new URL('../web/public/', import.meta.url))
const svg = readFileSync(`${dir}icon.svg`, 'utf8')
const square = svg.replace('rx="14"', 'rx="0"')
const jobs = [
  ['icon-192.png', 192, svg, true],
  ['icon-512.png', 512, svg, true],
  ['icon-180.png', 180, square, false],
  // Android crops these to a circle, so the mark sits well inside.
  ['icon-maskable.png', 512, square.replace('translate(8 8) scale(.75)', 'translate(14 14) scale(.5625)'), false],
  // The status-bar badge is a white shape on nothing.
  ['badge.png', 96, square.replace(/<rect width="64"[^>]+\/>/, '').replace('translate(8 8) scale(.75)', 'translate(2 2) scale(.94)').replace('#f5b51b', '#fff'), true],
]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
for (const [name, size, art, clear] of jobs) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${art}`)
  await page.screenshot({ path: dir + name, omitBackground: clear })
  await page.close()
}
await browser.close()
console.log(`Drew ${jobs.length} icons.`)
