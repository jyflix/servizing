import { UsersThree } from '@phosphor-icons/react'
import { useState } from 'react'
import { PERMIT_KINDS } from '@shared/security'
import { useApi, type Out } from '@/lib/api'
import { haptic } from '@/lib/haptics'
import { useSideways } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { sound } from '@/lib/sound'
import { Button } from '@/ui/Button'
import { CodeDesk, CodeWindows, Keypad } from '@/ui/Keypad'
import { Tick } from '@/ui/Moments'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { NumberPlate } from './NumberPlate'
import { useOnce } from './once'
import type { Permit } from './TodayPermits'

type Found = Out['gate']['checkCode']

/** The movers read out six digits. The phone says whether they belong to this flat: the gate itself is never shown the code. */
export function CodeCheck({ permit, onClose, onRight }: { permit: Permit | null; onClose: () => void; onRight: (p: Permit) => void }) {
  const { t, pick } = useWords()
  const sideways = useSideways()
  const [kept, setKept] = useState(permit)
  if (permit && permit !== kept) setKept(permit)
  return (
    <Sheet open={Boolean(permit)} onClose={onClose} title={kept ? <span className="flex items-center gap-3"><Plate label={kept.unit} size="m" />{pick(PERMIT_KINDS[kept.kind])}</span> : ''} sub={t('Ask for the six digits on their permit.', 'उनसे परमिट के छह अंक पूछें।')} width={sideways ? 720 : 440}>
      {kept && <Digits key={kept.id} permit={kept} onRight={onRight} onClose={onClose} />}
    </Sheet>
  )
}

function Digits({ permit: p, onRight, onClose }: { permit: Permit; onRight: (p: Permit) => void; onClose: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const [code, setCode] = useState('')
  const [shake, setShake] = useState(0)
  const [wrong, setWrong] = useState<string | null>(null)
  const [right, setRight] = useState(false)
  const check = useOnce(api.gate.checkCode.mutationOptions(), { feel: 'none', quiet: true, question: true })

  const whose = (f: Found): string | null => {
    if (f.type === 'pass') return t(`This is a visitor pass for ${f.pass.unit}`, `यह ${f.pass.unit} के मेहमान का पास है`)
    if (f.type === 'helper') return t(`This is the card of ${f.helper.name}`, `यह ${f.helper.name} का कार्ड है`)
    if (f.permit.id !== p.id) return t(`This code is for ${f.permit.unit}, not ${p.unit}`, `यह कोड ${f.permit.unit} का है, ${p.unit} का नहीं`)
    return f.problem
  }
  const look = async (digits: string) => {
    const found = await check.run({ code: digits })
    if (check.left()) return
    const no = found ? whose(found) : 'no'
    if (no) {
      sound.no()
      haptic('no')
      setWrong(found ? no : null)
      setShake((n) => n + 1)
      setCode('')
      return
    }
    sound.yes()
    haptic('yes')
    setRight(true)
    onRight(p)
  }

  if (right)
    return (
      <div className="flex flex-col items-center pb-2 pt-3 text-center" role="status">
        <Tick size={92} />
        <p className="mt-4 text-[1.75rem] font-[780] leading-tight [font-stretch:108%]">{t('The code is right', 'कोड सही है')}</p>
        {(p.vehicleNo || p.workers > 0) && (
          <>
            <p className="mt-1.5 text-ink-2">{t('Now check the vehicle and count the people.', 'अब गाड़ी मिलाएं और लोग गिनें।')}</p>
            <div className="mt-5 flex flex-col items-center gap-4">
              {p.vehicleNo && <NumberPlate no={p.vehicleNo} size="l" />}
              {p.workers > 0 && <span className="flex items-center gap-2 text-2xl font-[740]"><UsersThree size={32} weight="duotone" className="text-ink-2" aria-hidden />{p.workers === 1 ? t('1 person', '1 आदमी') : t(`${p.workers} people`, `${p.workers} लोग`)}</span>}
            </div>
          </>
        )}
        <Button tone="go" size="xl" full className="mt-7" onClick={onClose}>
          {t('Done', 'ठीक है')}
        </Button>
      </div>
    )
  // Without a signal nobody could be asked, and the code may be right.
  const unknown = check.error && (check.wrong?.code === 'BAD_REQUEST' ? t('No permit has this code. Ask them to read it again.', 'यह कोड किसी परमिट का नहीं है। दोबारा पूछें।') : check.error)
  return (
    <div className="pb-2">
      <CodeDesk>
        <CodeWindows value={code} length={6} shake={shake} wrong={wrong ?? unknown} />
        <Keypad size="l" value={code} onChange={(v) => { if (!check.busy) { setCode(v); if (v) { setWrong(null); if (check.error) check.reset() } } }} length={6} onFull={(v) => void look(v)} />
      </CodeDesk>
    </div>
  )
}
