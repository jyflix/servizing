import { CaretRight, Certificate } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { AssetKind } from '@shared/upkeep'
import { useBase } from '@/app/base'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { goto } from '@/lib/nav'
import { Facts, Section } from '@/ui/Surface'
import { useOffice } from './known'
import { RingButton } from './RingButton'
import { useUpkeepWords, type Detail } from './words'

/** Licences are kept for the whole society. The name of one says which machines it is about. */
const ABOUT: Partial<Record<AssetKind, RegExp>> = { lift: /\blifts?\b/i, dg: /generator|\bdg\b/i, fire: /\bfire\b/i, stp: /sewage|\bstp\b|pollution/i, pool: /\bpool\b/i, transformer: /transformer|electrical/i, wtp: /water/i }

/** Who looks after it, what it is, and the papers that have to be in order for it. */
export function Papers({ machine: m }: { machine: Detail }) {
  const words = useUpkeepWords()
  const { t, date, due } = words
  const api = useApi()
  const base = useBase()
  const office = useOffice()
  const about = ABOUT[m.kind]
  const licences = useQuery(api.assets.licences.queryOptions(undefined, { enabled: Boolean(about) }))
  const papers = about ? (licences.data?.items ?? []).filter((l) => about.test(l.title)).slice(0, 3) : []
  const { contract } = m
  const facts: [ReactNode, ReactNode][] = [
    [t('Make', 'कंपनी'), [m.make, m.model].filter(Boolean).join(' ')],
    [t('Serial number', 'सीरियल नंबर'), m.serial && <span className="t-num">{m.serial}</span>],
    [t('In use since', 'कब से'), m.installedOn && date(m.installedOn).split(', ').pop()],
    [t('Warranty', 'वारंटी'), m.warrantyTill && (m.inWarranty ? <span className="text-go-text">{t(`till ${date(m.warrantyTill).split(', ').pop()}`, `${date(m.warrantyTill).split(', ').pop()} तक`)}</span> : <span className="text-ink-2">{t(`ended ${date(m.warrantyTill).split(', ').pop()}`, `${date(m.warrantyTill).split(', ').pop()} को खत्म`)}</span>)],
  ]
  const line = 'flex min-h-16 items-center gap-3 px-4 py-3'
  return (
    <Section title={t('Company and papers', 'कंपनी और कागज़')}>
      <div className="card ruled overflow-clip">
        {m.vendor ? (
          <div className={line}>
            <span className="min-w-0 flex-1">
              {office ? (
                <Link to={`${base}/vendors?id=${m.vendorId}`} viewTransition onClick={() => goto('push')} className="font-[680] leading-snug underline decoration-slab-2 decoration-2 underline-offset-4 hover:decoration-enamel-text">{m.vendor}</Link>
              ) : (
                <span className="block font-[680] leading-snug">{m.vendor}</span>
              )}
              {m.vendorContact && <span className="block text-ink-2 t-label">{t(`Ask for ${m.vendorContact}`, `${m.vendorContact} से बात करें`)}</span>}
              {m.contractTo && contract.state && <span className={cx('block t-label', contract.state === 'ok' ? 'text-ink-2' : contract.state === 'soon' ? 'font-[640] text-bay-text' : 'font-[640] text-stop-text')}>{contract.state === 'expired' ? t(`Contract ended ${date(m.contractTo)}`, `कॉन्ट्रैक्ट ${date(m.contractTo)} को खत्म`) : t(`Contract till ${date(m.contractTo).split(', ').pop()}`, `कॉन्ट्रैक्ट ${date(m.contractTo).split(', ').pop()} तक`)}</span>}
            </span>
            <RingButton phone={m.vendorPhone} name={m.vendor} className="!size-14" />
          </div>
        ) : (
          <p className={cx(line, 'text-ink-2')}>{t('Our own crew looks after it', 'इसकी देखरेख हमारी टीम करती है')}</p>
        )}
        {papers.map((l) => {
          const say = l.state === 'expired' ? t(`Ended ${date(l.expiresOn)}`, `${date(l.expiresOn)} को खत्म`) : t(`Ends ${date(l.expiresOn).split(', ').pop()}, ${due(l.daysLeft)}`, `${date(l.expiresOn).split(', ').pop()} तक, ${due(l.daysLeft)}`)
          const inner = (
            <>
              <Certificate size={26} weight="duotone" className="shrink-0 text-ink-2" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-[620] leading-snug">{l.title}</span>
                <span className={cx('block t-label', l.state === 'ok' ? 'text-ink-2' : l.state === 'soon' ? 'font-[640] text-bay-text' : 'font-[640] text-stop-text')}>{say}</span>
              </span>
              {office && <CaretRight size={16} weight="bold" className="shrink-0 text-ink-3" aria-hidden />}
            </>
          )
          return office ? <Link key={l.id} to={`${base}/licences?id=${l.id}`} viewTransition onClick={() => goto('push')} className={cx(line, 'hover:bg-slab/50 active:bg-slab')}>{inner}</Link> : <div key={l.id} className={line}>{inner}</div>
        })}
        {facts.some(([, v]) => v) && <div className="px-4 py-4"><Facts items={facts} /></div>}
      </div>
    </Section>
  )
}
