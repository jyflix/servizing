import { expect, test, type Person } from './people'

test('what the admin has typed is still there when the tablet is turned, and leaving it unsaved asks first', async ({ as }) => {
  const { page, open } = await as('admin')
  await page.setViewportSize({ width: 1180, height: 820 })
  await open('/admin/settings')
  const hours = page.getByLabel('When somebody answers it')
  const before = await hours.inputValue()
  const typed = `${before}, not on Sundays`
  // Key by key and without a click before it, so that the first one counts too.
  await hours.focus()
  await page.keyboard.press('End')
  await page.keyboard.type(', not on Sundays')
  await expect(hours).toHaveValue(typed)
  // Upright there is no room for the list beside the form.
  const list = page.getByRole('navigation', { name: 'Settings' })
  await page.setViewportSize({ width: 820, height: 1180 })
  await expect(page.getByRole('heading', { level: 1, name: 'Phone numbers' })).toBeVisible()
  await expect(list).toBeHidden()
  await expect(hours).toHaveValue(typed)
  await page.setViewportSize({ width: 1180, height: 820 })
  await expect(list).toBeVisible()
  await expect(hours).toHaveValue(typed)

  await list.getByRole('button', { name: /^The gate/ }).click()
  const ask = page.getByRole('dialog', { name: 'Leave without saving?' })
  await ask.getByRole('button', { name: 'Go back' }).click()
  await expect(hours).toHaveValue(typed)
  await list.getByRole('button', { name: /^The gate/ }).click()
  await ask.getByRole('button', { name: 'Leave' }).click()
  await expect(page.getByRole('heading', { name: 'The gate' })).toBeVisible()
  await list.getByRole('button', { name: /^Phone numbers/ }).click()
  await expect(hours).toHaveValue(before)
})

test('two people on the same page of the settings both keep what they changed', async ({ as }) => {
  const [admin, office] = [await as('admin'), await as('hq')]
  const before = (await admin.read<{ settings: { gate: { gates: string[]; overstay: Record<'delivery' | 'cab' | 'service', number> } } }>('society.settings')).settings.gate
  const other = (kind: 'delivery' | 'cab') => (before.overstay[kind] === 45 ? 90 : 45)
  const gates = (who: Person) => who.page.getByRole('textbox', { name: /^Gate \d+$/ }).evaluateAll((all) => all.map((x) => (x as HTMLInputElement).value))
  try {
    for (const [who, at] of [[admin, '/admin/settings'], [office, '/hq/society/soc_gul/settings']] as const) {
      await who.page.setViewportSize({ width: 1180, height: 820 })
      await who.open(at)
      await who.page.getByRole('navigation', { name: 'Settings' }).getByRole('button', { name: /^The gate/ }).click()
      await expect(who.page.getByRole('heading', { name: 'The gate' })).toBeVisible()
      // Beside the menu and the list there is little room here, and a box that cuts its words hides what it is set to.
      const cut = await who.page.locator('form select').evaluateAll((all) =>
        all.flatMap((el) => {
          const [css, pen, text] = [getComputedStyle(el), document.createElement('canvas').getContext('2d')!, (el as HTMLSelectElement).selectedOptions[0]!.text]
          pen.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`
          return pen.measureText(text).width > el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) ? [text] : []
        }),
      )
      expect(cut).toEqual([])
    }
    const add = async (who: Person, name: string) => {
      await who.page.getByRole('button', { name: 'Add a gate' }).click()
      await who.page.getByLabel(`Gate ${before.gates.length + 1}`).fill(name)
    }
    await admin.page.getByLabel('Deliveries').selectOption(String(other('delivery')))
    await add(admin, 'Back lane')
    await office.page.getByLabel('Cabs').selectOption(String(other('cab')))
    await add(office, 'Service road')
    await admin.page.getByRole('button', { name: 'Save' }).click()
    await expect(admin.page.getByText('Saved 2 changes')).toBeVisible()
    // What the admin set comes in here by itself, and what is being typed here stays.
    await expect(office.page.getByLabel('Deliveries')).toHaveValue(String(other('delivery')))
    await expect(office.page.getByLabel('Cabs')).toHaveValue(String(other('cab')))
    expect(await gates(office)).toEqual([...before.gates, 'Service road'])
    await office.page.getByRole('button', { name: 'Save' }).click()
    for (const who of [office, admin]) {
      await expect.poll(async () => (await gates(who)).toSorted()).toEqual([...before.gates, 'Back lane', 'Service road'].toSorted())
      await expect(who.page.getByLabel('Deliveries')).toHaveValue(String(other('delivery')))
      await expect(who.page.getByLabel('Cabs')).toHaveValue(String(other('cab')))
    }
  } finally {
    await admin.call('society.saveSettings', { gate: before })
  }
})
