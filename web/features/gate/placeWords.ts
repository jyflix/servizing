/**
 * Gates, lobbies, courts and the points of a round are named once, in English, by the office. People who read Hindi see the usual ones
 * in Hindi, and the same way on every page. A word that is not here stays as it was written.
 */
const WORDS: [RegExp, string][] = [
  // Where something is, as a whole phrase. What it names is said by the words further down.
  [/^in front of (?:the )?(.+)$/i, '$1 के सामने'], [/^near (?:the )?(.+)$/i, '$1 के पास'], [/^behind (?:the )?(.+)$/i, '$1 के पीछे'], [/^outside (?:the )?(.+)$/i, '$1 के बाहर'],
  [/\b(tower \w+) terrace\b/gi, '$1 की छत'], [/\b(tower \w+) basement\b/gi, '$1 का बेसमेंट'], [/\btower lobbies\b/gi, 'टावर की लॉबी'], [/\bbasement ramp\b/gi, 'बेसमेंट का रैंप'],
  // Longest first, so that "guest room" is not read as "room".
  [/\bchildren's play area\b/gi, 'बच्चों का खेल क्षेत्र'], [/\bplay area\b/gi, 'खेल क्षेत्र'], [/\bbasement parking\b/gi, 'बेसमेंट पार्किंग'], [/\bvisitor parking\b/gi, 'विज़िटर पार्किंग'], [/\bmain garden\b/gi, 'बगीचा'],
  [/\bmain gate\b/gi, 'मेन गेट'], [/\bservice gate\b/gi, 'सर्विस गेट'], [/\bswimming pool\b/gi, 'स्विमिंग पूल'], [/\bbadminton court\b/gi, 'बैडमिंटन कोर्ट'], [/\btennis court\b/gi, 'टेनिस कोर्ट'], [/\bsquash court\b/gi, 'स्क्वॉश कोर्ट'],
  [/\bbasketball court\b/gi, 'बास्केटबॉल कोर्ट'], [/\btable tennis\b/gi, 'टेबल टेनिस'], [/\bparty hall\b/gi, 'पार्टी हॉल'], [/\bback hall\b/gi, 'पीछे का हॉल'], [/\byoga hall\b/gi, 'योग हॉल'], [/\byoga deck\b/gi, 'योग डेक'], [/\bmini theatre\b/gi, 'मिनी थिएटर'],
  [/\bguest room\b/gi, 'गेस्ट रूम'], [/\bactivity room\b/gi, 'एक्टिविटी रूम'], [/\bpump room\b/gi, 'पंप रूम'], [/\bgenerator room\b/gi, 'जनरेटर रूम'], [/\belectrical room\b/gi, 'बिजली का कमरा'], [/\belectrical yard\b/gi, 'ट्रांसफ़ॉर्मर यार्ड'],
  [/\bsecurity room\b/gi, 'सिक्योरिटी रूम'], [/\bplant room\b/gi, 'प्लांट रूम'], [/\blift room\b/gi, 'लिफ्ट रूम'], [/\bground floor\b/gi, 'ग्राउंड फ़्लोर'], [/\bfirst floor\b/gi, 'पहली मंज़िल'], [/\bsecond floor\b/gi, 'दूसरी मंज़िल'], [/\bthird floor\b/gi, 'तीसरी मंज़िल'],
  [/\bfourth floor\b/gi, 'चौथी मंज़िल'], [/\bfifth floor\b/gi, 'पांचवीं मंज़िल'], [/\bsixth floor\b/gi, 'छठी मंज़िल'], [/\bseventh floor\b/gi, 'सातवीं मंज़िल'], [/\beast side\b/gi, 'पूरब की तरफ़'], [/\bwest side\b/gi, 'पश्चिम की तरफ़'], [/\bnorth side\b/gi, 'उत्तर की तरफ़'], [/\bsouth side\b/gi, 'दक्षिण की तरफ़'],
  [/\bclubhouse\b/gi, 'क्लब हाउस'], [/\blibrary\b/gi, 'लाइब्रेरी'], [/\btheatre\b/gi, 'थिएटर'], [/\bgym\b/gi, 'जिम'], [/\blawn\b/gi, 'लॉन'], [/\bhall\b/gi, 'हॉल'], [/\btower\b/gi, 'टावर'], [/\blift\b/gi, 'लिफ्ट'], [/\blobby\b/gi, 'लॉबी'], [/\bstairs\b/gi, 'सीढ़ी'],
  [/\bterrace\b/gi, 'छत'], [/\bfloor\b/gi, 'मंज़िल'], [/\bbasement\b/gi, 'बेसमेंट'], [/\bparking\b/gi, 'पार्किंग'], [/\bramp\b/gi, 'रैंप'], [/\bgarden\b/gi, 'बगीचा'], [/\broom\b/gi, 'कमरा'], [/\bgate\b/gi, 'गेट'], [/\boffice\b/gi, 'ऑफ़िस'],
]
const known = new Map<string, string>()
/** `Tower A stairs, floor 2` or `Behind the clubhouse` as it is said in Hindi. */
export function placeHi(name: string): string {
  const had = known.get(name)
  if (had !== undefined) return had
  const said = WORDS.reduce((s, [en, hi]) => s.replace(en, hi), name)
  known.set(name, said)
  return said
}
