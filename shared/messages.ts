import { clip } from './format'
import { rupees } from './money'
import { BACK_REASONS } from './upkeep'
import { helperLabels, type HelperKind, type SosKind, type VisitKind } from './visits'
import { placeHi } from './placeWords'
import { inHindi } from './say'
import { dateHi } from './time'

/** Every message the app sends on its own, in both languages, in one place. */
export interface Message {
  title: string
  body: string
  /**
   * For what can be answered right where it lies: the words on each button, those that stand there once it has been pressed, and the line
   * under them. `lost` and `look` are for an answer that came too late or never arrived.
   */
  answers?: { approve: Answer; deny: Answer; sent: string; lost: string; look: string }
}
interface Answer {
  button: string
  said: string
}
type Both = { en: Message; hi: Message }

const visitHi: Record<VisitKind, string> = { guest: 'मेहमान', delivery: 'डिलीवरी', cab: 'कैब', service: 'सर्विस', child_exit: 'बच्चा' }
/** Whoever gave no name is called by what they are, and that is a word of ours: "Guest" is मेहमान. */
const nameHi = (name: string): string => inHindi(name) ?? name
/** What stands where the question was, once somebody has answered it there. */
const answeredEn = (name: string) => ({ sent: 'The guard has your answer.', lost: `${name}: your answer did not go through`, look: 'There was no connection. Open the app to answer.' })
const answeredHi = (name: string) => ({ sent: 'गार्ड को आपका जवाब मिल गया।', lost: `${nameHi(name)}: आपका जवाब नहीं पहुंचा`, look: 'इंटरनेट नहीं था। ऐप खोलकर जवाब दें।' })
const sosEn: Record<SosKind, string> = { medical: 'Medical help', fire: 'Fire', security: 'Security', lift: 'Stuck in lift', other: 'Help' }
const sosHi: Record<SosKind, string> = { medical: 'मेडिकल मदद', fire: 'आग', security: 'सुरक्षा', lift: 'लिफ्ट में फंसे', other: 'मदद' }

export const messages = {
  visit_ring: (p: { kind: VisitKind; name: string; company: string; unit: string; gate: string }): Both => {
    // Whoever gave no name goes by the company, or by what they are. Neither is said twice.
    const from = p.company && p.company !== p.name ? `${p.company}, ` : ''
    return p.kind === 'child_exit'
      ? {
          en: { title: `${p.name} wants to go out alone`, body: `${p.gate}. Allow it?`, answers: { approve: { button: 'Allow', said: `${p.name} may go out` }, deny: { button: 'No', said: `${p.name} may not go out` }, ...answeredEn(p.name) } },
          hi: { title: `${p.name} को अकेले बाहर जाना है`, body: `${placeHi(p.gate)}. जाने दें?`, answers: { approve: { button: 'जाने दें', said: `${p.name} को बाहर जाने दिया` }, deny: { button: 'नहीं', said: `${p.name} को बाहर नहीं जाने दिया` }, ...answeredHi(p.name) } },
        }
      : {
          en: { title: `${from}${p.name} is at the gate`, body: `For ${p.unit}, ${p.gate}. Let them in?`, answers: { approve: { button: 'Let in', said: `${p.name} may come in` }, deny: { button: 'No', said: `${p.name} may not come in` }, ...answeredEn(p.name) } },
          hi: { title: `गेट पर ${inHindi(p.name) ? '' : `${visitHi[p.kind]}: `}${from}${nameHi(p.name)}`, body: `${p.unit}, ${placeHi(p.gate)}. अंदर आने दें?`, answers: { approve: { button: 'आने दें', said: `${nameHi(p.name)} को आने दिया` }, deny: { button: 'नहीं', said: `${nameHi(p.name)} को अंदर नहीं आने दिया` }, ...answeredHi(p.name) } },
        }
  },
  /** With a `guard`, it was that guard who decided, because no answer came from the flat. A child goes the other way. */
  visit_inside: (p: { name: string; unit: string; guard?: string; kind?: VisitKind }): Both => {
    if (!p.guard)
      return {
        en: { title: `${p.name} has come in`, body: `On the way to ${p.unit}.` },
        hi: { title: `${nameHi(p.name)} अंदर आ गए हैं`, body: `${p.unit} की ओर आ रहे हैं।` },
      }
    const out = p.kind === 'child_exit'
    return {
      en: { title: `${p.name} was let ${out ? 'out' : 'in'} without your answer`, body: `Nobody at ${p.unit} answered, so ${p.guard} decided at the gate. The reason is in the app.` },
      hi: { title: `${nameHi(p.name)} को आपके जवाब के बिना ${out ? 'बाहर जाने' : 'अंदर आने'} दिया गया`, body: `${p.unit} से जवाब नहीं मिला, इसलिए गेट पर ${p.guard} ने फ़ैसला किया। कारण ऐप में लिखा है।` },
    }
  },
  /** For whoever had said yes. Without `by` the flat said it on the phone, and nobody knows who picked that up. */
  visit_overruled: (p: { name: string; kind: VisitKind; unit: string; by: string | null }): Both => {
    const out = p.kind === 'child_exit'
    return {
      en: { title: `${p.by ?? p.unit} said no to ${p.name} after your yes`, body: `The guard was told${p.by ? '' : ' on the phone'} not to let them ${out ? 'out' : 'in'}.` },
      hi: { title: `आपकी हां के बाद ${p.by ?? p.unit} ने ${nameHi(p.name)} को मना किया`, body: `गार्ड को${p.by ? '' : ' फ़ोन पर'} बता दिया गया है कि उन्हें ${out ? 'बाहर न जाने' : 'अंदर न आने'} दें।` },
    }
  },
  parcel_in: (p: { courier: string; pieces: number; unit: string; code: string }): Both => ({
    en: { title: `${p.courier} parcel at the gate`, body: `${p.pieces === 1 ? '1 piece' : `${p.pieces} pieces`} for ${p.unit}. Collection code ${p.code}.` },
    hi: { title: `गेट पर ${p.courier} का पार्सल`, body: `${p.unit} के लिए ${p.pieces} पीस। कोड ${p.code}.` },
  }),
  parcel_waits: (p: { courier: string; pieces: number; unit: string; code: string; days: number }): Both => ({
    en: { title: `${p.courier} parcel, ${p.days === 1 ? 'here since yesterday' : `${p.days} days at the gate`}`, body: `${p.pieces === 1 ? '1 piece' : `${p.pieces} pieces`} for ${p.unit}. Please collect it with code ${p.code}.` },
    hi: { title: `${p.courier} का पार्सल ${p.days === 1 ? 'कल से' : `${p.days} दिन से`} गेट पर है`, body: `${p.unit} के लिए ${p.pieces} पीस। कोड ${p.code} बताकर ले लें।` },
  }),
  helper_in: (p: { name: string; kind: HelperKind }): Both => ({
    en: { title: `${p.name} has come in`, body: `${helperLabels[p.kind]}, checked in at the gate.` },
    hi: { title: `${p.name} आ गए हैं`, body: 'गेट पर हाज़िरी लग गई है।' },
  }),
  // With the name of the society, because a supervisor may have two of them, and an A-101 in each.
  sos: (p: { kind: SosKind; name: string; unit: string; society: string; drill: boolean }): Both => ({
    en: { title: `${p.drill ? 'DRILL: ' : 'SOS: '}${sosEn[p.kind]} at ${p.unit}`, body: `${p.name} needs help now.${p.unit === p.society ? '' : ` ${p.society}`}` },
    hi: { title: `${p.drill ? 'अभ्यास: ' : 'SOS: '}${placeHi(p.unit)} पर ${sosHi[p.kind]}`, body: `${p.name} को अभी मदद चाहिए।${p.unit === p.society ? '' : ` ${p.society}`}` },
  }),
  sos_ack: (p: { by: string }): Both => ({
    en: { title: 'Help is coming', body: `${p.by} has seen your alert and is on it.` },
    hi: { title: 'मदद आ रही है', body: `${p.by} ने आपका अलर्ट देख लिया है।` },
  }),
  ticket_new: (p: { number: number; title: string; where: string }): Both => ({
    en: { title: `New complaint #${p.number}`, body: `${p.title}, ${p.where}` },
    hi: { title: `नई शिकायत #${p.number}`, body: `${p.title}, ${p.where}` },
  }),
  ticket_assigned: (p: { number: number; title: string; where: string }): Both => ({
    en: { title: `New job: ${p.title}`, body: `#${p.number} at ${p.where}` },
    hi: { title: `नया काम: ${p.title}`, body: `#${p.number}, ${p.where}` },
  }),
  ticket_owner: (p: { title: string; name: string }): Both => ({
    en: { title: `${p.name} will handle it`, body: p.title },
    hi: { title: `${p.name} यह काम करेंगे`, body: p.title },
  }),
  ticket_on_the_way: (p: { title: string; name: string }): Both => ({
    en: { title: `${p.name} is on the way`, body: p.title },
    hi: { title: `${p.name} रास्ते में हैं`, body: p.title },
  }),
  ticket_held: (p: { title: string; reason: string }): Both => ({
    en: { title: 'Work is on hold', body: `${p.title}. ${p.reason}` },
    hi: { title: 'काम रुका हुआ है', body: `${p.title}. ${p.reason}` },
  }),
  ticket_resolved: (p: { title: string; name: string }): Both => ({
    en: { title: 'Is it fixed?', body: `${p.name} finished "${p.title}". Please confirm or reopen.` },
    hi: { title: 'क्या काम ठीक हो गया?', body: `${p.name} ने "${p.title}" पूरा किया। कृपया पुष्टि करें।` },
  }),
  ticket_reopened: (p: { number: number; title: string }): Both => ({
    en: { title: `Reopened: ${p.title}`, body: `#${p.number}. The resident says it is not fixed.` },
    hi: { title: `दोबारा खुली: ${p.title}`, body: `#${p.number}. निवासी के अनुसार ठीक नहीं हुआ।` },
  }),
  ticket_comment: (p: { name: string; title: string; note: string }): Both => ({
    en: { title: `${p.name} on "${p.title}"`, body: p.note.slice(0, 120) },
    hi: { title: `${p.name}: "${p.title}"`, body: p.note.slice(0, 120) },
  }),
  ticket_late: (p: { number: number; title: string; where: string; why: string }): Both => ({
    en: { title: `Running late: #${p.number}`, body: `${p.title}, ${p.where}. ${p.why}.` },
    hi: { title: `देरी: #${p.number}`, body: `${p.title}, ${p.where}.` },
  }),
  bill_new: (p: { month: string; amount: number; due: string }): Both => ({
    en: { title: `${p.month} bill: ${rupees(p.amount)}`, body: `Due ${p.due}. Tap to see what it covers.` },
    hi: { title: `${p.month} का बिल: ${rupees(p.amount)}`, body: `अंतिम तारीख ${p.due}.` },
  }),
  bill_reminder: (p: { amount: number; unit: string }): Both => ({
    en: { title: `${rupees(p.amount)} is overdue`, body: `For ${p.unit}. Paying today stops more interest.` },
    hi: { title: `${rupees(p.amount)} बकाया है`, body: `${p.unit} के लिए।` },
  }),
  payment_confirmed: (p: { amount: number; receipt: string }): Both => ({
    en: { title: `${rupees(p.amount)} received`, body: `Receipt ${p.receipt} is ready.` },
    hi: { title: `${rupees(p.amount)} मिल गए`, body: `रसीद ${p.receipt} तैयार है।` },
  }),
  payment_rejected: (p: { amount: number; reason: string }): Both => ({
    en: { title: `We could not match ${rupees(p.amount)}`, body: p.reason },
    hi: { title: `${rupees(p.amount)} का भुगतान नहीं मिला`, body: p.reason },
  }),
  payment_to_check: (p: { amount: number; unit: string }): Both => ({
    en: { title: `Check a payment: ${rupees(p.amount)}`, body: `${p.unit} says it is paid.` },
    hi: { title: `भुगतान जांचें: ${rupees(p.amount)}`, body: `${p.unit}` },
  }),
  notice: (p: { title: string; body: string }): Both => ({
    en: { title: p.title, body: clip(p.body, 140) },
    hi: { title: p.title, body: clip(p.body, 140) },
  }),
  poll_new: (p: { question: string }): Both => ({
    en: { title: 'Your flat has a vote', body: p.question },
    hi: { title: 'आपके फ्लैट का एक वोट है', body: p.question },
  }),
  booking: (p: { amenity: string; when: string; state: 'confirmed' | 'rejected' | 'cancelled' }): Both => ({
    en: { title: `${p.amenity} booking ${p.state === 'rejected' ? 'declined' : p.state}`, body: p.when },
    hi: { title: `${p.amenity} बुकिंग: ${p.state === 'confirmed' ? 'पक्की' : 'रद्द'}`, body: p.when },
  }),
  leave_decided: (p: { ok: boolean; when: string }): Both => ({
    en: { title: p.ok ? 'Leave approved' : 'Leave not approved', body: p.when },
    hi: { title: p.ok ? 'छुट्टी मंज़ूर' : 'छुट्टी मंज़ूर नहीं हुई', body: p.when },
  }),
  leave_asked: (p: { name: string; when: string }): Both => ({
    en: { title: `${p.name} asked for leave`, body: p.when },
    hi: { title: `${p.name} ने छुट्टी मांगी`, body: p.when },
  }),
  resident_waiting: (p: { name: string; unit: string }): Both => ({
    en: { title: `${p.name} wants to join ${p.unit}`, body: 'Check and approve in People.' },
    hi: { title: `${p.name}, ${p.unit}`, body: 'कृपया जांच कर मंज़ूर करें।' },
  }),
  resident_approved: (p: { society: string }): Both => ({
    en: { title: `Welcome to ${p.society}`, body: 'Your flat is linked. Everything is open to you now.' },
    hi: { title: `${p.society} में स्वागत है`, body: 'आपका फ्लैट जुड़ गया है।' },
  }),
  kudos: (p: { name: string; note: string }): Both => ({
    en: { title: `${p.name} says thank you`, body: p.note },
    hi: { title: `${p.name} ने धन्यवाद कहा`, body: p.note },
  }),
  wellbeing: (p: { count: number }): Both => ({
    en: { title: `${p.count} ${p.count === 1 ? 'resident has' : 'residents have'} not checked in`, body: 'Please call them now.' },
    hi: { title: `${p.count} निवासियों ने हाज़िरी नहीं दी`, body: 'कृपया अभी फ़ोन करें।' },
  }),
  licence: (p: { title: string; days: number }): Both => ({
    en: { title: p.days < 0 ? `${p.title} has expired` : `${p.title} expires in ${p.days} ${p.days === 1 ? 'day' : 'days'}`, body: 'Start the renewal.' },
    hi: { title: `${p.title}: ${p.days < 0 ? 'समाप्त' : `${p.days} दिन बाकी`}`, body: 'नवीनीकरण शुरू करें।' },
  }),
  expense_waiting: (p: { title: string; amount: number }): Both => ({
    en: { title: `Approve ${rupees(p.amount)}?`, body: p.title },
    hi: { title: `${rupees(p.amount)} मंज़ूर करें?`, body: p.title },
  }),
  low_score: (p: { score: number; unit: string }): Both => ({
    en: { title: `${p.unit} scored us ${p.score} out of 10`, body: 'Call them back and find out why.' },
    hi: { title: `${p.unit} ने ${p.score}/10 दिया`, body: 'कृपया फ़ोन करके कारण जानें।' },
  }),
  sos_ack_drill: (p: { by: string }): Both => ({
    en: { title: 'DRILL: Help is coming', body: `${p.by} has seen the practice alert and is on it.` },
    hi: { title: 'अभ्यास: मदद आ रही है', body: `${p.by} ने अभ्यास का अलर्ट देख लिया है।` },
  }),
  sos_back: (p: { by: string; drill: boolean }): Both => ({
    en: { title: `${p.drill ? 'DRILL: ' : ''}${p.by} cannot come`, body: p.drill ? 'Everyone has been alerted again.' : 'Everyone has been alerted again. Please phone for help as well.' },
    hi: { title: `${p.drill ? 'अभ्यास: ' : ''}${p.by} नहीं आ पा रहे`, body: p.drill ? 'सबको फिर से खबर दी गई है।' : 'सबको फिर से खबर दी गई है। मदद के लिए फ़ोन भी करें।' },
  }),
  sos_over: (p: { unit: string; outcome: string; drill: boolean; falseAlarm: boolean }): Both => ({
    en: { title: `${p.drill ? 'DRILL: ' : ''}${p.falseAlarm ? 'False alarm' : 'SOS over'} at ${p.unit}`, body: p.outcome },
    hi: { title: `${p.drill ? 'अभ्यास: ' : ''}${placeHi(p.unit)} पर ${p.falseAlarm ? 'गलत अलार्म था' : 'SOS खत्म हुआ'}`, body: inHindi(p.outcome) ?? p.outcome },
  }),
  ticket_nobody: (p: { number: number; title: string; where: string }): Both => ({
    en: { title: `Nobody is free for #${p.number}`, body: `${p.title}, ${p.where}. Please assign someone now.` },
    hi: { title: `#${p.number} के लिए अभी कोई नहीं है`, body: `${p.title}, ${p.where}. कृपया अभी किसी को भेजें।` },
  }),
  booking_asked: (p: { unit: string; amenity: string; when: string }): Both => ({
    en: { title: `${p.unit} asked for ${p.amenity}`, body: `${p.when}. Confirm or decline it in Bookings.` },
    hi: { title: `${p.unit} ने ${p.amenity} मांगा है`, body: `${p.when}. कृपया मंज़ूर या मना करें।` },
  }),
  licence_today: (p: { title: string }): Both => ({
    en: { title: `${p.title} expires today`, body: 'Finish the renewal today.' },
    hi: { title: `${p.title} आज समाप्त हो रहा है`, body: 'आज ही नवीनीकरण पूरा करें।' },
  }),
  vendor_contract: (p: { vendor: string; service: string; days: number }): Both => {
    const when = p.days < 0 ? 'has ended' : p.days === 0 ? 'ends today' : `ends in ${p.days} ${p.days === 1 ? 'day' : 'days'}`
    const whenHi = p.days < 0 ? 'खत्म हो गया है' : p.days === 0 ? 'आज खत्म हो रहा है' : `${p.days} दिन में खत्म होगा`
    return {
      en: { title: `The contract with ${p.vendor} ${when}`, body: `${p.service}. Renew it or find another vendor.` },
      hi: { title: `${p.vendor} का कॉन्ट्रैक्ट ${whenHi}`, body: `${p.service}. इसे बढ़ाएं या दूसरा वेंडर देखें।` },
    }
  },
  asset_down: (p: { name: string; place: string; by: string; note: string }): Both => ({
    en: { title: `${p.name} is not working`, body: [p.place, p.note, `Reported by ${p.by}.`].filter(Boolean).join('. ') },
    hi: { title: `${p.name} बंद है`, body: [p.place, p.note, `${p.by} ने बताया।`].filter(Boolean).join('. ') },
  }),
  /** Somebody stood before a locked door. `what` is the machine or the round, `about` the check and where it is. */
  upkeep_back: (p: { by: string; what: string; about: string; reason: string }): Both => {
    const reason = p.reason.replace(/[.।\s]+$/, '')
    const reasonHi = BACK_REASONS.find(([en]) => en === reason)?.[1] ?? reason
    return {
      en: { title: `${p.by} cannot do this check: ${p.what}`, body: [reason, p.about, 'Please decide what happens now.'].filter(Boolean).join('. ') },
      hi: { title: `${p.by} यह जांच नहीं कर पाएंगे: ${p.what}`, body: [reasonHi && `${reasonHi}।`, p.about && `${p.about}.`, 'कृपया तय करें कि अब क्या करना है।'].filter(Boolean).join(' ') },
    }
  },
  /** A check that had come back is wanted after all: from whoever could not do it (`again`), or from somebody else. `on` is its day, when that is still to come. */
  upkeep_given: (p: { by: string; what: string; about: string; again: boolean; on: string }): Both => ({
    en: { title: p.again ? `Back on your list: ${p.what}` : `A check for you: ${p.what}`, body: [p.about, `${p.by} asks for it ${p.on ? `on ${p.on}` : 'today'}.`].filter(Boolean).join('. ') },
    hi: { title: p.again ? `फिर आपकी सूची में: ${p.what}` : `आपके लिए जांच: ${p.what}`, body: [p.about, `${p.by} ने ${p.on ? `${dateHi(p.on)} को` : 'आज'} करने को कहा है।`].filter(Boolean).join('. ') },
  }),
  jobs_returned: (p: { name: string; count: number }): Both => ({
    en: { title: `${p.count === 1 ? '1 job needs' : `${p.count} jobs need`} someone new`, body: `${p.name} is away. Please assign ${p.count === 1 ? 'it' : 'them'} again.` },
    hi: { title: `${p.count} काम किसी और को ${p.count === 1 ? 'देना है' : 'देने हैं'}`, body: `${p.name} उपलब्ध नहीं हैं। कृपया दोबारा सौंपें।` },
  }),
  role_added: (p: { society: string; role: string; roleHi: string }): Both => ({
    en: { title: `You have a new role at ${p.society}`, body: `${p.role}. Switch to it from your profile.` },
    hi: { title: `${p.society} में आपको नया काम मिला है`, body: `${p.roleHi}. इसे अपनी प्रोफ़ाइल से चुनें।` },
  }),
  shifts_changed: (p: { when: string; whenHi: string }): Both => ({
    en: { title: 'Your shifts have changed', body: p.when },
    hi: { title: 'आपकी शिफ्ट बदल गई है', body: p.whenHi },
  }),
  attendance_marked: (p: { by: string; day: string; status: string; statusHi: string }): Both => ({
    en: { title: `You are marked ${p.status} for ${p.day}`, body: `By ${p.by}. Talk to them if this is not right.` },
    hi: { title: `${p.day}: ${p.statusHi}`, body: `${p.by} ने हाज़िरी में लिखा है। गलत हो तो उनसे बात करें।` },
  }),
  permit_asked: (p: { what: string; whatHi: string; unit: string; when: string }): Both => ({
    en: { title: `${p.what}: ${p.unit} asks for a permit`, body: `${p.when}. Please approve or decline it.` },
    hi: { title: `${p.whatHi}: ${p.unit}`, body: `${p.when}. कृपया मंज़ूर या मना करें।` },
  }),
  permit_decided: (p: { what: string; whatHi: string; ok: boolean; when: string; code: string; note: string }): Both => ({
    en: { title: `${p.what}: ${p.ok ? 'approved' : 'not approved'}`, body: p.ok ? [`${p.when}. Show code ${p.code} at the gate.`, p.note].filter(Boolean).join(' ') : p.note },
    hi: { title: `${p.whatHi}: ${p.ok ? 'मंज़ूर हो गया' : 'मंज़ूर नहीं हुआ'}`, body: p.ok ? [`${p.when}. गेट पर कोड ${p.code} दिखाएं।`, p.note].filter(Boolean).join(' ') : p.note },
  }),
  incident_new: (p: { kind: string; kindHi: string; title: string; place: string; by: string; high: boolean }): Both => ({
    en: { title: `${p.high ? 'Serious: ' : ''}${p.kind}. ${p.title}`, body: [p.place, `Reported by ${p.by}.`].filter(Boolean).join('. ') },
    hi: { title: `${p.high ? 'गंभीर: ' : ''}${p.kindHi}. ${p.title}`, body: [p.place, `${p.by} ने बताया।`].filter(Boolean).join('. ') },
  }),
  incident_closed: (p: { title: string; resolution: string }): Both => ({
    en: { title: `Closed: ${p.title}`, body: p.resolution },
    hi: { title: `मामला बंद हुआ: ${p.title}`, body: p.resolution },
  }),
  patrol_problem: (p: { place: string; note: string; by: string }): Both => ({
    en: { title: `Problem at ${p.place}`, body: `${p.by} on patrol: ${p.note}` },
    hi: { title: `${p.place} पर दिक्कत`, body: `गश्त पर ${p.by}: ${p.note}` },
  }),
  ticket_declined: (p: { number: number; title: string; name: string; note: string }): Both => ({
    en: { title: `${p.name} cannot take #${p.number}`, body: `${p.title}. ${p.note || 'Please assign someone else.'}` },
    hi: { title: `${p.name} #${p.number} नहीं कर पाएंगे`, body: `${p.title}. ${p.note || 'कृपया किसी और को दें।'}` },
  }),
  /** `to` is who has the job now; empty when it was cancelled. */
  ticket_released: (p: { number: number; title: string; to: string }): Both => ({
    en: { title: `You need not go: ${p.title}`, body: p.to ? `#${p.number} is now with ${p.to}.` : `#${p.number} was cancelled.` },
    hi: { title: `अब जाने की ज़रूरत नहीं: ${p.title}`, body: p.to ? `#${p.number} अब ${p.to} के पास है।` : `#${p.number} रद्द हो गई है।` },
  }),
  ticket_resumed: (p: { number: number; title: string }): Both => ({
    en: { title: `Off hold: ${p.title}`, body: `#${p.number} can go on now.` },
    hi: { title: `काम फिर शुरू करें: ${p.title}`, body: `#${p.number} अब रुकी हुई नहीं है।` },
  }),
  ticket_urgent: (p: { number: number; title: string; where: string }): Both => ({
    en: { title: `Now an emergency: #${p.number}`, body: `${p.title}, ${p.where}` },
    hi: { title: `अब इमरजेंसी: #${p.number}`, body: `${p.title}, ${p.where}` },
  }),
  ticket_closed: (p: { title: string; how: 'code' | 'office' | 'silence'; days: number }): Both => ({
    en: { title: `Closed: ${p.title}`, body: `${{ code: 'Closed with your code.', office: 'The office closed it.', silence: 'We did not hear from you, so it closed by itself.' }[p.how]} Not fixed? You can reopen it for ${p.days} ${p.days === 1 ? 'day' : 'days'}.` },
    hi: { title: `शिकायत बंद: ${p.title}`, body: `${{ code: 'आपके कोड से बंद हुई।', office: 'ऑफिस ने बंद की।', silence: 'आपका जवाब नहीं मिला, इसलिए अपने आप बंद हो गई।' }[p.how]} ठीक नहीं हुआ? ${p.days} दिन तक दोबारा खोल सकते हैं।` },
  }),
  ticket_cancelled: (p: { title: string; note: string }): Both => ({
    en: { title: `Cancelled: ${p.title}`, body: p.note },
    hi: { title: `रद्द: ${p.title}`, body: p.note },
  }),
  ticket_fixed: (p: { title: string; where: string }): Both => ({
    en: { title: `Fixed: ${p.title}`, body: `${p.where}. You asked to hear about this one.` },
    hi: { title: `ठीक हो गया: ${p.title}`, body: `${p.where}. आपने इसकी खबर मांगी थी।` },
  }),
  ticket_reminder: (p: { number: number; title: string; where: string; name: string }): Both => ({
    en: { title: `Reminder: ${p.title}`, body: `${p.name} is still waiting. #${p.number}, ${p.where}.` },
    hi: { title: `रिमाइंडर: ${p.title}`, body: `${p.name} अभी भी इंतज़ार में हैं। #${p.number}, ${p.where}.` },
  }),
  bill_covered: (p: { month: string; amount: number }): Both => ({
    en: { title: `${p.month} bill: ${rupees(p.amount)}, already paid`, body: 'We used your advance. There is nothing to pay.' },
    hi: { title: `${p.month} का बिल: ${rupees(p.amount)}, भुगतान हो गया`, body: 'आपके एडवांस से भर दिया गया है। कुछ देना नहीं है।' },
  }),
  bill_cancelled: (p: { month: string; amount: number; reason: string }): Both => ({
    en: { title: `${p.month} bill of ${rupees(p.amount)} is cancelled`, body: p.reason },
    hi: { title: `${p.month} का ${rupees(p.amount)} का बिल रद्द हो गया`, body: p.reason },
  }),
  payment_reversed: (p: { amount: number; cheque: boolean; reason: string }): Both => ({
    en: { title: p.cheque ? `Your cheque for ${rupees(p.amount)} came back` : `A payment of ${rupees(p.amount)} was taken off your account`, body: p.reason },
    hi: { title: p.cheque ? `आपका ${rupees(p.amount)} का चेक वापस आ गया` : `${rupees(p.amount)} का भुगतान आपके खाते से हटाया गया`, body: p.reason },
  }),
  charge_added: (p: { label: string; amount: number }): Both => ({
    en: { title: `${rupees(p.amount)} will be on your next bill`, body: p.label },
    hi: { title: `आपके अगले बिल में ${rupees(p.amount)} जुड़ेंगे`, body: p.label },
  }),
  rate_change: (p: { month: string; before: string; after: string; reason: string }): Both => ({
    en: { title: `Upkeep will be ${p.after} a sq ft from ${p.month}`, body: `It is ${p.before} now. ${p.reason}` },
    hi: { title: `${p.month} से रखरखाव ${p.after} प्रति वर्ग फुट होगा`, body: `अभी ${p.before} है। ${p.reason}` },
  }),
  expense_decided: (p: { title: string; amount: number; ok: boolean; reason: string }): Both => ({
    en: { title: `${rupees(p.amount)} ${p.ok ? 'approved' : 'not approved'}`, body: [p.title, p.reason].filter(Boolean).join('. ') },
    hi: { title: `${rupees(p.amount)} ${p.ok ? 'मंज़ूर हो गए' : 'मंज़ूर नहीं हुए'}`, body: [p.title, p.reason].filter(Boolean).join('. ') },
  }),
  resident_declined: (p: { unit: string; reason: string }): Both => ({
    en: { title: `We could not link you to ${p.unit}`, body: p.reason },
    hi: { title: `आपको ${p.unit} से नहीं जोड़ा जा सका`, body: p.reason },
  }),
  flat_let: (p: { unit: string; tenant: string }): Both => ({
    en: { title: `${p.unit} is now let to ${p.tenant}`, body: 'Gate alerts go to them. Bills still come to you.' },
    hi: { title: `${p.unit} अब ${p.tenant} को किराए पर दिया गया है`, body: 'गेट की सूचनाएं अब उन्हें मिलेंगी। बिल आपको ही मिलते रहेंगे।' },
  }),
  moved_out: (p: { unit: string }): Both => ({
    en: { title: `${p.unit} has finished moving out`, body: 'Update who lives there, so the old family stops getting its gate alerts.' },
    hi: { title: `${p.unit} का सामान जा चुका है`, body: 'वहां रहने वालों की जानकारी बदलें, ताकि पुराने परिवार को गेट के अलर्ट न जाएं।' },
  }),
} as const

export type MessageKind = keyof typeof messages
export type MessageParams<K extends MessageKind> = Parameters<(typeof messages)[K]>[0]
