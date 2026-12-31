import { SLA } from '@shared/catalog'
import { addServiceMinutes } from '@shared/sla'
import { asActor, serviceBefore, type Draft, type Start } from './complaints'
import type { Member, Soc } from './people'
import type { Rota } from './shifts'
import { later, latest } from './tools'

/** Flats the story of Gulmohar Greens needs somebody in. */
export const STORY_FLATS = ['B-904', 'A-302', 'A-602', 'A-704', 'A-1101', 'A-1104', 'A-1203', 'B-302', 'C-302', 'C-601', 'C-803', 'D-204', 'D-301', 'D-503', 'D-602']

/** The upkeep check that found a weak pump. The plant's log book tells the same story from its side. */
export const PUMP_CHECK = { title: 'Water pumps: morning check', pump: 'Water pump 2', item: 'Delivery pressure', value: 1.4, range: '2 to 4 bar' }
export const pumpCheckedAt = (soc: Soc): Date => soc.clock.last('07:35', 40)

export interface GulmoharStory {
  drafts: Draft[]
  /** The complaints other parts of the story point to. */
  leak: Draft
  fan: Draft
  flush: Draft
  lift: Draft
  pump: Draft
  doneToday: Draft
}

/**
 * Every open complaint in Gulmohar Greens, told from the moment the demo starts. Three have nobody, two are close to their
 * deadline, one is past it and one waits for a part. Everything else has been fixed.
 */
export function gulmohar(soc: Soc, rota: Rota): GulmoharStory {
  const { clock } = soc
  const worker = (key: string) => soc.worker(key)
  const [ramesh, deepak, anil, pooja] = [worker('ramesh'), worker('deepak'), worker('anil'), worker('pooja')]
  const service = (from: Date, mins: number) => addServiceMinutes(from, mins, false)
  const raise = (start: Omit<Start, 'by'>, tell: Draft['tell'], by?: Start['by']): Draft => ({ start: { ...start, by: by ?? asActor(start.contact!) }, tell })
  const home = (label: string): { flat: Start['flat']; contact: Member } => {
    const flat = soc.flat(label)
    return { flat, contact: soc.member(flat) }
  }
  const meera = asActor({ userId: 'usr_meera' })
  const b904 = { flat: soc.flat('B-904'), contact: soc.flat('B-904').people[0] as Member }
  // Minutes since Ramesh and Irfan began today's shift. Never less than three quarters of an hour.
  const began = rota.began(ramesh)
  const onDuty = Math.floor((clock.now.getTime() - began.getTime()) / 60_000)

  // ── Meera ──────────────────────────────────────────────────────────
  const leak = raise({ at: clock.ago(43), category: 'plumbing', sub: 'leak', title: 'Kitchen sink is leaking', detail: 'Water is collecting in the cabinet under the sink. We have put a bucket there.', priority: 'high', ...b904 }, (s) => {
    s.assign(later(clock.ago(43), 0.01), ramesh, undefined, 'Plumber, here now, 3 open jobs').accept(clock.ago(39)).travel(clock.ago(6))
  })
  const fanFixed = clock.atWork(clock.ago(150), '10:00', '17:30')
  const fanRaised = serviceBefore(soc, fanFixed, 560)
  const fan = raise({ at: fanRaised, category: 'electrical', sub: 'fan', title: 'Bathroom exhaust fan does not start', detail: 'It hums but the blades do not turn.', ...b904 }, (s) => {
    s.assign(later(fanRaised, 24), deepak, pooja).accept(later(fanRaised, 41)).travel(later(fanFixed, -44)).begin(later(fanFixed, -35)).part(later(fanFixed, -9), 'capacitor').labour(later(fanFixed, -8))
    s.resolve(fanFixed, 'Changed the capacitor and cleaned the blades. It runs quietly now.')
  })
  const geyserFixed = clock.at(-24, '16:10')
  const geyserRaised = clock.at(-25, '20:40')
  const geyser = raise({ at: geyserRaised, category: 'electrical', sub: 'geyser', title: 'Geyser is not heating', detail: 'The one in the master bathroom. The light comes on.', ...b904 }, (s) => {
    s.assign(clock.at(-24, '09:12'), deepak, anil).accept(clock.at(-24, '09:20')).travel(later(geyserFixed, -52)).begin(later(geyserFixed, -44)).part(later(geyserFixed, -12), 'thermostat').labour(later(geyserFixed, -11)).resolve(geyserFixed, 'Replaced the thermostat. Hot water in twelve minutes.', true)
    s.rate(later(geyserFixed, 31), meera, 5, 'Explained what was wrong and cleaned up after.', 'polite')
  })
  const flushFixed = clock.at(-9, '17:25')
  const flush = raise({ at: clock.at(-9, '12:50'), category: 'plumbing', sub: 'flush', title: 'Flush keeps running in the guest bathroom', detail: 'We can hear it all night.', ...b904 }, (s) => {
    s.assign(clock.at(-9, '13:15'), ramesh, anil).accept(clock.at(-9, '13:22')).travel(later(flushFixed, -39)).begin(later(flushFixed, -31)).part(later(flushFixed, -7), 'flushkit').labour(later(flushFixed, -6)).resolve(flushFixed, 'Fitted a new flush valve kit. It stops as it should.')
    s.close(later(flushFixed, 95), 'owner', meera).rate(later(flushFixed, 96), meera, 5, 'Came the same day. Quick and neat.', 'quick')
  })

  // ── The rest of Ramesh's day ───────────────────────────────────────
  const flushAsked = clock.atWork(later(began, -150), '08:30', '21:30')
  const cistern = raise({ at: flushAsked, category: 'plumbing', sub: 'flush', title: 'Flush tank does not fill', detail: 'The children use this bathroom.', ...home('A-302') }, (s) => void s.assign(later(began, 4), ramesh, anil).accept(later(began, 9)))
  const tapAsked = clock.atWork(later(began, -260), '08:30', '21:10')
  // This afternoon when there is still time, unless he has just worked through the night.
  const visitDay = clock.minute >= 405 && clock.minute < 780 ? 0 : 1
  const tap = raise(
    { at: tapAsked, category: 'plumbing', sub: 'fitting', title: 'Fit a new tap in the utility area', detail: 'We have bought the tap. It is on the kitchen counter.', slot: { from: clock.at(visitDay, '16:00'), to: clock.at(visitDay, '18:00') }, ...home('C-601') },
    (s) => void s.assign(later(began, 6), ramesh, pooja),
  )
  const mixer = raise({ at: clock.at(-2, '10:20'), category: 'plumbing', sub: 'leak', title: 'Basin mixer is leaking', detail: 'It drips from the base of the handle.', ...home('D-503') }, (s) => {
    s.assign(clock.at(-2, '10:45'), ramesh, anil).accept(clock.at(-2, '10:58')).travel(clock.at(-2, '11:40')).begin(clock.at(-2, '11:52'))
    s.hold(clock.at(-2, '12:15'), 'part', 'It needs a 35 mm cartridge and there is none left in the store.', clock.at(1, '17:00')).say(clock.at(-2, '12:40'), anil, 'Ordered three. The shop promises them by tomorrow evening.', true)
  })
  const doneAgo = Math.min(95, onDuty - 20, Math.max(9, clock.minute - 3))
  const overflowRaised = clock.ago(doneAgo + 36)
  const doneToday = raise({ at: overflowRaised, category: 'plumbing', sub: 'blocked', title: 'Toilet is overflowing', detail: 'Water has reached the bedroom door.', ...home('A-1104') }, (s) => {
    const inTime = began < overflowRaised
    s.assign(inTime ? later(overflowRaised, 0.01) : later(began, 1), ramesh, inTime ? undefined : anil, 'Plumber, here now, 2 open jobs').accept(latest(later(overflowRaised, 2), later(began, 2))).begin(clock.ago(doneAgo + 17))
    s.resolve(clock.ago(doneAgo), 'Cleared the line with the machine and disinfected the floor.', true)
  })
  const praised = [
    ['A-602', -13, 'leak', 'Shower arm is leaking', 'Changed the arm and sealed the joint.', 'neat', 'He put a cloth down before he started. Not one drop on the floor.'],
    ['D-301', -22, 'blocked', 'Kitchen sink is blocked', 'Cleared the trap and showed the family how to do it.', 'extra_mile', 'Came back in the evening on his own to check that it was still draining.'],
    ['D-602', -33, 'leak', 'Water dripping from the geyser inlet', 'Replaced the angle valve.', 'polite', 'My mother was alone at home. He explained everything to her patiently.'],
  ] as const
  const thanks = praised.map(([label, day, sub, title, note, kind, words]) => {
    const at = clock.at(day, '10:35')
    const { flat, contact } = home(label)
    return raise({ at, category: 'plumbing', sub, title, flat, contact }, (s) => {
      s.assign(later(at, 5), ramesh, anil).accept(later(at, 11)).travel(later(at, 48)).begin(later(at, 57)).resolve(later(at, 92), note, true).rate(later(at, 130), asActor(contact), 5, words, kind)
    })
  })

  // ── Nobody has these yet ───────────────────────────────────────────
  const towerGuard = soc.staff.find((w) => w.post === 'Tower lobbies' && rota.isHere(w)) ?? rota.guardAt(clock.now)
  const fresh = [
    raise({ at: clock.ago(34), category: 'common_power', sub: 'dark', title: 'Staircase light is out', detail: 'Between the third and the fourth floor. People are using their phones to see.', place: 'Tower C stairs, floor 3', source: 'guard' }, () => {}, towerGuard),
    raise({ at: clock.awake(118), category: 'carpentry', sub: 'door', title: 'Balcony door does not slide', detail: 'It takes two of us to shut it.', ...home('A-704') }, () => {}),
    raise({ at: clock.awake(66), category: 'pest', sub: 'cockroach', title: 'Cockroaches in the kitchen', ...home('B-302') }, () => {}),
  ]

  // ── Close to the deadline, and past it ─────────────────────────────
  const liftRaised = clock.ago(188)
  const lift = raise({ at: liftRaised, category: 'lift', sub: 'stopped', title: 'Lift 2 has stopped with its doors open', detail: 'It beeps and does not move. Lift 1 is working.', place: 'Tower A, lift 2', assetId: 'ast_gul_lift_a2', contact: home('A-1203').contact }, (s) => {
    const inTime = began < liftRaised
    const given = inTime ? later(liftRaised, 0.01) : later(began, 3)
    s.assign(given, worker('irfan'), inTime ? undefined : anil, 'Lift technician, here now, no open jobs').accept(later(given, 3)).begin(latest(later(given, 12), clock.ago(150)))
    s.say(clock.ago(22), worker('irfan'), 'The door motor has burnt out. A new one is on its way from the company. Lift 1 is running normally.')
  })
  const cupboardDue = service(clock.now, 75)
  const cupboardRaised = serviceBefore(soc, cupboardDue, SLA.low.resolve)
  const cupboard = raise({ at: cupboardRaised, category: 'carpentry', sub: 'cabinet', title: 'Kitchen cabinet door is hanging', detail: 'By one hinge. We are afraid it will fall on somebody.', ...home('C-302') }, (s) => void s.assign(service(cupboardRaised, 130), worker('harish'), anil).accept(service(cupboardRaised, 155)))
  const dampDue = serviceBefore(soc, clock.now, 150)
  const dampRaised = serviceBefore(soc, dampDue, SLA.normal.resolve)
  const c803 = home('C-803')
  const damp = raise({ at: dampRaised, category: 'civil', sub: 'seepage', title: 'Damp patch on the bedroom ceiling', detail: 'It has grown to the size of a dinner plate.', ...c803 }, (s) => {
    s.assign(service(dampRaised, 70), worker('shivlal'), anil).accept(service(dampRaised, 95)).say(service(dampRaised, 640), worker('shivlal'), 'Checked it. The bathroom above needs new grouting first. The wall has to dry before I plaster.').remind(service(dampRaised, 1010), asActor(c803.contact))
  })

  // ── Going well ─────────────────────────────────────────────────────
  const asked = (mins: number) => serviceBefore(soc, clock.now, mins)
  const [santosh, ratan] = [worker('santosh'), worker('ratan')]
  const [socketAt, branchAt, oilAt, buttonAt] = [asked(210), asked(330), asked(420), asked(290)]
  const pumpAt = pumpCheckedAt(soc)
  const pump = raise(
    {
      at: pumpAt, category: 'water', sub: 'pressure', title: `${PUMP_CHECK.pump}, ${PUMP_CHECK.item}: ${PUMP_CHECK.value} bar, should be ${PUMP_CHECK.range}`, place: 'Pump room', source: 'upkeep', assetId: 'ast_gul_pump_2',
      detail: `${santosh.name} found this during "${PUMP_CHECK.title}".\n${PUMP_CHECK.item}: ${PUMP_CHECK.value} bar, should be ${PUMP_CHECK.range}\nThe seal is dripping. Pump 1 is carrying the load.`,
    },
    // Not on the working clock: the check can be forty minutes old and the working day a quarter of an hour.
    (s) => void s.assign(later(pumpAt, 20), santosh, anil).accept(later(pumpAt, 32)),
    { userId: santosh.userId, role: 'system' },
  )
  const going = [
    raise({ at: socketAt, category: 'electrical', sub: 'switch', title: 'Loose socket in the living room', detail: 'The plug falls out by itself.', ...home('D-204') }, (s) => void s.assign(service(socketAt, 25), deepak, pooja).accept(service(socketAt, 40))),
    raise({ at: branchAt, category: 'garden', sub: 'tree', title: 'A branch is touching the cars', detail: 'Near the third slot.', place: 'Visitor parking', contact: home('D-204').contact }, (s) => {
      s.assign(service(branchAt, 30), ratan, anil).accept(service(branchAt, 50))
      if (rota.isHere(ratan)) s.begin(latest(service(branchAt, 110), clock.ago(38)))
    }),
    raise({ at: oilAt, category: 'cleaning', sub: 'basement', title: 'Oil on the basement floor', detail: 'Near the ramp. A scooter nearly slipped.', place: 'Basement parking', source: 'inspection' }, (s) => void s.assign(service(oilAt, 12), worker('kamla'), worker('kavita')).accept(service(oilAt, 30)), anil),
    raise({ at: buttonAt, category: 'lift', sub: 'panel', title: 'Lift button for the top floor does not light up', place: 'Tower B, lift 1', assetId: 'ast_gul_lift_b1', contact: home('B-302').contact }, (s) => void s.assign(service(buttonAt, 18), worker('irfan'), anil).accept(service(buttonAt, 60))),
    pump,
  ]

  // ── Fixed, and waiting for somebody to say so ──────────────────────
  const tileFixed = clock.atWork(clock.ago(200), '10:20', '16:40')
  const tileRaised = serviceBefore(soc, tileFixed, 900)
  const ovenFixed = clock.last('19:10', 60)
  const ovenRaised = serviceBefore(soc, ovenFixed, 640)
  const studyFixed = clock.at(-1, '16:20')
  const confirmed = clock.last('08:35', 5)
  const ending = [
    raise({ at: tileRaised, category: 'civil', sub: 'tiles', title: 'Broken tile near the pool steps', detail: 'Somebody could cut their foot.', place: 'Swimming pool', contact: home('A-1101').contact }, (s) => void s.assign(service(tileRaised, 60), worker('shivlal'), anil).accept(service(tileRaised, 85)).begin(later(tileFixed, -70)).part(later(tileFixed, -20), 'cement', 2).resolve(tileFixed, 'Replaced the tile and smoothed the edge. Please keep off it until evening.')),
    raise({ at: ovenRaised, category: 'electrical', sub: 'switch', title: 'MCB trips when the oven is on', ...home('A-1101') }, (s) => void s.assign(service(ovenRaised, 30), worker('naresh'), anil).accept(later(ovenFixed, -80)).travel(later(ovenFixed, -47)).begin(later(ovenFixed, -38)).part(later(ovenFixed, -6), 'mcb').labour(later(ovenFixed, -5)).resolve(ovenFixed, 'The oven is on its own line now, with a 32 amp MCB.')),
    raise({ at: clock.at(-2, '19:20'), category: 'electrical', sub: 'light', title: 'Tube light flickers in the study', ...home('D-602') }, (s) => {
      s.assign(clock.at(-1, '09:15'), deepak, anil).accept(clock.at(-1, '09:24')).travel(later(studyFixed, -30)).begin(later(studyFixed, -22)).part(later(studyFixed, -5), 'led').labour(later(studyFixed, -4)).resolve(studyFixed, 'Fitted a new LED batten.')
      s.close(latest(confirmed, later(studyFixed, 30)), 'owner', asActor(soc.member(soc.flat('D-602'))))
    }),
  ]

  return { drafts: [leak, fan, geyser, flush, cistern, tap, mixer, doneToday, ...thanks, ...fresh, lift, cupboard, damp, ...going, ...ending], leak, fan, flush, lift, pump, doneToday }
}

/** Neighbours who said "me too" about the shared areas. */
export function follow(soc: Soc, story: GulmoharStory, ids: Map<Draft, { id?: string }>): void {
  const { d, rows } = soc
  const counts: [Draft, number][] = story.drafts.filter((x) => x.start.place).map((x) => [x, x === story.lift ? 11 : d.int(1, 4)])
  for (const [draft, n] of counts) {
    const ticketId = ids.get(draft)!.id!
    const people = d.some(soc.livedIn.filter((u) => u.label !== 'B-904'), n).map((u) => soc.member(u).userId)
    for (const userId of new Set(people)) if (userId !== draft.start.by.userId) rows.ticketFollowers.push({ ticketId, userId, createdAt: soc.clock.ago(d.int(3, 30)) })
  }
}
