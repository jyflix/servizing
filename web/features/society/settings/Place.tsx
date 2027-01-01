import { ArrowSquareOut, Crosshair } from '@phosphor-icons/react'
import { useState } from 'react'
import { count } from '@shared/money'
import { fmtMetres } from '@shared/duty'
import { toast } from '@/lib/toast'
import { Button } from '@/ui/Button'
import { Chips } from '@/ui/Form'
import { Group, Part, useDraft, useSave, type Saved } from './frame'

/** Where the society is, for the check when staff start their duty. */
export function Place({ saved: { settings: s, society } }: { saved: Saved }) {
  const d = useDraft(s.site)
  const save = useSave(s, d.undo)
  const [finding, setFinding] = useState(false)
  const { v, set } = d
  const marked = v.lat !== 0 || v.lng !== 0
  const find = () => {
    if (!navigator.geolocation) return toast('This browser cannot tell where it is. Open this page on your phone, at the society.', { tone: 'bad' })
    setFinding(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setFinding(false)
        set('lat', Math.round(coords.latitude * 1e5) / 1e5)
        set('lng', Math.round(coords.longitude * 1e5) / 1e5)
        if (!v.radiusMetres) set('radiusMetres', 200)
        if (coords.accuracy > 150) toast(`This place is only known to within ${fmtMetres(Math.round(coords.accuracy))}. Try again outside, away from the towers.`)
      },
      (e) => {
        setFinding(false)
        toast(e.code === e.PERMISSION_DENIED ? 'Location is switched off for this page. Allow it in the browser, then try again.' : 'We could not find out where you are. Try again outside.', { tone: 'bad' })
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    )
  }
  return (
    <Group
      title="Where duty starts"
      line="Guards and crew start their duty near this place. It is looked at once, when they tap Start, and nobody is followed during the day. A phone that will not say where it is can still start, and that is noted beside the name."
      dirty={d.dirty} busy={save.busy} error={save.error}
      onUndo={() => { d.undo(); save.reset() }}
      onSave={() => save.run({ site: v })}
    >
      <Part title={marked ? `${society.name} is marked` : 'Not marked yet'} note={marked ? 'Stand at the main gate to mark it again.' : 'Stand at the main gate with your phone and mark it.'}>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button tone={marked ? 'slab' : 'enamel'} icon={Crosshair} busy={finding} onClick={find}>Mark where I am now</Button>
          {marked && (
            <a href={`https://www.google.com/maps/search/?api=1&query=${v.lat},${v.lng}`} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-control px-4 font-[640] text-enamel-text hover:bg-slab">
              See it on a map<ArrowSquareOut size={18} weight="bold" aria-hidden />
            </a>
          )}
        </div>
      </Part>
      <Part title="How near is near enough" note="Phones are often wrong by fifty metres between tall towers, so leave some room.">
        <Chips
          label="Distance"
          value={String(v.radiusMetres)}
          onChange={(x) => (x !== '0' && !marked ? toast('Mark the place first.') : set('radiusMetres', Number(x)))}
          options={[...new Set([0, 100, 200, 300, 500, 1000, v.radiusMetres])].sort((a, b) => (a || Infinity) - (b || Infinity)).map((n) => ({ value: String(n), label: n ? `${count(n)} metres` : 'Do not check' }))}
        />
      </Part>
    </Group>
  )
}
