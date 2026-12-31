const swap = (text: string, list: [RegExp, string][]) => list.reduce((s, [en, hi]) => s.replace(en, hi), text)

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
