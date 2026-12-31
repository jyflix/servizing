// Redraws the PNG icons from web/public/icon.svg. Run it after changing the mark: `node scripts/make-icons.mjs`.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Siren, Wrench } from '@phosphor-icons/react/ssr'
import { chromium } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const dir = fileURLToPath(new URL('../web/public/', import.meta.url))
const svg = readFileSync(`${dir}icon.svg`, 'utf8')
const square = svg.replace('rx="14"', 'rx="0"')
/** What a long press on the installed app offers, drawn on the colour the app uses for it. */
const shortcut = (icon, colour) => `<svg viewBox="0 0 96 96"><rect width="96" height="96" rx="24" fill="${colour}"/><g transform="translate(20 20)">${renderToStaticMarkup(createElement(icon, { weight: 'fill', size: 56, color: '#fff' }))}</g></svg>`
const jobs = [
  ['shortcut-sos.png', 96, shortcut(Siren, '#c22e1d'), true],
  ['shortcut-report.png', 96, shortcut(Wrench, '#1d3ba8'), true],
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
