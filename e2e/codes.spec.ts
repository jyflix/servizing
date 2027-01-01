import { encode } from 'uqr'
import { expect, test, type Person } from './people'

/*
 * The box for six digits at the gate: a guest's pass, a helper's card or a permit, typed or held up to the camera. Whatever is held up gets
 * an answer, and the box goes on reading after it.
 */

const unit = async (resident: Person) => (await resident.read<{ unitId: string }[]>('gate.passes'))[0]?.unitId
const invite = async (resident: Person, name: string): Promise<{ id: string; code: string }> => {
  const from = new Date()
  return resident.call('gate.createPass', { unitId: await unit(resident), kind: 'guest', name, validFrom: from, validTo: new Date(from.getTime() + 6 * 3_600_000) })
}
const box = (p: Person) => p.page.getByRole('dialog', { name: 'Pass code' })
const type = async (p: Person, code: string) => {
  for (const digit of code) await box(p).getByRole('button', { name: digit, exact: true }).click()
}

/** A camera that shows what it is given. The reading is the app's own. */
async function camera(p: Person): Promise<(...texts: string[]) => Promise<void>> {
  await p.context.grantPermissions(['camera'])
  await p.page.addInitScript(() => {
    const w = window as Window & { held?: boolean[][][] }
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 480 })
      const pen = canvas.getContext('2d')!
      const draw = () => {
        pen.fillStyle = '#b9b4a8'
        pen.fillRect(0, 0, 900, 480)
        for (const [n, rows] of (w.held ?? []).entries()) {
          const size = Math.floor(380 / (rows.length + 6))
          pen.fillStyle = '#fff'
          pen.fillRect(40 + n * 420, 50, size * (rows.length + 6), size * (rows.length + 6))
          pen.fillStyle = '#111'
          rows.forEach((row, y) => row.forEach((dark, x) => dark && pen.fillRect(40 + n * 420 + (x + 3) * size, 50 + (y + 3) * size, size, size)))
        }
      }
      draw()
      setInterval(draw, 60)
      return canvas.captureStream(15)
    }
  })
  return (...texts) => p.page.evaluate((held) => void ((window as Window & { held?: boolean[][][] }).held = held), texts.map((text) => encode(text).data))
}

test('the scanner says what is no pass, asks once about a code however long it is held up, and reads the next one', async ({ as }) => {
  const resident = await as('resident')
  const pass = await invite(resident, 'Rohan Bhatia')
  const guard = await as('guard')
  const hold = await camera(guard)
  let asked = 0
  guard.page.on('request', (r) => void (r.url().includes('gate.checkCode') && asked++))
  await guard.open('/guard')
  await guard.page.getByRole('button', { name: 'Scan a pass' }).click()
  await hold('upi://pay?pa=milk@upi&pn=Milkman')
  await expect(box(guard)).toContainText('This is not a pass.', { timeout: 15_000 })
  await hold('000000')
  await expect(box(guard)).toContainText('No pass has this code.')
  await guard.refused()
  await guard.page.waitForTimeout(1500)
  expect(asked).toBe(1)
  // The square to pay with hangs at the gate, and stays in the picture.
  await hold('upi://pay?pa=milk@upi&pn=Milkman', pass.code)
  await expect(box(guard)).toContainText('Rohan Bhatia')
  await expect(box(guard)).toContainText('This pass is good')
  await box(guard).getByRole('button', { name: 'Try another code' }).click()
  await expect(box(guard).locator('video')).toBeVisible()
  await guard.page.waitForTimeout(1500)
  await expect(box(guard)).not.toContainText('Rohan Bhatia')
  await resident.call('gate.cancelPass', { passId: pass.id })
})

test('on a slow line the box answers for the code that was typed last', async ({ as }) => {
  const resident = await as('resident')
  const [first, second] = [await invite(resident, 'Kiran Rao'), await invite(resident, 'Asha Verma')]
  const guard = await as('guard')
  await guard.open('/guard')
  await guard.page.getByRole('button', { name: 'Pass code' }).click()
  const arrive = await guard.holdAnswer('gate.checkCode')
  await type(guard, first.code)
  for (let n = 0; n < 6; n++) await box(guard).getByRole('button', { name: 'Delete' }).click()
  await type(guard, second.code)
  await expect(box(guard)).toContainText('Asha Verma')
  await arrive()
  await guard.page.waitForTimeout(300)
  await expect(box(guard)).toContainText('Asha Verma')
  await expect(box(guard)).not.toContainText('Kiran Rao')
  for (const p of [first, second]) await resident.call('gate.cancelPass', { passId: p.id })
})

test('whoever is putting a digit right hears nothing more about the code that was wrong', async ({ as }) => {
  const resident = await as('resident')
  const pass = await invite(resident, 'Farida Khan')
  const last = pass.code.slice(5)
  const guard = await as('guard')
  await guard.open('/guard')
  await guard.page.getByRole('button', { name: 'Pass code' }).click()
  const arrive = await guard.holdAnswer('gate.checkCode')
  await type(guard, pass.code.slice(0, 5) + ((Number(last) + 1) % 10))
  await box(guard).getByRole('button', { name: 'Delete' }).click()
  await arrive()
  await guard.refused()
  await expect(box(guard)).not.toContainText('No pass has this code.')
  // The five digits that were right are still there, so the sixth is enough.
  await type(guard, last)
  await expect(box(guard)).toContainText('Farida Khan')
  await resident.call('gate.cancelPass', { passId: pass.id })
})

test('a code nobody could look up is tried again with one tap', async ({ as }) => {
  const resident = await as('resident')
  const pass = await invite(resident, 'Naseem Khan')
  const guard = await as('guard')
  await guard.open('/guard')
  await guard.page.getByRole('button', { name: 'Pass code' }).click()
  await guard.signal(false)
  await type(guard, pass.code)
  const again = box(guard).getByRole('button', { name: new RegExp(`^Try ${pass.code.slice(0, 3)} ${pass.code.slice(3)} again`) })
  await expect(again).toBeVisible()
  await guard.signal(true)
  await again.click()
  await expect(box(guard)).toContainText('Naseem Khan')
  await resident.call('gate.cancelPass', { passId: pass.id })
})

test('a phone on its side shows all the keys, and what came of the code', async ({ as }) => {
  const resident = await as('resident')
  const pass = await invite(resident, 'Meenal Joshi')
  await resident.call('gate.cancelPass', { passId: pass.id })
  const guard = await as('guard')
  await guard.page.setViewportSize({ width: 740, height: 330 })
  await guard.open('/guard')
  await guard.page.getByRole('button', { name: 'Pass code' }).click()
  await type(guard, pass.code)
  const verdict = box(guard).getByRole('alert')
  await expect(verdict).toHaveText('The resident cancelled this pass.')
  await expect(verdict).toBeInViewport({ ratio: 0.95 })
})
