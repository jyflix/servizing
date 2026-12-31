# Research

What we learned about Servizing, about how an Ashiana-type builder runs its societies, and about where society apps fail their
users, and what this app does about each point.

**How far to trust it.** The network used for this work could not open servizing.app, the app stores or most vendor sites
directly. Pages were read through search digests in December 2026, so wording is close but not checked against the source, and
everything on a vendor's own site is the vendor's claim. The last section lists what we could not confirm.

## Servizing

- It is a product of **Premises Experts Pvt. Ltd.**, Gurugram, and not of Ashiana. Ashiana's 2025-26 annual report calls it the
  cloud-based society management and gate-security app used across its residential projects, for visitor entry, domestic-staff
  attendance, complaints, notices and maintenance billing, with a web dashboard for management. A pilot is mentioned in the 2021-22 report.
- Three apps: residents, a newer residents' app, and *Karyakarta* for guards, service providers and instructors. Admins use a web dashboard.
- Published in detail: visitor approval (approve, deny or call), UPI billing, amenity booking and SOS (long press with a five-second cancel).
- Published as one line or not at all: how complaints move, promised times, reopening, the guard's screens, patrols, shift handover, what
  happens without internet, and **any view across several societies**.
- Store reviews and its own release notes point to the same weak spots: gate alerts that arrive late or never, billing screens that hang,
  payment history that cannot be found, notices that do not open, too many alerts.

Sources: [servizing.app](https://servizing.app/), [visitor management](https://servizing.app/features/visitor-management),
[billing](https://servizing.app/features/billing-payments), [emergency alerts](https://servizing.app/features/emergency-alerts),
[Google Play developer page](https://play.google.com/store/apps/developer?id=Premises+Experts+Private+Limited&hl=en_IN),
[App Store, Servizing Resident](https://apps.apple.com/in/app/servizing-resident/id6745135613).

"Servizing" is therefore another company's name for a live product. This app has its own name, words, artwork and code, and all sample
people and societies are invented.

## How a builder with many societies works

From the annual reports and published maintenance agreements of Ashiana Housing:

- Maintenance is run in-house by the builder's own company: 18,052 homes in eight places in the last published count (2023-24).
  The people who matter are the facility manager, helpdesk, supervisor, technicians, guards and accounts. A residents' committee oversees; it does not operate.
- Moving in is a project of its own: a runway from about 120 days before possession to 30 days after, in four stages, with checklists for each home.
- The number management quotes is the share of complaints **fixed within the promised time on the first visit** (66% in one pilot),
  next to a resident score (targets of 30, then 35; above 40 in one pilot).
- Bills have a fixed part, a service part, a capital part and shared costs at actuals. Interest on late payment is around 18% a year. A rise above
  **8% a year needs the committee's consent**.
- What residents say: expenses nobody explains, frequent increases, complaints closed without a fix, being passed from one person to another.
- Several kinds of society need different tools: senior living (emergency help, morning check-ins), kid-centric, premium and value homes.

Sources: [annual report 2025-26](https://www.ashianahousing.com/uploads/pdf/ashiana-annual-report-2025-26.pdf),
[annual report 2023-24](https://www.ashianahousing.com/download/ashiana-housing-annual-report-2023-24.pdf),
[annual report 2021-22](https://www.ashianahousing.com/download/annual_report-2021-22.pdf).

## Where society apps fail, and what this one does

| What people report across Servizing, MyGate, NoBrokerHood, ADDA and ApnaComplex | What this app does |
|---|---|
| Gate alerts arrive late or never | A live connection rings every phone in the flat at once, push goes out as well, and the guard sees whether the alert was sent, delivered or seen. If nobody answers in 60 seconds (each society can change this) the guard is told to call the flat |
| The resident's phone and the guard's screen disagree | One record on the server. The first answer wins, everywhere, and shows who gave it |
| Guards let people in without an answer | Possible, but only with a reason, and it is listed for review |
| Complaints are closed without a fix | Nobody closes their own work. The resident confirms with a tap or a four-digit code, silence closes it only after a set time, and reopening is one tap on the same complaint |
| Nobody knows who has the complaint | One named person with a call button and a promised time, and an escalation ladder from supervisor to admin to head office |
| Clocks that count nights and holidays | Promised times count service hours and stop while a job is on hold with a reason. Emergencies always count |
| Money is opaque | Every bill line says how it was worked out. "Where it goes" shows spending per square foot against last quarter. A rise above the yearly cap cannot be saved without written consent |
| Payment made, but nothing shows | A claimed payment is visible at once as being checked, and its reference cannot be used twice |
| Pressure through essentials | There is no way in this app to stop gate entry, SOS, water, power or lifts over dues. Only optional bookings can pause |
| Ads and alert spam | No advertising. Fixed topics that can be muted one by one, except gate and SOS |
| Ratings that workers cannot see | Crew and guards see their own ratings and thank-you cards. No average is shown under five ratings |
| Visitor data kept for ever | Photos and logs are deleted on a schedule each society sets |
| Head office works from spreadsheets | Every society on one page, with what needs attention in sentences, and the same tools inside each society |

Sources: [MyGate: staff mark done, residents close](https://adminfaq.mygate.com/articles/129588-can-the-staff-reopen-a-ticket-or-mark-the-ticket-as-resolved-or-on-hold-from-the-saarthi-app),
[MyGate: escalation matrix](https://adminfaq.mygate.com/articles/125151-how-to-set-escalation-matrix-for-helpdesk-requests),
[ADDA: approval by app, then an automatic call](https://blog.ind.adda.io/2025/10/smart-visitor-approvals-sequential-ivr/),
[MyGate: patrols](https://adminfaq.mygate.com/articles/128299-what-is-the-guard-patrolling-feature-and-how-does-it-work),
[MyGate: overstay alerts](https://mygate.com/blog/feature-in-focus/overstay-alert/),
[residents on guard apps, Deccan Chronicle](https://www.deccanchronicle.com/nation/current-affairs/310120/hyderabad-residents-using-mygate-feel-insecure.html).

## Design and motion

- Apps praised for motion keep everyday movement between 100 and 300 ms and save richness for rare moments, such as a payment going through.
  So guard and crew screens barely move, and a gate opening, a bill paid or a complaint closed is allowed to be beautiful.
- For people who do not read easily, pictures and numbers work where text alone fails. Guards pick a tower, a floor and a flat instead of typing.
- Phones in India are about 95% Android, many of them cheap. Each role is a separate small bundle, and only `transform` and `opacity` are animated.
- Anek has Latin and Devanagari in one family with a width axis and even digits, which is what flat plates and tables need.
- A web app cannot ring like a phone call, and iPhones show no answer buttons on web notifications. That is why the call to the flat is part of the
  gate flow and not an extra.
- For reading codes, zxing-wasm read blurred, dim and noisy pictures in our test where jsQR failed, so it is the fallback where the browser has no reader of its own.

Sources: [Apple, Motion](https://developer.apple.com/design/human-interface-guidelines/motion),
[Material 3, Motion](https://m3.material.io/styles/motion/overview/how-it-works),
[Emil Kowalski, Great animations](https://emilkowal.ski/ui/great-animations),
[Medhi et al., text-free interfaces](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/ToCHI2711_Medhi.pdf).

## What we could not confirm

- Whether every Ashiana society uses Servizing, and which parts of it.
- How Servizing's own complaint, patrol and staff screens look. Those parts of this app are our own design.
- Servizing's published gate timings disagree with each other: 60 seconds on the site, 15 minutes in one release note.
- Its claims about certification, uptime and number of communities.
- Tax and interest rules differ by state and by agreement. The defaults here (18% GST, 1.5% simple interest a month) can be changed
  per society and should be checked by the society's accountant.
