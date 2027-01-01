import { categoryOf } from '@shared/catalog'
import { count } from '@shared/money'
import { fmtClock, HOUR, MINUTE } from '@shared/time'
import type { Out } from '@/lib/api'
import type { useWords } from '@/lib/i18n'
import { beforeName, type Period } from './period'

export type DeskReport = Out['reports']['desk']
export type GateReport = Out['reports']['gate']
type Words = ReturnType<typeof useWords>

/** Fewer than this, and a share says more about chance than about the work. */
export const ENOUGH = 5
/** A change smaller than this is not worth a meeting's time. */
const NOTABLE = 4

/** The result first, then what is behind it. Read aloud, the two make sense without a single chart. */
export interface Finding {
  say: string
  why: string
}

export function deskFinding(d: DeskReport, before: DeskReport | undefined, p: Period, w: Words): Finding {
  const { t, lang, length } = w
  if (!d.raised && !d.fixed && !d.late) return { say: t('Nobody complained in this time', 'इस दौरान कोई शिकायत नहीं आई'), why: t('Nothing was raised, fixed or late.', 'न कोई शिकायत आई, न ठीक हुई, न देर हुई।') }
  const was = before && before.fixed >= ENOUGH ? before.onTimePct : null
  const now = d.fixed >= ENOUGH ? d.onTimePct : null
  const change = was !== null && now !== null ? now - was : 0
  const then = beforeName(p, lang)
  const say =
    now === null
      ? t(`${count(d.raised)} ${d.raised === 1 ? 'complaint' : 'complaints'} came in, and ${count(d.fixed)} ${d.fixed === 1 ? 'was' : 'were'} fixed`, `${count(d.raised)} शिकायतें आईं, ${count(d.fixed)} ठीक हुईं`)
      : change <= -NOTABLE
        ? t(`Repairs on time fell to ${now}%, from ${was}% in ${then}`, `समय पर हुए काम ${now}% रह गए, ${then} में ${was}% थे`)
        : change >= NOTABLE
          ? t(`Repairs on time rose to ${now}%, from ${was}% in ${then}`, `समय पर हुए काम ${now}% हो गए, ${then} में ${was}% थे`)
          : t(`${now}% of repairs were on time${was === null ? '' : `, much as in ${then}`}`, `${now}% काम समय पर हुए${was === null ? '' : `, लगभग ${then} जितने`}`)
  const worst = [...d.byCategory].sort((a, b) => b.late - a.late)[0]
  const parts = [
    d.fixed > 0 && d.medianMs !== null && (d.fixed === 1 ? t(`It took ${length(roughly(d.medianMs))}.`, `इसमें ${length(roughly(d.medianMs))} लगे।`) : t(`Half of them were done within ${length(roughly(d.medianMs))}.`, `आधे काम ${length(roughly(d.medianMs))} के अंदर हो गए।`)),
    d.late > 0 && worst && worst.late > 0
      ? t(`${count(d.late)} missed the promised time${d.byCategory.length > 1 && worst.late > 1 ? `, ${count(worst.late)} of them under ${categoryOf(worst.category).en}` : ''}.`, `${count(d.late)} में वादे से देर हुई${d.byCategory.length > 1 && worst.late > 1 ? `, जिनमें ${count(worst.late)} ${categoryOf(worst.category).hi} की थीं` : ''}।`)
      : d.raised > 0 && t('None missed the promised time.', 'किसी में देर नहीं हुई।'),
    d.reopened > 0 && t(`${count(d.reopened)} came back because the problem was still there.`, `${count(d.reopened)} दोबारा खुलीं क्योंकि दिक्कत बनी रही।`),
  ]
  return { say, why: parts.filter(Boolean).join(' ') }
}

export function gateFinding(d: GateReport, before: GateReport | undefined, p: Period, w: Words): Finding {
  const { t, lang, length } = w
  const a = d.answers
  if (!d.entries && !a.asked) return { say: t('Nobody came through the gate in this time', 'इस दौरान गेट से कोई नहीं आया'), why: '' }
  const was = before && before.answers.asked >= ENOUGH ? before.answers.answeredPct : null
  const now = a.asked >= ENOUGH ? a.answeredPct : null
  const change = was !== null && now !== null ? now - was : 0
  const then = beforeName(p, lang)
  const say =
    now === null
      ? t(`${count(d.entries)} ${d.entries === 1 ? 'person' : 'people'} came in`, `${count(d.entries)} लोग अंदर आए`)
      : change <= -NOTABLE
        ? t(`Flats answered ${now}% of the calls from the gate, down from ${was}% in ${then}`, `फ्लैटों ने गेट की ${now}% घंटियों का जवाब दिया, ${then} में ${was}% था`)
        : change >= NOTABLE
          ? t(`Flats answered ${now}% of the calls from the gate, up from ${was}% in ${then}`, `फ्लैटों ने गेट की ${now}% घंटियों का जवाब दिया, ${then} में ${was}% था`)
          : t(`Flats answered ${now}% of the calls from the gate`, `फ्लैटों ने गेट की ${now}% घंटियों का जवाब दिया`)
  const parts = [
    a.medianMs !== null && t(`Half of the answers came within ${length(roughly(a.medianMs))}.`, `आधे जवाब ${length(roughly(a.medianMs))} के अंदर आ गए।`),
    a.overrides ? t(`Guards let ${count(a.overrides)} in without an answer.`, `गार्ड ने ${count(a.overrides)} को बिना जवाब के आने दिया।`) : a.asked > 0 && t('Nobody was let in without an answer.', 'बिना जवाब के किसी को आने नहीं दिया गया।'),
    d.childrenUnasked > 0 && t(`${d.childrenUnasked === 1 ? 'One child was' : `${count(d.childrenUnasked)} children were`} let out without one.`, `${count(d.childrenUnasked)} ${d.childrenUnasked === 1 ? 'बच्चे' : 'बच्चों'} को बिना जवाब के बाहर जाने दिया।`),
    d.busiestHour !== null && t(`The gate is busiest from ${hour(d.busiestHour)} to ${hour(d.busiestHour + 1)}.`, `गेट पर सबसे ज़्यादा भीड़ ${hour(d.busiestHour)} से ${hour(d.busiestHour + 1)} के बीच रहती है।`),
  ]
  return { say, why: parts.filter(Boolean).join(' ') }
}

/** Eight minutes more or less mean nothing on a repair that took most of a day. */
export function roughly(ms: number): number {
  const to = ms >= 36 * HOUR ? 6 * HOUR : ms >= 6 * HOUR ? HOUR : ms >= HOUR ? 5 * MINUTE : ms >= 10 * MINUTE ? MINUTE : 1000
  return Math.round(ms / to) * to
}

/** `7 pm`, which never breaks across two lines. */
export const hour = (h: number): string => fmtClock((h % 24) * 60).replace(':00 ', '\u00a0')
