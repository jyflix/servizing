import { minutesOf } from '@shared/time'
import { allJobs } from '../../jobs'
import type { Db } from '../client'
import { askFlats, broadcast, fileDocuments, handOver, openPlaces, putUpNotices, takePulse } from './community'
import { history, ongoing, tellAll, type Draft } from './complaints'
import { Gate, gulmoharGate } from './gate'
import { follow, gulmohar, STORY_FLATS } from './gulmohar'
import { employ } from './helpers'
import { fillInboxes, remindLate, tellHeadOffice } from './inbox'
import { keepBooks, spend } from './money'
import { headOffice, populate, waitingToJoin, type Soc } from './people'
import { takePhotos } from './photos'
import { equip, failPumpCheck, stockUp } from './plant'
import { keepRecord } from './record'
import { PROFILES } from './profiles'
import { noRows, save, type Rows } from './save'
import { Rota } from './shifts'
import { Clock, Dice, Phones } from './tools'
import { checkIn, keepLog, noteIncidents, pastAlerts, patrol, permitWork } from './watch'

/** Fills an empty database with a builder, eight societies and everything that has happened in them up to `now`. Runs in Node and in the browser alike. */
export async function seed(db: Db, { now }: { now: Date }): Promise<void> {
  await save(db, await compose(now))
}

/** The same without a database: every row of the demo, worked out in memory. */
export async function compose(now: Date): Promise<Rows> {
  const rows = noRows()
  const clock = new Clock(now)
  const phones = new Phones()
  headOffice(rows, clock, phones)
  for (const [i, profile] of PROFILES.entries()) {
    const main = profile.code === 'GUL'
    const soc = populate(profile, rows, clock, new Dice(20_261 + i * 977), phones, main ? STORY_FLATS : [])
    if (main) await tellMainStory(soc)
    else tellShortStory(soc)
    keepRecord(soc)
  }
  doneForToday(rows, clock)
  // They all have one role. Whoever is given another one while looking around still opens what they have in the one it was for.
  for (const n of rows.notifications) n.hats = rows.memberships.filter((m) => m.userId === n.userId).map((m) => m.id!)
  return rows
}

/** What every society has, large or small. */
function everyday(soc: Soc, rota: Rota): Gate {
  const gate = new Gate(soc, rota)
  equip(soc, rota)
  gate.traffic()
  employ(soc, rota, gate)
  patrol(soc, rota)
  pastAlerts(soc, rota)
  putUpNotices(soc)
  fileDocuments(soc)
  takePulse(soc)
  return gate
}

async function tellMainStory(soc: Soc): Promise<void> {
  const rota = new Rota(soc, 30)
  rota.write()
  const story = gulmohar(soc, rota)
  const told = tellAll(soc, [...history(soc, rota), ...story.drafts])
  follow(soc, story, told)
  await takePhotos(soc)
  const gate = everyday(soc, rota)
  const pump = told.get(story.pump)!
  failPumpCheck(soc, { id: pump.id, number: pump.number })
  stockUp(soc)
  const { parcelCode } = gulmoharGate(soc, gate)
  keepLog(soc, rota)
  permitWork(soc, gate)
  noteIncidents(soc, rota)
  broadcast(soc)
  askFlats(soc)
  waitingToJoin(soc)
  // Bills come last: they take in what was charged for repairs and bookings.
  const hall = openPlaces(soc)!
  keepBooks(soc)
  spend(soc)
  remindLate(soc)
  fillInboxes(soc, story, told as Map<Draft, never>, { parcelCode, hall })
}

function tellShortStory(soc: Soc): void {
  const rota = new Rota(soc, 7)
  rota.write()
  tellAll(soc, [...history(soc, rota), ...ongoing(soc, rota)])
  const gate = everyday(soc, rota)
  gate.insideNow()
  gate.parcels([[soc.livedIn[3]!, 'Amazon', soc.clock.awake(140), 1], [soc.livedIn[7]!, 'Flipkart', soc.clock.awake(320), 2]], 6)
  checkIn(soc)
  openPlaces(soc)
  keepBooks(soc)
  spend(soc)
  remindLate(soc)
  if (!soc.p.bills.months) handOver(soc)
  if (soc.p.code === 'PAL') tellHeadOffice(soc.rows, soc, soc.p.licences[0]![0])
}

/** The app has already done its daily rounds, so that it does not wake everybody up with old news in its first minute. */
function doneForToday(rows: Rows, clock: Clock): void {
  for (const { name, every } of allJobs) if ('dailyAt' in every && clock.minute >= minutesOf(every.dailyAt)) rows.appState.push({ key: `job:${name}`, value: clock.today, updatedAt: clock.now })
}
