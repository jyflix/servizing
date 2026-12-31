/**
 * What to carry, and how the work usually ends, by kind of problem. It saves a second trip for the tools, and saves typing on
 * a small phone with wet hands. The words for finished work are stored in both languages, because the crew write in one and
 * the resident may read the other.
 */
type Pair = readonly [en: string, hi: string]
interface Kit {
  bring: Pair[]
  did: Pair[]
}

const tester: Pair = ['Tester', 'टेस्टर']
const ladder: Pair = ['Ladder', 'सीढ़ी']
const gloves: Pair = ['Gloves', 'दस्ताने']
const wrench: Pair = ['Pipe wrench', 'पाइप रिंच']
const tape: Pair = ['Thread tape', 'टेफ़लॉन टेप']
const driver: Pair = ['Screwdriver', 'पेचकस']
const torch: Pair = ['Torch', 'टॉर्च']
const liftKey: Pair = ['Lift key', 'लिफ्ट की चाबी']
const wiring: Pair = ['Fixed a loose wire', 'ढीला तार ठीक किया']
const joint: Pair = ['Tightened the joint', 'जोड़ कस दिया']
const vendor: Pair = ['The vendor repaired it', 'वेंडर ने ठीक किया']

const kits: Record<string, Kit> = {
  'electrical.sparking': { bring: [['Rubber gloves', 'रबर के दस्ताने'], tester, ['Spare socket', 'नया सॉकेट'], ['Spare MCB', 'नया एमसीबी']], did: [['Cut the power and made it safe', 'बिजली बंद करके सुरक्षित किया'], ['Replaced the burnt socket', 'जला सॉकेट बदला'], ['Replaced the wire', 'तार बदला'], ['Replaced the MCB', 'एमसीबी बदला']] },
  'electrical.no_power': { bring: [tester, ['Spare MCB', 'नया एमसीबी'], torch], did: [['Reset the MCB', 'एमसीबी चालू किया'], ['Replaced the MCB', 'एमसीबी बदला'], wiring, ['Supply is back', 'सप्लाई आ गई']] },
  'electrical.switch': { bring: [tester, driver, ['Spare switch and socket', 'नया स्विच और सॉकेट']], did: [['Replaced the switch', 'स्विच बदला'], ['Replaced the socket', 'सॉकेट बदला'], ['Replaced the MCB', 'एमसीबी बदला'], wiring] },
  'electrical.light': { bring: [ladder, tester, ['Spare LED light', 'नई एलईडी लाइट']], did: [['Replaced the light', 'लाइट बदली'], ['Replaced the holder', 'होल्डर बदला'], wiring] },
  'electrical.fan': { bring: [ladder, tester, ['Fan capacitor', 'पंखे का कैपेसिटर']], did: [['Changed the capacitor', 'कैपेसिटर बदला'], ['Changed the regulator', 'रेगुलेटर बदला'], ['Cleaned and oiled it', 'साफ़ करके तेल डाला'], ['Tightened the blades', 'पंखुड़ी कसी']] },
  'electrical.geyser': { bring: [tester, ['Thermostat', 'थर्मोस्टेट'], ['Heating coil', 'हीटिंग कॉइल'], tape], did: [['Changed the thermostat', 'थर्मोस्टेट बदला'], ['Changed the coil', 'कॉइल बदली'], ['Cleaned the tank', 'टंकी साफ़ की'], ['Stopped the leak', 'लीकेज बंद किया']] },
  'electrical.bell': { bring: [tester, driver, ['Spare bell push', 'नया बेल बटन']], did: [['Changed the bell push', 'बेल बटन बदला'], wiring, ['Tested with the gate', 'गेट से बात करके जांचा']] },

  'plumbing.burst': { bring: [wrench, ['Spare pipe', 'नया पाइप'], ['Repair clamp', 'क्लैंप'], ['Bucket and mop', 'बाल्टी और पोछा']], did: [['Closed the valve and stopped the water', 'वाल्व बंद करके पानी रोका'], ['Replaced the pipe', 'पाइप बदला'], ['Fitted a clamp', 'क्लैंप लगाया']] },
  'plumbing.no_water': { bring: [wrench, tape, ['Angle valve', 'एंगल वाल्व']], did: [['Cleared the air from the line', 'लाइन से हवा निकाली'], ['Opened the valve', 'वाल्व खोला'], ['Changed the valve', 'वाल्व बदला'], ['Cleaned the filter', 'जाली साफ़ की']] },
  'plumbing.blocked': { bring: [['Drain machine', 'नाली मशीन'], ['Plunger', 'प्लंजर'], gloves], did: [['Cleared the blockage', 'जाम खोला'], ['Cleaned the trap', 'जाली और ट्रैप साफ़ किया'], ['Changed the drain cover', 'नाली की जाली बदली']] },
  'plumbing.leak': { bring: [wrench, tape, ['Washers', 'वॉशर'], ['Angle valve', 'एंगल वाल्व']], did: [['Changed the washer', 'वॉशर बदला'], joint, ['Changed the valve', 'वाल्व बदला'], ['Changed the pipe', 'पाइप बदला']] },
  'plumbing.flush': { bring: [['Flush valve kit', 'फ्लश वाल्व किट'], driver, ['Washers', 'वॉशर']], did: [['Changed the flush valve', 'फ्लश वाल्व बदला'], ['Set the float', 'फ्लोट सेट किया'], ['Cleaned the filter', 'जाली साफ़ की']] },
  'plumbing.fitting': { bring: [wrench, tape, ['Drill', 'ड्रिल मशीन']], did: [['Fitted the new one', 'नया लगाया'], ['Checked for leaks', 'लीकेज जांचा'], ['Gave back the old one', 'पुराना वापस दिया']] },

  'carpentry.lock': { bring: [driver, ['Spare lock', 'नया ताला'], ['Oil', 'तेल']], did: [['Replaced the lock', 'ताला बदला'], ['Fitted a new handle', 'नया हैंडल लगाया'], ['Oiled and aligned it', 'तेल डालकर सेट किया']] },
  'carpentry.door': { bring: [['Planer', 'रंदा'], driver, ['Door rollers', 'दरवाज़े के रोलर']], did: [['Planed the edge', 'किनारा घिसा'], ['Changed the rollers', 'रोलर बदले'], ['Tightened the hinges', 'कब्ज़े कसे']] },
  'carpentry.glass': { bring: [gloves, ['Measuring tape', 'नापने का फीता'], ['Sealant', 'सीलेंट']], did: [['Cleared the broken glass', 'टूटा शीशा हटाया'], ['Fitted new glass', 'नया शीशा लगाया'], ['Took the measurements', 'नाप लिया']] },
  'carpentry.cabinet': { bring: [driver, ['Hinges', 'कब्ज़े'], ['Screws', 'पेच']], did: [['Changed the hinges', 'कब्ज़े बदले'], ['Fixed the rail', 'रेल ठीक की'], ['Levelled the door', 'दरवाज़ा सीधा किया']] },

  'civil.seepage': { bring: [torch, ['Sealant', 'सीलेंट'], ['White cement', 'सफ़ेद सीमेंट']], did: [['Sealed the joint', 'जोड़ सील किया'], ['Filled the tile gaps', 'टाइल के जोड़ भरे'], ['Repainted the patch', 'दोबारा पेंट किया']] },
  'civil.tiles': { bring: [['White cement', 'सफ़ेद सीमेंट'], ['Trowel', 'करनी'], ['Rubber hammer', 'रबर का हथौड़ा']], did: [['Fixed the tile back', 'टाइल दोबारा लगाई'], ['Replaced the tile', 'टाइल बदली'], ['Filled the gaps', 'जोड़ भरे']] },
  'civil.plaster': { bring: [['Trowel', 'करनी'], ['Cement and putty', 'सीमेंट और पुट्टी']], did: [['Filled the crack', 'दरार भरी'], ['Plastered it again', 'दोबारा प्लास्टर किया']] },
  'civil.paint': { bring: [['Scraper', 'खुरचनी'], ['Primer and paint', 'प्राइमर और पेंट'], ['Brush', 'ब्रश']], did: [['Scraped and painted', 'खुरचकर पेंट किया'], ['Two coats done', 'दो कोट किए']] },

  'lift.trapped': { bring: [liftKey, torch], did: [['Everyone is out and well', 'सब सुरक्षित बाहर हैं'], ['Cleaned the door sensor', 'दरवाज़े का सेंसर साफ़ किया'], ['Stopped the lift for a check', 'जांच के लिए लिफ्ट रोकी']] },
  'lift.stopped': { bring: [liftKey, tester], did: [['Reset the lift', 'लिफ्ट रीसेट की'], ['Fixed the door contact', 'दरवाज़े का कॉन्टैक्ट ठीक किया'], vendor] },
  'lift.noise': { bring: [liftKey, ['Grease', 'ग्रीस']], did: [['Greased the rails', 'रेल में ग्रीस लगाया'], ['Set the levelling', 'लेवल सेट किया'], vendor] },
  'lift.panel': { bring: [liftKey, driver, ['Spare button', 'नया बटन']], did: [['Changed the button', 'बटन बदला'], ['Changed the light', 'लाइट बदली'], ['Changed the fan', 'पंखा बदला']] },

  'cleaning.garbage': { bring: [gloves, ['Garbage bags', 'कूड़े के बैग'], ['Trolley', 'ट्रॉली']], did: [['Collected the garbage', 'कूड़ा उठाया'], ['Washed the floor', 'फ़र्श धोया']] },
  'cleaning.lobby': { bring: [['Mop and bucket', 'पोछा और बाल्टी'], ['Floor cleaner', 'फ़्लोर क्लीनर']], did: [['Swept and mopped', 'झाड़ू-पोछा किया'], ['Removed the stains', 'दाग हटाए']] },
  'cleaning.basement': { bring: [['Broom', 'झाड़ू'], ['Floor cleaner', 'फ़्लोर क्लीनर'], ['Water hose', 'पानी का पाइप']], did: [['Scrubbed and washed', 'रगड़कर धोया'], ['Swept it', 'झाड़ू लगाई']] },
  'cleaning.spill': { bring: [gloves, ['Dustpan', 'कूड़ा उठाने वाला'], ['Mop', 'पोछा']], did: [['Cleared all the glass', 'सारा कांच हटाया'], ['Mopped it dry', 'पोंछकर सुखाया']] },

  'common_power.dark': { bring: [ladder, tester, ['Spare LED light', 'नई एलईडी लाइट']], did: [['Replaced the light', 'लाइट बदली'], ['Set the timer again', 'टाइमर सेट किया'], wiring] },
  'common_power.backup': { bring: [tester, ['Generator key', 'जनरेटर की चाबी']], did: [['Generator is running', 'जनरेटर चालू है'], ['Freed the changeover switch', 'चेंजओवर स्विच ठीक किया'], vendor] },
  'common_power.wires': { bring: [['Rubber gloves', 'रबर के दस्ताने'], tester, ['Junction box', 'जंक्शन बॉक्स']], did: [['Cut the power and made it safe', 'बिजली बंद करके सुरक्षित किया'], ['Closed the wires in a box', 'तार बॉक्स में बंद किए']] },

  'water.tower_dry': { bring: [['Valve key', 'वाल्व की चाबी'], torch], did: [['Started the pump', 'पंप चालू किया'], ['Filled the tank', 'टंकी भरी'], ['Opened the valve', 'वाल्व खोला']] },
  'water.dirty': { bring: [gloves, ['Sample bottle', 'सैंपल की बोतल'], ['Chlorine', 'क्लोरीन']], did: [['Flushed the line', 'लाइन साफ़ की'], ['Washed the filter', 'फ़िल्टर धोया'], ['Tested clear', 'पानी साफ़ जांचा']] },
  'water.pressure': { bring: [['Pressure gauge', 'प्रेशर गेज'], wrench], did: [['Set the pressure valve', 'प्रेशर वाल्व सेट किया'], ['Cleaned the filter', 'जाली साफ़ की']] },
  'water.sewage': { bring: [gloves, ['Gumboots', 'गमबूट'], ['Drain machine', 'नाली मशीन']], did: [['Cleared the line', 'लाइन खोली'], ['Washed the area', 'जगह धोई']] },

  'garden.play': { bring: [['Spanner', 'पाना'], ['Warning tape', 'चेतावनी टेप']], did: [['Repaired it', 'ठीक किया'], ['Covered the sharp edge', 'नुकीला किनारा ढका'], ['Closed it until the part comes', 'पुर्ज़ा आने तक बंद किया']] },
  'garden.tree': { bring: [['Saw', 'आरी'], gloves, ['Rope', 'रस्सी']], did: [['Cut and cleared it', 'काटकर हटाया'], ['Trimmed the bushes', 'झाड़ियां छांटी']] },
  'garden.lawn': { bring: [['Cutter', 'कटर'], ['Water hose', 'पानी का पाइप']], did: [['Watered it', 'पानी दिया'], ['Cut the grass', 'घास काटी'], ['Planted again', 'दोबारा पौधे लगाए']] },

  'pest.cockroach': { bring: [['Gel', 'जेल'], ['Mask', 'मास्क']], did: [['Put gel in the kitchen and bathrooms', 'रसोई और बाथरूम में जेल लगाया'], ['Sprayed the drains', 'नालियों में स्प्रे किया']] },
  'pest.termite': { bring: [['Drill', 'ड्रिल मशीन'], ['Termite liquid', 'दीमक की दवा'], ['Mask', 'मास्क']], did: [['Drilled and treated it', 'छेद करके दवा डाली'], ['Will check again in two weeks', 'दो हफ़्ते बाद फिर देखेंगे']] },
  'pest.rats': { bring: [['Traps', 'चूहेदानी'], gloves], did: [['Set the traps', 'चूहेदानी लगाई'], ['Closed the holes', 'छेद बंद किए']] },
  'pest.mosquito': { bring: [['Fogging machine', 'फॉगिंग मशीन'], ['Mask', 'मास्क']], did: [['Fogged the area', 'फॉगिंग की'], ['Cleared standing water', 'जमा पानी हटाया']] },
  'pest.bees': { bring: [['Safety suit', 'सेफ़्टी सूट'], ['Smoker', 'धुआं मशीन']], did: [['Removed the hive', 'छत्ता हटाया'], vendor] },

  'security.camera': { bring: [ladder, tester], did: [['Working again', 'फिर से चल रहा है'], ['Cleaned the connector', 'कनेक्टर साफ़ किया'], ['Set the barrier', 'बैरियर सेट किया']] },
  'security.wrong_parking': { bring: [], did: [['The owner moved the car', 'मालिक ने गाड़ी हटाई'], ['Spoke to the owner', 'मालिक से बात की']] },
}
const plain: Kit = { bring: [['Tool bag', 'औज़ार का बैग']], did: [['Repaired it', 'ठीक किया'], ['Changed the part', 'पुर्ज़ा बदला'], ['Cleaned it', 'साफ़ किया']] }

export const kitFor = (category: string, sub: string): Kit => kits[`${category}.${sub}`] ?? plain

/** `Changed the washer, tightened the joint. वॉशर बदला, जोड़ कस दिया.` */
export function sayDone(picked: Pair[], words: string): string {
  const en = picked.map(([x], i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)).join(', ')
  const hi = picked.map(([, x]) => x).join(', ')
  return [en && `${en}. ${hi}.`, words.trim()].filter(Boolean).join(' ')
}

/** Which shelf of the store to open first. */
const shelf: Record<string, string> = { plumbing: 'plumbing', electrical: 'electrical', common_power: 'electrical', lift: 'electrical', security: 'electrical', carpentry: 'carpentry', civil: 'civil', cleaning: 'cleaning', water: 'plant' }
export const shelfFor = (category: string): string => shelf[category] ?? ''
