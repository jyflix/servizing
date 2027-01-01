# Design guide

The app should feel like the place it runs: enamel number plates, the barrier at the gate, Kota-stone floors, painted parking
bays, towers with their windows lit. Not like a dashboard template.

See every part at `/gallery` when running `npm run dev`. The two finished exemplars are `web/roles/guard/` and
`web/roles/resident/` (`GatePage.tsx`, `PassSheet.tsx`, `Home.tsx`), and the ring that stands over every role: `web/features/gate/` (`Bell.tsx`, `RingScreen.tsx`). Match their quality and habits.

## Signature elements

| Element | Component | Use it for |
|---|---|---|
| Enamel plate | `<Plate label="B-904" />` | A flat, everywhere a flat is named. Never write a flat number as plain text beside a person. |
| Lit windows | `Tower`, `Skyline`, `SocietyPortrait` in `web/art/` | Data about flats or societies: a window is a flat. |
| Barrier | `GateScene`, `Barrier` | Letting in or refusing. Nothing else. |
| Stamp | `<Stamp>Paid</Stamp>` | Something finished for good: paid, closed, approved. Once per screen. |
| Lamp | `<Status tone live>` | State in words with a coloured lamp. `live` only when something is happening this minute. |
| Ruled rows | `<Rows><Row …/></Rows>` | Lists. Prefer one ruled card to a stack of separate cards. |
| Tree | `Tree`, `TREES[society.tree].bloom` | A society's identity. |

## Colour

Use the token classes only: `bg-paper`, `bg-card`, `bg-slab`, `text-ink`, `text-ink-2`, `text-ink-3`, `border-line`, and the four
signal families `enamel` (interactive), `go` (good), `bay` (needs attention), `stop` (wrong or refused), each with `-soft`
background and `-text` ink. Never raw greys or Tailwind palette colours. Day and night both come from the tokens, so there is
nothing to do for dark mode except use them. Never let colour carry meaning alone: add a word, an icon or a shape.
A drawing may need a pair of its own: `light-dark()` in a class, `dayNight()` from `web/lib/dayNight.ts` in code. `scheme-dark` on any element turns
everything inside it to night. Look at the built app as well: the build rewrites these colours for older phones.
Charts use `series[0..4]` from `web/ui/charts.tsx`, in order; status colours are not series colours.

## Type

One family, Anek, with its width axis as the voice: `t-display` (one per page at most), `t-title`, `t-heading`, body,
`t-label` (14px), `t-small` (13px, the smallest allowed), `t-figure` for big numbers, `t-num` for digits in columns.
Sentence case everywhere. No capitals for emphasis, no letter-spaced labels.

## Words

- Plain words people say: "Let in", "Send again", "Nobody at home". Not "Approve request", "Resend OTP", "Resident unavailable".
- A button says what will happen. The toast afterwards uses the same verb.
- Empty states say what to do next. Errors say what happened and how to fix it; they come from the server ready to show.
- No em dashes. No exclamation marks. No emoji.
- Hindi for residents, guards, crew and supervisors: `const { t } = useWords()` then `t('Let in', 'अंदर आने दें')`. Use everyday Hindi with
  common English loanwords (एंट्री, डिलीवरी, फ़ोटो), written side by side with the English. Office roles (desk, accounts, admin, hq) are English only,
  but components they share with the others still take both.

## Layout

- Phone first at 390 px, correct at 360 px, and properly used at 1280 px and wider: two columns, tables, side panels. Never a stretched phone.
- `Page` gives the title bar and padding (`wide` for office pages). `back="…"` on anything deeper than a tab. Put `<TopActions />` in `actions` on tab pages.
- Every page has one `h1` with text in it. The window title comes from it or from the menu, and after a page change it takes the focus (`web/app/arrive.ts`).
- The ring around what has the focus is one rule in `web/styles/app.css`. It is lost in three places, so these have to say so: a surface in a strong colour takes `on-fill` (the ring is white on it), what stands on a picture of the sky takes `onSky(light)` from `web/art/light.ts` (ink and ring follow the hour instead of the theme), and whatever goes from edge to edge of a card takes `ring-in` (the card would cut off a ring around it; rows, tables and the direct children of a clipped card have it already). `e2e/keyboard.spec.ts` measures it.
- A `dialog` of its own opens with `useModal`, so that the focus comes back. What has to be held or pulled also takes a plain click through `useAssistedClick`. Groups of `radio` or `tab` answer to the arrow keys by themselves; use `arrowKeys` where moving may also choose.
- Text that says something is never dimmed below 80%, and not at all on a soft coloured ground. Only pictures and faces step back further.
- The main action is reachable by thumb: `ActionBar` at the bottom, or a full-width button near the top. One primary (`enamel`) button per view.
- Touch targets are at least 44 px; 56 px and more for guards and crew.
- `useWide()` (900 px) switches structure in code; Tailwind `min-[900px]:` does it in classes. The menu takes 248 px of that, so on a tablet two columns follow the room they have and not the window: `@container` around them and `@min-[50rem]:` on them.
- Larger text, chosen in the profile, makes one rem 18% bigger, so write sizes in rem. From 900 to 1060 px it grows only as far as the menu leaves room (`app.css`). Look at a new page that way too.
- A phone on its side has `sideways:` in classes and `useSideways()` in code. What came of a tap has to be in view there too.
- Detail beside a list on wide screens: `Sheet kind="side"`. On phones the same sheet rises from the bottom.

## Motion

Springs live in `web/motion/tokens.ts`: `press`, `quick`, `base`, `calm`, `lively`, `stamp`, `barrier`. Never invent durations.

- **Meaning first.** Something moves because it changed place, state or owner. Decoration does not move.
- **Often used means barely animated.** Guard and crew screens: state changes only. Tables, filters and keyboard actions: none.
- **Rare moments may be rich:** a gate opening, a bill paid, a complaint closed, the first look at the façade.
- Lists: `AnimatePresence initial={false} mode="popLayout"` with `layout` on rows, so arrivals push in and finished items slide away. `initial={false}` also silences what appears later inside a row: a stamp or a tick that has to land there goes into `<Seen>` (`web/ui/Moments.tsx`).
- Pages: use `<Row to>`, `<ButtonLink>` or `useGo()`; they set the direction and the browser animates the change. `useMorph(to)` on something in a list and on the header of its page makes one travel into the other; use `useMorphRow(to)` for a whole row, which brings its own paper so that it does not blur into the rows it crosses.
- Numbers that change while you watch use `<Ticker>`.
- Only `transform` and `opacity`. No animated blur, shadow, height of long lists, or infinite loops except `Lamp live` and the scenes.
- Reduced motion is handled globally (`MotionConfig` and CSS). Do not work around it.
- Buttons already press; do not add hover lifts or scale effects.

## Building blocks (all in `web/ui/`)

- `Button` (`tone`, `size` s/m/l/xl, `icon`, `after`, `busy`, `full`), `ButtonLink`, `IconButton` (needs `label`).
- `Page`, `ActionBar`, `BackButton`. `Card`, `Section`, `Rows`, `Row`, `Tile`, `Facts`.
- `Sheet` (bottom sheet, dialog or side panel, with `footer`), `Confirm` for anything hard to undo. With `careful`, a tap beside it does not throw away what has been typed.
- `Field` wrapping `Input`, `Textarea`, `Select`, `PhoneInput`, `MoneyInput` (paise). `Choice`, `Chips`, `Switch`, `Stepper`, `CheckRow`, `SearchInput`, `useFields`.
  Nothing may set state while an input event is still on its way down to the field (`onInputCapture`, or a listener that captures): the page is drawn again with the old
  value, the field never hears of the new one, and the first key is lost.
- `Await` around every query: it gives the skeleton, the error with a retry, and the empty state. A query without it is a bug.
- `Segmented`, `Menu`, `Avatar`, `Tag`. `Table` is sortable, becomes cards on a phone, and drops columns by the `room` they say they need.
- `Ring`, `Countdown`. `Ticker`, `Stamp`, `Tick`, `Slide` (slide to confirm). `Keypad`, `CodeInput`, and `CodeWindows`, which says in `wrong` why a code was refused, where the digits were. `CodeDesk` puts the windows beside the keys on a phone on its side, and `AgainButton` takes the place of the windows when nobody could be asked.
- `FlatChoice`: door plates to choose from, wherever somebody belongs to several flats.
- `Photo`, `PhotoPicker`, `BeforeAfter`, `Qr`. `Scan` goes on reading and tells each code once, however long it is held up. Whoever uses it says what came of every one, also of a parcel's label or a square to pay with, or the scanner looks dead.
- `Stat`, `ChartCard`, `Columns`, `Lines` (`running` dots the way to a period that is not over), `Bars`, `Split`, `Spark`, `Meter`.
- Icons: `@phosphor-icons/react`, `duotone` in tiles and empty states, `bold` in buttons, `fill` when selected. Only these and `regular` are in the bundle: `thin` and `light` stop the build.

Pieces that several areas share and that say the same thing the same way everywhere:

- `TimeLeft` and `PromiseClock` (`web/features/tickets/`): the time left on a complaint.
- `placeHi` (`shared/placeWords.ts`), `itemHi` and `unitHi` (`shared/storeWords.ts`), `lineName` (`web/features/money/lines.ts`): names the office or the server writes in English, for those who read Hindi.
- `DutyFirst` (`web/features/team/`): the reminder that a shift has begun and its duty has not.

If something is missing, build it from these. Do not add dependencies.

## Data

```tsx
const api = useApi()
const q = useQuery(api.gate.parcels.queryOptions({ status: 'held' }))
const give = useAct(api.gate.handOver.mutationOptions(), { touch: ['gate'], done: 'Handed over', feel: 'yes' })
<Await query={q} empty={<Empty …/>}>{(list) => …}</Await>
<Button busy={give.busy} onClick={() => give.run({ parcelId, code })}>Hand over</Button>
```

- `useAct` shows the error, the toast and the haptic, and refetches the areas in `touch`. `run` resolves to undefined on failure.
- **An answer can take half a minute, and whoever tapped is somewhere else by then.** So what follows a success is in three parts. `done` is said
  wherever they are; its third argument is false when they have gone on, and then the sentence has to name whom it is about. `always` is for what is
  true in any case: a draft that was sent is thrown away. `onDone` is for the screen: the panel closes, the next page opens. It is left out once they
  have gone on, or it would close what they have opened since, and somebody at the SOS button would lose their call. Code that goes on after
  `await give.run(…)` asks `give.left()` first. Several changes after one tap take `useLeft()` once, before the first.
- `about` says whom an error is about (`"Zomato, B-904: …"`), for everything that is done for one of many. `question` marks a look-up: once they have
  gone on, nobody waits for that answer. `heard(input)` ends the wait when the news of it has come by another way.
- Live events refetch changed areas by themselves; do not poll. `usePages` for long lists.
- `useMe()` for the person and `me.can('permission')`; `useSociety()` for the society.
- `useGo`, `useBack` and `useParam` do nothing any more once their page has gone.
- What a page should still know on the way back: `useAsLeft` for how it was left, `useParam` for what a link should carry.
- `useBase()` for links in shared pages: `to={`${base}/complaints/${id}`}`. Never hard-code a role's address in `web/features/`.
- Types come from the API: `Out['tickets']['get']`.

## Where things live

`web/roles/<role>/index.tsx` holds a role's tabs and routes. Pages used by more than one role live in `web/features/<feature>/`.
