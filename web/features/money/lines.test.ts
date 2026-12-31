import { expect, it } from 'vitest'
import { lineName, partHi } from './lines'

const en = (a: string) => a
const hi = (_: string, b: string) => b

it('says a part, its price and its complaint', () => {
  const line = 'Geyser thermostat, 1 pc × ₹340, complaint #104'
  expect(lineName(line, en)).toBe('Geyser thermostat, 1 pc at ₹340, complaint #104')
  expect(lineName(line, en, true)).toBe('Geyser thermostat, 1 pc at ₹340')
  expect(lineName(line, hi)).toBe('गीज़र का थर्मोस्टेट, 1 पीस × ₹340, शिकायत #104')
  expect(lineName('Angle valve, half inch, 2 pc × ₹210, complaint #7', hi, true)).toBe('एंगल वाल्व, आधा इंच, 2 पीस × ₹210')
  expect(partHi('Copper wire, 3 metre')).toBe('तांबे का तार, 3 मीटर')
})

it('says the labour, a booking, a fine and what was there before', () => {
  expect(lineName('Labour for "Geyser", complaint #104', hi)).toBe('मज़दूरी, गीज़र, शिकायत #104')
  expect(lineName('Clubhouse, Sat, 2 Jan, 7:00 pm to 9:00 pm', hi)).toBe('क्लब हाउस, शनि, 2 जनवरी, 7:00 pm से 9:00 pm')
  expect(lineName('Bank charge for returned cheque 004512', hi)).toBe('लौटे चेक 004512 पर बैंक का शुल्क')
  expect(lineName('From before you moved in', hi)).toBe('आपके आने से पहले का')
})

it('leaves alone what the office typed itself', () => {
  expect(lineName('Late hand-over of the hall', hi)).toBe('Late hand-over of the hall')
  expect(lineName('Two extra parking stickers, 2 for the car', en)).toBe('Two extra parking stickers, 2 for the car')
})
