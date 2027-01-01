# Chowk

One live app for housing societies, made for a builder who runs many of them. Residents, guards, maintenance crew, supervisors, the
helpdesk, accounts, society admins and head office all work on the same data at the same moment: a guard rings a flat, every phone in it
rings, and the gate opens on the guard's screen when somebody says yes.

It installs on a phone from the browser and runs on one small server. Residents, guards, crew and supervisors can have it in Hindi; the office
pages are in English.

![A delivery for B-904: the guard rings the flat, Meera says yes on her phone, and the guard can open the gate](docs/pictures/gate.png)

## Try it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173. It starts with sample societies, and you can sign in as anyone with one tap. **/demo** puts two phones side by side,
so you can ring a flat on one and answer on the other. Nothing else has to be installed: without a PostgreSQL address the app keeps its data in a folder called
`.data`. Delete that folder to start again.

## Who gets what

| Role | Their first page | What they do there |
|---|---|---|
| Resident | What needs this flat right now | Answer the gate, passes for guests, complaints with a named person and a promised time, bills and receipts, bookings, notices, votes, house help, SOS |
| Guard | The gate | Ring a flat in three taps, codes and passes, parcels, house help attendance, patrols, log book, today's movers, incidents |
| Maintenance crew | The next job | Go, start, add parts, finish with a photo and the resident's code. Machine checks. Their own ratings and thank-you cards |
| Supervisor | The board | Assign work, attendance, roster, leave, upkeep, stock, patrol review |
| Helpdesk | One search box | Complaints by phone, flats, new families, bookings, permits, payments at the counter |
| Accounts | This month's money | Bills, payments to check, dues, spending, rates |
| Society admin | The building itself, lit by what needs attention | Everything in one society, settings, reports, history |
| Head office | Every society on one street | Compare societies, open new ones, handovers, broadcasts, and step inside any society |

A resident can also be on the committee, which adds oversight of money, complaints and spending.

**A resident's day**: what needs an answer, complaints with a name and a time on them, a bill that explains itself, the society.

![Four pages of the resident's app](docs/pictures/resident.png)

**The plumber's day**, in Hindi: the next job, the job itself, the checks of the day, the shift.

![Four pages of the crew's app in Hindi](docs/pictures/crew.png)

**An SOS**: press and hold, every phone on duty sounds over whatever is open, and the first to answer is named to the person who waits.

![Meera holds the SOS button, the guard's phone shows Medical at B-904, and Meera reads that Suresh is coming](docs/pictures/sos.png)

| Society admin | Supervisor |
|---|---|
| ![The building, with a light on in every flat that has an open complaint](docs/pictures/admin.png) | ![The board of complaints, by who has them](docs/pictures/board.png) |
| **Accounts** | **Head office** |
| ![This month's money: paid, not paid yet, late](docs/pictures/accounts.png) | ![Eight societies on one street](docs/pictures/head-office.png) |

## Run it for real

### With Docker

```bash
cp .env.example .env
```

Open `.env` and set three lines:

- `APP_URL`: the address people will use, such as `https://society.example.com`
- `DB_PASSWORD`: a password of your own
- `COMPOSE_PROFILES=https`: adds https, with a certificate that is fetched and renewed by itself. The address must lead to this machine already, and
  ports 80 and 443 must be open. Leave this line out when a proxy of yours does https.

```bash
docker compose up -d
```

```bash
docker compose logs app
```

The log shows a setup key. Open the address, enter the key, and make the first head office account. From there, add your first society: the
app creates every flat from the number of towers, floors and flats on a floor, and gives you a joining link for its admin.

Then add a second person at head office, on the page Admins. Two people can let each other back in when a phone is lost or a PIN forgotten. If nobody
at head office can sign in any more, the server itself prints a joining link for one of them, by mobile number (without Docker:
`npm start -- link 98111 00001`, with the same settings as the server):

```bash
docker compose exec app node dist/server/index.mjs link 98111 00001
```

### Without Docker

Build once, then start it with a PostgreSQL 15 or newer.

```bash
npm ci && npm run build
```

```bash
DATABASE_URL=postgres://user:password@localhost:5432/society APP_URL=https://society.example.com npm start
```

Put it behind a proxy that provides https (nginx, Caddy, or your hosting platform). Phones allow gate alerts, the camera and location only on https.
Set `TRUST_PROXY=1` when there is one proxy in front. With nginx, turn on `http2`, pass on the address people typed (`proxy_set_header Host $host;`) and the
caller (`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`), and let a quiet line stay open (`proxy_read_timeout 1h;`). You can run several copies
against one database: they keep each other's screens live.

### Settings worth knowing

Every setting is explained in [.env.example](.env.example). The ones that matter first:

- **Sign-in codes.** `SMS_PROVIDER` is `msg91`, `twilio` or `webhook`. Without one, people sign in with a PIN, and join through a link the office sends them.
  Set one up for real use: then even a joining link asks for a code from the person's own phone.
- **Gate alerts on phones** need no setting. The server makes its own keys on the first start and keeps them in the database.
- **The name.** Set `APP_NAME` and `VITE_APP_NAME` and build again. Colours are in `web/styles/app.css`, icons come from `node scripts/make-icons.mjs`.

### Back up, restore, update

Everything is in the PostgreSQL database, photos and documents included. With Docker, this writes it all into one file:

```bash
docker compose exec -T db pg_dump -U society -Fc society > society.dump
```

And this puts it back, over whatever is there. Stop the app first (`docker compose stop app`), and start it again afterwards (`docker compose start app`):

```bash
docker compose exec -T db pg_restore -U society -d society --clean --if-exists < society.dump
```

To update, get the new version and build again. The app changes its tables by itself when it starts:

```bash
git pull && docker compose up -d --build
```

## Work on it

| Command | What it does |
|---|---|
| `npm run dev` | API and web app with sample data, restarting as you edit |
| `npm test` | Unit and API tests, on a real Postgres engine in memory |
| `npm run e2e` | Walks through the built app as every role in a real browser. Run `npm run build` first |
| `npm run typecheck`, `npm run lint` | Types and lint |
| `npm run build`, `npm start` | The production build, and running it |
| `npm run build:demo` | The whole app as a static site in `dist/demo`, server and database inside the page |
| `npm run db:generate` | Writes a migration after you change `server/db/schema` |

```
shared/   rules both sides use: roles, complaint flow, promised times, bills, messages in two languages
server/   the API (Hono, tRPC, Drizzle), one file per area in server/modules
web/      the app (React), one bundle per role in web/roles, shared pages in web/features
e2e/      browser tests
docs/     what it does (SPEC), how it looks and moves (DESIGN), every call (API), what we learned first (RESEARCH)
```

## Good to know

- **Servizing** is an existing product of another company, and Ashiana is a real builder. This app is independent of both. It has its own name, artwork and code, and
  the people, societies and builder in the sample data are invented.
- A web app cannot ring like a phone call when it is closed. It sends an alert, shows the guard whether it was delivered or seen, and tells the
  guard to call the flat when nobody answers.
- An SOS goes to the guards, the office and the family, and is kept on the phone until it gets through. It calls nobody outside the society: ambulance,
  police and fire are on the same page, one tap away.
- Payments are confirmed by your accounts team against the bank statement. There is no payment gateway, so there are no gateway charges.
- The tax and interest settings are sensible defaults and not advice. Have your accountant check them for each society.
