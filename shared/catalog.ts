import type { Priority } from './tickets'

/** What the crew can do. A complaint's category asks for one of these. */
export const SKILLS = {
  electrician: { en: 'Electrician', hi: 'इलेक्ट्रीशियन' },
  plumber: { en: 'Plumber', hi: 'प्लंबर' },
  carpenter: { en: 'Carpenter', hi: 'बढ़ई' },
  mason: { en: 'Mason and painter', hi: 'राजमिस्त्री' },
  lift: { en: 'Lift technician', hi: 'लिफ्ट तकनीशियन' },
  housekeeping: { en: 'Housekeeping', hi: 'सफ़ाई' },
  gardener: { en: 'Gardener', hi: 'माली' },
  plant: { en: 'Plant operator', hi: 'प्लांट ऑपरेटर' },
  pest: { en: 'Pest control', hi: 'पेस्ट कंट्रोल' },
  multi_skill: { en: 'Multi-skilled technician', hi: 'मल्टी स्किल' },
} as const
export type Skill = keyof typeof SKILLS

export interface SubCategory {
  id: string
  en: string
  hi: string
  priority: Priority
  /** Usual labour charge inside a flat, in paise. Parts are extra. Nothing is charged in common areas. */
  labourPaise?: number
}

export interface Category {
  id: string
  en: string
  hi: string
  skill: Skill
  /** Where it can happen. */
  where: 'home' | 'common' | 'both'
  subs: SubCategory[]
}

const s = (id: string, en: string, hi: string, priority: Priority = 'normal', labourPaise?: number): SubCategory => ({ id, en, hi, priority, labourPaise })

export const CATEGORIES: Category[] = [
  {
    id: 'electrical', en: 'Electrical', hi: 'बिजली', skill: 'electrician', where: 'both',
    subs: [
      s('sparking', 'Sparking or shock', 'चिंगारी या करंट', 'emergency'),
      s('no_power', 'No power in the flat', 'फ्लैट में बिजली नहीं', 'high'),
      s('switch', 'Switch, socket or MCB', 'स्विच, सॉकेट या एमसीबी', 'normal', 100_00),
      s('light', 'Light not working', 'लाइट खराब', 'normal', 80_00),
      s('fan', 'Fan or exhaust', 'पंखा या एग्जॉस्ट', 'normal', 150_00),
      s('geyser', 'Geyser', 'गीज़र', 'normal', 200_00),
      s('bell', 'Doorbell or intercom', 'डोरबेल या इंटरकॉम', 'low', 80_00),
    ],
  },
  {
    id: 'plumbing', en: 'Plumbing', hi: 'प्लंबिंग', skill: 'plumber', where: 'both',
    subs: [
      s('burst', 'Pipe burst or flooding', 'पाइप फटा या पानी भर गया', 'emergency'),
      s('no_water', 'No water', 'पानी नहीं आ रहा', 'high'),
      s('blocked', 'Drain or toilet blocked', 'नाली या टॉयलेट जाम', 'high', 150_00),
      s('leak', 'Leaking tap or pipe', 'नल या पाइप टपक रहा', 'normal', 120_00),
      s('flush', 'Flush not working', 'फ्लश खराब', 'normal', 120_00),
      s('fitting', 'Fit or replace a fixture', 'नया नल या फिटिंग', 'low', 200_00),
    ],
  },
  {
    id: 'carpentry', en: 'Carpentry', hi: 'बढ़ईगिरी', skill: 'carpenter', where: 'both',
    subs: [
      s('lock', 'Door lock or handle', 'दरवाज़े का ताला या हैंडल', 'high', 150_00),
      s('door', 'Door or window stuck', 'दरवाज़ा या खिड़की अटकी', 'normal', 150_00),
      s('glass', 'Broken glass', 'टूटा शीशा', 'normal', 150_00),
      s('cabinet', 'Cabinet or hinge', 'कैबिनेट या कब्ज़ा', 'low', 150_00),
    ],
  },
  {
    id: 'civil', en: 'Walls and seepage', hi: 'दीवार और सीलन', skill: 'mason', where: 'both',
    subs: [
      s('seepage', 'Damp or seepage', 'सीलन', 'normal'),
      s('tiles', 'Loose or broken tiles', 'टाइल टूटी', 'low'),
      s('plaster', 'Cracks or plaster', 'दरार या प्लास्टर', 'low'),
      s('paint', 'Paint peeling', 'पेंट उखड़ रहा', 'low'),
    ],
  },
  {
    id: 'lift', en: 'Lift', hi: 'लिफ्ट', skill: 'lift', where: 'common',
    subs: [
      s('trapped', 'Someone is stuck inside', 'कोई लिफ्ट में फंसा है', 'emergency'),
      s('stopped', 'Lift not working', 'लिफ्ट बंद है', 'high'),
      s('noise', 'Jerks or strange noise', 'झटके या आवाज़', 'normal'),
      s('panel', 'Button, light or fan', 'बटन, लाइट या पंखा', 'normal'),
    ],
  },
  {
    id: 'cleaning', en: 'Cleaning', hi: 'सफ़ाई', skill: 'housekeeping', where: 'common',
    subs: [
      s('garbage', 'Garbage not collected', 'कूड़ा नहीं उठा', 'normal'),
      s('lobby', 'Lobby or stairs dirty', 'लॉबी या सीढ़ी गंदी', 'normal'),
      s('basement', 'Basement or parking', 'बेसमेंट या पार्किंग', 'low'),
      s('spill', 'Spill or broken glass', 'कुछ गिरा या टूटा', 'high'),
    ],
  },
  {
    id: 'common_power', en: 'Common lights and backup', hi: 'कॉमन लाइट और बैकअप', skill: 'electrician', where: 'common',
    subs: [
      s('dark', 'Area is dark', 'अंधेरा है', 'normal'),
      s('backup', 'No power backup', 'बैकअप नहीं चल रहा', 'high'),
      s('wires', 'Open or hanging wires', 'खुले तार', 'emergency'),
    ],
  },
  {
    id: 'water', en: 'Water supply', hi: 'पानी की सप्लाई', skill: 'plant', where: 'common',
    subs: [
      s('tower_dry', 'Whole tower has no water', 'पूरे टावर में पानी नहीं', 'high'),
      s('dirty', 'Dirty or smelly water', 'गंदा या बदबूदार पानी', 'high'),
      s('pressure', 'Low pressure', 'कम प्रेशर', 'normal'),
      s('sewage', 'Sewage overflow', 'सीवर ओवरफ्लो', 'high'),
    ],
  },
  {
    id: 'garden', en: 'Garden and play area', hi: 'बगीचा और खेल क्षेत्र', skill: 'gardener', where: 'common',
    subs: [
      s('play', 'Broken play equipment', 'टूटा झूला', 'high'),
      s('tree', 'Fallen branch or overgrown', 'गिरी डाल या झाड़ी', 'normal'),
      s('lawn', 'Lawn or plants', 'लॉन या पौधे', 'low'),
    ],
  },
  {
    id: 'pest', en: 'Pests', hi: 'कीड़े-मकोड़े', skill: 'pest', where: 'both',
    subs: [
      s('cockroach', 'Cockroaches or ants', 'कॉकरोच या चींटी', 'normal'),
      s('termite', 'Termites', 'दीमक', 'normal'),
      s('rats', 'Rats', 'चूहे', 'normal'),
      s('mosquito', 'Mosquitoes', 'मच्छर', 'low'),
      s('bees', 'Bees or wasps', 'मधुमक्खी', 'high'),
    ],
  },
  {
    id: 'security', en: 'Security and parking', hi: 'सुरक्षा और पार्किंग', skill: 'multi_skill', where: 'common',
    subs: [
      s('wrong_parking', 'Someone is in my slot', 'मेरी जगह गाड़ी खड़ी है', 'normal'),
      s('camera', 'Camera or barrier fault', 'कैमरा या बैरियर खराब', 'normal'),
      s('guard', 'Guard conduct', 'गार्ड का व्यवहार', 'normal'),
      s('noise', 'Noise or disturbance', 'शोर', 'normal'),
    ],
  },
  {
    id: 'other', en: 'Something else', hi: 'कुछ और', skill: 'multi_skill', where: 'both',
    subs: [
      s('billing', 'Question about a bill', 'बिल का सवाल', 'low'),
      s('app', 'Problem with this app', 'ऐप में दिक्कत', 'low'),
      s('other', 'Anything else', 'कुछ और', 'normal'),
    ],
  },
]

const byId = new Map(CATEGORIES.map((c) => [c.id, c]))
export const categoryOf = (id: string): Category => byId.get(id) ?? byId.get('other')!
export const subOf = (category: string, sub: string): SubCategory | undefined => categoryOf(category).subs.find((x) => x.id === sub)
const kinds = new Map(CATEGORIES.flatMap((c) => c.subs.map((x) => [x.en, x.hi])))
/** A complaint that was never given a name of its own goes by its kind, and that name has a Hindi side. Nothing for what people wrote themselves. */
export const kindHi = (title: string): string | undefined => kinds.get(title)
/** What kind of trouble it is, in Hindi, whatever its name. "Anything else" would say nothing. */
export const troubleHi = (category: string, sub: string): string | undefined => (sub === 'other' ? undefined : subOf(category, sub)?.hi)

/** Minutes. `always` runs round the clock; the rest only counts between 8 am and 8 pm. */
export const SLA: Record<Priority, { respond: number; resolve: number; always: boolean }> = {
  emergency: { respond: 10, resolve: 60, always: true },
  high: { respond: 30, resolve: 240, always: true },
  normal: { respond: 240, resolve: 1440, always: false },
  low: { respond: 720, resolve: 2880, always: false },
}
/** Working minutes in a day for the clocks that sleep. */
export const WORK_FROM = 8 * 60
export const WORK_TO = 20 * 60

export const HOLD_REASONS = [
  { id: 'part', en: 'Waiting for a part', hi: 'पुर्ज़ा आना बाकी है' },
  { id: 'resident', en: 'Nobody at home', hi: 'घर पर कोई नहीं' },
  { id: 'vendor', en: 'Waiting for the vendor', hi: 'वेंडर का इंतज़ार' },
  { id: 'approval', en: 'Waiting for approval', hi: 'मंज़ूरी बाकी है' },
] as const
export type HoldReason = (typeof HOLD_REASONS)[number]['id']

export const DELIVERY_COMPANIES = ['Amazon', 'Flipkart', 'Swiggy', 'Zomato', 'Blinkit', 'Zepto', 'BigBasket', 'Myntra', 'DTDC', 'Blue Dart', 'India Post', 'Other'] as const
export const CAB_COMPANIES = ['Uber', 'Ola', 'Rapido', 'BluSmart', 'inDrive', 'Other'] as const
export const SERVICE_COMPANIES = ['Urban Company', 'Gas agency', 'Internet', 'Courier', 'AC service', 'RO service', 'Other'] as const

/** Trees give each society its colour. The names are the common Indian ones. */
export const TREES = {
  gulmohar: { name: 'Gulmohar', nameHi: 'गुलमोहर', bloom: '#E2452B', leaf: '#4C7A3A' },
  amaltas: { name: 'Amaltas', nameHi: 'अमलतास', bloom: '#F2B61C', leaf: '#6B8F3C' },
  jacaranda: { name: 'Jacaranda', nameHi: 'नीली गुलमोहर', bloom: '#7C6BC9', leaf: '#5B8455' },
  palash: { name: 'Palash', nameHi: 'पलाश', bloom: '#EE6A1F', leaf: '#6E7B45' },
  kachnar: { name: 'Kachnar', nameHi: 'कचनार', bloom: '#D7639F', leaf: '#5F8A54' },
  neem: { name: 'Neem', nameHi: 'नीम', bloom: '#5FA05A', leaf: '#3F7A45' },
  champa: { name: 'Champa', nameHi: 'चंपा', bloom: '#F6DDA0', leaf: '#4F8650' },
  kadamb: { name: 'Kadamb', nameHi: 'कदंब', bloom: '#E9962B', leaf: '#4A7B44' },
} as const
export type TreeId = keyof typeof TREES

/** Steps from ninety days before possession to thirty days after. */
export const HANDOVER_STAGES = [
  { id: 'prepare', label: '90 to 120 days before', dayFrom: -120, steps: [
    { id: 'profile', label: 'Family details collected' },
    { id: 'dues', label: 'Dues and deposit explained' },
    { id: 'meters', label: 'Power and gas connections applied for' },
  ] },
  { id: 'ready', label: '15 days before', dayFrom: -15, steps: [
    { id: 'inspection', label: 'Flat inspected and snags fixed' },
    { id: 'app', label: 'App account created and invite sent' },
    { id: 'parking', label: 'Parking slot allotted' },
  ] },
  { id: 'day', label: 'Possession day', dayFrom: 0, steps: [
    { id: 'keys', label: 'Keys and handover kit given' },
    { id: 'utilities', label: 'Water, power and gas switched on' },
    { id: 'team', label: 'Introduced to the helpdesk and supervisor' },
  ] },
  { id: 'settle', label: 'First 30 days', dayFrom: 1, steps: [
    { id: 'observations', label: 'All observations closed' },
    { id: 'welcome', label: 'Welcomed at a community event' },
    { id: 'call', label: 'Thirty-day call made' },
  ] },
] as const
