# API reference

Generated from the types by `node scripts/api-types.mjs`. Do not edit.

Money is in paise. `day` and `on` strings are `YYYY-MM-DD` in Indian time. `!` marks a mutation.

## auth

**auth.status**
- in: `void`
- out: `{ app: string, setupNeeded: boolean, demo: boolean, canSendCodes: boolean, pushKey: string | null }`

**auth.requestCode** !
- in: `{ phone: string }`
- out: `{ sent: boolean, shown: string | null }`

**auth.verifyCode** !
- in: `{ phone: string, code: string }`
- out: `{ token: string, isNew: boolean }`

**auth.pinLogin** !
- in: `{ phone: string, pin: string }`
- out: `{ token: string }`

**auth.setPin** !
- in: `{ pin: string }`
- out: `{ ok: boolean }`

**auth.invite**
- in: `{ token: string }`
- out: `{ state: "expired" | "open" | "used", name: string, role: string, roleHi: string, society: string, city: string }`

**auth.acceptInvite** !
- in: `{ token: string, code?: string }`
- out: `{ token: null, sentTo: string, shown: string | null } | { token: string, sentTo: null, shown: null }`

**auth.demoLogin** !
- in: `{ persona: string }`
- out: `{ token: string }`

**auth.setup** !
- in: `{ setupKey: string, orgName: string, name: string, phone: string, pin: string }`
- out: `{ token: string }`

**auth.findSociety**
- in: `{ query: string }`
- out: `{ id: string, name: string, city: string, tree: string }[]`

**auth.societyTowers**
- in: `{ societyId: string }`
- out: `{ id: string, name: string, floors: number, perFloor: number }[]`

**auth.joinFlat** !
- in: `{ societyId: string, unitLabel: string, name: string, relation: "family" | "owner" | "tenant" }`
- out: `{ membershipId: string }`

**auth.logout** !
- in: `void`
- out: `{ ok: boolean }`

## me

**me.get**
- in: `void`
- out: `{ user: { id: string, name: string, phone: string, email: string | null, lang: "en" | "hi", largeText: boolean, photoId: string | null, hasPin: boolean, muted: ("bills" | "helpers" | "notices" | "parcels" | "tickets")[] }, hats: { id: string, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "technician", title: string, committee: boolean, societyId: string | null, society: string | null, city: string | null, tree: string | null, org: string }[], viaLink: boolean, active: { id: string, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "technician", title: string, committee: boolean, skills: string[], shift: "A" | "B" | "C" | "G", post: string } | null, society: { id: string, name: string, code: string, city: string, kind: "family" | "premium" | "senior", tree: string, status: "live" | "onboarding", helpdesk: { phone: string, hours: string, sla: Record<string, { respond: number, resolve: number }> }, gatePhone: string, gates: string[], emergency: HelpLine[], features: { wellbeing: boolean, childExit: boolean }, site: { lat: number, lng: number, radiusMetres: number } } | null, homes: { residentId: string, unitId: string, label: string, tower: string, floor: number, place: number, perFloor: number, floors: number, relation: "family" | "owner" | "tenant", status: "active" | "moved_out" | "pending", livesHere: boolean, senior: boolean, layout: string, areaSqft: number }[], waiting: boolean, child: boolean, unread: number, pushOn: boolean }`

**me.switchTo** !
- in: `{ membershipId: string }`
- out: `{ role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "technician" }`

**me.otherDevices**
- in: `void`
- out: `{ device: Device, lastSeenAt: Date }[]`

**me.signOutOthers** !
- in: `{ endpoint: string | null }`
- out: `{ signedOut: number }`

**me.update** !
- in: `{ name?: string, email?: string, lang?: "en" | "hi" | undefined, largeText?: boolean, photoId?: string | null | undefined, muted?: ("bills" | "helpers" | "notices" | "parcels" | "tickets")[] | undefined }`
- out: `{ ok: boolean }`

**me.notifications**
- in: `{ before?: Date }`
- out: `{ items: { id: string, userId: string, societyId: string | null, kind: string, title: string, body: string, data: Record<string, unknown> | null, readAt: Date | null, createdAt: Date, link: string }[], more: boolean }`

**me.markRead** !
- in: `{ ids?: string[] }`
- out: `{ ok: boolean }`

**me.subscribePush** !
- in: `{ endpoint: string, p256dh: string, auth: string }`
- out: `{ ok: boolean }`

**me.unsubscribePush** !
- in: `{ endpoint: string }`
- out: `{ ok: boolean }`

**me.testAlert** !
- in: `void`
- out: `{ reached: number, devices: number }`

## gate

**gate.board**
- in: `void`
- out: `{ now: Date, waiting: { id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, phone: string | null, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, homePhone: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date, stillFor: string[] }[], inside: { id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, phone: string | null, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, homePhone: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date, overstay: boolean }[], expected: { id: string, kind: "cab" | "delivery" | "guest" | "party" | "service", name: string, company: string, unit: string, validFrom: Date, validTo: Date, uses: number, maxUses: number, came: number, vehicleNo: string }[], parcelsHeld: number, ringSeconds: number }`

**gate.flats**
- in: `void`
- out: `{ id: string, name: string, floors: number, perFloor: number, flats: { id: string, towerId: string, floor: number, place: number, label: string, number: string, occupancy: "owner" | "tenant" | "vacant", callFirst: boolean, names: string[], reach: boolean }[] }[]`

**gate.askFlat** !
- in: `{ unitIds: string[], kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name?: string, phone?: string, company?: string, vehicleNo?: string, people?: number, photoId?: string, gate?: string, note?: string }`
- out: `{ id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, phone: string | null, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, homePhone: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date }[]`

**gate.ringAgain** !
- in: `{ visitId: string, rings?: number }`
- out: `{ id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, phone: string | null, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, homePhone: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date }`

**gate.recordCall** !
- in: `{ visitId: string, answer: "approve" | "deny" | "leave_at_gate" }`
- out: `{ id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, phone: string | null, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, homePhone: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date }`

**gate.override** !
- in: `{ visitId: string, reason: string }`
- out: `{ id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, phone: string | null, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, homePhone: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date }`

**gate.letIn** !
- in: `{ visitId: string }`
- out: `{ id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, phone: string | null, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, homePhone: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date }`

**gate.checkOut** !
- in: `{ visitId: string }`
- out: `{ id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, phone: string | null, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, homePhone: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date }`

**gate.cancel** !
- in: `{ visitId: string }`
- out: `{ id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, phone: string | null, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, homePhone: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date }`

**gate.checkCode** !
- in: `{ code: string }`
- out: `{ type: "helper", helper: { id: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", photoId: string | null, verifiedOn: string | null }, problem: string | null } | { type: "pass", pass: { id: string, kind: "cab" | "delivery" | "guest" | "party" | "service", name: string, company: string, vehicleNo: string, validFrom: Date, validTo: Date, uses: number, maxUses: number, came: number, status: "active" | "cancelled" | "used", note: string, dropAt: "door" | "gate" | "lobby", unitId: string, unit: string, host: string, createdAt: Date, phone: string | null }, problem: string | null } | { type: "permit", permit: { id: string, kind: "goods_out" | "move_in" | "move_out" | "renovation", unit: string, fromDay: string, toDay: string, detail: string, contractor: string, workers: number, vehicleNo: string, status: "approved" | "asked" | "cancelled" | "done" | "rejected", createdAt: Date }, problem: string | null }`

**gate.admitPass** !
- in: `{ passId: string, vehicleNo?: string, people?: number, photoId?: string, gate?: string }`
- out: `{ id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, phone: string | null, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, homePhone: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date }`

**gate.findVehicle**
- in: `{ query: string }`
- out: `{ id: string, number: string, kind: "bike" | "car" | "cycle" | "scooter", model: string, colour: string, slot: string, unitId: string, unit: string }[]`

**gate.ringing**
- in: `void`
- out: `{ id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, phone: string | null, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, homePhone: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date, societyId: string, society: string, gatePhone: string }[]`

**gate.seen** !
- in: `{ visitId: string }`
- out: `{ ok: boolean }`

**gate.decide** !
- in: `{ visitId: string, answer: "approve" | "deny" | "leave_at_gate", note?: string }`
- out: `{ id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, phone: string | null, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, homePhone: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date }`

**gate.history**
- in: `{ before?: Date }`
- out: `{ items: { id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, phone: string | null, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, homePhone: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date }[], more: boolean }`

**gate.flag** !
- in: `{ visitId: string, note?: string }`
- out: `{ ok: boolean }`

**gate.passes**
- in: `void`
- out: `{ id: string, kind: "cab" | "delivery" | "guest" | "party" | "service", name: string, phone: string | null, company: string, vehicleNo: string, code: string, validFrom: Date, validTo: Date, maxUses: number, uses: number, came: number, dropAt: "door" | "gate" | "lobby", note: string, status: "active" | "cancelled" | "used", unit: string, unitId: string, by: string, createdAt: Date, live: boolean }[]`

**gate.createPass** !
- in: `{ unitId: string, kind: "cab" | "delivery" | "guest" | "party" | "service", name?: string, phone?: string, company?: string, vehicleNo?: string, validFrom: Date, validTo: Date, maxUses?: number, dropAt?: "door" | "gate" | "lobby" | undefined, note?: string }`
- out: `{ id: string, code: string }`

**gate.cancelPass** !
- in: `{ passId: string }`
- out: `{ ok: boolean }`

**gate.rules**
- in: `{ unitId: string }`
- out: `{ delivery: "allow" | "ask" | "gate", cab: "allow" | "ask", homePhone: string, callFirst: boolean }`

**gate.setRules** !
- in: `{ unitId: string, delivery: "allow" | "ask" | "gate", cab: "allow" | "ask", homePhone?: string, callFirst: boolean }`
- out: `{ ok: boolean }`

**gate.parcels**
- in: `{ status?: "all" | "held" | undefined }`
- out: `{ id: string, pieces: number, note: string, photoId: string | null, status: "collected" | "held" | "returned", unit: string, unitId: string, receivedAt: Date, collectedAt: Date | null, receivedBy: string | null, code: string, courier: string, collectedBy: string }[]`

**gate.keepParcel** !
- in: `{ unitId: string, visitId?: string, courier: string, pieces?: number, note?: string, photoId?: string }`
- out: `{ id: string }`

**gate.handOver** !
- in: `{ parcelId: string, code?: string, collectedBy: string, withoutCode?: boolean }`
- out: `{ ok: boolean }`

**gate.log**
- in: `{ day?: string, kind?: "cab" | "child_exit" | "delivery" | "guest" | "service" | undefined, search?: string, only?: "all" | "flagged" | "inside" | "overrides" | "unclear" | undefined, before?: Date }`
- out: `{ items: { id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date, phone: string | null, homePhone: string }[], more: boolean }`

**gate.visit**
- in: `{ visitId: string }`
- out: `{ id: string, kind: "cab" | "child_exit" | "delivery" | "guest" | "service", name: string, company: string, vehicleNo: string, people: number, photoId: string | null, gate: string, passId: string | null, status: "approved" | "cancelled" | "denied" | "inside" | "leave_at_gate" | "left" | "no_reply" | "waiting", dropAt: "door" | "gate" | "lobby" | null, note: string, unitId: string, unit: string, callFirst: boolean, askedAt: Date | null, ringUntil: Date | null, rings: number, seenAt: Date | null, seenBy: string | null, decidedAt: Date | null, decidedBy: string | null, decidedVia: "app" | "call" | "override" | "pass" | null, overrideReason: string, flaggedAt: Date | null, flagNote: string, enteredAt: Date | null, leftAt: Date | null, leftVia: "guard" | "system" | null, guard: string | null, guardId: string | null, createdAt: Date, phone: string | null, homePhone: string }`

## helpers

**helpers.list**
- in: `{ search?: string, kind?: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor" | undefined, status?: "active" | "blocked" | undefined }`
- out: `{ items: ({ state: 'inside', inAt: Date, outAt: null, id: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", code: string, photoId: string | null, verifiedOn: string | null, status: "active" | "blocked", blockedReason: string, createdAt: Date, phone: string, idLast4: string, flats: { unitId: string, unit: string, usualAt: string }[], rating: { count: number, average: number | null } } | { state: 'left', inAt: Date, outAt: Date, id: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", code: string, photoId: string | null, verifiedOn: string | null, status: "active" | "blocked", blockedReason: string, createdAt: Date, phone: string, idLast4: string, flats: { unitId: string, unit: string, usualAt: string }[], rating: { count: number, average: number | null } } | { state: 'not_come', inAt: null, outAt: null, id: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", code: string, photoId: string | null, verifiedOn: string | null, status: "active" | "blocked", blockedReason: string, createdAt: Date, phone: string, idLast4: string, flats: { unitId: string, unit: string, usualAt: string }[], rating: { count: number, average: number | null } })[], more: boolean }`

**helpers.save** !
- in: `{ id?: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", phone?: string, photoId?: string | null | undefined, idLast4?: string, verifiedOn?: string | null | undefined, unitIds?: string[] }`
- out: `{ id: string, name: string, code: string }`

**helpers.block** !
- in: `{ helperId: string, reason: string }`
- out: `{ ok: boolean }`

**helpers.unblock** !
- in: `{ helperId: string }`
- out: `{ ok: boolean }`

**helpers.checkIn** !
- in: `{ helperId?: string, code?: string, gate?: string }`
- out: `{ id: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", photoId: string | null, verifiedOn: string | null, inAt: Date, already: boolean, flats: string[] }`

**helpers.checkOut** !
- in: `{ helperId?: string, code?: string }`
- out: `{ id: string, name: string, inAt: Date, outAt: Date, already: boolean }`

**helpers.today**
- in: `void`
- out: `{ counts: { inside: number, left: number }, inside: ({ state: 'inside', inAt: Date, outAt: null, gate: string, id: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", photoId: string | null, verifiedOn: string | null, status: "active" | "blocked", flats: string[] } | { state: 'left', inAt: Date, outAt: Date, gate: string, id: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", photoId: string | null, verifiedOn: string | null, status: "active" | "blocked", flats: string[] })[], left: ({ state: 'inside', inAt: Date, outAt: null, gate: string, id: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", photoId: string | null, verifiedOn: string | null, status: "active" | "blocked", flats: string[] } | { state: 'left', inAt: Date, outAt: Date, gate: string, id: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", photoId: string | null, verifiedOn: string | null, status: "active" | "blocked", flats: string[] })[], expected: { id: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", photoId: string | null, verifiedOn: string | null, status: "active" | "blocked", usualAt: string, flats: string[] }[], more: { inside: boolean, left: boolean, expected: boolean } }`

**helpers.mine**
- in: `{ month?: string }`
- out: `{ month: string, items: ({ state: 'inside', inAt: Date, outAt: null, linkId: string, unitId: string, unit: string, usualAt: string, helperId: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", phone: string, photoId: string | null, verifiedOn: string | null, status: "active" | "blocked", days: { day: string, times: { inAt: Date, outAt: Date | null }[] }[], rating: { count: number, average: number | null, mine: number | null, review: string } } | { state: 'left', inAt: Date, outAt: Date, linkId: string, unitId: string, unit: string, usualAt: string, helperId: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", phone: string, photoId: string | null, verifiedOn: string | null, status: "active" | "blocked", days: { day: string, times: { inAt: Date, outAt: Date | null }[] }[], rating: { count: number, average: number | null, mine: number | null, review: string } } | { state: 'not_come', inAt: null, outAt: null, linkId: string, unitId: string, unit: string, usualAt: string, helperId: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", phone: string, photoId: string | null, verifiedOn: string | null, status: "active" | "blocked", days: { day: string, times: { inAt: Date, outAt: Date | null }[] }[], rating: { count: number, average: number | null, mine: number | null, review: string } })[] }`

**helpers.attendance**
- in: `{ helperId: string, month: string }`
- out: `{ id: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", month: string, days: { day: string, times: { inAt: Date, outAt: Date | null }[] }[] }`

**helpers.link** !
- in: `{ unitId: string, code: string, usualAt?: string }`
- out: `{ helperId: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", photoId: string | null, verifiedOn: string | null }`

**helpers.retime** !
- in: `{ linkId: string, usualAt: string }`
- out: `{ usualAt: string }`

**helpers.unlink** !
- in: `{ linkId: string }`
- out: `{ ok: boolean }`

**helpers.rate** !
- in: `{ linkId: string, stars: number, review?: string }`
- out: `{ count: number, average: number | null, mine: number | null, review: string }`

## security

**security.checkpoints**
- in: `void`
- out: `{ id: string, name: string, place: string, sort: number, active: boolean, code: string | null, last: { at: Date, by: string, ok: boolean, note: string } | null }[]`

**security.saveCheckpoint** !
- in: `{ id?: string, name: string, place?: string, sort?: number, active?: boolean, newCode?: boolean }`
- out: `{ id: string, code: string }`

**security.myPatrol**
- in: `void`
- out: `{ round: { id: string, startedAt: Date, points: { id: string, name: string, place: string, at: Date | null, ok: boolean | null, note: string | null }[], total: number, done: number } | null, checkpoints: number, last: { by: string, endedAt: Date | null, status: "active" | "done" | "incomplete" } }`

**security.startPatrol** !
- in: `void`
- out: `{ id: string, startedAt: Date, points: { id: string, name: string, place: string, at: Date | null, ok: boolean | null, note: string | null }[], total: number, done: number }`

**security.scan** !
- in: `{ code: string, ok?: boolean, note?: string, photoId?: string }`
- out: `{ id: string, startedAt: Date, points: { id: string, name: string, place: string, at: Date | null, ok: boolean | null, note: string | null }[], total: number, done: number, point: string }`

**security.endPatrol** !
- in: `void | { reason?: string } | undefined`
- out: `{ id: string, status: "done" | "incomplete", startedAt: Date, endedAt: Date, total: number, done: number, missed: string[] }`

**security.patrols**
- in: `{ day?: string, guardId?: string, only?: "all" | "incomplete" | "problems" | undefined, before?: Date }`
- out: `{ items: { id: string, guardId: string, guard: string, guardPhotoId: string | null, status: "active" | "done" | "incomplete", total: number, startedAt: Date, endedAt: Date | null, missed: string[], reason: string, done: number, problems: number, scans: { patrolId: string, name: string, place: string, ok: boolean, note: string, photoId: string | null, at: Date }[] }[], more: boolean }`

**security.log**
- in: `{ kind?: "handover" | "key_in" | "key_out" | "material_in" | "material_out" | "note" | "tanker" | undefined, day?: string, before?: Date }`
- out: `{ items: { id: string, kind: "handover" | "key_in" | "key_out" | "material_in" | "material_out" | "note" | "tanker", post: string, note: string, detail: Record<string, string> | null, byUserId: string, by: string, ackBy: string | null, ackAt: Date | null, createdAt: Date, canAck: boolean }[], more: boolean, unread: { id: string, kind: "handover" | "key_in" | "key_out" | "material_in" | "material_out" | "note" | "tanker", post: string, note: string, detail: Record<string, string> | null, byUserId: string, by: string, ackBy: string | null, ackAt: Date | null, createdAt: Date, canAck: boolean }[], keysOut: { key: string, person: string, by: string, at: Date }[] }`

**security.addLog** !
- in: `{ kind: "handover" | "key_in" | "key_out" | "material_in" | "material_out" | "note" | "tanker", post?: string, note?: string, detail?: { key?: string, person?: string, item?: string, litres?: string, vehicle?: string } | undefined }`
- out: `{ id: string }`

**security.ackHandover** !
- in: `{ entryId: string }`
- out: `{ ok: boolean }`

**security.incidents**
- in: `{ status?: "all" | "closed" | "open" | undefined, before?: Date }`
- out: `{ items: { id: string, kind: "accident" | "damage" | "dispute" | "fire" | "other" | "parking" | "theft" | "trespass", severity: "high" | "low" | "medium", title: string, detail: string, place: string, photoId: string | null, status: "closed" | "open", reportedBy: string, reportedById: string, resolution: string, closedBy: string | null, closedAt: Date | null, createdAt: Date, canClose: boolean }[], more: boolean }`

**security.incident**
- in: `{ incidentId: string }`
- out: `{ id: string, kind: "accident" | "damage" | "dispute" | "fire" | "other" | "parking" | "theft" | "trespass", severity: "high" | "low" | "medium", title: string, detail: string, place: string, photoId: string | null, status: "closed" | "open", reportedBy: string, reportedById: string, resolution: string, closedBy: string | null, closedAt: Date | null, createdAt: Date, canClose: boolean }`

**security.report** !
- in: `{ kind: "accident" | "damage" | "dispute" | "fire" | "other" | "parking" | "theft" | "trespass", severity?: "high" | "low" | "medium" | undefined, title: string, detail?: string, place?: string, photoId?: string }`
- out: `{ id: string }`

**security.closeIncident** !
- in: `{ incidentId: string, resolution: string }`
- out: `{ ok: boolean }`

**security.permits**
- in: `{ only?: "all" | "open" | undefined, before?: Date }`
- out: `{ items: { id: string, kind: "goods_out" | "move_in" | "move_out" | "renovation", unitId: string, unit: string, fromDay: string, toDay: string, detail: string, contractor: string, vehicleNo: string, workers: number, status: "approved" | "asked" | "cancelled" | "done" | "rejected", decisionNote: string, askedBy: string, decidedBy: string | null, decidedAt: Date | null, cancelledBy: "family" | "office" | null, createdAt: Date, days: number, contractorPhone: string, code: string | null, duesPaise: number | null, over: boolean, canDecide: boolean, canCancel: boolean, canFinish: boolean }[], more: boolean }`

**security.todayPermits**
- in: `void`
- out: `{ id: string, kind: "goods_out" | "move_in" | "move_out" | "renovation", unitId: string, unit: string, fromDay: string, toDay: string, detail: string, contractor: string, vehicleNo: string, workers: number, status: "approved" | "asked" | "cancelled" | "done" | "rejected", decisionNote: string, askedBy: string, decidedBy: string | null, decidedAt: Date | null, cancelledBy: "family" | "office" | null, createdAt: Date, days: number, contractorPhone: string, code: string | null, duesPaise: number | null, over: boolean, canDecide: boolean, canCancel: boolean, canFinish: boolean }[]`

**security.askPermit** !
- in: `{ unitId: string, kind: "goods_out" | "move_in" | "move_out" | "renovation", fromDay: string, toDay: string, detail?: string, contractor?: string, contractorPhone?: string, vehicleNo?: string, workers?: number }`
- out: `{ id: string }`

**security.decidePermit** !
- in: `{ permitId: string, approve: boolean, note?: string }`
- out: `{ id: string, kind: "goods_out" | "move_in" | "move_out" | "renovation", unitId: string, unit: string, fromDay: string, toDay: string, detail: string, contractor: string, vehicleNo: string, workers: number, status: "approved" | "asked" | "cancelled" | "done" | "rejected", decisionNote: string, askedBy: string, decidedBy: string | null, decidedAt: Date | null, cancelledBy: "family" | "office" | null, createdAt: Date, days: number, contractorPhone: string, code: string | null, duesPaise: number | null, over: boolean, canDecide: boolean, canCancel: boolean, canFinish: boolean }`

**security.cancelPermit** !
- in: `{ permitId: string, note?: string }`
- out: `{ ok: boolean }`

**security.finishPermit** !
- in: `{ permitId: string }`
- out: `{ ok: boolean }`

## tickets

**tickets.mine**
- in: `{ page?: number }`
- out: `{ items: ({ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, rating: number | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, raisedByMe: boolean } & { dueAt: Date, assignee: { id: string, name: string, phone: string } | null })[], more: boolean }`

**tickets.common**
- in: `{ page?: number }`
- out: `{ items: ({ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, rating: number | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, following: boolean, raisedByMe: boolean } & { dueAt: Date, assignee: { id: string, name: string, phone: string } | null })[], more: boolean }`

**tickets.get**
- in: `{ ticketId: string }`
- out: `{ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, dueAt: Date, startedAt: Date | null, fixNote: string, closedWithCode: boolean, asset: { id: string, name: string, code: string } | null, detail: string, rating: number | null, ratingNote: string, owner: { name: string, phone: string } | null, raisedBy: string | null, raisedByMe: boolean, contact: { name: string, phone: string } | null, closeCode: string | null, you: { worker: boolean, desk: boolean, owner: boolean }, can: TicketAction[], canRate: boolean, canRemind: boolean, remindAgainAt: Date | null, canAddParts: boolean, labourPaise: number | null, canFollow: boolean, following: boolean, closesItselfAt: Date | null, reopenUntil: Date | null, photos: { id: string, stage: "after" | "before" | "issue", by: string | null, createdAt: Date }[], parts: { id: string, itemId: string, name: string, unit: string, qty: number, by: string | null, createdAt: Date }[], charges: { id: string, label: string, amountPaise: number, createdAt: Date, state: "billed" | "next_bill" | "waived" }[], events: { id: string, kind: "accepted" | "assigned" | "cancelled" | "closed" | "comment" | "created" | "declined" | "escalated" | "held" | "on_the_way" | "part" | "photo" | "priority" | "rated" | "reminded" | "reopened" | "resolved" | "resumed" | "started", data: Record<string, unknown> | null, internal: boolean, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "system" | "technician", createdAt: Date, note: string, by: string | null }[], olderEvents: boolean }`

**tickets.board**
- in: `void`
- out: `{ now: Date, items: ({ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, rating: number | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null } & { dueAt: Date, assignee: { id: string, name: string, phone: string } | null })[], more: boolean }`

**tickets.list**
- in: `{ page?: number, status?: ("accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved")[] | undefined, category?: string, priority?: "emergency" | "high" | "low" | "normal" | undefined, assigneeId?: string | null | undefined, unitId?: string, search?: string, lateOnly?: boolean, defectOnly?: boolean, from?: string, to?: string, sort?: "raised" | "status" | "time" | "title" | "where" | "who" | undefined, down?: boolean }`
- out: `{ items: ({ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, rating: number | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null } & { dueAt: Date, assignee: { id: string, name: string, phone: string } | null })[], more: boolean, now: Date, total: number, pageSize: number }`

**tickets.jobs**
- in: `void`
- out: `{ now: Date, open: { id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, rating: number | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, detail: string, dueAt: Date, contact: { name: string, phone: string } | null }[], done: { id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, rating: number | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, detail: string, dueAt: Date, contact: { name: string, phone: string } | null }[], more: boolean }`

**tickets.myStats**
- in: `void`
- out: `{ month: string, done: number, onTimePct: number | null, firstVisitPct: number | null, rating: number | null, ratings: number, ratingsNeeded: number, latestRatings: { ticketId: string, number: number, title: string, stars: number, note: string, resolvedAt: Date | null }[], kudos: { total: number, byKind: { kind: "extra_mile" | "neat" | "polite" | "quick", n: number }[], latest: { id: string, kind: "extra_mile" | "neat" | "polite" | "quick", note: string, from: string, createdAt: Date }[] } }`

**tickets.raise** !
- in: `{ category: string, sub: string, title?: string, detail?: string, unitId?: string, place?: string, priority?: "emergency" | "high" | "low" | "normal" | undefined, photoIds?: string[], slot?: { from: Date, to: Date } | undefined, contact?: { name?: string, phone?: string } | undefined, source?: "phone" | "walkin" | undefined }`
- out: `{ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, dueAt: Date, startedAt: Date | null, fixNote: string, closedWithCode: boolean, asset: { id: string, name: string, code: string } | null, detail: string, rating: number | null, ratingNote: string, owner: { name: string, phone: string } | null, raisedBy: string | null, raisedByMe: boolean, contact: { name: string, phone: string } | null, closeCode: string | null, you: { worker: boolean, desk: boolean, owner: boolean }, can: TicketAction[], canRate: boolean, canRemind: boolean, remindAgainAt: Date | null, canAddParts: boolean, labourPaise: number | null, canFollow: boolean, following: boolean, closesItselfAt: Date | null, reopenUntil: Date | null, photos: { id: string, stage: "after" | "before" | "issue", by: string | null, createdAt: Date }[], parts: { id: string, itemId: string, name: string, unit: string, qty: number, by: string | null, createdAt: Date }[], charges: { id: string, label: string, amountPaise: number, createdAt: Date, state: "billed" | "next_bill" | "waived" }[], events: { id: string, kind: "accepted" | "assigned" | "cancelled" | "closed" | "comment" | "created" | "declined" | "escalated" | "held" | "on_the_way" | "part" | "photo" | "priority" | "rated" | "reminded" | "reopened" | "resolved" | "resumed" | "started", data: Record<string, unknown> | null, internal: boolean, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "system" | "technician", createdAt: Date, note: string, by: string | null }[], olderEvents: boolean }`

**tickets.candidates**
- in: `{ ticketId: string }`
- out: `{ userId: string, name: string, phone: string, photoId: string | null, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "technician", title: string, skills: string[], shift: "A" | "B" | "C" | "G", match: "exact" | "multi" | "none", here: boolean, openJobs: number, fits: boolean, reason: string, current: boolean }[]`

**tickets.assign** !
- in: `{ ticketId: string, userId: string, note?: string }`
- out: `{ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, dueAt: Date, startedAt: Date | null, fixNote: string, closedWithCode: boolean, asset: { id: string, name: string, code: string } | null, detail: string, rating: number | null, ratingNote: string, owner: { name: string, phone: string } | null, raisedBy: string | null, raisedByMe: boolean, contact: { name: string, phone: string } | null, closeCode: string | null, you: { worker: boolean, desk: boolean, owner: boolean }, can: TicketAction[], canRate: boolean, canRemind: boolean, remindAgainAt: Date | null, canAddParts: boolean, labourPaise: number | null, canFollow: boolean, following: boolean, closesItselfAt: Date | null, reopenUntil: Date | null, photos: { id: string, stage: "after" | "before" | "issue", by: string | null, createdAt: Date }[], parts: { id: string, itemId: string, name: string, unit: string, qty: number, by: string | null, createdAt: Date }[], charges: { id: string, label: string, amountPaise: number, createdAt: Date, state: "billed" | "next_bill" | "waived" }[], events: { id: string, kind: "accepted" | "assigned" | "cancelled" | "closed" | "comment" | "created" | "declined" | "escalated" | "held" | "on_the_way" | "part" | "photo" | "priority" | "rated" | "reminded" | "reopened" | "resolved" | "resumed" | "started", data: Record<string, unknown> | null, internal: boolean, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "system" | "technician", createdAt: Date, note: string, by: string | null }[], olderEvents: boolean }`

**tickets.setPriority** !
- in: `{ ticketId: string, priority: "emergency" | "high" | "low" | "normal", note?: string }`
- out: `{ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, dueAt: Date, startedAt: Date | null, fixNote: string, closedWithCode: boolean, asset: { id: string, name: string, code: string } | null, detail: string, rating: number | null, ratingNote: string, owner: { name: string, phone: string } | null, raisedBy: string | null, raisedByMe: boolean, contact: { name: string, phone: string } | null, closeCode: string | null, you: { worker: boolean, desk: boolean, owner: boolean }, can: TicketAction[], canRate: boolean, canRemind: boolean, remindAgainAt: Date | null, canAddParts: boolean, labourPaise: number | null, canFollow: boolean, following: boolean, closesItselfAt: Date | null, reopenUntil: Date | null, photos: { id: string, stage: "after" | "before" | "issue", by: string | null, createdAt: Date }[], parts: { id: string, itemId: string, name: string, unit: string, qty: number, by: string | null, createdAt: Date }[], charges: { id: string, label: string, amountPaise: number, createdAt: Date, state: "billed" | "next_bill" | "waived" }[], events: { id: string, kind: "accepted" | "assigned" | "cancelled" | "closed" | "comment" | "created" | "declined" | "escalated" | "held" | "on_the_way" | "part" | "photo" | "priority" | "rated" | "reminded" | "reopened" | "resolved" | "resumed" | "started", data: Record<string, unknown> | null, internal: boolean, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "system" | "technician", createdAt: Date, note: string, by: string | null }[], olderEvents: boolean }`

**tickets.setDefect** !
- in: `{ ticketId: string, defect: boolean }`
- out: `{ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, dueAt: Date, startedAt: Date | null, fixNote: string, closedWithCode: boolean, asset: { id: string, name: string, code: string } | null, detail: string, rating: number | null, ratingNote: string, owner: { name: string, phone: string } | null, raisedBy: string | null, raisedByMe: boolean, contact: { name: string, phone: string } | null, closeCode: string | null, you: { worker: boolean, desk: boolean, owner: boolean }, can: TicketAction[], canRate: boolean, canRemind: boolean, remindAgainAt: Date | null, canAddParts: boolean, labourPaise: number | null, canFollow: boolean, following: boolean, closesItselfAt: Date | null, reopenUntil: Date | null, photos: { id: string, stage: "after" | "before" | "issue", by: string | null, createdAt: Date }[], parts: { id: string, itemId: string, name: string, unit: string, qty: number, by: string | null, createdAt: Date }[], charges: { id: string, label: string, amountPaise: number, createdAt: Date, state: "billed" | "next_bill" | "waived" }[], events: { id: string, kind: "accepted" | "assigned" | "cancelled" | "closed" | "comment" | "created" | "declined" | "escalated" | "held" | "on_the_way" | "part" | "photo" | "priority" | "rated" | "reminded" | "reopened" | "resolved" | "resumed" | "started", data: Record<string, unknown> | null, internal: boolean, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "system" | "technician", createdAt: Date, note: string, by: string | null }[], olderEvents: boolean }`

**tickets.act** !
- in: `{ ticketId: string, action: "accept" | "cancel" | "close" | "decline" | "hold" | "reopen" | "resolve" | "resume" | "start" | "travel", note?: string, holdReason?: "approval" | "part" | "resident" | "vendor" | undefined, until?: Date, code?: string, photoIds?: string[] }`
- out: `{ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, dueAt: Date, startedAt: Date | null, fixNote: string, closedWithCode: boolean, asset: { id: string, name: string, code: string } | null, detail: string, rating: number | null, ratingNote: string, owner: { name: string, phone: string } | null, raisedBy: string | null, raisedByMe: boolean, contact: { name: string, phone: string } | null, closeCode: string | null, you: { worker: boolean, desk: boolean, owner: boolean }, can: TicketAction[], canRate: boolean, canRemind: boolean, remindAgainAt: Date | null, canAddParts: boolean, labourPaise: number | null, canFollow: boolean, following: boolean, closesItselfAt: Date | null, reopenUntil: Date | null, photos: { id: string, stage: "after" | "before" | "issue", by: string | null, createdAt: Date }[], parts: { id: string, itemId: string, name: string, unit: string, qty: number, by: string | null, createdAt: Date }[], charges: { id: string, label: string, amountPaise: number, createdAt: Date, state: "billed" | "next_bill" | "waived" }[], events: { id: string, kind: "accepted" | "assigned" | "cancelled" | "closed" | "comment" | "created" | "declined" | "escalated" | "held" | "on_the_way" | "part" | "photo" | "priority" | "rated" | "reminded" | "reopened" | "resolved" | "resumed" | "started", data: Record<string, unknown> | null, internal: boolean, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "system" | "technician", createdAt: Date, note: string, by: string | null }[], olderEvents: boolean }`

**tickets.addPart** !
- in: `{ ticketId: string, itemId: string, qty: number }`
- out: `{ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, dueAt: Date, startedAt: Date | null, fixNote: string, closedWithCode: boolean, asset: { id: string, name: string, code: string } | null, detail: string, rating: number | null, ratingNote: string, owner: { name: string, phone: string } | null, raisedBy: string | null, raisedByMe: boolean, contact: { name: string, phone: string } | null, closeCode: string | null, you: { worker: boolean, desk: boolean, owner: boolean }, can: TicketAction[], canRate: boolean, canRemind: boolean, remindAgainAt: Date | null, canAddParts: boolean, labourPaise: number | null, canFollow: boolean, following: boolean, closesItselfAt: Date | null, reopenUntil: Date | null, photos: { id: string, stage: "after" | "before" | "issue", by: string | null, createdAt: Date }[], parts: { id: string, itemId: string, name: string, unit: string, qty: number, by: string | null, createdAt: Date }[], charges: { id: string, label: string, amountPaise: number, createdAt: Date, state: "billed" | "next_bill" | "waived" }[], events: { id: string, kind: "accepted" | "assigned" | "cancelled" | "closed" | "comment" | "created" | "declined" | "escalated" | "held" | "on_the_way" | "part" | "photo" | "priority" | "rated" | "reminded" | "reopened" | "resolved" | "resumed" | "started", data: Record<string, unknown> | null, internal: boolean, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "system" | "technician", createdAt: Date, note: string, by: string | null }[], olderEvents: boolean }`

**tickets.addLabour** !
- in: `{ ticketId: string }`
- out: `{ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, dueAt: Date, startedAt: Date | null, fixNote: string, closedWithCode: boolean, asset: { id: string, name: string, code: string } | null, detail: string, rating: number | null, ratingNote: string, owner: { name: string, phone: string } | null, raisedBy: string | null, raisedByMe: boolean, contact: { name: string, phone: string } | null, closeCode: string | null, you: { worker: boolean, desk: boolean, owner: boolean }, can: TicketAction[], canRate: boolean, canRemind: boolean, remindAgainAt: Date | null, canAddParts: boolean, labourPaise: number | null, canFollow: boolean, following: boolean, closesItselfAt: Date | null, reopenUntil: Date | null, photos: { id: string, stage: "after" | "before" | "issue", by: string | null, createdAt: Date }[], parts: { id: string, itemId: string, name: string, unit: string, qty: number, by: string | null, createdAt: Date }[], charges: { id: string, label: string, amountPaise: number, createdAt: Date, state: "billed" | "next_bill" | "waived" }[], events: { id: string, kind: "accepted" | "assigned" | "cancelled" | "closed" | "comment" | "created" | "declined" | "escalated" | "held" | "on_the_way" | "part" | "photo" | "priority" | "rated" | "reminded" | "reopened" | "resolved" | "resumed" | "started", data: Record<string, unknown> | null, internal: boolean, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "system" | "technician", createdAt: Date, note: string, by: string | null }[], olderEvents: boolean }`

**tickets.removePart** !
- in: `{ ticketId: string, id: string }`
- out: `{ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, dueAt: Date, startedAt: Date | null, fixNote: string, closedWithCode: boolean, asset: { id: string, name: string, code: string } | null, detail: string, rating: number | null, ratingNote: string, owner: { name: string, phone: string } | null, raisedBy: string | null, raisedByMe: boolean, contact: { name: string, phone: string } | null, closeCode: string | null, you: { worker: boolean, desk: boolean, owner: boolean }, can: TicketAction[], canRate: boolean, canRemind: boolean, remindAgainAt: Date | null, canAddParts: boolean, labourPaise: number | null, canFollow: boolean, following: boolean, closesItselfAt: Date | null, reopenUntil: Date | null, photos: { id: string, stage: "after" | "before" | "issue", by: string | null, createdAt: Date }[], parts: { id: string, itemId: string, name: string, unit: string, qty: number, by: string | null, createdAt: Date }[], charges: { id: string, label: string, amountPaise: number, createdAt: Date, state: "billed" | "next_bill" | "waived" }[], events: { id: string, kind: "accepted" | "assigned" | "cancelled" | "closed" | "comment" | "created" | "declined" | "escalated" | "held" | "on_the_way" | "part" | "photo" | "priority" | "rated" | "reminded" | "reopened" | "resolved" | "resumed" | "started", data: Record<string, unknown> | null, internal: boolean, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "system" | "technician", createdAt: Date, note: string, by: string | null }[], olderEvents: boolean }`

**tickets.comment** !
- in: `{ ticketId: string, note: string, internal?: boolean }`
- out: `{ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, dueAt: Date, startedAt: Date | null, fixNote: string, closedWithCode: boolean, asset: { id: string, name: string, code: string } | null, detail: string, rating: number | null, ratingNote: string, owner: { name: string, phone: string } | null, raisedBy: string | null, raisedByMe: boolean, contact: { name: string, phone: string } | null, closeCode: string | null, you: { worker: boolean, desk: boolean, owner: boolean }, can: TicketAction[], canRate: boolean, canRemind: boolean, remindAgainAt: Date | null, canAddParts: boolean, labourPaise: number | null, canFollow: boolean, following: boolean, closesItselfAt: Date | null, reopenUntil: Date | null, photos: { id: string, stage: "after" | "before" | "issue", by: string | null, createdAt: Date }[], parts: { id: string, itemId: string, name: string, unit: string, qty: number, by: string | null, createdAt: Date }[], charges: { id: string, label: string, amountPaise: number, createdAt: Date, state: "billed" | "next_bill" | "waived" }[], events: { id: string, kind: "accepted" | "assigned" | "cancelled" | "closed" | "comment" | "created" | "declined" | "escalated" | "held" | "on_the_way" | "part" | "photo" | "priority" | "rated" | "reminded" | "reopened" | "resolved" | "resumed" | "started", data: Record<string, unknown> | null, internal: boolean, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "system" | "technician", createdAt: Date, note: string, by: string | null }[], olderEvents: boolean }`

**tickets.addPhoto** !
- in: `{ ticketId: string, photoIds: string[], stage?: "after" | "before" | "issue" | undefined }`
- out: `{ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, dueAt: Date, startedAt: Date | null, fixNote: string, closedWithCode: boolean, asset: { id: string, name: string, code: string } | null, detail: string, rating: number | null, ratingNote: string, owner: { name: string, phone: string } | null, raisedBy: string | null, raisedByMe: boolean, contact: { name: string, phone: string } | null, closeCode: string | null, you: { worker: boolean, desk: boolean, owner: boolean }, can: TicketAction[], canRate: boolean, canRemind: boolean, remindAgainAt: Date | null, canAddParts: boolean, labourPaise: number | null, canFollow: boolean, following: boolean, closesItselfAt: Date | null, reopenUntil: Date | null, photos: { id: string, stage: "after" | "before" | "issue", by: string | null, createdAt: Date }[], parts: { id: string, itemId: string, name: string, unit: string, qty: number, by: string | null, createdAt: Date }[], charges: { id: string, label: string, amountPaise: number, createdAt: Date, state: "billed" | "next_bill" | "waived" }[], events: { id: string, kind: "accepted" | "assigned" | "cancelled" | "closed" | "comment" | "created" | "declined" | "escalated" | "held" | "on_the_way" | "part" | "photo" | "priority" | "rated" | "reminded" | "reopened" | "resolved" | "resumed" | "started", data: Record<string, unknown> | null, internal: boolean, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "system" | "technician", createdAt: Date, note: string, by: string | null }[], olderEvents: boolean }`

**tickets.remind** !
- in: `{ ticketId: string }`
- out: `{ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, dueAt: Date, startedAt: Date | null, fixNote: string, closedWithCode: boolean, asset: { id: string, name: string, code: string } | null, detail: string, rating: number | null, ratingNote: string, owner: { name: string, phone: string } | null, raisedBy: string | null, raisedByMe: boolean, contact: { name: string, phone: string } | null, closeCode: string | null, you: { worker: boolean, desk: boolean, owner: boolean }, can: TicketAction[], canRate: boolean, canRemind: boolean, remindAgainAt: Date | null, canAddParts: boolean, labourPaise: number | null, canFollow: boolean, following: boolean, closesItselfAt: Date | null, reopenUntil: Date | null, photos: { id: string, stage: "after" | "before" | "issue", by: string | null, createdAt: Date }[], parts: { id: string, itemId: string, name: string, unit: string, qty: number, by: string | null, createdAt: Date }[], charges: { id: string, label: string, amountPaise: number, createdAt: Date, state: "billed" | "next_bill" | "waived" }[], events: { id: string, kind: "accepted" | "assigned" | "cancelled" | "closed" | "comment" | "created" | "declined" | "escalated" | "held" | "on_the_way" | "part" | "photo" | "priority" | "rated" | "reminded" | "reopened" | "resolved" | "resumed" | "started", data: Record<string, unknown> | null, internal: boolean, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "system" | "technician", createdAt: Date, note: string, by: string | null }[], olderEvents: boolean }`

**tickets.rate** !
- in: `{ ticketId: string, stars: number, note?: string, thanks?: "extra_mile" | "neat" | "polite" | "quick" | undefined }`
- out: `{ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null, dueAt: Date, startedAt: Date | null, fixNote: string, closedWithCode: boolean, asset: { id: string, name: string, code: string } | null, detail: string, rating: number | null, ratingNote: string, owner: { name: string, phone: string } | null, raisedBy: string | null, raisedByMe: boolean, contact: { name: string, phone: string } | null, closeCode: string | null, you: { worker: boolean, desk: boolean, owner: boolean }, can: TicketAction[], canRate: boolean, canRemind: boolean, remindAgainAt: Date | null, canAddParts: boolean, labourPaise: number | null, canFollow: boolean, following: boolean, closesItselfAt: Date | null, reopenUntil: Date | null, photos: { id: string, stage: "after" | "before" | "issue", by: string | null, createdAt: Date }[], parts: { id: string, itemId: string, name: string, unit: string, qty: number, by: string | null, createdAt: Date }[], charges: { id: string, label: string, amountPaise: number, createdAt: Date, state: "billed" | "next_bill" | "waived" }[], events: { id: string, kind: "accepted" | "assigned" | "cancelled" | "closed" | "comment" | "created" | "declined" | "escalated" | "held" | "on_the_way" | "part" | "photo" | "priority" | "rated" | "reminded" | "reopened" | "resolved" | "resumed" | "started", data: Record<string, unknown> | null, internal: boolean, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "system" | "technician", createdAt: Date, note: string, by: string | null }[], olderEvents: boolean }`

**tickets.follow** !
- in: `{ ticketId: string }`
- out: `{ following: boolean, followers: number }`

**tickets.unfollow** !
- in: `{ ticketId: string }`
- out: `{ following: boolean, followers: number }`

## stock

**stock.items**
- in: `void | { archived?: boolean } | undefined`
- out: `{ items: { id: string, name: string, category: string, unit: string, qty: number, reorderAt: number, pricePaise: number, low: boolean }[], more: boolean }`

**stock.low**
- in: `void`
- out: `{ items: { id: string, name: string, category: string, unit: string, qty: number, reorderAt: number, pricePaise: number, low: boolean }[], more: boolean }`

**stock.archive** !
- in: `{ itemId: string, archived?: boolean }`
- out: `{ ok: boolean }`

**stock.save** !
- in: `{ id?: string, name: string, category?: string, unit?: string, reorderAt?: number, pricePaise?: number, openingQty?: number }`
- out: `{ id: string, name: string, category: string, unit: string, qty: number, reorderAt: number, pricePaise: number, low: boolean }`

**stock.move** !
- in: `{ itemId: string, reason: "bought" | "corrected" | "given" | "returned", qty: number, note?: string }`
- out: `{ id: string, name: string, category: string, unit: string, qty: number, reorderAt: number, pricePaise: number, low: boolean, delta: number, moveId: string | null }`

**stock.history**
- in: `{ itemId?: string, page?: number }`
- out: `{ items: { id: string, itemId: string, item: string, unit: string, delta: number, reason: "bought" | "corrected" | "given" | "returned" | "used", note: string, by: string | null, ticketId: string | null, ticketNumber: number | null, ticketTitle: string | null, flat: string | null, createdAt: Date }[], more: boolean }`

## assets

**assets.list**
- in: `{ kind?: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | undefined, status?: "attention" | "down" | "running" | undefined, search?: string, archived?: boolean }`
- out: `{ items: { id: string, name: string, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp", place: string, make: string, model: string, code: string, status: "attention" | "down" | "running", note: string, vendorId: string | null, vendor: string | null, vendorPhone: string | null, warrantyTill: string | null, nextOn: string | null, openTickets: number, inWarranty: boolean, daysLeft: number | null, late: boolean }[], more: boolean, counts: { running: number, attention: number, down: number } }`

**assets.get**
- in: `{ assetId: string }`
- out: `{ id: string, name: string, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp", place: string, make: string, model: string, serial: string, installedOn: string | null, warrantyTill: string | null, code: string, status: "attention" | "down" | "running", note: string, archivedAt: Date | null, vendorId: string | null, vendor: string | null, vendorContact: string | null, vendorPhone: string | null, contractTo: string | null, inWarranty: boolean, contract: { daysLeft: number, state: "expired" | "ok" | "soon" } | { daysLeft: null, state: null }, nextService: { planId: string, title: string, on: string, daysLeft: number, late: boolean } | null, plans: { id: string, title: string, assetId: string | null, asset: string | null, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | null, place: string | null, everyDays: number, skill: string, checklist: CheckItem[], assigneeId: string | null, assignee: string | null, nextOn: string, active: boolean, lastDoneAt: Date | null, daysLeft: number, late: boolean }[], openWork: { id: string, planId: string | null, title: string, dueOn: string, status: "done" | "due" | "in_progress" | "skipped", startedAt: Date | null, doneAt: Date | null, photoId: string | null, everyDays: number | null, skill: string | null, assetId: string | null, asset: string | null, assetCode: string | null, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | null, place: string | null, assetStatus: "attention" | "down" | "running" | null, assigneeId: string | null, assignee: string | null, ticketId: string | null, away: boolean, note: string, open: boolean, daysLeft: number, late: boolean, mine: boolean, canDo: boolean, checkCount: number, problems: string[], back: { by: string | null, byId: string | null, at: Date, reason: string, mine: boolean } | null }[], history: { items: { id: string, planId: string | null, title: string, dueOn: string, status: "done" | "due" | "in_progress" | "skipped", startedAt: Date | null, doneAt: Date | null, photoId: string | null, everyDays: number | null, skill: string | null, assetId: string | null, asset: string | null, assetCode: string | null, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | null, place: string | null, assetStatus: "attention" | "down" | "running" | null, assigneeId: string | null, assignee: string | null, ticketId: string | null, away: boolean, note: string, open: boolean, daysLeft: number, late: boolean, mine: boolean, canDo: boolean, checkCount: number, problems: string[], back: { by: string | null, byId: string | null, at: Date, reason: string, mine: boolean } | null, numbers: { id: string, label: string, kind: "number", unit: string | undefined, min: number | undefined, max: number | undefined, value: number }[] }[], more: boolean }, tickets: { items: { id: string, number: number, title: string, status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", priority: "emergency" | "high" | "low" | "normal", createdAt: Date, resolvedAt: Date | null, open: boolean }[], more: boolean } }`

**assets.byCode**
- in: `{ code: string }`
- out: `{ id: string, name: string, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp", place: string, make: string, model: string, serial: string, installedOn: string | null, warrantyTill: string | null, code: string, status: "attention" | "down" | "running", note: string, archivedAt: Date | null, vendorId: string | null, vendor: string | null, vendorContact: string | null, vendorPhone: string | null, contractTo: string | null, inWarranty: boolean, contract: { daysLeft: number, state: "expired" | "ok" | "soon" } | { daysLeft: null, state: null }, nextService: { planId: string, title: string, on: string, daysLeft: number, late: boolean } | null, plans: { id: string, title: string, assetId: string | null, asset: string | null, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | null, place: string | null, everyDays: number, skill: string, checklist: CheckItem[], assigneeId: string | null, assignee: string | null, nextOn: string, active: boolean, lastDoneAt: Date | null, daysLeft: number, late: boolean }[], openWork: { id: string, planId: string | null, title: string, dueOn: string, status: "done" | "due" | "in_progress" | "skipped", startedAt: Date | null, doneAt: Date | null, photoId: string | null, everyDays: number | null, skill: string | null, assetId: string | null, asset: string | null, assetCode: string | null, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | null, place: string | null, assetStatus: "attention" | "down" | "running" | null, assigneeId: string | null, assignee: string | null, ticketId: string | null, away: boolean, note: string, open: boolean, daysLeft: number, late: boolean, mine: boolean, canDo: boolean, checkCount: number, problems: string[], back: { by: string | null, byId: string | null, at: Date, reason: string, mine: boolean } | null }[], history: { items: { id: string, planId: string | null, title: string, dueOn: string, status: "done" | "due" | "in_progress" | "skipped", startedAt: Date | null, doneAt: Date | null, photoId: string | null, everyDays: number | null, skill: string | null, assetId: string | null, asset: string | null, assetCode: string | null, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | null, place: string | null, assetStatus: "attention" | "down" | "running" | null, assigneeId: string | null, assignee: string | null, ticketId: string | null, away: boolean, note: string, open: boolean, daysLeft: number, late: boolean, mine: boolean, canDo: boolean, checkCount: number, problems: string[], back: { by: string | null, byId: string | null, at: Date, reason: string, mine: boolean } | null, numbers: { id: string, label: string, kind: "number", unit: string | undefined, min: number | undefined, max: number | undefined, value: number }[] }[], more: boolean }, tickets: { items: { id: string, number: number, title: string, status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", priority: "emergency" | "high" | "low" | "normal", createdAt: Date, resolvedAt: Date | null, open: boolean }[], more: boolean } }`

**assets.save** !
- in: `{ id?: string, name: string, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp", place?: string, make?: string, model?: string, serial?: string, installedOn?: string | null | undefined, warrantyTill?: string | null | undefined, vendorId?: string | null | undefined, code?: string, note?: string }`
- out: `{ id: string, code: string }`

**assets.setStatus** !
- in: `{ assetId: string, status: "attention" | "down" | "running", note?: string }`
- out: `{ id: string, status: "attention" | "down" | "running" }`

**assets.archive** !
- in: `{ what: "asset" | "licence" | "vendor", id: string, archived?: boolean }`
- out: `{ ok: boolean }`

**assets.plans**
- in: `{ assetId?: string }`
- out: `{ items: { id: string, title: string, assetId: string | null, asset: string | null, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | null, place: string | null, everyDays: number, skill: string, checklist: CheckItem[], assigneeId: string | null, assignee: string | null, nextOn: string, active: boolean, lastDoneAt: Date | null, daysLeft: number, late: boolean }[], more: boolean }`

**assets.savePlan** !
- in: `{ id?: string, assetId?: string | null | undefined, title: string, everyDays: number, skill?: "carpenter" | "electrician" | "gardener" | "housekeeping" | "lift" | "mason" | "multi_skill" | "pest" | "plant" | "plumber" | undefined, checklist: { id?: string, label: string, kind: "number" | "tick", unit?: string | null | undefined, min?: number | null | undefined, max?: number | null | undefined }[], assigneeId?: string | null | undefined, nextOn: string, active?: boolean }`
- out: `{ id: string }`

**assets.work**
- in: `{ from?: string, to?: string, status?: "all" | "closed" | "open" | undefined, assetId?: string }`
- out: `{ items: { id: string, planId: string | null, title: string, dueOn: string, status: "done" | "due" | "in_progress" | "skipped", startedAt: Date | null, doneAt: Date | null, photoId: string | null, everyDays: number | null, skill: string | null, assetId: string | null, asset: string | null, assetCode: string | null, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | null, place: string | null, assetStatus: "attention" | "down" | "running" | null, assigneeId: string | null, assignee: string | null, ticketId: string | null, away: boolean, note: string, open: boolean, daysLeft: number, late: boolean, mine: boolean, canDo: boolean, checkCount: number, problems: string[], back: { by: string | null, byId: string | null, at: Date, reason: string, mine: boolean } | null }[], more: boolean, overdue: number }`

**assets.workOrder**
- in: `{ workId: string }`
- out: `{ id: string, planId: string | null, title: string, dueOn: string, status: "done" | "due" | "in_progress" | "skipped", startedAt: Date | null, doneAt: Date | null, photoId: string | null, everyDays: number | null, skill: string | null, assetId: string | null, asset: string | null, assetCode: string | null, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | null, place: string | null, assetStatus: "attention" | "down" | "running" | null, assigneeId: string | null, assignee: string | null, ticketId: string | null, away: boolean, note: string, open: boolean, daysLeft: number, late: boolean, mine: boolean, canDo: boolean, checkCount: number, problems: string[], back: { by: string | null, byId: string | null, at: Date, reason: string, mine: boolean } | null, checks: { id: string, label: string, kind: 'tick' | 'number', unit?: string, min?: number, max?: number, ok: boolean | null, value: number | null, note: string, photoId: string | null }[], ticket: Raised | null }`

**assets.myWork**
- in: `void`
- out: `{ items: { id: string, planId: string | null, title: string, dueOn: string, status: "done" | "due" | "in_progress" | "skipped", startedAt: Date | null, doneAt: Date | null, photoId: string | null, everyDays: number | null, skill: string | null, assetId: string | null, asset: string | null, assetCode: string | null, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | null, place: string | null, assetStatus: "attention" | "down" | "running" | null, assigneeId: string | null, assignee: string | null, ticketId: string | null, away: boolean, note: string, open: boolean, daysLeft: number, late: boolean, mine: boolean, canDo: boolean, checkCount: number, problems: string[], back: { by: string | null, byId: string | null, at: Date, reason: string, mine: boolean } | null, checks: { id: string, label: string, kind: 'tick' | 'number', unit?: string, min?: number, max?: number, ok: boolean | null, value: number | null, note: string, photoId: string | null }[], ticket: Raised | null }[], more: boolean, doneToday: number }`

**assets.startWork** !
- in: `{ workId: string, after?: boolean }`
- out: `{ id: string, planId: string | null, title: string, dueOn: string, status: "done" | "due" | "in_progress" | "skipped", startedAt: Date | null, doneAt: Date | null, photoId: string | null, everyDays: number | null, skill: string | null, assetId: string | null, asset: string | null, assetCode: string | null, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | null, place: string | null, assetStatus: "attention" | "down" | "running" | null, assigneeId: string | null, assignee: string | null, ticketId: string | null, away: boolean, note: string, open: boolean, daysLeft: number, late: boolean, mine: boolean, canDo: boolean, checkCount: number, problems: string[], back: { by: string | null, byId: string | null, at: Date, reason: string, mine: boolean } | null, checks: { id: string, label: string, kind: 'tick' | 'number', unit?: string, min?: number, max?: number, ok: boolean | null, value: number | null, note: string, photoId: string | null }[], ticket: Raised | null }`

**assets.finishWork** !
- in: `{ workId: string, results: { id: string, ok?: boolean, value?: number, note?: string, photoId?: string }[], note?: string, photoId?: string }`
- out: `{ id: string, planId: string | null, title: string, dueOn: string, status: "done" | "due" | "in_progress" | "skipped", startedAt: Date | null, doneAt: Date | null, photoId: string | null, everyDays: number | null, skill: string | null, assetId: string | null, asset: string | null, assetCode: string | null, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | null, place: string | null, assetStatus: "attention" | "down" | "running" | null, assigneeId: string | null, assignee: string | null, ticketId: string | null, away: boolean, note: string, open: boolean, daysLeft: number, late: boolean, mine: boolean, canDo: boolean, checkCount: number, problems: string[], back: { by: string | null, byId: string | null, at: Date, reason: string, mine: boolean } | null, checks: { id: string, label: string, kind: 'tick' | 'number', unit?: string, min?: number, max?: number, ok: boolean | null, value: number | null, note: string, photoId: string | null }[], ticket: Raised | null, nextOn: string | null }`

**assets.handBack** !
- in: `{ workId: string, reason: string }`
- out: `{ id: string, planId: string | null, title: string, dueOn: string, status: "done" | "due" | "in_progress" | "skipped", startedAt: Date | null, doneAt: Date | null, photoId: string | null, everyDays: number | null, skill: string | null, assetId: string | null, asset: string | null, assetCode: string | null, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | null, place: string | null, assetStatus: "attention" | "down" | "running" | null, assigneeId: string | null, assignee: string | null, ticketId: string | null, away: boolean, note: string, open: boolean, daysLeft: number, late: boolean, mine: boolean, canDo: boolean, checkCount: number, problems: string[], back: { by: string | null, byId: string | null, at: Date, reason: string, mine: boolean } | null, checks: { id: string, label: string, kind: 'tick' | 'number', unit?: string, min?: number, max?: number, ok: boolean | null, value: number | null, note: string, photoId: string | null }[], ticket: Raised | null }`

**assets.putBack** !
- in: `{ workId: string, assigneeId?: string | null | undefined, from?: string | null | undefined }`
- out: `{ id: string, planId: string | null, title: string, dueOn: string, status: "done" | "due" | "in_progress" | "skipped", startedAt: Date | null, doneAt: Date | null, photoId: string | null, everyDays: number | null, skill: string | null, assetId: string | null, asset: string | null, assetCode: string | null, kind: "cctv" | "dg" | "fire" | "gate" | "hvac" | "lift" | "other" | "panel" | "pool" | "pump" | "solar" | "stp" | "transformer" | "wtp" | null, place: string | null, assetStatus: "attention" | "down" | "running" | null, assigneeId: string | null, assignee: string | null, ticketId: string | null, away: boolean, note: string, open: boolean, daysLeft: number, late: boolean, mine: boolean, canDo: boolean, checkCount: number, problems: string[], back: { by: string | null, byId: string | null, at: Date, reason: string, mine: boolean } | null, checks: { id: string, label: string, kind: 'tick' | 'number', unit?: string, min?: number, max?: number, ok: boolean | null, value: number | null, note: string, photoId: string | null }[], ticket: Raised | null }`

**assets.skipWork** !
- in: `{ workId: string, reason: string }`
- out: `{ ok: boolean }`

**assets.vendors**
- in: `void | { archived?: boolean } | undefined`
- out: `{ items: ({ daysLeft: number, state: "expired" | "ok" | "soon", id: string, name: string, service: string, contact: string, phone: string, contractFrom: string | null, contractTo: string | null, yearlyPaise: number | null, note: string, assets: { id: string, name: string }[] } | { daysLeft: null, state: null, id: string, name: string, service: string, contact: string, phone: string, contractFrom: string | null, contractTo: string | null, yearlyPaise: number | null, note: string, assets: { id: string, name: string }[] })[], more: boolean }`

**assets.saveVendor** !
- in: `{ id?: string, name: string, service: string, contact?: string, phone?: string, contractFrom?: string | null | undefined, contractTo?: string | null | undefined, yearlyPaise?: number, note?: string }`
- out: `{ id: string }`

**assets.licences**
- in: `void | { archived?: boolean } | undefined`
- out: `{ items: { daysLeft: number, state: "expired" | "ok" | "soon", id: string, title: string, authority: string, number: string, issuedOn: string | null, expiresOn: string, fileId: string | null, note: string }[], more: boolean }`

**assets.saveLicence** !
- in: `{ id?: string, title: string, authority?: string, number?: string, issuedOn?: string | null | undefined, expiresOn: string, fileId?: string | null | undefined, note?: string }`
- out: `{ daysLeft: number, state: "expired" | "ok" | "soon", id: string }`

**assets.readings**
- in: `void`
- out: `{ days: string[], kinds: { kind: "chlorine_ppm" | "dg_hours" | "diesel_l" | "grid_kwh" | "solar_kwh" | "stp_kl" | "tank_pct" | "tankers" | "water_kl", unit: string, points: { day: string, value: number, note: string, by: string | null }[], total: number, average: number | null, latest: { day: string, value: number, note: string, by: string | null } | null, loggedToday: boolean }[] }`

**assets.logReading** !
- in: `{ kind: "chlorine_ppm" | "dg_hours" | "diesel_l" | "grid_kwh" | "solar_kwh" | "stp_kl" | "tank_pct" | "tankers" | "water_kl", value: number, day?: string, note?: string }`
- out: `{ day: string, replaced: number | null }`

## team

**team.staff**
- in: `void`
- out: `{ items: { id: string, userId: string, name: string, phone: string, photoId: string | null, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "technician", title: string, skills: string[], shift: "A" | "B" | "C" | "G", post: string, status: "active" | "suspended", since: Date, lastSeenAt: Date | null, joined: boolean, openJobs: number, done: number, onTimePct: number | null, firstVisitPct: number | null, ratings: number, rating: number | null, today: { day: string, shift: RosterShift, post: string, rostered: boolean, state: DutyState, status: "absent" | "half_day" | "late" | "leave" | "present" | "week_off" | null, marked: boolean, inAt: Date | null, outAt: Date | null, lateBy: number, minutes: number, metres: number | null, note: string, markedBy: string | null } | null }[], more: boolean }`

**team.person**
- in: `{ id: string }`
- out: `{ id: string, userId: string, name: string, phone: string, photoId: string | null, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "technician", title: string, skills: string[], shift: "A" | "B" | "C" | "G", post: string, status: "active" | "suspended", since: Date, lastSeenAt: Date | null, joined: boolean, openJobs: number, done: number, onTimePct: number | null, firstVisitPct: number | null, ratings: number, rating: number | null, today: { day: string, shift: RosterShift, post: string, rostered: boolean, state: DutyState, status: "absent" | "half_day" | "late" | "leave" | "present" | "week_off" | null, marked: boolean, inAt: Date | null, outAt: Date | null, lateBy: number, minutes: number, metres: number | null, note: string, markedBy: string | null } | null, week: { day: string, shift: RosterShift, post: string, rostered: boolean, state: DutyState, status: "absent" | "half_day" | "late" | "leave" | "present" | "week_off" | null, marked: boolean, inAt: Date | null, outAt: Date | null, lateBy: number, minutes: number, metres: number | null, note: string, markedBy: string | null }[], month: { month: string, totals: { present: number, late: number, halfDay: number, leave: number, absent: number, weekOff: number, minutes: number }, days: { day: string, shift: RosterShift, post: string, rostered: boolean, state: DutyState, status: "absent" | "half_day" | "late" | "leave" | "present" | "week_off" | null, marked: boolean, inAt: Date | null, outAt: Date | null, lateBy: number, minutes: number, metres: number | null, note: string, markedBy: string | null }[] }, jobs: { id: string, number: number, title: string, unit: string | null, place: string, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", createdAt: Date, resolveBy: Date, heldAt: Date | null, heldMs: number, resolvedAt: Date | null }[], rounds: { done: number, incomplete: number } | null, leaves: { id: string, userId: string, name: string, photoId: string | null, fromDay: string, toDay: string, status: "approved" | "pending" | "rejected", decidedBy: string | null, decidedAt: Date | null, decisionNote: string, createdAt: Date, days: number, reason: string }[], kudos: { id: string, kind: "extra_mile" | "neat" | "polite" | "quick", note: string, from: string, unit: string | null, ticketId: string | null, number: number | null, title: string | null, createdAt: Date }[] }`

**team.invite** !
- in: `{ name: string, phone: string, role: "accountant" | "admin" | "guard" | "helpdesk" | "supervisor" | "technician", title?: string, skills?: ("carpenter" | "electrician" | "gardener" | "housekeeping" | "lift" | "mason" | "multi_skill" | "pest" | "plant" | "plumber")[] | undefined, shift?: "A" | "B" | "C" | "G" | undefined, post?: string }`
- out: `{ id: string, userId: string, name: string, phone: string, token: string | null, expiresAt: Date | null }`

**team.reinvite** !
- in: `{ id: string }`
- out: `{ token: string, expiresAt: Date, name: string, phone: string }`

**team.update** !
- in: `{ id: string, name?: string, phone?: string, role?: "accountant" | "admin" | "guard" | "helpdesk" | "supervisor" | "technician" | undefined, title?: string, skills?: ("carpenter" | "electrician" | "gardener" | "housekeeping" | "lift" | "mason" | "multi_skill" | "pest" | "plant" | "plumber")[] | undefined, shift?: "A" | "B" | "C" | "G" | undefined, post?: string }`
- out: `{ jobsReturned: number }`

**team.suspend** !
- in: `{ id: string, reason?: string }`
- out: `{ jobsReturned: number }`

**team.restore** !
- in: `{ id: string }`
- out: `{ ok: boolean }`

**team.myDay**
- in: `void`
- out: `{ now: Date, today: { day: string, shift: RosterShift, post: string, rostered: boolean, state: DutyState, status: "absent" | "half_day" | "late" | "leave" | "present" | "week_off" | null, marked: boolean, inAt: Date | null, outAt: Date | null, lateBy: number, minutes: number, metres: number | null, note: string, markedBy: string | null }, week: { day: string, shift: RosterShift, post: string, rostered: boolean, state: DutyState, status: "absent" | "half_day" | "late" | "leave" | "present" | "week_off" | null, marked: boolean, inAt: Date | null, outAt: Date | null, lateBy: number, minutes: number, metres: number | null, note: string, markedBy: string | null }[], month: { month: string, days: { day: string, shift: RosterShift, post: string, rostered: boolean, state: DutyState, status: "absent" | "half_day" | "late" | "leave" | "present" | "week_off" | null, marked: boolean, inAt: Date | null, outAt: Date | null, lateBy: number, minutes: number, metres: number | null, note: string, markedBy: string | null }[], totals: { present: number, late: number, halfDay: number, leave: number, absent: number, weekOff: number, minutes: number } }, hours: { from: Date, to: Date } | null, punchOpensAt: Date | null, canPunchIn: boolean, canPunchOut: boolean, checksPlace: boolean, leaves: { id: string, userId: string, name: string, photoId: string | null, fromDay: string, toDay: string, reason: string, status: "approved" | "pending" | "rejected", decidedBy: string | null, decidedAt: Date | null, decisionNote: string, createdAt: Date, days: number }[] }`

**team.punchIn** !
- in: `{ lat?: number | null | undefined, lng?: number | null | undefined }`
- out: `{ day: string, shift: RosterShift, post: string, rostered: boolean, state: DutyState, status: "absent" | "half_day" | "late" | "leave" | "present" | "week_off" | null, marked: boolean, inAt: Date | null, outAt: Date | null, lateBy: number, minutes: number, metres: number | null, note: string, markedBy: string | null }`

**team.punchOut** !
- in: `void`
- out: `{ day: string, shift: RosterShift, post: string, rostered: boolean, state: DutyState, status: "absent" | "half_day" | "late" | "leave" | "present" | "week_off" | null, marked: boolean, inAt: Date | null, outAt: Date | null, lateBy: number, minutes: number, metres: number | null, note: string, markedBy: string | null }`

**team.kudos**
- in: `void`
- out: `{ items: { id: string, kind: "extra_mile" | "neat" | "polite" | "quick", note: string, from: string, unit: string | null, ticketId: string | null, number: number | null, title: string | null, createdAt: Date }[], more: boolean, counts: { quick: number, polite: number, neat: number, extra_mile: number }, ratings: number, rating: number | null, ratingsNeeded: number }`

**team.attendance**
- in: `{ day?: string, month?: string }`
- out: `{ view: "month", month: string, days: string[], more: boolean, people: { id: string, userId: string, name: string, photoId: string | null, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "technician", title: string, since: string, cells: { day: string, shift: RosterShift, status: "absent" | "half_day" | "late" | "leave" | "present" | "week_off" | null, marked: boolean, lateBy: number, minutes: number }[], totals: { present: number, late: number, halfDay: number, leave: number, absent: number, weekOff: number, minutes: number } }[], day?: undefined, totals?: undefined } | { month?: undefined, days?: undefined, view: "day", day: string, more: boolean, people: { id: string, userId: string, name: string, photoId: string | null, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "technician", title: string, day: string, shift: RosterShift, post: string, rostered: boolean, state: DutyState, status: "absent" | "half_day" | "late" | "leave" | "present" | "week_off" | null, marked: boolean, inAt: Date | null, outAt: Date | null, lateBy: number, minutes: number, metres: number | null, note: string, markedBy: string | null }[], totals: { present: number, late: number, halfDay: number, leave: number, absent: number, weekOff: number, minutes: number, onDuty: number, missing: number, expected: number } }`

**team.markFor** !
- in: `{ userId: string, day: string, status: "absent" | "half_day" | "late" | "leave" | "present" | "week_off", inAt?: string | null | undefined, outAt?: string | null | undefined, note?: string }`
- out: `{ jobsReturned: number }`

**team.roster**
- in: `{ day?: string }`
- out: `{ from: string, to: string, more: boolean, days: { day: string, past: boolean, today: boolean }[], people: { id: string, userId: string, name: string, photoId: string | null, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "technician", title: string, shift: "A" | "B" | "C" | "G", post: string, cells: { day: string, shift: RosterShift, post: string, rostered: boolean, onLeave: boolean }[] }[] }`

**team.setRoster** !
- in: `{ cells: { userId: string, day: string, shift: "A" | "B" | "C" | "G" | "OFF", post?: string }[] }`
- out: `{ saved: number }`

**team.copyWeek** !
- in: `{ from: string, to: string }`
- out: `{ copied: number, kept: number }`

**team.askLeave** !
- in: `{ fromDay: string, toDay: string, reason: string }`
- out: `{ id: string }`

**team.cancelLeave** !
- in: `{ leaveId: string }`
- out: `{ ok: boolean }`

**team.leaves**
- in: `{ only?: "all" | "pending" | undefined, mine?: boolean }`
- out: `{ items: { id: string, userId: string, name: string, photoId: string | null, fromDay: string, toDay: string, reason: string, status: "approved" | "pending" | "rejected", decidedBy: string | null, decidedAt: Date | null, decisionNote: string, createdAt: Date, days: number, role: "accountant" | "admin" | "guard" | "helpdesk" | "hq" | "resident" | "supervisor" | "technician" | null, title: string, alsoAway: string[], openJobs: number, canDecide: boolean }[], more: boolean }`

**team.decideLeave** !
- in: `{ leaveId: string, approve: boolean, note?: string }`
- out: `{ status: "approved" | "rejected", jobsReturned: number }`

## people

**people.flats**
- in: `void`
- out: `{ id: string, label: string, number: string, towerId: string, tower: string, floor: number, place: number, layout: string, areaSqft: number, occupancy: "owner" | "tenant" | "vacant", people: number, primary: { id: string, name: string, phone: string | null, livesHere: boolean } | null, onApp: boolean }[]`

**people.flat**
- in: `{ unitId: string }`
- out: `{ id: string, label: string, number: string, towerId: string, tower: string, floor: number, place: number, layout: string, areaSqft: number, occupancy: "owner" | "tenant" | "vacant", callFirst: boolean, handedOverOn: string | null, homePhone: string, people: { id: string, name: string, relation: "family" | "owner" | "tenant", primary: boolean, child: boolean, senior: boolean, livesHere: boolean, inDirectory: boolean, committee: boolean, onApp: boolean, movedInOn: string | null, phone: string | null }[], waiting: { id: string, name: string, phone: string | null, relation: "family" | "owner" | "tenant", askedAt: Date }[], past: { id: string, name: string, relation: "family" | "owner" | "tenant", movedInOn: string | null, movedOutOn: string | null }[], vehicles: { id: string, unitId: string, kind: "bike" | "car" | "cycle" | "scooter", number: string, model: string, colour: string, slot: string, electric: boolean }[], helpers: { id: string, name: string, kind: "car_cleaner" | "cook" | "driver" | "gardener" | "maid" | "milk" | "nanny" | "newspaper" | "nurse" | "other" | "tutor", phone: string, photoId: string | null, verifiedOn: string | null, status: "active" | "blocked", usualAt: string, state: "inside" | "left" | "not_come", inAt: Date | null, outAt: Date | null }[], passes: { id: string, kind: "cab" | "delivery" | "guest" | "party" | "service", name: string, company: string, vehicleNo: string, validFrom: Date, validTo: Date, uses: number, maxUses: number, by: string }[] | null, tickets: ({ id: string, number: number, title: string, category: string, sub: string, place: string, unitId: string | null, unit: string | null, priority: "emergency" | "high" | "low" | "normal", status: "accepted" | "assigned" | "cancelled" | "closed" | "in_progress" | "new" | "on_hold" | "on_the_way" | "resolved", source: "app" | "guard" | "inspection" | "phone" | "upkeep" | "walkin", assignee: { id: string, name: string, phone: string } | null, createdAt: Date, respondBy: Date, respondedAt: Date | null, resolveBy: Date, heldAt: Date | null, heldMs: number, holdReason: string, slotFrom: Date | null, slotTo: Date | null, resolvedAt: Date | null, closedAt: Date | null, rating: number | null, reopens: number, visits: number, escalation: number, defect: boolean, clockFrom: Date, holdUntil: Date | null, followers: number, photoId: string | null } & { dueAt: Date, assignee: { id: string, name: string, phone: string } | null })[] | null, dues: { outstandingPaise: number, overduePaise: number, latePaise: number, bills: number, oldestDueOn: string, daysLate: number, advancePaise: number } | null, more: { past: boolean, passes: boolean, tickets: boolean } }`

**people.saveFlat** !
- in: `{ unitId: string, layout: string, areaSqft: number, homePhone?: string, callFirst: boolean }`
- out: `{ ok: boolean }`

**people.search**
- in: `{ query: string }`
- out: `{ flats: { unitId: string, unit: string, tower: string, occupancy: "owner" | "tenant" | "vacant", main: string | null }[], people: { id: string, name: string, relation: "family" | "owner" | "tenant", child: boolean, livesHere: boolean, unitId: string, unit: string, phone: string | null }[], vehicles: { id: string, unitId: string, kind: "bike" | "car" | "cycle" | "scooter", number: string, model: string, colour: string, slot: string, electric: boolean, unit: string }[], more: boolean }`

**people.requests**
- in: `void`
- out: `{ items: { id: string, name: string, phone: string | null, relation: "family" | "owner" | "tenant", askedAt: Date, unitId: string, unit: string, tower: string, occupancy: "owner" | "tenant" | "vacant", waitingMs: number, there: { id: string, name: string, relation: "family" | "owner" | "tenant", livesHere: boolean }[] }[], more: boolean }`

**people.decideRequest** !
- in: `{ residentId: string, answer: "approve" | "reject", reason?: string }`
- out: `{ name: string, unit: string, letBy: string[] }`

**people.addResident** !
- in: `{ unitId: string, name: string, phone?: string, relation: "family" | "owner" | "tenant", child?: boolean, senior?: boolean, primary?: boolean, livesHere?: boolean, movedInOn?: string }`
- out: `{ id: string, name: string, unit: string, already: boolean, letBy: string[] }`

**people.updateResident** !
- in: `{ residentId: string, name?: string, phone?: string, relation?: "family" | "owner" | "tenant" | undefined, child?: boolean, senior?: boolean, inDirectory?: boolean, livesHere?: boolean, movedInOn?: string, primary?: true }`
- out: `{ id: string, name: string, unit: string, letBy: string[] }`

**people.moveOut** !
- in: `{ unitId: string, residentIds: string[], on?: string }`
- out: `{ unit: string, names: string[], vacant: boolean }`

**people.inviteResident** !
- in: `{ residentId: string }`
- out: `{ token: string, expiresAt: Date, name: string, phone: string, unit: string, society: string }`

**people.importResidents** !
- in: `{ rows: { flat?: string | number | null | undefined, name?: string | number | null | undefined, phone?: string | number | null | undefined, relation?: string | number | null | undefined }[] }`
- out: `{ added: { row: number, id: string, unitId: string, unit: string, name: string, phone: string | null, relation: "family" | "owner" | "tenant", already: boolean }[], rejected: { flat: string, name: string, phone: string, relation: string, row: number, reason: string, already: boolean }[] }`

**people.setCommittee** !
- in: `{ residentId: string, on: boolean }`
- out: `{ ok: boolean }`

**people.saveVehicle** !
- in: `{ id?: string, unitId: string, kind: "bike" | "car" | "cycle" | "scooter", number?: string, model?: string, colour?: string, electric?: boolean, slot?: string }`
- out: `{ id: string }`

**people.removeVehicle** !
- in: `{ vehicleId: string }`
- out: `{ ok: boolean }`

**people.myHome**
- in: `void`
- out: `{ id: string, label: string, number: string, towerId: string, tower: string, floor: number, place: number, layout: string, areaSqft: number, occupancy: "owner" | "tenant" | "vacant", livesHere: boolean, since: Date | null, people: { id: string, name: string, phone: string | null, relation: "family" | "owner" | "tenant", primary: boolean, child: boolean, senior: boolean, livesHere: boolean, inDirectory: boolean, committee: boolean, onApp: boolean, movedInOn: string | null, isMe: boolean, canRemove: boolean }[], others: { id: string, name: string, relation: "family" | "owner" | "tenant" }[], vehicles: { id: string, unitId: string, kind: "bike" | "car" | "cycle" | "scooter", number: string, model: string, colour: string, slot: string, electric: boolean }[] }[]`

**people.addFamily** !
- in: `{ unitId: string, name: string, phone?: string, child?: boolean, senior?: boolean }`
- out: `{ id: string, name: string, already: boolean, needsLink: boolean }`

**people.askForLink** !
- in: `{ residentId: string }`
- out: `{ ok: boolean }`

**people.removeFamily** !
- in: `{ residentId: string }`
- out: `{ ok: boolean }`

**people.setListed** !
- in: `{ residentId: string, listed: boolean }`
- out: `{ ok: boolean }`

**people.saveMyVehicle** !
- in: `{ id?: string, unitId: string, kind: "bike" | "car" | "cycle" | "scooter", number?: string, model?: string, colour?: string, electric?: boolean }`
- out: `{ id: string }`

**people.removeMyVehicle** !
- in: `{ vehicleId: string }`
- out: `{ ok: boolean }`

**people.directory**
- in: `{ search?: string }`
- out: `{ items: { id: string, name: string, unit: string, tower: string }[], more: boolean }`

## billing

**billing.myBills**
- in: `{ unitId?: string }`
- out: `{ unitId: string, unit: string, tower: string, layout: string, areaSqft: number, billedTo: string | null, left: { name: string, phone: string | null, leftOn: string | null } | null, today: string, outstandingPaise: number, overduePaise: number, latePaise: number, dueOn: string | null, daysLate: number, advancePaise: number, checkingPaise: number, toPayPaise: number, bills: { id: string, unitId: string, unit: string, number: string, title: string, issuedOn: string, dueOn: string, totalPaise: number, status: "due" | "paid" | "part_paid" | "void", lateMonthlyPct: number | null, billedTo: string | null, month: string, latePaise: number, lateOwedPaise: number, paidPaise: number, outstandingPaise: number, daysLate: number }[], moreBills: boolean, payments: { id: string, unitId: string, unit: string, amountPaise: number, method: "bank" | "card" | "cash" | "cheque" | "upi", reference: string, status: "confirmed" | "rejected" | "submitted", receiptNo: string | null, paidOn: string, note: string, claimedBy: string | null, decidedBy: string | null, decidedAt: Date | null, createdAt: Date, photoId: string | null, paidBy: string | null, methodLabel: "Bank transfer" | "Card" | "Cash" | "Cheque" | "UPI", reversed: boolean }[], morePayments: boolean, claims: { id: string, unitId: string, unit: string, amountPaise: number, method: "bank" | "card" | "cash" | "cheque" | "upi", reference: string, status: "confirmed" | "rejected" | "submitted", receiptNo: string | null, paidOn: string, note: string, claimedBy: string | null, decidedBy: string | null, decidedAt: Date | null, createdAt: Date, photoId: string | null, paidBy: string | null, methodLabel: "Bank transfer" | "Card" | "Cash" | "Cheque" | "UPI", reversed: boolean }[], gst: "above_7500" | "always" | "none", nextBill: { id: string, unitId: string, source: "booking" | "fine" | "other" | "ticket", sourceId: string | null, label: string, amountPaise: number, taxable: boolean, createdAt: Date, basis: string }[], upi: { upiId: string, payee: string, link: string | null } | null, bank: { account: string, ifsc: string, payee: string } | null, flats: { unitId: string, unit: string, outstandingPaise: number }[] }`

**billing.invoice**
- in: `{ invoiceId: string }`
- out: `{ id: string, unitId: string, unit: string, number: string, title: string, issuedOn: string, dueOn: string, totalPaise: number, status: "due" | "paid" | "part_paid" | "void", lateMonthlyPct: number | null, billedTo: string | null, month: string, latePaise: number, lateOwedPaise: number, paidPaise: number, outstandingPaise: number, daysLate: number, flat: { unitId: string, unit: string, tower: string, layout: string, areaSqft: number }, lines: InvoiceLine[], subtotalPaise: number, gstPaise: number, gstBasis: string, late: { from: string, to: string, days: number, onPaise: Paise, amountPaise: Paise, basis: string }[], payments: { paymentId: string, receiptNo: string | null, paidOn: string, method: "bank" | "card" | "cash" | "cheque" | "upi", amountPaise: number, reference: string, methodLabel: "Bank transfer" | "Card" | "Cash" | "Cheque" | "UPI", fromAdvance: boolean, toInterestPaise: number | null }[], cancelled: { reason: string, on: string, by: string | null } | null, upi: { upiId: string, payee: string, link: string | null } | null, society: { name: string, address: string, city: string, state: string, pincode: string } }`

**billing.claim** !
- in: `{ amountPaise: number, method: "bank" | "card" | "cash" | "cheque" | "upi", reference?: string, unitId?: string, paidOn: string, photoId?: string | null | undefined }`
- out: `{ paymentId: string }`

**billing.receipt**
- in: `{ paymentId: string }`
- out: `{ paymentId: string, receiptNo: string, unitId: string, unit: string, from: string, amountPaise: number, inWords: string, method: "bank" | "card" | "cash" | "cheque" | "upi", methodLabel: "Bank transfer" | "Card" | "Cash" | "Cheque" | "UPI", reference: string, paidOn: string, note: string, confirmedBy: string | null, confirmedAt: Date | null, appliedTo: { invoiceId: string, number: string, title: string, amountPaise: number }[], advancePaise: number, society: { name: string, address: string, city: string, state: string, pincode: string } }`

**billing.rates**
- in: `void`
- out: `{ perSqftPaise: number, first: boolean, next: { perSqftPaise: number, effectiveOn: string, firstBill: string } | null, yearAgoPaise: number, capPct: number, withoutConsentPaise: number, servicePct: number, capitalPaisePerSqft: number, commonPowerPaise: number, waterPaise: number, gst: "above_7500" | "always" | "none", gstPct: number, lateMonthlyPct: number, issueDay: number, dueDays: number, history: { id: string, effectiveOn: string, afterPaisePerSqft: number, reason: string, consentNote: string, by: string | null, createdAt: Date, beforePaisePerSqft: number, risePct: number }[] }`

**billing.overview**
- in: `void`
- out: `{ month: string, title: string, bills: number, paidBills: number, billedPaise: number, billedPaidPaise: number, collectedPaise: number, outstandingPaise: number, overduePaise: number, latePaise: number, advancePaise: number, flatsOwing: number, flatsOverdue: number, ageing: { bucket: number, label: "1 to 30 days" | "31 to 60 days" | "61 to 90 days" | "Not yet due" | "Over 90 days", amountPaise: number, bills: number, flats: number }[], trend: { month: string, label: string, billedPaise: number, collectedPaise: number }[], toCheck: { count: number, amountPaise: number, oldestAt: Date | null } }`

**billing.invoices**
- in: `{ month?: string, status?: "all" | "open" | "overdue" | "paid" | "void" | undefined, unitId?: string, search?: string, offset?: number }`
- out: `{ items: { id: string, unitId: string, unit: string, number: string, title: string, issuedOn: string, dueOn: string, totalPaise: number, status: "due" | "paid" | "part_paid" | "void", lateMonthlyPct: number | null, billedTo: string | null, month: string, latePaise: number, lateOwedPaise: number, paidPaise: number, outstandingPaise: number, daysLate: number }[], more: boolean, count: number, totalPaise: number, paidPaise: number }`

**billing.payments**
- in: `{ status?: "all" | "confirmed" | "rejected" | "submitted" | undefined, method?: "bank" | "card" | "cash" | "cheque" | "upi" | undefined, month?: string, unitId?: string, search?: string, offset?: number }`
- out: `{ items: { id: string, unitId: string, unit: string, amountPaise: number, method: "bank" | "card" | "cash" | "cheque" | "upi", reference: string, status: "confirmed" | "rejected" | "submitted", receiptNo: string | null, paidOn: string, note: string, claimedBy: string | null, decidedBy: string | null, decidedAt: Date | null, createdAt: Date, photoId: string | null, paidBy: string | null, methodLabel: "Bank transfer" | "Card" | "Cash" | "Cheque" | "UPI", reversed: boolean, owesPaise: number | null }[], more: boolean, count: number, amountPaise: number }`

**billing.dues**
- in: `{ bucket?: number, search?: string }`
- out: `{ items: { unitId: string, unit: string, bills: number, outstandingPaise: number, overduePaise: number, latePaise: number, oldestDueOn: string, daysLate: number, bucket: number, billedTo: string | null, phone: string | null, bucketLabel: "1 to 30 days" | "31 to 60 days" | "61 to 90 days" | "Not yet due" | "Over 90 days", left: { name: string, phone: string | null, leftOn: string | null } | null, checkingPaise: number, remindedAt: Date | null }[], more: boolean, flats: number, outstandingPaise: number, overduePaise: number }`

**billing.account**
- in: `{ unitId: string }`
- out: `{ unitId: string, unit: string, tower: string, layout: string, areaSqft: number, billedTo: string | null, left: { name: string, phone: string | null, leftOn: string | null } | null, today: string, outstandingPaise: number, overduePaise: number, latePaise: number, dueOn: string | null, daysLate: number, advancePaise: number, checkingPaise: number, toPayPaise: number, bills: { id: string, unitId: string, unit: string, number: string, title: string, issuedOn: string, dueOn: string, totalPaise: number, status: "due" | "paid" | "part_paid" | "void", lateMonthlyPct: number | null, billedTo: string | null, month: string, latePaise: number, lateOwedPaise: number, paidPaise: number, outstandingPaise: number, daysLate: number }[], moreBills: boolean, payments: { id: string, unitId: string, unit: string, amountPaise: number, method: "bank" | "card" | "cash" | "cheque" | "upi", reference: string, status: "confirmed" | "rejected" | "submitted", receiptNo: string | null, paidOn: string, note: string, claimedBy: string | null, decidedBy: string | null, decidedAt: Date | null, createdAt: Date, photoId: string | null, paidBy: string | null, methodLabel: "Bank transfer" | "Card" | "Cash" | "Cheque" | "UPI", reversed: boolean }[], morePayments: boolean, claims: { id: string, unitId: string, unit: string, amountPaise: number, method: "bank" | "card" | "cash" | "cheque" | "upi", reference: string, status: "confirmed" | "rejected" | "submitted", receiptNo: string | null, paidOn: string, note: string, claimedBy: string | null, decidedBy: string | null, decidedAt: Date | null, createdAt: Date, photoId: string | null, paidBy: string | null, methodLabel: "Bank transfer" | "Card" | "Cash" | "Cheque" | "UPI", reversed: boolean }[], gst: "above_7500" | "always" | "none", nextBill: { id: string, unitId: string, source: "booking" | "fine" | "other" | "ticket", sourceId: string | null, label: string, amountPaise: number, taxable: boolean, createdAt: Date, basis: string }[], upi: { upiId: string, payee: string, link: string | null } | null, bank: { account: string, ifsc: string, payee: string } | null }`

**billing.preview**
- in: `{ month: string }`
- out: `{ month: string, title: string, issuedOn: string, dueOn: string, perSqftPaise: number, lastPerSqftPaise: number, totals: { newBills: number, newPaise: number, gstPaise: number, alreadyIssued: number, alreadyPaise: number, extras: number, extrasPaise: number, fromAdvancePaise: number, lastMonthPaise: number }, flats: { unitId: string, unit: string, tower: string, areaSqft: number, occupancy: "owner" | "tenant" | "vacant", isNew: boolean, invoiceId: string | null, number: string | null, lines: InvoiceLine[], subtotalPaise: number, gstPaise: number, totalPaise: number, extras: number, fromAdvancePaise: number, lastPaise: number | null, changePaise: number | null }[], more: boolean, blocked: string | null }`

**billing.issue** !
- in: `{ month: string }`
- out: `{ title: string, dueOn: string, created: number, alreadyIssued: number, totalPaise: number, fromAdvancePaise: number }`

**billing.voidInvoice** !
- in: `{ invoiceId: string, reason: string }`
- out: `{ returnedPaise: number, advancePaise: number }`

**billing.record** !
- in: `{ amountPaise: number, method: "bank" | "card" | "cash" | "cheque" | "upi", reference?: string, unitId: string, paidOn?: string, note?: string }`
- out: `{ paymentId: string, receiptNo: string, unitId: string, unit: string, from: string, amountPaise: number, inWords: string, method: "bank" | "card" | "cash" | "cheque" | "upi", methodLabel: "Bank transfer" | "Card" | "Cash" | "Cheque" | "UPI", reference: string, paidOn: string, note: string, confirmedBy: string | null, confirmedAt: Date | null, appliedTo: { invoiceId: string, number: string, title: string, amountPaise: number }[], advancePaise: number, society: { name: string, address: string, city: string, state: string, pincode: string } }`

**billing.decide** !
- in: `{ paymentId: string, decision: "confirm" | "reject", reason?: string }`
- out: `{ status: "confirmed" | "rejected", receipt: { paymentId: string, receiptNo: string, unitId: string, unit: string, from: string, amountPaise: number, inWords: string, method: "bank" | "card" | "cash" | "cheque" | "upi", methodLabel: "Bank transfer" | "Card" | "Cash" | "Cheque" | "UPI", reference: string, paidOn: string, note: string, confirmedBy: string | null, confirmedAt: Date | null, appliedTo: { invoiceId: string, number: string, title: string, amountPaise: number }[], advancePaise: number, society: { name: string, address: string, city: string, state: string, pincode: string } } | null }`

**billing.bounce** !
- in: `{ paymentId: string, reason: string, chargePaise?: number }`
- out: `{ outstandingPaise: number, chargePaise: number }`

**billing.cancelPayment** !
- in: `{ paymentId: string, reason: string }`
- out: `{ outstandingPaise: number, chargePaise: number }`

**billing.remind** !
- in: `{ unitIds?: string[] }`
- out: `{ reminded: string[], alreadyToday: string[], checking: string[], notReached: string[] }`

**billing.charges**
- in: `{ unitId?: string, state?: "billed" | "waiting" | "waived" | undefined, offset?: number }`
- out: `{ items: { id: string, unitId: string, unit: string, source: "booking" | "fine" | "other" | "ticket", sourceId: string | null, label: string, amountPaise: number, taxable: boolean, by: string | null, createdAt: Date, invoiceId: string | null, number: string | null, waivedAt: Date | null, waivedBy: string | null, basis: string }[], more: boolean }`

**billing.addCharge** !
- in: `{ unitId: string, label: string, amountPaise: number, source?: "fine" | "other" | undefined, taxable?: boolean }`
- out: `{ id: string }`

**billing.waiveCharge** !
- in: `{ chargeId: string, reason: string }`
- out: `{ ok: boolean }`

**billing.setFirstRate** !
- in: `{ perSqftPaise: number }`
- out: `{ perSqftPaise: number }`

**billing.changeRates** !
- in: `{ perSqftPaise: number, effectiveOn: string, reason: string, consentNote?: string }`
- out: `{ firstBill: string, risePct: number }`

## expenses

**expenses.list**
- in: `{ status?: "approved" | "paid" | "pending" | "rejected" | undefined, category?: "admin" | "amc" | "diesel" | "electricity" | "events" | "garden" | "housekeeping" | "other" | "repairs" | "security" | "staff" | "water" | undefined, month?: string, search?: string, offset?: number }`
- out: `{ items: { id: string, category: "admin" | "amc" | "diesel" | "electricity" | "events" | "garden" | "housekeeping" | "other" | "repairs" | "security" | "staff" | "water", title: string, vendorId: string | null, vendor: string | null, amountPaise: number, on: string, status: "approved" | "paid" | "pending" | "rejected", billFileId: string | null, note: string, by: string, decidedBy: string | null, decidedAt: Date | null, createdAt: Date, categoryLabel: "Diesel" | "Electricity" | "Events" | "Gardens" | "Housekeeping" | "Office" | "Other" | "Repairs" | "Security" | "Service contracts" | "Staff salaries" | "Water", mine: boolean, ownApproval: boolean }[], more: boolean, totals: { pending: { count: number, amountPaise: number }, approved: { count: number, amountPaise: number }, paid: { count: number, amountPaise: number }, rejected: { count: number, amountPaise: number } } }`

**expenses.vendors**
- in: `void`
- out: `{ id: string, name: string, service: string }[]`

**expenses.add** !
- in: `{ category: "admin" | "amc" | "diesel" | "electricity" | "events" | "garden" | "housekeeping" | "other" | "repairs" | "security" | "staff" | "water", title: string, vendorId?: string, amountPaise: number, on: string, billFileId?: string, note?: string }`
- out: `{ id: string }`

**expenses.decide** !
- in: `{ expenseId: string, decision: "approve" | "reject", reason?: string }`
- out: `{ status: "approved" | "rejected" }`

**expenses.markPaid** !
- in: `{ expenseId: string, note?: string }`
- out: `{ status: 'paid' }`

**expenses.summary**
- in: `{ to?: string, months?: number }`
- out: `{ months: { month: string, label: string, spentPaise: number, collectedPaise: number }[], categories: { category: "admin" | "amc" | "diesel" | "electricity" | "events" | "garden" | "housekeeping" | "other" | "repairs" | "security" | "staff" | "water", label: "Diesel" | "Electricity" | "Events" | "Gardens" | "Housekeeping" | "Office" | "Other" | "Repairs" | "Security" | "Service contracts" | "Staff salaries" | "Water", totalPaise: number, sharePct: number, byMonth: number[] }[], spentPaise: number, collectedPaise: number, waiting: { count: number, amountPaise: number }, unpaid: { count: number, amountPaise: number } }`

**expenses.whereItGoes**
- in: `{ back?: number }`
- out: `{ quarter: { label: string, from: string, to: string, running: boolean }, last: { label: string, from: string, to: string }, flats: number, areaSqft: number, collectedPaise: number, lastCollectedPaise: number, spentPaise: number, lastSpentPaise: number, perSqftPaise: number, changePct: number | null, categories: { category: "admin" | "amc" | "diesel" | "electricity" | "events" | "garden" | "housekeeping" | "other" | "repairs" | "security" | "staff" | "water", label: "Diesel" | "Electricity" | "Events" | "Gardens" | "Housekeeping" | "Office" | "Other" | "Repairs" | "Security" | "Service contracts" | "Staff salaries" | "Water", amountPaise: number, perSqftPaise: number, sharePct: number, lastPaise: number, lastPerSqftPaise: number, changePct: number | null }[] }`

## community

**community.notices**
- in: `{ view?: "all" | "archive" | "mine" | undefined, before?: Date }`
- out: `{ items: { id: string, kind: "event" | "general" | "maintenance" | "meeting" | "urgent", title: string, body: string, audience: "everyone" | "owners" | "residents" | "staff" | "tenants", towerId: string | null, tower: string | null, pinned: boolean, needsAck: boolean, startsAt: Date | null, venue: string, asksRsvp: boolean, expiresAt: Date | null, createdAt: Date, by: string, file: { id: string, name: string, mime: string, size: number } | null, readAt: Date | null, ackAt: Date | null, myAnswer: "no" | "yes" | null, to: string, fromHeadOffice: boolean, myPeople: number | null, expired: boolean, canAnswer: boolean, counts: { read: number, acknowledged: number, coming: number } | null }[], more: boolean }`

**community.notice**
- in: `{ noticeId: string }`
- out: `{ id: string, kind: "event" | "general" | "maintenance" | "meeting" | "urgent", title: string, body: string, audience: "everyone" | "owners" | "residents" | "staff" | "tenants", towerId: string | null, tower: string | null, pinned: boolean, needsAck: boolean, startsAt: Date | null, venue: string, asksRsvp: boolean, expiresAt: Date | null, createdAt: Date, by: string, file: { id: string, name: string, mime: string, size: number } | null, readAt: Date | null, ackAt: Date | null, myAnswer: "no" | "yes" | null, to: string, fromHeadOffice: boolean, myPeople: number | null, expired: boolean, canAnswer: boolean, mine: boolean }`

**community.readNotice** !
- in: `{ noticeId: string }`
- out: `{ ok: boolean }`

**community.ackNotice** !
- in: `{ noticeId: string }`
- out: `{ ok: boolean }`

**community.rsvp** !
- in: `{ noticeId: string, answer: "no" | "yes", people?: number }`
- out: `{ ok: boolean }`

**community.publish** !
- in: `{ kind: "event" | "general" | "maintenance" | "meeting" | "urgent", title: string, body: string, audience?: "everyone" | "owners" | "residents" | "staff" | "tenants" | undefined, towerId?: string, pinned?: boolean, needsAck?: boolean, startsAt?: Date, venue?: string, rsvp?: boolean, fileId?: string, expiresAt?: Date }`
- out: `{ id: string, reach: number }`

**community.noticeStats**
- in: `{ noticeId: string }`
- out: `{ notice: { id: string, kind: "event" | "general" | "maintenance" | "meeting" | "urgent", title: string, body: string, audience: "everyone" | "owners" | "residents" | "staff" | "tenants", towerId: string | null, tower: string | null, pinned: boolean, needsAck: boolean, startsAt: Date | null, venue: string, asksRsvp: boolean, expiresAt: Date | null, createdAt: Date, by: string, file: { id: string, name: string, mime: string, size: number } | null, readAt: Date | null, ackAt: Date | null, myAnswer: "no" | "yes" | null, to: string, fromHeadOffice: boolean, myPeople: number | null, expired: boolean, canAnswer: boolean }, reach: number, read: number, acknowledged: number, coming: number, notComing: number, people: { userId: string, name: string, phone: string, place: string, lives: boolean, works: boolean, readAt: Date | null, ackAt: Date | null, answer: "no" | "yes" | null, people: number }[], more: boolean }`

**community.removeNotice** !
- in: `{ noticeId: string }`
- out: `{ ok: boolean }`

**community.polls**
- in: `{ before?: Date }`
- out: `{ open: { id: string, question: string, detail: string, ownersOnly: boolean, hideUntilClosed: boolean, closesAt: Date, createdAt: Date, by: string, open: boolean, resultsHidden: boolean, options: { id: string, label: string, votes: number | null, pct: number | null }[], flatsVoted: number, flatsOccupied: number, turnoutPct: number, myFlats: { unitId: string, unit: string, optionId: string | null, votedBy: string | null, votedAt: Date | null, canVote: boolean, why: string | null }[] }[], closed: { id: string, question: string, detail: string, ownersOnly: boolean, hideUntilClosed: boolean, closesAt: Date, createdAt: Date, by: string, open: boolean, resultsHidden: boolean, options: { id: string, label: string, votes: number | null, pct: number | null }[], flatsVoted: number, flatsOccupied: number, turnoutPct: number, myFlats: { unitId: string, unit: string, optionId: string | null, votedBy: string | null, votedAt: Date | null, canVote: boolean, why: string | null }[] }[], more: boolean }`

**community.vote** !
- in: `{ pollId: string, unitId: string, optionId: string }`
- out: `{ id: string, question: string, detail: string, ownersOnly: boolean, hideUntilClosed: boolean, closesAt: Date, createdAt: Date, by: string, open: boolean, resultsHidden: boolean, options: { id: string, label: string, votes: number | null, pct: number | null }[], flatsVoted: number, flatsOccupied: number, turnoutPct: number, myFlats: { unitId: string, unit: string, optionId: string | null, votedBy: string | null, votedAt: Date | null, canVote: boolean, why: string | null }[] }`

**community.createPoll** !
- in: `{ question: string, detail?: string, options: string[], ownersOnly?: boolean, hideUntilClosed?: boolean, closesAt: Date }`
- out: `{ id: string, reach: number }`

**community.closePoll** !
- in: `{ pollId: string }`
- out: `{ id: string, question: string, detail: string, ownersOnly: boolean, hideUntilClosed: boolean, closesAt: Date, createdAt: Date, by: string, open: boolean, resultsHidden: boolean, options: { id: string, label: string, votes: number | null, pct: number | null }[], flatsVoted: number, flatsOccupied: number, turnoutPct: number, myFlats: { unitId: string, unit: string, optionId: string | null, votedBy: string | null, votedAt: Date | null, canVote: boolean, why: string | null }[] }`

**community.documents**
- in: `{ before?: Date }`
- out: `{ items: { id: string, title: string, category: "accounts" | "certificates" | "forms" | "minutes" | "other" | "rules", audience: "everyone" | "owners" | "residents" | "staff", fileId: string, fileName: string | null, mime: string | null, size: number | null, by: string, createdAt: Date, to: string }[], more: boolean }`

**community.addDocument** !
- in: `{ title: string, category: "accounts" | "certificates" | "forms" | "minutes" | "other" | "rules", fileId: string, audience?: "everyone" | "owners" | "residents" | "staff" | undefined }`
- out: `{ id: string }`

**community.removeDocument** !
- in: `{ documentId: string }`
- out: `{ ok: boolean }`

**community.pulse**
- in: `void`
- out: `{ quarter: string, due: boolean, asksFrom: string | null, answer: null } | { quarter: string, due: boolean, asksFrom: string | null, answer: { score: number, comment: string, at: Date } }`

**community.answerPulse** !
- in: `{ score: number, comment?: string }`
- out: `{ ok: boolean }`

**community.pulseResults**
- in: `{ quarter?: string }`
- out: `{ quarter: string, quarters: { quarter: string, nps: number | null, answers: number, happy: number, unhappy: number, toCall: number, spread: number[] }[], answers: { id: string, score: number, comment: string, at: Date, calledBy: string | null, calledAt: Date | null, name: string | null, unit: string | null, phone: string | null, callNote: string | null, toCall: boolean }[], more: boolean }`

**community.followUp** !
- in: `{ pulseId: string, note?: string }`
- out: `{ ok: boolean }`

## amenities

**amenities.list**
- in: `void`
- out: `{ id: string, societyId: string, name: string, kind: "badminton" | "basketball" | "bbq" | "clubhouse" | "guest_room" | "gym" | "hall" | "library" | "pool" | "squash" | "table_tennis" | "tennis" | "theatre" | "yoga", place: string, capacity: number, shared: boolean, slotMinutes: number, opensAt: string, closesAt: string, pricePaise: number, weeklyLimit: number, advanceDays: number, needsApproval: boolean, rules: string[], status: "closed" | "open", closedNote: string, sort: number, hours: string, openNow: boolean, freeNow: number, myNext: { id: string, startsAt: Date, endsAt: Date, when: string, status: "cancelled" | "confirmed" | "pending" | "rejected" } | null }[]`

**amenities.slots**
- in: `{ amenityId: string, day: string, unitId?: string }`
- out: `{ amenity: { id: string, name: string, kind: "badminton" | "basketball" | "bbq" | "clubhouse" | "guest_room" | "gym" | "hall" | "library" | "pool" | "squash" | "table_tennis" | "tennis" | "theatre" | "yoga", place: string, hours: string, shared: boolean, capacity: number, pricePaise: number, needsApproval: boolean, rules: string[], status: "closed" | "open", closedNote: string }, day: string, flat: { id: string, label: string } | null, weeklyLimit: number, usedThisWeek: number, lastDay: string, why: string | null, slots: { label: string, left: number, open: boolean, why: string | null, mine: { id: string, status: "cancelled" | "confirmed" | "pending" | "rejected", people: number, by: string } | null, endsAt: Date, startsAt: Date }[] }`

**amenities.book** !
- in: `{ amenityId: string, unitId: string, startsAt: Date, people?: number, note?: string }`
- out: `{ id: string, amenityId: string, amenity: string, kind: "badminton" | "basketball" | "bbq" | "clubhouse" | "guest_room" | "gym" | "hall" | "library" | "pool" | "squash" | "table_tennis" | "tennis" | "theatre" | "yoga", place: string, unitId: string, unit: string, startsAt: Date, endsAt: Date, people: number, amountPaise: number, bookedBy: string, decidedBy: string | null, createdAt: Date, status: "cancelled" | "confirmed" | "pending" | "rejected", note: string, when: string, byOffice: boolean, phone: string | null, canCancel: boolean }`

**amenities.cancel** !
- in: `{ bookingId: string, reason?: string }`
- out: `{ ok: boolean, onBill: string | null }`

**amenities.mine**
- in: `void`
- out: `{ upcoming: { id: string, amenityId: string, amenity: string, kind: "badminton" | "basketball" | "bbq" | "clubhouse" | "guest_room" | "gym" | "hall" | "library" | "pool" | "squash" | "table_tennis" | "tennis" | "theatre" | "yoga", place: string, unitId: string, unit: string, startsAt: Date, endsAt: Date, people: number, amountPaise: number, bookedBy: string, decidedBy: string | null, createdAt: Date, status: "cancelled" | "confirmed" | "pending" | "rejected", note: string, when: string, byOffice: boolean, phone: string | null, canCancel: boolean }[], past: { id: string, amenityId: string, amenity: string, kind: "badminton" | "basketball" | "bbq" | "clubhouse" | "guest_room" | "gym" | "hall" | "library" | "pool" | "squash" | "table_tennis" | "tennis" | "theatre" | "yoga", place: string, unitId: string, unit: string, startsAt: Date, endsAt: Date, people: number, amountPaise: number, bookedBy: string, decidedBy: string | null, createdAt: Date, status: "cancelled" | "confirmed" | "pending" | "rejected", note: string, when: string, byOffice: boolean, phone: string | null, canCancel: boolean }[], more: boolean }`

**amenities.calendar**
- in: `{ from?: string, to?: string, amenityId?: string, cancelled?: boolean }`
- out: `{ from: string, to: string, bookings: { id: string, amenityId: string, amenity: string, kind: "badminton" | "basketball" | "bbq" | "clubhouse" | "guest_room" | "gym" | "hall" | "library" | "pool" | "squash" | "table_tennis" | "tennis" | "theatre" | "yoga", place: string, unitId: string, unit: string, startsAt: Date, endsAt: Date, people: number, amountPaise: number, bookedBy: string, decidedBy: string | null, createdAt: Date, status: "cancelled" | "confirmed" | "pending" | "rejected", note: string, when: string, byOffice: boolean, phone: string | null, canCancel: boolean }[], more: boolean, waiting: { id: string, amenityId: string, amenity: string, kind: "badminton" | "basketball" | "bbq" | "clubhouse" | "guest_room" | "gym" | "hall" | "library" | "pool" | "squash" | "table_tennis" | "tennis" | "theatre" | "yoga", place: string, unitId: string, unit: string, startsAt: Date, endsAt: Date, people: number, amountPaise: number, bookedBy: string, decidedBy: string | null, createdAt: Date, status: "cancelled" | "confirmed" | "pending" | "rejected", note: string, when: string, byOffice: boolean, phone: string | null, canCancel: boolean }[] }`

**amenities.booking**
- in: `{ bookingId: string }`
- out: `{ id: string, amenityId: string, amenity: string, kind: "badminton" | "basketball" | "bbq" | "clubhouse" | "guest_room" | "gym" | "hall" | "library" | "pool" | "squash" | "table_tennis" | "tennis" | "theatre" | "yoga", place: string, unitId: string, unit: string, startsAt: Date, endsAt: Date, people: number, amountPaise: number, bookedBy: string, decidedBy: string | null, createdAt: Date, status: "cancelled" | "confirmed" | "pending" | "rejected", note: string, when: string, byOffice: boolean, phone: string | null, canCancel: boolean }`

**amenities.decide** !
- in: `{ bookingId: string, answer: "confirm" | "reject", reason?: string }`
- out: `{ id: string, amenityId: string, amenity: string, kind: "badminton" | "basketball" | "bbq" | "clubhouse" | "guest_room" | "gym" | "hall" | "library" | "pool" | "squash" | "table_tennis" | "tennis" | "theatre" | "yoga", place: string, unitId: string, unit: string, startsAt: Date, endsAt: Date, people: number, amountPaise: number, bookedBy: string, decidedBy: string | null, createdAt: Date, status: "cancelled" | "confirmed" | "pending" | "rejected", note: string, when: string, byOffice: boolean, phone: string | null, canCancel: boolean }`

**amenities.bookFor** !
- in: `{ amenityId: string, unitId: string, startsAt: Date, people?: number, note?: string }`
- out: `{ id: string, amenityId: string, amenity: string, kind: "badminton" | "basketball" | "bbq" | "clubhouse" | "guest_room" | "gym" | "hall" | "library" | "pool" | "squash" | "table_tennis" | "tennis" | "theatre" | "yoga", place: string, unitId: string, unit: string, startsAt: Date, endsAt: Date, people: number, amountPaise: number, bookedBy: string, decidedBy: string | null, createdAt: Date, status: "cancelled" | "confirmed" | "pending" | "rejected", note: string, when: string, byOffice: boolean, phone: string | null, canCancel: boolean }`

**amenities.save** !
- in: `{ id?: string, name: string, kind: "badminton" | "basketball" | "bbq" | "clubhouse" | "guest_room" | "gym" | "hall" | "library" | "pool" | "squash" | "table_tennis" | "tennis" | "theatre" | "yoga", place?: string, capacity: number, shared: boolean, slotMinutes: number, opensAt: string, closesAt: string, pricePaise: number, weeklyLimit: number, advanceDays: number, needsApproval: boolean, rules?: string[], sort?: number }`
- out: `{ id: string }`

**amenities.setStatus** !
- in: `{ amenityId: string, status: "closed" | "open", note?: string, cancelBookings?: boolean }`
- out: `{ ok: boolean, upcoming: number, cancelled: number, onBills: { unit: string, number: string, amountPaise: number }[] }`

## society

**society.overview**
- in: `void`
- out: `{ now: Date, complaints: { open: number, late: number, dueToday: number, unassigned: number, emergencies: number, lateLastWeek: number, fixed: number, onTimePct: number | null, firstVisitPct: number | null, before: { open: number, late: number, fixed: number, onTimePct: number | null, firstVisitPct: number | null } }, gate: { inside: number, ringing: number, parcelsHeld: number, answeredPct: number | null, overrides: number, before: { answeredPct: number | null, overrides: number } }, staff: { expected: number, present: number, onDuty: number, onLeave: number }, upkeep: { today: number, overdue: number }, licences: { id: string, title: string, expiresOn: string, daysLeft: number }[], requests: number, decide: { spending: { count: number, paise: number }, leave: number, bookings: number }, nps: { score: number | null, answers: number, quarter: string, before: number | null }, money: { month: string, billedPaise: number, billedPaidPaise: number, collectionPct: number | null, collectedPaise: number, overduePaise: number, flatsOverdue: number, toCheck: number, before: { collectionPct: number | null, collectedPaise: number, overduePaise: number } } | null }`

**society.facade**
- in: `{ lens: "complaints" | "dues" | "occupancy" | "visitors" }`
- out: `{ lens: "complaints" | "dues" | "occupancy" | "visitors", lenses: ("complaints" | "dues" | "occupancy" | "visitors")[], legend: { level: number, label: string, flats: number }[], towers: { id: string, name: string, floors: number, perFloor: number, flats: { level: number, reason: string, id: string, towerId: string, floor: number, place: number, number: string, label: string }[] }[], common: Shade | null }`

**society.feed**
- in: `void`
- out: `{ items: FeedItem[], more: boolean }`

**society.settings**
- in: `void`
- out: `{ society: { id: string, name: string, code: string, kind: "family" | "premium" | "senior", tree: string, city: string, state: string, address: string, pincode: string, status: "live" | "onboarding", liveOn: string | null }, settings: SocietySettings, lateInterestCap: number, ratesLocked: boolean }`

**society.saveSettings** !
- in: `{ gate?: { ringSeconds: number, gates: string[], phone: string, overstay: { delivery: number, cab: number, service: number } } | undefined, helpdesk?: { phone: string, hours: string, autoCloseHours: number, reopenDays: number, sla: Record<string, { respond: number, resolve: number }> } | undefined, billing?: { fixedPaisePerSqft: number, servicePct: number, capitalPaisePerSqft: number, commonPowerPaise: number, waterPaise: number, gst: "above_7500" | "always" | "none", issueDay: number, dueDays: number, lateMonthlyPct: number, prefix: string, upiId: string, payee: string, bank?: { account: string, ifsc: string } | null | undefined } | undefined, emergency?: { label: string, phone: string }[] | undefined, site?: { lat: number, lng: number, radiusMetres: number } | undefined, features?: { wellbeing: boolean, childExit: boolean } | undefined, retention?: { visitorPhotoDays: number, visitorLogDays: number } | undefined, holdBookingsAfterDays?: number, consentNote?: string, was?: Partial<SocietySettings> }`
- out: `{ changes: { label: string, from: string, to: string }[], settings: SocietySettings }`

**society.audit**
- in: `{ search?: string, before?: Date }`
- out: `{ items: { id: string, at: Date, action: string, entity: string, entityId: string | null, summary: string, societyId: string | null, society: string | null, who: string, role: string }[], more: boolean }`

## org

**org.portfolio**
- in: `void`
- out: `{ now: Date, month: string, totals: { open: number, late: number, dueToday: number, unassigned: number, emergencies: number, lateEmergencies: number, lateLastWeek: number, fixed: number, onTimePct: number | null, firstVisitPct: number | null, gateRung: number, gateAnsweredPct: number | null, gateOverrides: number, billedPaise: number, billedPaidPaise: number, collectionPct: number | null, collectedPaise: number, overduePaise: number, flatsOverdue: number, nps: number | null, npsAnswers: number, before: { open: number, late: number, fixed: number, onTimePct: number | null, firstVisitPct: number | null, gateAnsweredPct: number | null, gateOverrides: number, collectionPct: number | null, collectedPaise: number, overduePaise: number, nps: number | null }, societies: number, live: number, flats: number, occupied: number, occupiedPct: number | null, licencesDue: number, npsQuarter: string }, societies: { open: number, late: number, dueToday: number, unassigned: number, emergencies: number, lateEmergencies: number, lateLastWeek: number, fixed: number, onTimePct: number | null, firstVisitPct: number | null, gateRung: number, gateAnsweredPct: number | null, gateOverrides: number, billedPaise: number, billedPaidPaise: number, collectionPct: number | null, collectedPaise: number, overduePaise: number, flatsOverdue: number, nps: number | null, npsAnswers: number, npsQuarter: string, before: { open: number, late: number, fixed: number, onTimePct: number | null, firstVisitPct: number | null, gateAnsweredPct: number | null, gateOverrides: number, collectionPct: number | null, collectedPaise: number, overduePaise: number, nps: number | null }, id: string, code: string, name: string, kind: "family" | "premium" | "senior", tree: string, city: string, state: string, status: "live" | "onboarding", liveOn: string | null, towers: Omit<{ id: string, societyId: string, name: string, floors: number, perFloor: number, flats: number, occupied: number }, "societyId">[], flats: number, occupied: number, occupiedPct: number | null, admin: Omit<{ societyId: string | null, name: string, phone: string }, "societyId"> | null, licencesDue: number, licencesExpired: number, nextLicence: { title: string, expiresOn: string, daysLeft: number }, outOfOrder: number, level: "calm" | Level, attentionCount: number }[], attention: { area: Area, link: string, text: string, id: string, level: Level, societyId: string, society: string, tree: string }[], attentionMore: number }`

**org.createSociety** !
- in: `{ name: string, kind: "family" | "premium" | "senior", tree: "amaltas" | "champa" | "gulmohar" | "jacaranda" | "kachnar" | "kadamb" | "neem" | "palash", city: string, state: "Andaman and Nicobar Islands" | "Andhra Pradesh" | "Arunachal Pradesh" | "Assam" | "Bihar" | "Chandigarh" | "Chhattisgarh" | "Dadra and Nagar Haveli and Daman and Diu" | "Delhi" | "Goa" | "Gujarat" | "Haryana" | "Himachal Pradesh" | "Jammu and Kashmir" | "Jharkhand" | "Karnataka" | "Kerala" | "Ladakh" | "Lakshadweep" | "Madhya Pradesh" | "Maharashtra" | "Manipur" | "Meghalaya" | "Mizoram" | "Nagaland" | "Odisha" | "Puducherry" | "Punjab" | "Rajasthan" | "Sikkim" | "Tamil Nadu" | "Telangana" | "Tripura" | "Uttar Pradesh" | "Uttarakhand" | "West Bengal", address?: string, pincode?: string, code: string, towers: { name: string, floors: number, perFloor: number, layout?: string, area: number }[], admin: { name: string, phone: string } }`
- out: `{ societyId: string, code: string, towers: number, flats: number, admin: { userId: string, name: string, phone: string, token: string | null, expiresAt: Date | null } }`

**org.updateSociety** !
- in: `{ name?: string, kind?: "family" | "premium" | "senior" | undefined, tree?: "amaltas" | "champa" | "gulmohar" | "jacaranda" | "kachnar" | "kadamb" | "neem" | "palash" | undefined, city?: string, state?: "Andaman and Nicobar Islands" | "Andhra Pradesh" | "Arunachal Pradesh" | "Assam" | "Bihar" | "Chandigarh" | "Chhattisgarh" | "Dadra and Nagar Haveli and Daman and Diu" | "Delhi" | "Goa" | "Gujarat" | "Haryana" | "Himachal Pradesh" | "Jammu and Kashmir" | "Jharkhand" | "Karnataka" | "Kerala" | "Ladakh" | "Lakshadweep" | "Madhya Pradesh" | "Maharashtra" | "Manipur" | "Meghalaya" | "Mizoram" | "Nagaland" | "Odisha" | "Puducherry" | "Punjab" | "Rajasthan" | "Sikkim" | "Tamil Nadu" | "Telangana" | "Tripura" | "Uttar Pradesh" | "Uttarakhand" | "West Bengal" | undefined, address?: string, pincode?: string, societyId: string }`
- out: `{ ok: boolean }`

**org.goLive** !
- in: `{ societyId: string }`
- out: `{ liveOn: string }`

**org.broadcast** !
- in: `{ everySociety?: boolean, societyIds?: string[], kind: "event" | "general" | "maintenance" | "meeting" | "urgent", title: string, body: string, audience?: "everyone" | "owners" | "residents" | "staff" | "tenants" | undefined, pinned?: boolean, needsAck?: boolean, startsAt?: Date, venue?: string, rsvp?: boolean, fileId?: string, expiresAt?: Date }`
- out: `{ noticeIds: string[], societies: number, reach: number }`

**org.admins**
- in: `void`
- out: `{ societyId: string, society: string, code: string, tree: string, city: string, status: "live" | "onboarding", admins: { membershipId: string, userId: string, name: string, phone: string, title: string, status: "active" | "suspended", since: Date, lastSeenAt: Date, joining: "invited" | "joined" | "link_expired" }[] }[]`

**org.inviteAdmin** !
- in: `{ societyId: string, name: string, phone: string }`
- out: `{ userId: string, name: string, phone: string, token: string | null, expiresAt: Date | null }`

**org.colleagues**
- in: `void`
- out: `{ membershipId: string, userId: string, name: string, phone: string, title: string, status: "active" | "suspended", since: Date, lastSeenAt: Date, joining: "invited" | "joined" | "link_expired", you: boolean }[]`

**org.inviteColleague** !
- in: `{ name: string, phone: string }`
- out: `{ userId: string, name: string, phone: string, token: string | null, expiresAt: Date | null }`

**org.removeColleague** !
- in: `{ membershipId: string }`
- out: `{ ok: boolean }`

**org.audit**
- in: `{ search?: string, before?: Date, societyId?: string }`
- out: `{ items: { id: string, at: Date, action: string, entity: string, entityId: string | null, summary: string, societyId: string | null, society: string | null, who: string, role: string }[], more: boolean }`

**org.handovers**
- in: `{ id?: string, societyId?: string, show?: "all" | "done" | "open" | undefined, search?: string, offset?: number }`
- out: `{ items: { id: string, societyId: string, society: string, tree: string, unitId: string, unit: string, tower: string, floor: number, layout: string, areaSqft: number, ownerName: string, ownerPhone: string, possessionOn: string, note: string, completedOn: string | null, daysLeft: number, stage: "day" | "done" | "prepare" | "ready" | "settle", steps: { id: string, label: string, stage: "day" | "prepare" | "ready" | "settle", doneOn: string, late: boolean }[], done: number, total: number, late: number, next: { id: string, label: string } | null }[], more: boolean, counts: { open: number, soon: number, done: number } }`

**org.saveHandover** !
- in: `{ id?: string, unitId: string, ownerName: string, ownerPhone?: string, possessionOn: string, note?: string }`
- out: `{ id: string, societyId: string, society: string, tree: string, unitId: string, unit: string, tower: string, floor: number, layout: string, areaSqft: number, ownerName: string, ownerPhone: string, possessionOn: string, note: string, completedOn: string | null, daysLeft: number, stage: "day" | "done" | "prepare" | "ready" | "settle", steps: { id: string, label: string, stage: "day" | "prepare" | "ready" | "settle", doneOn: string, late: boolean }[], done: number, total: number, late: number, next: { id: string, label: string } | null }`

**org.tickStep** !
- in: `{ handoverId: string, step: string, done: boolean, on?: string }`
- out: `{ id: string, societyId: string, society: string, tree: string, unitId: string, unit: string, tower: string, floor: number, layout: string, areaSqft: number, ownerName: string, ownerPhone: string, possessionOn: string, note: string, completedOn: string | null, daysLeft: number, stage: "day" | "done" | "prepare" | "ready" | "settle", steps: { id: string, label: string, stage: "day" | "prepare" | "ready" | "settle", doneOn: string, late: boolean }[], done: number, total: number, late: number, next: { id: string, label: string } | null }`

## care

**care.raiseSos** !
- in: `{ kind: "fire" | "lift" | "medical" | "other" | "security", unitId?: string | null | undefined, role?: string, note?: string, drill?: boolean }`
- out: `{ id: string, societyId: string, society: string, kind: "fire" | "lift" | "medical" | "other" | "security", drill: boolean, status: "acknowledged" | "active" | "false_alarm" | "resolved", createdAt: Date, unit: string, unconfirmed: boolean, unitId: string | null, tower: string | null, floor: number | null, name: string, userId: string, raisedBy: string, ackById: string | null, ackBy: string | null, ackAt: Date | null, backBy: string | null, endedBy: string | null, endedAt: Date | null, note: string, phone: string, homePhone: string | null, ackPhone: string | null, mine: boolean, own: boolean, endedByMe: boolean, cancelUntil: Date | null, outcome: string, respondSeconds: number | null, endSeconds: number | null, told: number, onlyFamily: boolean, again: boolean }`

**care.mySos**
- in: `void`
- out: `{ now: Date, open: ({ id: string, societyId: string, society: string, kind: "fire" | "lift" | "medical" | "other" | "security", drill: boolean, status: "acknowledged" | "active" | "false_alarm" | "resolved", createdAt: Date, unit: string, unconfirmed: boolean, unitId: string | null, tower: string | null, floor: number | null, name: string, userId: string, raisedBy: string, ackById: string | null, ackBy: string | null, ackAt: Date | null, backBy: string | null, endedBy: string | null, endedAt: Date | null, note: string, phone: string, homePhone: string | null, ackPhone: string | null, mine: boolean, own: boolean, endedByMe: boolean, cancelUntil: Date | null, outcome: string, respondSeconds: number | null, endSeconds: number | null, told: number, onlyFamily: boolean } | { id: string, societyId: string, society: string, kind: "fire" | "lift" | "medical" | "other" | "security", drill: boolean, status: "acknowledged" | "active" | "false_alarm" | "resolved", createdAt: Date, unit: string, unconfirmed: boolean, unitId: string | null, tower: string | null, floor: number | null, name: string, userId: string, raisedBy: string, ackById: string | null, ackBy: string | null, ackAt: Date | null, backBy: string | null, endedBy: string | null, endedAt: Date | null, note: string, phone: string, homePhone: string | null, ackPhone: string | null, mine: boolean, own: boolean, endedByMe: boolean, cancelUntil: Date | null, outcome: string, respondSeconds: number | null, endSeconds: number | null, told: null, onlyFamily: boolean })[], ended: { id: string, societyId: string, society: string, kind: "fire" | "lift" | "medical" | "other" | "security", drill: boolean, status: "acknowledged" | "active" | "false_alarm" | "resolved", createdAt: Date, unit: string, unconfirmed: boolean, unitId: string | null, tower: string | null, floor: number | null, name: string, userId: string, raisedBy: string, ackById: string | null, ackBy: string | null, ackAt: Date | null, backBy: string | null, endedBy: string | null, endedAt: Date | null, note: string, phone: string, homePhone: string | null, ackPhone: string | null, mine: boolean, own: boolean, endedByMe: boolean, cancelUntil: Date | null, outcome: string, respondSeconds: number | null, endSeconds: number | null } | null, places: { role: string, societyId: string, society: string, unitId: string | null, label: string, lines: HelpLine[], job: string | null }[] }`

**care.alert**
- in: `{ alertId: string }`
- out: `{ id: string, societyId: string, society: string, kind: "fire" | "lift" | "medical" | "other" | "security", drill: boolean, status: "acknowledged" | "active" | "false_alarm" | "resolved", createdAt: Date, unit: string, unconfirmed: boolean, unitId: string | null, tower: string | null, floor: number | null, name: string, userId: string, raisedBy: string, ackById: string | null, ackBy: string | null, ackAt: Date | null, backBy: string | null, endedBy: string | null, endedAt: Date | null, note: string, phone: string, homePhone: string | null, ackPhone: string | null, mine: boolean, own: boolean, endedByMe: boolean, cancelUntil: Date | null, outcome: string, respondSeconds: number | null, endSeconds: number | null }`

**care.cancelSos** !
- in: `{ alertId: string }`
- out: `{ id: string, societyId: string, society: string, kind: "fire" | "lift" | "medical" | "other" | "security", drill: boolean, status: "acknowledged" | "active" | "false_alarm" | "resolved", createdAt: Date, unit: string, unconfirmed: boolean, unitId: string | null, tower: string | null, floor: number | null, name: string, userId: string, raisedBy: string, ackById: string | null, ackBy: string | null, ackAt: Date | null, backBy: string | null, endedBy: string | null, endedAt: Date | null, note: string, phone: string, homePhone: string | null, ackPhone: string | null, mine: boolean, own: boolean, endedByMe: boolean, cancelUntil: Date | null, outcome: string, respondSeconds: number | null, endSeconds: number | null }`

**care.active**
- in: `void`
- out: `{ now: Date, alerts: { id: string, societyId: string, society: string, kind: "fire" | "lift" | "medical" | "other" | "security", drill: boolean, status: "acknowledged" | "active" | "false_alarm" | "resolved", createdAt: Date, unit: string, unconfirmed: boolean, unitId: string | null, tower: string | null, floor: number | null, name: string, userId: string, raisedBy: string, ackById: string | null, ackBy: string | null, ackAt: Date | null, backBy: string | null, endedBy: string | null, endedAt: Date | null, note: string, phone: string, homePhone: string | null, ackPhone: string | null, mine: boolean, own: boolean, endedByMe: boolean, cancelUntil: Date | null, outcome: string, respondSeconds: number | null, endSeconds: number | null, people: { name: string, relation: "family" | "owner" | "tenant", senior: boolean, child: boolean, phone: string | null }[] }[] }`

**care.ackSos** !
- in: `{ alertId: string }`
- out: `{ id: string, societyId: string, society: string, kind: "fire" | "lift" | "medical" | "other" | "security", drill: boolean, status: "acknowledged" | "active" | "false_alarm" | "resolved", createdAt: Date, unit: string, unconfirmed: boolean, unitId: string | null, tower: string | null, floor: number | null, name: string, userId: string, raisedBy: string, ackById: string | null, ackBy: string | null, ackAt: Date | null, backBy: string | null, endedBy: string | null, endedAt: Date | null, note: string, phone: string, homePhone: string | null, ackPhone: string | null, mine: boolean, own: boolean, endedByMe: boolean, cancelUntil: Date | null, outcome: string, respondSeconds: number | null, endSeconds: number | null }`

**care.handBackSos** !
- in: `{ alertId: string }`
- out: `{ id: string, societyId: string, society: string, kind: "fire" | "lift" | "medical" | "other" | "security", drill: boolean, status: "acknowledged" | "active" | "false_alarm" | "resolved", createdAt: Date, unit: string, unconfirmed: boolean, unitId: string | null, tower: string | null, floor: number | null, name: string, userId: string, raisedBy: string, ackById: string | null, ackBy: string | null, ackAt: Date | null, backBy: string | null, endedBy: string | null, endedAt: Date | null, note: string, phone: string, homePhone: string | null, ackPhone: string | null, mine: boolean, own: boolean, endedByMe: boolean, cancelUntil: Date | null, outcome: string, respondSeconds: number | null, endSeconds: number | null }`

**care.resolveSos** !
- in: `{ alertId: string, outcome: string, falseAlarm?: boolean }`
- out: `{ id: string, societyId: string, society: string, kind: "fire" | "lift" | "medical" | "other" | "security", drill: boolean, status: "acknowledged" | "active" | "false_alarm" | "resolved", createdAt: Date, unit: string, unconfirmed: boolean, unitId: string | null, tower: string | null, floor: number | null, name: string, userId: string, raisedBy: string, ackById: string | null, ackBy: string | null, ackAt: Date | null, backBy: string | null, endedBy: string | null, endedAt: Date | null, note: string, phone: string, homePhone: string | null, ackPhone: string | null, mine: boolean, own: boolean, endedByMe: boolean, cancelUntil: Date | null, outcome: string, respondSeconds: number | null, endSeconds: number | null }`

**care.sosHistory**
- in: `{ from?: string, to?: string, only?: "all" | "drills" | "real" | undefined, before?: Date }`
- out: `{ items: { id: string, societyId: string, society: string, kind: "fire" | "lift" | "medical" | "other" | "security", drill: boolean, status: "acknowledged" | "active" | "false_alarm" | "resolved", createdAt: Date, unit: string, unconfirmed: boolean, unitId: string | null, tower: string | null, floor: number | null, name: string, userId: string, raisedBy: string, ackById: string | null, ackBy: string | null, ackAt: Date | null, backBy: string | null, endedBy: string | null, endedAt: Date | null, note: string, phone: string, homePhone: string | null, ackPhone: string | null, mine: boolean, own: boolean, endedByMe: boolean, cancelUntil: Date | null, outcome: string, respondSeconds: number | null, endSeconds: number | null }[], more: boolean, real: { drill: boolean, total: number, falseAlarms: number, neverAnswered: number, medianSeconds: number | null, slowestSeconds: number | null }, drills: { drill: boolean, total: number, falseAlarms: number, neverAnswered: number, medianSeconds: number | null, slowestSeconds: number | null } }`

**care.myCheckIn**
- in: `void`
- out: `{ on: boolean, day: string, dueBy: Date, done: { at: Date, via: "app" | "call" | "visit", by: string | null } | null, week: { day: string, done: boolean }[] }`

**care.checkIn** !
- in: `void`
- out: `{ on: boolean, day: string, dueBy: Date, done: { at: Date, via: "app" | "call" | "visit", by: string | null } | null, week: { day: string, done: boolean }[] }`

**care.board**
- in: `void`
- out: `{ on: boolean, now: Date, day: string, dueBy: Date, counts: { total: number, waiting: number, done: number }, waiting: { residentId: string, name: string, phone: string | null, unitId: string, unit: string, homePhone: string, lastDay: string | null }[], done: { residentId: string, name: string, phone: string | null, unitId: string, unit: string, homePhone: string, at: Date, via: "app" | "call" | "visit", by: string | null, note: string }[], more: boolean }`

**care.markOk** !
- in: `{ residentId: string, via: "call" | "visit", note?: string }`
- out: `{ ok: boolean, already: boolean }`

## reports

**reports.desk**
- in: `{ from: string, to: string }`
- out: `{ from: string, to: string, fixed: number, onTimePct: number | null, firstVisitPct: number | null, medianMs: number | null, ratings: number, rating: number | null, raised: number, stillOpen: number, closed: number, late: number, reopened: number, starsGiven: number[], byCategory: { fixed: number, onTimePct: number | null, firstVisitPct: number | null, medianMs: number | null, ratings: number, rating: number | null, raised: number, stillOpen: number, closed: number, late: number, category: string, label: string, reopened: number }[], byCrew: { fixed: number, onTimePct: number | null, firstVisitPct: number | null, medianMs: number | null, ratings: number, rating: number | null, userId: string, name: string, title: string, reopened: number }[], byDay: { day: string, raised: number, fixed: number }[] }`

**reports.gate**
- in: `{ from: string, to: string }`
- out: `{ from: string, to: string, entries: number, childrenOut: number, childrenUnasked: number, childrenKept: number, byKind: { kind: "cab" | "delivery" | "guest" | "helper" | "service", label: string, n: number }[], byHour: { hour: number, total: number, cab: number, delivery: number, guest: number, helper: number, service: number }[], busiestHour: number | null, byDay: { day: string, n: number }[], byGate: { gate: string, n: number }[], answers: { asked: number, answered: number, inApp: number, byPhone: number, overrides: number, noReply: number, turnedAway: number, onPass: number, flagged: number, answeredPct: number | null, medianMs: number | null } }`

**reports.csv** !
- in: `{ from: string, to: string, report: "expenses" | "invoices" | "payments" | "tickets" | "visits" }`
- out: `{ filename: string, text: string, rows: number, more: boolean }`
