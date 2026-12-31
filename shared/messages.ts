import { rupees } from './money'
import { helperLabels, type HelperKind, type SosKind, type VisitKind } from './visits'

/** Every message the app sends on its own, in both languages, in one place. */
export interface Message {
  title: string
  body: string
}
type Both = { en: Message; hi: Message }

const visitHi: Record<VisitKind, string> = { guest: 'मेहमान', delivery: 'डिलीवरी', cab: 'कैब', service: 'सर्विस', child_exit: 'बच्चा' }
const sosEn: Record<SosKind, string> = { medical: 'Medical help', fire: 'Fire', security: 'Security', lift: 'Stuck in lift', other: 'Help' }
const sosHi: Record<SosKind, string> = { medical: 'मेडिकल मदद', fire: 'आग', security: 'सुरक्षा', lift: 'लिफ्ट में फंसे', other: 'मदद' }

export const messages = {
  visit_ring: (p: { kind: VisitKind; name: string; company: string; unit: string; gate: string }): Both => {
    const who = p.company ? `${p.company}, ${p.name}` : p.name
    return p.kind === 'child_exit'
      ? {
          en: { title: `${p.name} wants to go out alone`, body: `${p.gate}. Allow it?` },
          hi: { title: `${p.name} अकेले बाहर जाना चाहता है`, body: `${p.gate}. जाने दें?` },
        }
      : {
          en: { title: `${who} is at the gate`, body: `For ${p.unit}, ${p.gate}. Let them in?` },
          hi: { title: `गेट पर ${visitHi[p.kind]}: ${who}`, body: `${p.unit}, ${p.gate}. अंदर आने दें?` },
        }
  },
  visit_inside: (p: { name: string; unit: string }): Both => ({
    en: { title: `${p.name} has come in`, body: `On the way to ${p.unit}.` },
    hi: { title: `${p.name} अंदर आ गए हैं`, body: `${p.unit} की ओर आ रहे हैं।` },
  }),
  parcel_in: (p: { courier: string; pieces: number; unit: string; code: string }): Both => ({
    en: { title: `${p.courier} parcel at the gate`, body: `${p.pieces === 1 ? '1 piece' : `${p.pieces} pieces`} for ${p.unit}. Collection code ${p.code}.` },
    hi: { title: `गेट पर ${p.courier} का पार्सल`, body: `${p.unit} के लिए ${p.pieces} पीस। कोड ${p.code}.` },
  }),
  helper_in: (p: { name: string; kind: HelperKind }): Both => ({
    en: { title: `${p.name} has come in`, body: `${helperLabels[p.kind]}, checked in at the gate.` },
    hi: { title: `${p.name} आ गए हैं`, body: 'गेट पर हाज़िरी लग गई है।' },
  }),
  sos: (p: { kind: SosKind; name: string; unit: string; drill: boolean }): Both => ({
    en: { title: `${p.drill ? 'DRILL: ' : 'SOS: '}${sosEn[p.kind]} at ${p.unit}`, body: `${p.name} needs help now.` },
    hi: { title: `${p.drill ? 'अभ्यास: ' : 'SOS: '}${p.unit} पर ${sosHi[p.kind]}`, body: `${p.name} को अभी मदद चाहिए।` },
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
    en: { title: p.title, body: p.body.slice(0, 140) },
    hi: { title: p.title, body: p.body.slice(0, 140) },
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
    en: { title: p.days < 0 ? `${p.title} has expired` : `${p.title} expires in ${p.days} days`, body: 'Start the renewal.' },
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
} as const

export type MessageKind = keyof typeof messages
export type MessageParams<K extends MessageKind> = Parameters<(typeof messages)[K]>[0]
