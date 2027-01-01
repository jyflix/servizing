# Product spec

A society app for a builder that runs many housing societies. Residents, guards, maintenance crew, supervisors,
helpdesk, accounts, society admins and head office all work on one live system.

The product name lives in `shared/brand.ts`. "Servizing" is an existing product of another company, so this app has its own name.

## Who uses it

| Role id | Who | Device | Home |
|---|---|---|---|
| `resident` | Owner, tenant or family. `committee: true` adds oversight of money, complaints and spending | Phone | `/resident` |
| `guard` | Gate, lobby and patrol guards | Shared phone or tablet, Hindi first | `/guard` |
| `technician` | Plumber, electrician, lift, housekeeping, garden, plant | Own low-cost phone, Hindi first | `/crew` |
| `supervisor` | Runs the shift | Phone or tablet | `/supervisor` |
| `helpdesk` | Front office: calls, walk-ins, bookings, new families | Desktop | `/desk` |
| `accountant` | Bills, payments, dues, spending | Desktop | `/accounts` |
| `admin` | Society admin (facility manager). Everything in one society | Desktop and phone | `/admin` |
| `hq` | Builder's head office. Every society, and may enter any one of them (`x-society` header) | Desktop | `/hq` |

Permissions are in `shared/roles.ts`. The server enforces them on every call through `allow(...)`.

## Rules that must always hold

These come from the research in `docs/RESEARCH.md`: they are what existing apps get wrong.

1. **Nobody closes their own work.** Crew can only mark a job `resolved`, with an "after" photo. The resident confirms (a tap, or the 4-digit code read out to the crew), or the helpdesk does it for common areas. Silence closes it after `autoCloseHours`. Reopening is one tap for `reopenDays`, on the same complaint.
2. **One named owner.** Every open complaint shows who has it, their number to call, and the promised time.
3. **Gate answers are one truth.** The first answer wins, every phone in the flat and the guard see the same thing at once, and it says who answered and how. One thing may still change: until the visitor is through the gate, anybody in the flat can turn a yes into a no. It fills the guard's screen like the first, however late it comes, and whoever had said yes is told. Ringing again takes no answer back: where one came in the meantime, it stays. Letting someone through without an answer needs a reason and is one single step, so that no answer that comes later changes on paper what has happened at the gate. The flat is told at once, and the supervisor reviews it.
4. **Money is explained.** Every bill line says how it was worked out. Residents can see where the society's money goes. A rise above 8% a year needs the committee's recorded consent.
5. **Nothing essential is ever withheld.** Unpaid dues can pause optional bookings only. The app has no way to stop gate approvals, SOS, water, power or lifts for anyone.
6. **Staff are treated fairly.** They see their own ratings and thank-you cards. No average is shown below five ratings.
7. **Only what is needed.** Guards see no finances and no full phone numbers. Visitor photos and logs are deleted on schedule. Residents see their own flat.
8. **No dead ends.** Every screen has content, an empty state that says what to do next, or an error with a retry.
9. **A flat has to be confirmed.** Anyone can say which flat is theirs. Until the office agrees they can use SOS and their own account, and see nothing else.
10. **The gate follows who lives there.** An owner who has let the flat keeps its bills and loses its gate, visitors and house help. A new family never sees what the last one did: what a household may see starts when the one before it left, whatever date the office writes down. Who is added before the day on which they move in answers for the flat from that moment, and what they do until then stays theirs. A child with an account sees the flat and does not act for it: no yes at the gate, no booking, no payment, no say in whether a repair is done, except for what it has reported itself. The bell rings for the person and not for a role of theirs: whoever lives in two societies, or works in the office of the one they live in, is rung for every flat they live in and can answer, whatever page the app is on.
11. **A joining link is not a key to everything.** Where codes can be texted, opening a link also needs a code from that person's own phone. Without a text service the session it gives stays in the one role it was made for. A second link, or a new number for a staff member, shuts out whoever came in before: their session, their PIN and their phone alerts.
12. **A bill keeps its word.** The interest that applied when a bill went out is the most it can ever charge. A later cut helps, a later rise does not reach back. Open bills keep a lower rate for good once it has stood a night, or as soon as the flat says it has paid.

## Architecture

- `shared/` is pure TypeScript used by both sides: roles, state machines, SLA clock, billing arithmetic, catalogue, messages in English and Hindi.
- `server/` is a web-standard Hono app with tRPC. `server/app.ts` is the whole API as one `fetch` handler. Node hosts it (`server/node.ts`); the demo runs the same code inside the browser.
- `server/db` is Drizzle on Postgres. With no `DATABASE_URL` it uses PGlite (real Postgres compiled to WebAssembly) in a local folder.
- `web/` is React with one shell and one lazily loaded bundle per role.
- Live updates are server-sent events. An event names the API areas that changed (`shared/live.ts`); the client refetches those. All tabs of one person share one line, because a browser opens only six to an address over HTTP/1.1.
- One tap, one change. A phone whose answer got lost cannot know whether the server did what it was asked, so people tap again. Every change carries a number (`web/lib/tap.ts`), and the same tap gets the first answer again instead of a second payment, ring or notice (`server/core/once.ts`). What waits on a phone for a signal keeps its number until it is sent. Answers are kept for three days, locked with the number, which the server does not keep.
- Work that runs by itself (`server/core/jobs.ts`) is claimed in the database first, so several copies of the server never do it twice. A day's work counts as done only once it has finished: if it failed, or its server was stopped halfway, it is tried again after 15 minutes.

### Conventions for server modules

- One file per area in `server/modules/`, exporting `<area>Router`. Keys match `AREAS`.
- Every procedure has a line in `server/test/access.ts` that says who may call it. A new one fails the type check and the tests until it has.
- Start every procedure with `allow('permission')`, `member`, `signedIn` or `allowOrg('permission')` from `server/core/trpc.ts`.
- **Every query filters by `ctx.society.id`.** Look a record up by id *and* society, and throw `notFound('thing')` when it is not there. Residents are further limited to `ctx.me.unitIds`.
- Time comes from `ctx.platform.now()`, never `new Date()`. IST days are `YYYY-MM-DD` strings from `istDay()`.
- Money is integer paise.
- State changes go through the tables in `shared/tickets.ts` and `shared/visits.ts`, with a conditional `UPDATE … WHERE status IN (…) RETURNING` so races are decided by the database.
- After a change call `touch(ctx, orgId, societyId, [areas], to?)`. Tell people with `notify(ctx, {...})`, using a message from `shared/messages.ts` (add one in both languages if needed). Write its link without a role (`/licences?id=...`): `notify` leads head office to the same page inside the society, and for somebody with more than one role it adds which of them the message is for (`?hat=`, `shared/links.ts`). It knows that from how they were found: by `roles`, by `unitIds`, or by name. Use `staffIds` instead of `userIds` for somebody who is told because of their work, so that a technician who also lives there does not land on the pages of their flat.
- Record anything a manager would ask about later with `audit(...)`, as a full sentence.
- Errors are sentences a guard or a grandparent can act on, in both languages side by side: `throw refuse('Enter who is coming.', 'लिखें कि कौन आ रहा है।')`. The page says which one it speaks in the header `x-lang`, and the formatter in `server/core/trpc.ts` picks it. The rule for a field can carry only one text, so its message goes through `say(en, hi)` from `shared/say.ts`. Anything else that is worded on the server and goes back to whoever asks uses `ctx.t(en, hi)`. What the app writes into the records by itself stays English there and takes its Hindi along: `say`, or `hi` in the data of an event. `server/test/hindi.test.ts` fails when a Hindi is missing or has English in it.
- Inputs use the shared rules in `shared/forms.ts`.
- Tests sit beside the module and use `World` from `server/test/harness.ts`. Cover the happy path, the rules above, a wrong role, another flat and another society.

## API by area

`gate.ts` and `auth.ts` are the reference implementations. Every call with its types is in [API.md](API.md).

### auth and me (signing in, one's own account)
- `requestCode`, `verifyCode`: a six-digit code by SMS, good for 10 minutes and 5 tries, at most 6 an hour for one number. `pinLogin`: 6 tries in 15 minutes and 25 wrong ones a day. `setPin` refuses years, pairs and digits in a row. A session lasts 90 days from its last use.
- `invite`, `acceptInvite`: a joining link, good for 7 days and used once (rule 11). `setup`: the first head office account of an empty installation, with the key from the server's log.
- `findSociety`, `societyTowers`, `joinFlat`: somebody new names their flat and waits for the office (rule 9).
- `me.get`: the person, every role they hold and the one they are in. When that one ends, the next one they have takes its place (not in a session from a joining link). `switchTo` changes it. `update`: name, language, large text, picture, and the topics they do not want alerts for. The gate, SOS and joining cannot be silenced.
- `notifications`, `markRead`, `subscribePush`, `unsubscribePush`, `testAlert`. `otherDevices` lists where else somebody is signed in, `signOutOthers` ends all of those and their alerts.

### gate
- `board` (gate.operate): who is waiting, who is inside and for how long, passes for today. On a busy evening those who are still to be let in come before those who were sent away. A visit that was refused also names the other flats of the same round that have not said no (`stillFor`). `flats`: every flat with first names and whether its phones can be reached at all.
- `askFlat` {unitIds, kind, name or company, photo, vehicle}: rings each flat for `ringSeconds`, or follows the flat's own rule for deliveries and cabs. `ringAgain` {rings: how often it had rung on the card that was tapped}, five times at most and only when nobody has answered. `recordCall`: the guard phoned and was told, by nobody in particular. `override` {reason}: let through without an answer, on record and in the figures. `letIn`, `checkOut`. `cancel`: they went away, also with a parcel that was to be kept here, as long as it has not been written down.
- `ringing`, `seen`, `decide` {approve | deny | leave_at_gate}: the flat's side, for every flat this person lives in, in every society, whatever role is on. Each ring comes with the society and the number of its gate. The first answer wins; the guard sees when the ring has reached a phone. `history`, `flag` ("this was not ours"). The alert on a locked phone has the same buttons. Their words, and what it says after the tap, come with it from `shared/messages.ts`, in the language of the reader and for that kind of visit. An answer given there is tried three times, and the phone says so when it did not get through.
- The bell stands around the pages of every role (`web/features/gate/Bell.tsx`). Whose question has the screen is plain code in `turn.ts`: who rings now comes before one whose ring has stopped, a put-away one comes back when the guard rings again, and the sound goes for everybody who rings, also behind the question that is being read. Somebody this phone has answered for is quiet from the tap on, before the server has said anything. On a slow line the question keeps the screen for six seconds; then the answer goes on trying behind it, the screen is free for the next one, and what became of it is said by name. Whatever comes first ends the wait, the answer to the tap or the news of it. A link for another role of the same person (`web/app/leads.ts`, `web/app/OtherRole.tsx`), from a message or from the alert on a phone, opens the question right there while somebody waits at the gate. Otherwise it leaves them where they are and says whose it is, with the switch beside it. Two homes in two societies are two roles.
- The answer fills the guard's screen until it is acknowledged (`web/roles/guard/Verdicts.tsx`): on the page of the gate for everybody, on any other page for the one who rang. It also comes up when a slow line brings the answer before the question, and when the server refuses what the guard has just tapped. A courier for several flats is not sent away by one of them: the screen says "Not to A-302", and for which flats nothing changes. What another flat says meanwhile is heard at once and counted on the screen. What is news at this phone, also after its page was loaded again, is plain code in `web/roles/guard/news.ts`.
- `checkCode`: six digits that open a pass, a helper's card or a permit, with the reason when they do not. Once a pass or a permit is over its digits are given out again, so what is good today is looked for first. `admitPass` counts a use under a condition, so a pass for one is never used twice. A party uses up its heads and not its cars: the last car comes in even when it brings one too many, and then the code says that all have come. What is over says why: cancelled, called off, finished, never approved. A delivery that is to be kept at the gate lets nobody in: it is a parcel to write down. `createPass` (three months at most), `cancelPass`, `passes`, `rules`, `setRules`.
- `keepParcel` (with `visitId` for a delivery the flat wants kept, so that phones at two gates write it down once), `handOver` {code}, `parcels`: the four digits are only in the flat's app; after five wrong ones it goes without a code and with a name. Whoever has a parcel waiting is reminded for three days, then once a week.
- `log`, `visit` (gate.log), `findVehicle`. Apart from everything else the log shows what somebody should look at (`unclear`): who was let through without an answer, which is the guard's doing, and which visits a flat says were not theirs, which may be one it had refused itself. The two are counted and named apart.
- Jobs: every 10 seconds, write down rings that gave up; at 3 am, check out deliveries and cabs nobody did, and close what was allowed and never came through. Of whatever the night has closed, every screen and list says only what nobody saw: "Not seen coming back", and never that a child is home.
- What is kept: photos of visitors for `visitorPhotoDays`, names, numbers and vehicles for `visitorLogDays`, both set by the society. After that the entry stays for the count, without the person: in the log, on passes, in alerts and in the history of who did what.

### tickets (complaints and jobs)
List items carry: id, number, title, category, sub, place, unit label, priority, status, assignee {id, name, phone}, createdAt, resolveBy, respondBy, heldAt, heldMs, resolvedAt, holdReason, rating, reopens, escalation, followers count, photo id of the first issue photo.
- `mine` (member): a resident's complaints for their flats, open first. `common` (member): open common-area complaints with a followers count and whether I follow.
- `get` (member): full detail with events, photos, parts and charges. Residents see it only for their flat, their own, or common areas, and never see `internal` events. The resident of the flat sees `closeCode`; nobody else does. Includes `can`: the actions this caller may take now (from `ticketActions`), and first-name owner with phone.
- `raise` (ticket.raise): category, sub, title (defaults to the sub's label), detail, unitId or place, photoIds, slot, contact. Priority comes from the sub-category; the caller may only raise it. `ticket.raiseForOthers` may set unitId for any flat and source phone/walkin. Residents only their own flat or a common area. A flat written as the place ("B904", "B-904 bathroom", "Flat 904") is sent back with what this person can do instead, because what is raised for a place can be read by every resident. An emergency never is: where the words name one flat it becomes that flat's, and a neighbour's stays a place and tells the people who live there. Computes deadlines with `deadlines()`. Notifies supervisors and helpdesk; emergencies also notify admin and everyone on duty with the matching skill. Auto-assigns emergencies and high priority to the best candidate.
- `candidates` (ticket.triage): crew ranked for a ticket: right skill, present today, fewest open jobs, with a plain reason for the rank.
- `assign`, `setPriority`, `setDefect` (ticket.triage).
- `act` (member): `{ticketId, action, note?, holdReason?, until?, code?, photoIds?}` for accept, decline, travel, start, hold, resume, resolve, close, reopen, cancel. The server works out whether the caller is `worker` (assignee), `desk` (ticket.triage) or `owner` (resident of the flat, or whoever raised it). Rules: emergencies cannot be held; hold needs a reason; resolve needs at least one "after" photo and a fix note; a worker may pass `code` to close on the spot, with the resident's code; reopen only within `reopenDays`, clears the assignee's resolved state, keeps the assignee informed, and bumps `reopens`. Hold time is added to `heldMs`. `start` bumps `visits`.
- `comment` (with `internal` for staff), `addPhoto`, `addPart` {itemId, qty} (ticket.work: reduces stock; in a flat it also creates a `charges` row for the next bill), `addLabour` (from the catalogue's labour price, flats only), `remind` (owner, at most once in 4 hours), `rate` {stars, note, thanks?: kudos kind} (owner, after resolved), `follow`/`unfollow`.
- `board` (ticket.viewAll): everything open plus closed today, for boards. `list` (ticket.viewAll): filters (status, category, assignee, unit, search, late only, from, to), paged.
- `jobs` (ticket.work): my jobs today: open ones ordered by urgency, plus finished today. `myStats`: jobs done this month, on-time share, first-visit share, average rating (null below 5 ratings), kudos.
- Whoever does a job, or ever did, can never close it, whatever else they are. An owner who has let the flat can look on and comment. Reopening makes a fresh promise with a new code. Marking a builder's defect takes its charges off the next bill.
- Jobs: every minute escalate by `ESCALATION` (respond missed or 75% of the time used tells the supervisor; deadline missed tells admin; one and a half times the time allowed tells hq), once per level, as an `escalated` event. For normal and low priority all of this is counted in working hours, 8 am to 8 pm. Hourly auto-close with a system event.

### stock
`items`, `save`, `move` (bought, returned, given, corrected), `history`, `low` (at or under the reorder level), `archive` (an empty shelf only; its history stays). What is given out is a number taken off the count at that very moment, never a new total, and more than there is gets refused with what is left.

### assets (equipment, upkeep, vendors, licences, log book)
- `list`, `get` (with history: work orders with the numbers that were read, tickets, next service), `byCode` (QR), `save`, `setStatus`.
- `plans`, `savePlan`, `work` (work orders by day range), `myWork` (due today or overdue: assigned to me, or matching my skills and nobody's by name, or begun by a colleague, or with somebody who is away on its day or no longer on the crew), `startWork` (with `after` for one that was handed back, once the reason has been read), `finishWork` {results, note, photoId}: every item must be answered; a number outside min and max, or a tick answered not ok, sets the asset to `attention` and raises a ticket linked to it; schedules the next due date. An answer that is not right may carry its own `photoId`, and the ticket gets a copy of every picture.
- `skipWork` {reason} for a check that is left out this time, `workOrder` for one in full, with the ticket it raised.
- `handBack` {reason} is for whoever stands before a locked door: the check stays open, marked with who, when and why, and the supervisor and the society admin get one message. They leave it out, or use `putBack` {assigneeId?} to give it to somebody for this once or back to whoever the plan names. With `from`, who has it now, one that nobody has handed back is given on the same way. Starting it clears the mark.
- `vendors`, `saveVendor`, `licences`, `saveLicence` (with days left), `readings` (last 30 days by kind), `logReading`. What is normal is worked out from those days; for the water in the tanks and its chlorine it is fixed in `READING_KINDS`.
- `archive` takes a machine, vendor or licence off the lists and stops its checks and warnings. Its history stays, and it can come back.
- Jobs: daily, create the work orders due in the next 7 days; daily, warn at 60, 30, 7 and 0 days before a licence or vendor contract ends.

### team (staff, attendance, roster, leave)
- `staff` (staff.view): people with role, title, skills, shift, today's state, open jobs, average rating. `person`: one staff member in detail. `invite` (staff.manage): creates the user and membership (or reuses the person by phone) and returns a one-time joining link token. `reinvite`, `update`, `suspend`, `restore`.
- `myDay` (attendance.mark): today's attendance, shift and post, this week's roster, leave. `punchIn` {lat, lng}: metres from the site when both are known, late after 15 minutes past shift start. `punchOut`.
- `attendance` (attendance.manage): a day or a month grid; `markFor`. `roster`, `setRoster` (a week, many cells at once), `copyWeek`.
- `askLeave`, `cancelLeave`, `leaves`, `decideLeave` (a no needs a reason; a yes marks attendance, and hands the person's open jobs back when leave covers today).
- Nobody decides their own leave or marks their own attendance. A supervisor decides for the crew and the guards, the admin for everybody else, and for an admin a second one or head office. Whoever leaves the crew or is suspended also leaves the upkeep plans. Leave, absence and suspension hand the person's open jobs back to be given out again, and a job at 6:30 am does the same for leave that starts that day.
- `kudos` (mine). Shifts: A 6 am to 2 pm, B 2 pm to 10 pm, C 10 pm to 6 am, G 9 am to 6 pm.

### people (flats, residents, vehicles)
- `flats` (people.view): every flat with tower, floor, place, occupancy, primary resident, people count. `flat`: one flat in full (people, vehicles, helpers, open tickets, dues only with bill.view, live passes). Phone numbers are masked for guards.
- `search` (people.view): by flat, name, phone or vehicle.
- `requests` (people.manage): pending residents with waiting time. `decideRequest` {approve | reject, reason}: approving sets occupancy and notifies.
- `addResident`, `updateResident`, `moveOut` (ends membership when it was their last flat), `saveVehicle`, `removeVehicle`. Residents may manage their own flat's family and vehicles (`myHome`, `addFamily`, `removeFamily`, `saveMyVehicle`, `removeMyVehicle`).
- `inviteResident`: joining link. `importResidents`: rows of flat, name, phone, relation; returns what was added and a reason for each row it could not use, and never half-applies a row.
- `directory` (member): neighbours who chose to be listed (`setListed`): name and flat only. Nobody is listed until they say so.
- `setCommittee`, `saveFlat` (home phone, area). When a household leaves, its vehicles, gate rules, helpers, passes and future bookings go with it.

### helpers (house help, cooks, drivers)
- `list` (helper.manage), `save`, `block` {reason}, `unblock`, `checkIn` {code or id}, `checkOut`, `today`.
- `mine` (member): helpers linked to my flats with today's state, a month's attendance and rating (`attendance` for other months). `link` {code}, `unlink`, `rate`. A helper with no police verification shows as such.

### security (patrol, log book, incidents, permits)
- `checkpoints`, `saveCheckpoint`, `startPatrol`, `scan` {code} (in any order, once each), `endPatrol` {reason} (incomplete when points were missed; both are kept with the round), `myPatrol` (picks a round up again after a reload), `patrols` (review).
- `log` and `addLog` (kinds in the schema), `ackHandover`. `incidents`, `report`, `closeIncident`.
- `permits` (mine, or all for staff), `askPermit`, `cancelPermit`, `decidePermit`, `todayPermits` (guard), `finishPermit`. Only the household that asked, or the office, can cancel one. Unpaid bills are shown to whoever decides and never block anything.

### billing
- `myBills` (bill.own): outstanding (with interest up to today), advance, bills, payments, pending claims, and the UPI details. `invoice` (own or bill.view): lines, payments applied.
- `claim` (bill.own) {amountPaise, method, reference, paidOn}: a resident says they paid. UPI references are 12 digits. A reference already used in the society is refused. A picture of the payment may be added. Status `submitted` until checked. `myBills` says how to pay: the UPI link, and the bank account when the society has entered one.
- `overview` (bill.view): billed, collected, outstanding, ageing buckets, twelve-month trend, to-check count. `invoices`, `payments`, `dues` (by flat, oldest first).
- `preview` {month} (bill.manage): every flat's bill for a month before anything is issued, with totals and what is new. `issue` {month}: creates them all once (a second run adds only missing flats), numbers them `GUL/26-27/00042`, folds in waiting `charges`, applies advance money, notifies. `voidInvoice` {reason}.
- `record` (payment.record): cash, cheque, transfer at the desk, confirmed at once. `decide` {confirm | reject, reason}. Confirming allocates oldest first with `allocate()`, issues a receipt number, notifies. `bounce`: a cheque came back.
- `receipt` (own, bill.view or payment.record), `account` (one flat's money), `remind` {unitIds or all overdue}, `charges`, `addCharge`, `waiveCharge`, `cancelPayment` (an entry made by mistake).
- `rates`, `changeRates` {perSqft, effectiveOn, reason, consentNote}: above `YEARLY_RISE_CAP_PCT` in a year needs the consent note.
- Jobs: daily, refresh `latePaise` on overdue bills.

### expenses
`list`, `add` (pending; the admin and the committee are told), `decide` (expense.approve; whoever approves what they added themselves is named for it in the history and on the bill), `markPaid`, `summary` (by category and month). `whereItGoes` (member): spend by category per square foot this quarter against last, collected against spent. No vendor names or bills for residents who are not on the committee.

### community (notices, polls, documents, pulse)
- `notices` (member): for me, by audience and tower, pinned first, with read, ack and RSVP state. `readNotice`, `ackNotice`, `rsvp`. `publish` (notice.publish), `noticeStats` (who has read, acknowledged, is coming), `removeNotice`.
- `polls` (member) with my flat's vote, and results when allowed; `vote` (one per flat, can be changed until it closes, owners only when set), `createPoll`, `closePoll`.
- `documents`, `addDocument`, `removeDocument`.
- `pulse` (member): whether this quarter's question is due. Somebody new is asked once they have lived there for 30 days. `answerPulse` {score, comment}: 6 or less notifies admin. `pulseResults` (society.dashboard): NPS by quarter, comments, follow-ups. `followUp`.

### amenities
`list` (member), `slots` {amenityId, day}: each slot with places left, mine, and why it is closed. `book`: checks opening hours, past times, advance days, weekly limit per flat, capacity (under a lock), and the bookings hold for long-overdue dues. Paid bookings create a `charges` row when confirmed. `cancel` (own, up to the start; removes the unbilled charge). `mine`. Staff: `calendar`, `decide`, `bookFor`, `save`, `setStatus`.

### society (dashboard and settings)
- `overview` (society.dashboard): open, late and due-today complaints, on-time and first-visit shares, collections this month, visitors inside, staff present of expected, upkeep due, licences ending, requests waiting, NPS. Money only with bill.view.
- `facade` (society.dashboard) {lens: complaints | dues | occupancy | visitors}: every tower and flat with a level from 0 to 4 and a short reason, for the building picture. `dues` needs bill.view.
- `feed` (society.dashboard): what just happened, newest first, in sentences. `settings`, `saveSettings` (society.settings), `audit` (audit.view).

### org (head office)
- `portfolio` (org.view): every society with towers (name, floors, perFloor), flats, occupied, open and late complaints, on-time %, first-visit %, collection %, overdue, NPS, licences due, gate answers by residents %, plus last month for comparison, and a list of what needs attention in words.
- `createSociety` (org.manage): name, code, kind, tree, city, address, towers [{name, floors, perFloor, layout, area}], admin {name, phone}. Generates every flat, default amenities for the kind, and an invite for the admin. `goLive`.
- `broadcast` (org.manage): a notice to every or chosen societies. `admins`, `inviteAdmin`, `audit`.
- `handovers` (org.view or people.manage), `saveHandover`, `tickStep`, across or within societies.

### care (SOS and wellbeing)
- An SOS follows the person, not the role the app is on. Everything here goes by who somebody is: a supervisor of two societies hears the alerts of both, a guard at home with the app on his own flat still hears those of his gate, and whoever presses is heard from the place they choose. So these procedures ask only for a sign-in, and find out themselves what somebody may do where. A joining link is good for its one role here as well, with one exception: an emergency in somebody's own home reaches them on every phone they are signed in on, however they came in.
- `raiseSos` {kind, unitId?, role?, note?, drill?}: alerts guards, supervisors, helpdesk, admin and the caller's own family at once, urgently, and returns how many people were told. An owner who has let the flat is not woken by the tenant's alert. Somebody the office has not approved yet is heard too. Pressed again while nobody has answered, it is the same alert and rings everybody once more, for ten minutes at the most. After that, or a minute after somebody has answered, a new press is a new emergency: the old alert is closed with a note and everybody is told from the start. An alert that somebody has answered wakes nobody any more, so whatever is new in it (by now it is a fire) is a new alert as well. So is another place, answered or not: everybody is rung for it, and those who were on their way to the first one, or whose flat it is, are told that it is over there. Where help is to go is kept in words as it was at the press, whatever the office writes down meanwhile. Somebody the office has not confirmed can ring every phone three times in an hour, in all societies together; after that their alert is seen on every screen at once, and the phones join in with the next minute. No drill can begin while a real alert is open, and a real one ends every drill in the society.
- `mySos`: `open` (my own and my household's, with who is coming), `ended` (the last one, for a quarter of an hour: who closed it, and what they wrote), `places` (where help would come to, in every role and society, the likeliest first, each with its phone numbers). `alert`: one of them, for everybody who was told. `cancelSos` (false alarm, within a minute). `active`, `ackSos`, `resolveSos` {outcome}: for whoever answers alerts in that society. `handBackSos`: "I cannot go after all", from the one who had said that they go, and nobody else. The alert stands again as if nobody had answered, its time runs on from the press, everybody else is rung once more, and the one in trouble is told who cannot come. `sosHistory` (sos.respond) with response times.
- The page with the button says where help will come before anybody presses. With more than one place, the likeliest is chosen and the others are a tap away, also during the five seconds in which the call can still be taken back, and for a minute afterwards. Then it says how it stands: calling, called and how many people were told, no answer yet, nobody there to answer, nobody but the family, who is coming, who cannot come after all, and at the end who closed it. An alert stands large in front of the person who raised it for half an hour; after that it is a line at the top, and the button is there again.
- On the phone one press is one call (`web/features/care/calling.ts`). It is kept from the first second, goes on trying whatever page is open, until it is known to have got through or the person says that they are safe. Every try carries the same number, so however many arrive they are one alert, and one that is over is never raised again. It outlives the page: loaded again within half an hour, the phone goes on with it. While nobody has heard it, every page says so and shows the numbers to call, also without a signal, on a line on which nothing ever comes back, and to somebody who has been signed out. When everybody knows of an earlier press and only what came after it has not got through, it says that: "They only know of B-904". A press in a window that is closed right after it goes out from another window of the same browser. It belongs to whoever pressed, so it ends when somebody else signs in. Whoever signs out in the middle of it is asked first.
- On every phone on duty an alert sounds over whatever page is open. "I am going" ends that, in every window of that browser, and says at once whom it has told. A wrong tap can be taken back from that message, and later from "It is over". "Someone else can" ends it for a minute at a time, as long as the alert is less than ten minutes old and nobody has said yet that they go. A real alert always comes before a drill. Once it has been put away, or somebody is on the way, a strip at the top of every page leads back to it until it is over: whoever pressed to the page with the button, everybody else to the alert itself, with the exact place and the numbers to phone. The ring of the gate waits behind an alarm. Nor does it take the screen from somebody who has just opened the page with the button, or waits there for help: the visitor is a button in the corner of that page, to be answered from there.
- A panel that comes up by itself (an alarm, the ring of the gate, the answer of a flat) lies under a thumb that was on its way to something else, or under somebody who is typing. So in its first moment no button of it listens, and no key reaches one, until the fingers have stopped: a second for an alarm, a little less for the gate.
- A browser plays no sound on a page that nobody has touched since it was loaded. Where somebody answers alerts, a strip says so after twenty seconds without a touch, and any touch anywhere switches the sound on.
- The sounds of an SOS and of the gate do not depend on the switch "Sounds in the app". Whoever wants quiet from those as well turns the phone down.
- `checkIn` (resident with `senior`), `myCheckIn`, `board` (wellbeing.watch): who has and has not checked in today, `markOk` {residentId, via, note}.
- Jobs: 10:30 am daily, tell the helpdesk who has not checked in (only where `features.wellbeing`).

### reports
`desk` (society.dashboard) {from, to}: raised, closed, late, by category, by crew member, median time to fix, reopened, ratings. `gate` {from, to}: entries by kind and hour, answered by the flat, overrides, median answer time, and apart from the visitors the children who went out alone. `csv` {report, from, to} as text for download: tickets, invoices, payments, visits, expenses.
