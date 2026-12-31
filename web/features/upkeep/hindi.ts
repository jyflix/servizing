import { BACK_REASONS } from '@shared/upkeep'

/**
 * Check lists, machines and what is on the shelves are written once, in English, by the office. Most of the crew read Hindi. Everything
 * a ready list can hold is here in both, and what somebody typed by hand stays as it was written.
 */
type Phrase = readonly [en: string, hi: string]

const CHECKS: readonly Phrase[] = [
  // lift
  ['Doors open and close smoothly', 'दरवाज़े आराम से खुलते और बंद होते हैं'],
  ['Alarm and intercom answer', 'अलार्म और इंटरकॉम पर जवाब मिलता है'],
  ['Rescue device brings it to a floor', 'बिजली जाने पर लिफ्ट मंज़िल पर आकर रुकती है'],
  ['Levelling at the ground floor', 'ग्राउंड फ़्लोर पर लेवल का फ़र्क'],
  ['Guide rails greased', 'गाइड रेल पर ग्रीस लगी है'],
  ['Light and fan work inside', 'अंदर लाइट और पंखा चल रहे हैं'],
  // generator
  ['Oil pressure', 'ऑयल प्रेशर'],
  ['Coolant temperature', 'कूलेंट का तापमान'],
  ['Battery', 'बैटरी'],
  ['Diesel in the tank', 'टंकी में डीज़ल'],
  ['Took the load within 15 seconds', '15 सेकंड में लोड उठा लिया'],
  ['No oil or diesel leak', 'तेल या डीज़ल नहीं टपक रहा'],
  // pumps
  ['Delivery pressure', 'पंप का प्रेशर'],
  ['Motor current', 'मोटर का करंट'],
  ['No leak at the seal', 'सील से पानी नहीं टपक रहा'],
  ['Runs without noise', 'बिना आवाज़ के चल रहा है'],
  ['Water level', 'पानी का लेवल'],
  ['No leak at the joints', 'जोड़ों से पानी नहीं टपक रहा'],
  // sewage and water
  ['pH at the outlet', 'आउटलेट पर pH'],
  ['Blower running', 'ब्लोअर चल रहा है'],
  ['No smell at the fence', 'बाहर बदबू नहीं आ रही'],
  ['Sludge level', 'स्लज का लेवल'],
  ['Hardness', 'पानी की हार्डनेस'],
  ['Salt filled', 'नमक भर दिया'],
  // electrical
  ['Oil level', 'तेल का लेवल'],
  ['Oil temperature', 'तेल का तापमान'],
  ['Silica gel is blue', 'सिलिका जेल नीला है'],
  ['No oil leak', 'तेल नहीं टपक रहा'],
  ['Fence is locked', 'जाली पर ताला लगा है'],
  ['All joints tight', 'सभी जोड़ कसे हुए हैं'],
  ['Hottest joint', 'सबसे गर्म जोड़'],
  ['Panel is clean and dry', 'पैनल साफ़ और सूखा है'],
  // fire
  ['Pressure at the hydrant', 'हाइड्रेंट पर प्रेशर'],
  ['Starts by itself when pressure drops', 'प्रेशर गिरने पर अपने आप चलता है'],
  ['Hose boxes complete', 'होज़ बॉक्स में पूरा सामान है'],
  ['Smoke detector, one on each floor', 'हर मंज़िल पर एक स्मोक डिटेक्टर देखा'],
  ['Hooter heard in every tower', 'हर टावर में हूटर सुनाई दिया'],
  ['Battery holds for ten minutes', 'बैटरी दस मिनट चलती है'],
  ['Extinguishers in place and in date', 'आग बुझाने वाले सिलेंडर जगह पर हैं, तारीख ठीक है'],
  // pool
  ['pH', 'पानी का pH'],
  ['Chlorine', 'क्लोरीन'],
  ['Filter washed', 'फ़िल्टर धो दिया'],
  ['Water is clear to the bottom', 'नीचे तक पानी साफ़ दिखता है'],
  // cameras and gates
  ['All cameras show a picture', 'सभी कैमरों में तस्वीर आ रही है'],
  ['Thirty days of recording', 'तीस दिन की रिकॉर्डिंग मौजूद है'],
  ['Clock is right', 'घड़ी का समय सही है'],
  ['Arm goes up and down smoothly', 'डंडा आराम से ऊपर-नीचे होता है'],
  ['Stops when something is under it', 'नीचे कुछ हो तो रुक जाता है'],
  ['Opens by hand when the power fails', 'बिजली जाने पर हाथ से खुलता है'],
  // solar and air conditioning
  ['All panels washed', 'सभी पैनल धो दिए'],
  ['No crack or loose wire', 'कोई दरार या ढीला तार नहीं'],
  ['Inverter light is green', 'इन्वर्टर की लाइट हरी है'],
  ['Filters washed', 'फ़िल्टर धो दिए'],
  ['Cools within ten minutes', 'दस मिनट में ठंडा करने लगता है'],
  ['Drain pipe is clear', 'पानी निकलने का पाइप साफ़ है'],
  // rounds
  ['Terrace tanks and overflow pipes', 'छत की टंकियां और ओवरफ़्लो पाइप'],
  ['Chlorine after filling', 'भरने के बाद क्लोरीन'],
  ['Swings and chains', 'झूले और ज़ंजीरें'],
  ['Slide, no sharp edges', 'फिसलपट्टी पर कोई नुकीला किनारा नहीं'],
  ['Sand is clean', 'रेत साफ़ है'],
  ['Clean and working', 'साफ़ है और चल रहा है'],
]

const TITLES: readonly Phrase[] = [
  ['Weekly test run', 'हफ़्ते का टेस्ट रन'],
  ['Monthly test run', 'महीने का टेस्ट रन'],
  ['Camera round', 'कैमरों की जांच'],
  ['Leak round: risers and terrace pipes', 'लीकेज की जांच: राइज़र और छत के पाइप'],
  ['Weekly check', 'हफ़्ते की जांच'],
  ['Monthly check', 'महीने की जांच'],
  ['Morning check', 'सुबह की जांच'],
  ['Salt and hardness', 'नमक और हार्डनेस'],
  ['Alarm test', 'अलार्म टेस्ट'],
  ['Water pumps: morning check', 'पानी के पंप: सुबह की जांच'],
  ['Tighten and check for heat', 'जोड़ कसना और गर्मी देखना'],
  ['Daily round', 'रोज़ का राउंड'],
  ['Monthly service', 'महीने की सर्विस'],
  ['Overhead tanks: clean and disinfect', 'छत की टंकियां: सफ़ाई और क्लोरीन'],
  ['Play area safety check', 'झूलों की सुरक्षा जांच'],
  ['Water test', 'पानी की जांच'],
  ['Wash the panels', 'पैनल की धुलाई'],
]

/** Said with one tap when something is not right. The English goes on record, because the office reads it on the complaint. */
export const WRONG_TICK: readonly Phrase[] = [
  ['It is leaking', 'टपक रहा है'],
  ['It does not work', 'चल नहीं रहा'],
  ['It makes a noise', 'आवाज़ कर रहा है'],
  ['Something is broken', 'कुछ टूटा है'],
  ['It is loose', 'ढीला है'],
  ['It is dirty', 'गंदा है'],
]
export const WRONG_NUMBER: readonly Phrase[] = [
  ['I read it twice', 'दो बार देखा, यही है'],
  ['The machine was not running', 'मशीन चल नहीं रही थी'],
  ['The meter may be faulty', 'मीटर खराब हो सकता है'],
  ['It is leaking', 'टपक रहा है'],
]
export const WHY_SKIP: readonly Phrase[] = [
  ['It is being repaired', 'मरम्मत चल रही है'],
  ['The room is locked', 'कमरे पर ताला है'],
  ['The company will do it', 'कंपनी वाले करेंगे'],
  ['No power or water today', 'आज बिजली या पानी नहीं'],
  ['Not needed this time', 'इस बार ज़रूरत नहीं'],
]

const known = new Map([...CHECKS, ...TITLES, ...WRONG_TICK, ...WRONG_NUMBER, ...WHY_SKIP, ...BACK_REASONS].map(([en, hi]) => [en.toLowerCase(), hi]))
const PATTERNS: [RegExp, string][] = [
  [/^tower (\w+), both risers$/i, 'टावर $1, दोनों राइज़र पाइप'],
  [/^tower (\w+) tank$/i, 'टावर $1 की टंकी'],
]
/** A check, a title or a reason in Hindi, or the same words when they are somebody's own. */
export function phraseHi(text: string): string {
  const found = known.get(text.trim().toLowerCase())
  if (found) return found
  for (const [re, hi] of PATTERNS) if (re.test(text)) return text.replace(re, hi)
  return text
}

/** Longest first, so that "fire alarm panel" is not read as "fire" and "alarm". */
const NAMES: [RegExp, string][] = [
  [/\bmain electrical panel\b/gi, 'मेन बिजली पैनल'], [/\bfire alarm panel\b/gi, 'फ़ायर अलार्म पैनल'], [/\bcameras and recorder\b/gi, 'कैमरे और रिकॉर्डर'], [/\bair conditioner\b/gi, 'एसी'], [/\bmain gate barrier\b/gi, 'मेन गेट का बैरियर'], [/\bservice gate barrier\b/gi, 'सर्विस गेट का बैरियर'],
  [/\bborewell pump\b/gi, 'बोरवेल पंप'], [/\bwater pump\b/gi, 'पानी का पंप'], [/\bfire pump\b/gi, 'फ़ायर पंप'], [/\bsewage plant\b/gi, 'सीवेज प्लांट'], [/\bwater softener\b/gi, 'वॉटर सॉफ़्टनर'], [/\bpool filter\b/gi, 'पूल का फ़िल्टर'], [/\bsolar panels\b/gi, 'सोलर पैनल'],
  [/\btransformer\b/gi, 'ट्रांसफ़ॉर्मर'], [/\bgenerator\b/gi, 'जनरेटर'], [/\blift\b/gi, 'लिफ्ट'], [/\bbarrier\b/gi, 'बैरियर'], [/\bpump\b/gi, 'पंप'], [/\bmotor\b/gi, 'मोटर'], [/\bpanel\b/gi, 'पैनल'], [/\bfilter\b/gi, 'फ़िल्टर'], [/\bclubhouse\b/gi, 'क्लब हाउस'],
]
const swap = (text: string, list: [RegExp, string][]) => list.reduce((s, [en, hi]) => s.replace(en, hi), text)
/** `Water pump 2` as it is said in Hindi. Its plate still carries the name the office gave it. */
export const nameHi = (name: string): string => swap(name, NAMES)

/** What stands in a store room, and the sizes that go with it. A size nobody has thought of here still reads right: `LED bulb, 12 watt`. */
const ITEMS: [RegExp, string][] = [
  // water
  [/\bbasin waste pipe\b/gi, 'बेसिन का वेस्ट पाइप'], [/\btap washer\b/gi, 'टैप वॉशर'], [/\bangle valve\b/gi, 'एंगल वाल्व'], [/\bball valve\b/gi, 'बॉल वाल्व'], [/\bflush valve\b/gi, 'फ्लश वाल्व'], [/\bhealth faucet\b/gi, 'हेल्थ फ़ॉसेट'], [/\bthread seal tape\b/gi, 'टेफ़लॉन टेप'], [/\bwater pipe\b/gi, 'पानी का पाइप'], [/\bmixer cartridge\b/gi, 'मिक्सर कार्ट्रिज'],
  // power
  [/\bled batten\b/gi, 'LED बैटन'], [/\bled bulb\b/gi, 'LED बल्ब'], [/\btube light\b/gi, 'ट्यूब लाइट'], [/\bfan capacitor\b/gi, 'पंखे का कैपेसिटर'], [/\bfan regulator\b/gi, 'पंखे का रेगुलेटर'], [/\bgeyser thermostat\b/gi, 'गीज़र का थर्मोस्टेट'], [/\bcopper wire\b/gi, 'तांबे का तार'], [/\bswitch\b/gi, 'स्विच'], [/\bsocket\b/gi, 'सॉकेट'],
  // wood, paint and cement
  [/\bsliding door roller\b/gi, 'स्लाइडिंग दरवाज़े का रोलर'], [/\bmortise lock\b/gi, 'मॉर्टिस लॉक'], [/\bdoor handle\b/gi, 'दरवाज़े का हैंडल'], [/\bcupboard hinge\b/gi, 'अलमारी का कब्ज़ा'], [/\bwaterproof sealant\b/gi, 'वॉटरप्रूफ़ सीलेंट'], [/\bwhite cement\b/gi, 'सफ़ेद सीमेंट'], [/\binterior paint\b/gi, 'अंदर का पेंट'],
  // cleaning and plant
  [/\bfloor cleaner\b/gi, 'फ़्लोर क्लीनर'], [/\bgarbage bags?\b/gi, 'कूड़े के बैग'], [/\bchlorine tablets?\b/gi, 'क्लोरीन की गोलियां'], [/\bpump gland packing\b/gi, 'पंप की ग्लैंड पैकिंग'], [/\bgenerator coolant\b/gi, 'जनरेटर का कूलेंट'],
  // sizes and what is left
  [/\bthree quarter inch\b/gi, 'पौन इंच'], [/\bhalf inch\b/gi, 'आधा इंच'], [/\binch\b/gi, 'इंच'], [/\bamp\b/gi, 'एम्पियर'], [/\bwatt\b/gi, 'वॉट'], [/\bset\b/gi, 'सेट'], [/\bkit\b/gi, 'किट'], [/\bwhite\b/gi, 'सफ़ेद'], [/\blarge\b/gi, 'बड़े'], [/\bsmall\b/gi, 'छोटे'],
]
/** `Angle valve, half inch` as it is asked for at the counter. */
export const itemHi = (name: string): string => swap(name, ITEMS)
const COUNTED: Record<string, string> = { pc: 'पीस', metre: 'मीटर', litre: 'लीटर', kg: 'किलो', pack: 'पैकेट', roll: 'रोल', tube: 'ट्यूब' }
/** How it is counted: `3 पीस`, `4 लीटर`. */
export const unitHi = (unit: string): string => COUNTED[unit.trim().toLowerCase()] ?? unit

const RANGE = /^(.*): (-?[\d.]+)( \S+)?, should be (.*)$/
/** The server words a failed check in English: `Oil pressure: 1.2 bar, should be 2 to 5 bar`. */
export function problemHi(text: string): string {
  const number = RANGE.exec(text)
  if (number) {
    const range = number[4]!.replace(/^at least (.*)$/, 'कम से कम $1').replace(/^at most (.*)$/, 'ज़्यादा से ज़्यादा $1').replace(' to ', ' से ')
    return `${phraseHi(number[1]!)}: ${number[2]}${number[3] ?? ''}, होना चाहिए ${range}`
  }
  const tick = /^(.*): not OK$/.exec(text)
  if (tick) return `${phraseHi(tick[1]!)}: ठीक नहीं`
  return text.replace(/^(\d+) problems found$/, '$1 चीज़ें ठीक नहीं')
}

/**
 * The title or the text of a complaint that a check has led to. The server writes both in English, and whoever is sent to mend it may
 * read only Hindi. A complaint in somebody's own words comes back as it is.
 */
export function raisedHi(text: string): string {
  const [top = '', ...found] = text.split('\n')
  const said = /^(.+) found this during "(.+)"\.$/.exec(top)
  if (said) return [`${said[1]} को यह "${phraseHi(said[2]!)}" में मिला।`, ...found.map((line) => {
    const noted = /^(.*(?:, should be .*|: not OK)) \((.+)\)$/.exec(line)
    return noted ? `${problemHi(noted[1]!)} (${phraseHi(noted[2]!)})` : problemHi(line)
  })].join('\n')
  // `Borewell pump: 2 problems found`, or the one problem by name after a comma.
  const title = /^(.+)(: )(\d+ problems found)$/.exec(text) ?? /^([^,]+)(, )(.+)$/.exec(text)
  const hi = title && problemHi(title[3]!)
  return title && hi !== title[3] ? `${nameHi(phraseHi(title[1]!))}${title[2]}${hi}` : text
}
