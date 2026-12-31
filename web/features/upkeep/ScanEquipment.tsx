import { CaretRight, MagnifyingGlass, QrCode, Warning } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { AssetKind } from '@shared/upkeep'
import { useBase } from '@/app/base'
import { sayError, useApi, useApiClient } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useWide } from '@/lib/hooks'
import { goto, useGo, useMorph } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Empty } from '@/ui/Feedback'
import { SearchInput } from '@/ui/Form'
import { Page } from '@/ui/Page'
import { Scan } from '@/ui/Scan'
import { PilotLamp, RatingPlate } from './fittings'
import { fetchReader } from './known'
import { MachinePicture } from './machineArt'
import { KINDS, stateFace, useUpkeepWords, type Machine } from './words'

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '')

/** Which machine is this? The camera answers, or its code, or a look through the pictures. */
export function ScanEquipment() {
  const api = useApi()
  const client = useApiClient()
  const base = useBase()
  const go = useGo()
  const wide = useWide()
  const words = useUpkeepWords()
  const { t, kind: kindWord } = words
  const { data } = useQuery(api.assets.list.queryOptions({}, { staleTime: 5 * 60_000 }))
  const [text, setText] = useState('')
  const [kind, setKind] = useState<AssetKind | null>(null)
  const [error, setError] = useState<{ why: string; typed: boolean } | null>(null)
  useEffect(fetchReader, [])

  const read = async (raw: string, typed: boolean) => {
    setError(null)
    const refuse = (why: string) => {
      haptic('no')
      setError({ why, typed })
    }
    // The machine takes the scanner's place, so that going back does not end in front of a camera that reads the same plate again.
    const land = (id: string) => go(`${base}/equipment/${id}`, 'push', { replace: !typed })
    const code = (raw.trim().split(/[/?#=]/).filter(Boolean).pop() ?? '').toUpperCase()
    if (code.startsWith('CP-')) return refuse(t('This is a patrol sticker. A machine has a metal plate with a code such as PUMP-2.', 'यह गश्त का स्टिकर है। मशीन पर PUMP-2 जैसा कोड होता है।'))
    if (/^\d{4,8}$/.test(code) || code.length > 24) return refuse(t('This is not the plate of a machine.', 'यह मशीन की प्लेट नहीं है।'))
    const known = data?.items.find((m) => m.code === code)
    if (known) return land(known.id)
    try {
      // Not on the list of what is in use: it may have been taken out of use, and its history is still there.
      const m = await client.assets.byCode.query({ code })
      land(m.id)
    } catch (e) {
      const said = sayError(e)
      refuse(said.startsWith('No equipment') ? typed ? t(`No machine here has the code ${code}. Try its name or its place.`, `यहां ${code} कोड की कोई मशीन नहीं है। नाम या जगह लिखकर देखें।`) : t(`No machine here has the code ${code}. Look for it below.`, `यहां ${code} कोड की कोई मशीन नहीं है। नीचे खोजें।`) : said)
    }
  }

  const machines = data?.items ?? []
  const q = plain(text)
  const matches = q ? machines.filter((m) => [m.code, m.name, words.name(m.name), m.place, words.place(m.place), kindWord(m.kind)].some((s) => plain(s).includes(q))) : kind ? machines.filter((m) => m.kind === kind) : null
  const kinds = KINDS.map((k) => ({ kind: k, n: machines.filter((m) => m.kind === k).length })).filter((k) => k.n > 0)

  const look = (
    <div className="space-y-4">
      <form onSubmit={(e) => { e.preventDefault(); if (matches?.length === 1) go(`${base}/equipment/${matches[0]!.id}`); else if (text.trim()) void read(text, true) }}>
        <SearchInput value={text} onChange={(v) => { setText(v); setKind(null); setError(null) }} placeholder={t('Or type the code or the name', 'या कोड या नाम लिखें')} />
      </form>
      {matches ? (
        <>
          {kind && !q && (
            <button type="button" onClick={() => setKind(null)} className="-my-1 flex min-h-11 items-center gap-2 px-1 font-[640] text-enamel-text">{t('All kinds', 'सभी तरह की मशीनें')}</button>
          )}
          {matches.length ? <ul className="space-y-2">{matches.slice(0, 40).map((m) => <li key={m.id}><Found machine={m} /></li>)}</ul> : error?.typed ? <p role="alert" className="rounded-control bg-stop-soft px-4 py-3 font-[600] text-stop-text">{error.why}</p> : <Empty compact icon={MagnifyingGlass} title={t('No machine matches', 'ऐसी कोई मशीन नहीं')}>{t('Try a part of the name, or its place.', 'नाम का हिस्सा या जगह लिखकर देखें।')}</Empty>}
        </>
      ) : (
        kinds.length > 0 && (
          <div className="grid grid-cols-3 gap-2.5 min-[560px]:grid-cols-4">
            {kinds.map((k) => (
              <button key={k.kind} type="button" onClick={() => { haptic('tap'); if (k.n === 1) go(`${base}/equipment/${machines.find((m) => m.kind === k.kind)!.id}`); else setKind(k.kind) }} className="card flex min-h-[7.25rem] flex-col items-center justify-end gap-1.5 px-1.5 pb-2.5 pt-3 text-center transition-transform duration-100 active:scale-95">
                <MachinePicture kind={k.kind} height={52} className="max-w-full" />
                <span className="text-[0.9375rem] font-[620] leading-tight">{kindWord(k.kind)}{k.n > 1 && <span className="ml-1 text-ink-3 t-num">{k.n}</span>}</span>
              </button>
            ))}
          </div>
        )
      )}
    </div>
  )
  return (
    <Page title={t('Scan a machine', 'मशीन स्कैन करें')} back={`${base}/upkeep`} className="min-[900px]:!max-w-[66rem]">
      <div className={cx(wide ? 'grid grid-cols-[minmax(0,24rem)_minmax(0,1fr)] items-start gap-8' : 'space-y-4')}>
        {error && !error.typed ? <NotThis why={error.why} onAgain={() => setError(null)} /> : <Eye onRead={(s) => void read(s, false)} />}
        {look}
      </div>
    </Page>
  )
}

/** The camera, already on: opening this page was the asking. */
function Eye({ onRead }: { onRead: (text: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    box.current?.querySelector('button')?.click()
  }, [])
  return (
    <div ref={box} className="[&>div]:!aspect-[4/3]">
      <Scan onRead={onRead} />
    </div>
  )
}

/** What was read is no machine. The camera waits until it is asked again, or it would read the same sticker over and over. */
function NotThis({ why, onAgain }: { why: string; onAgain: () => void }) {
  const { t } = useUpkeepWords()
  return (
    <div className="flex aspect-[4/3] flex-col items-center justify-center gap-4 rounded-card bg-stop-soft p-6 text-center">
      <Warning size={44} weight="fill" className="text-stop-text" aria-hidden />
      <p role="alert" className="max-w-[30ch] text-lg font-[620] leading-snug text-stop-text">{why}</p>
      <Button size="l" tone="line" icon={QrCode} onClick={onAgain}>{t('Scan again', 'फिर स्कैन करें')}</Button>
    </div>
  )
}

function Found({ machine: m }: { machine: Machine }) {
  const { t, name, place } = useUpkeepWords()
  const to = `${useBase()}/equipment/${m.id}`
  const morph = useMorph(to)
  const face = stateFace[m.status]
  return (
    <Link to={to} viewTransition onClick={() => goto('push')} style={morph} className="card flex min-h-[5rem] items-center gap-3 py-2.5 pl-3 pr-4 active:bg-slab">
      <MachinePicture kind={m.kind} height={46} className="shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-[1.0625rem] font-[680] leading-snug">{name(m.name)}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-ink-2 t-label"><RatingPlate code={m.code} />{place(m.place)}</span>
      </span>
      {m.status !== 'running' && <span className="flex shrink-0 items-center gap-2 t-label"><PilotLamp tone={face.tone} size={22} /><span className="sr-only">{t(face.en, face.hi)}</span></span>}
      <CaretRight size={18} weight="bold" className="shrink-0 text-ink-3" aria-hidden />
    </Link>
  )
}
