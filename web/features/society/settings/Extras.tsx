import { useQuery } from '@tanstack/react-query'
import { plural } from '@shared/money'
import { useApi } from '@/lib/api'
import { Field, Select, Switch } from '@/ui/Form'
import { Changes, Group, Part, useDraft, useSave, type Saved } from './frame'

const holdWord = (days: number) => (days ? `once a bill is ${plural(days, 'day')} late` : 'never')

/** What a society may switch on or off, and how long the gate remembers people. */
export function Extras({ saved: { settings: s } }: { saved: Saved }) {
  const api = useApi()
  const d = useDraft({ wellbeing: s.features.wellbeing, hold: s.holdBookingsAfterDays, photos: s.retention.visitorPhotoDays, names: s.retention.visitorLogDays })
  const save = useSave(s, d.undo)
  const { v, set } = d
  const stricter = d.changed('hold') && v.hold > 0 && (!s.holdBookingsAfterDays || v.hold < s.holdBookingsAfterDays)
  const dues = useQuery(api.billing.dues.queryOptions({}, { enabled: stricter }))
  const hit = dues.data?.items.filter((f) => f.daysLate > v.hold).length
  const less = v.photos < s.retention.visitorPhotoDays || v.names < s.retention.visitorLogDays
  const days = (list: number[], now: number) => [...new Set([...list, now])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{plural(n, 'day')}</option>)
  return (
    <Group
      title="Extras and records"
      line="What this society has switched on, and how long the gate remembers its visitors."
      dirty={d.dirty} busy={save.busy} error={save.error} ready={v.photos <= v.names}
      onUndo={() => { d.undo(); save.reset() }}
      onSave={() =>
        save.run({
          ...(d.changed('wellbeing') ? { features: { ...s.features, wellbeing: v.wellbeing } } : {}),
          ...(d.changed('hold') ? { holdBookingsAfterDays: v.hold } : {}),
          ...(d.changed('photos') || d.changed('names') ? { retention: { visitorPhotoDays: v.photos, visitorLogDays: v.names } } : {}),
        })
      }
      review={
        stricter || less
          ? {
              title: stricter ? 'Pause bookings sooner?' : 'Delete older visitor records?',
              yes: 'Save the change',
              body: (
                <>
                  <Changes
                    list={[
                      ...(stricter ? [{ label: 'Bookings pause', from: holdWord(s.holdBookingsAfterDays), to: holdWord(v.hold) }] : []),
                      ...(d.changed('photos') ? [{ label: 'Visitor photos', from: `kept for ${plural(s.retention.visitorPhotoDays, 'day')}`, to: `kept for ${plural(v.photos, 'day')}` }] : []),
                      ...(d.changed('names') ? [{ label: 'Visitor names', from: `kept for ${plural(s.retention.visitorLogDays, 'day')}`, to: `kept for ${plural(v.names, 'day')}` }] : []),
                    ]}
                  />
                  {stricter && <p className="mt-3 text-ink-2">{hit === undefined ? 'Counting the flats this reaches.' : hit ? `${plural(hit, 'flat')} cannot book from today until the bill is paid.` : 'No flat is that late today.'} The gate, water, power, lifts and SOS go on for everybody.</p>}
                  {less && <p className="mt-3 text-ink-2">Whatever is older than that goes tonight and cannot be brought back.</p>}
                </>
              ),
            }
          : null
      }
    >
      <div className="card px-4 py-1.5">
        <Switch checked={v.wellbeing} onChange={(x) => set('wellbeing', x)} label="Morning check-in for older residents" sub="They tap I am fine once a day. When they have not by 10:30 am, the helpdesk calls them" />
      </div>
      <Part title="When a flat owes for long" note="Only the hall, the courts and other bookings can pause. Nothing a home needs is ever stopped.">
        <Field label="Bookings pause">
          <Select value={v.hold} onChange={(e) => set('hold', Number(e.target.value))} className="max-w-sm">
            {[...new Set([0, 15, 30, 45, 60, 90, 120, 180, v.hold])].sort((a, b) => (a || Infinity) - (b || Infinity)).map((n) => <option key={n} value={n}>{n ? `Once a bill is ${plural(n, 'day')} late` : 'Never'}</option>)}
          </Select>
        </Field>
      </Part>
      <Part title="Visitors at the gate" note="After this the photo is deleted, and the name, phone and vehicle are wiped. The visit itself still counts in the reports.">
        <div className="grid gap-4 @min-[28rem]:grid-cols-2">
          <Field label="Photos are kept for" error={v.photos > v.names ? 'Photos cannot be kept longer than the names.' : null}><Select value={v.photos} onChange={(e) => set('photos', Number(e.target.value))}>{days([7, 15, 30, 60, 90, 120, 180], v.photos)}</Select></Field>
          <Field label="Names and times are kept for"><Select value={v.names} onChange={(e) => set('names', Number(e.target.value))}>{days([30, 60, 90, 120, 180, 270, 365], v.names)}</Select></Field>
        </div>
      </Part>
    </Group>
  )
}
