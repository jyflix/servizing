import type { NoticeKind } from './words'

/**
 * The notices a society sends again and again, in English and Hindi. What changes each time sits in square brackets, and a
 * notice cannot go out while one is left.
 */
export interface Starter {
  id: string
  label: string
  kind: NoticeKind
  title: string
  body: string
  /** The office should know it was read. */
  needsAck?: boolean
  dated?: boolean
  rsvp?: boolean
}

export const starters: Starter[] = [
  {
    id: 'water', label: 'Water off', kind: 'maintenance', title: 'No water from [time] to [time] on [day]', dated: true,
    body: 'The overhead tanks are being cleaned, so the taps will be dry from [time] to [time]. Please store what you need the evening before.\n\nटंकियों की सफ़ाई के कारण [time] से [time] तक पानी नहीं आएगा। ज़रूरत का पानी एक शाम पहले भर कर रख लें।',
  },
  {
    id: 'power', label: 'Power off', kind: 'maintenance', title: 'Power off from [time] to [time] on [day]', dated: true,
    body: 'The electricity company is working on our line. Lifts and water pumps will run on the generator. Flats will have no power from [time] to [time].\n\nबिजली कंपनी हमारी लाइन पर काम कर रही है। लिफ्ट और पानी के पंप जनरेटर से चलेंगे। फ्लैट में [time] से [time] तक बिजली नहीं रहेगी।',
  },
  {
    id: 'lift', label: 'Lift service', kind: 'maintenance', title: 'Lift service in tower [tower] on [day]', dated: true,
    body: 'One lift at a time will stop for about [hours]. The other one keeps running. If someone at home cannot use the stairs, please tell the helpdesk before [time].\n\nएक-एक करके लिफ्ट करीब [hours] बंद रहेगी। दूसरी चलती रहेगी। घर में कोई सीढ़ी नहीं चढ़ सकता तो [time] से पहले हेल्पडेस्क को बताएं।',
  },
  {
    id: 'pest', label: 'Pest control', kind: 'general', title: 'Pest control on [day], [time] to [time]',
    body: 'The team will spray the basement, shafts and corridors. Please keep children and pets inside, and shoe racks covered, until [time].\n\nबेसमेंट, शाफ्ट और गलियारों में दवा छिड़की जाएगी। [time] तक बच्चों और पालतू जानवरों को अंदर रखें, और जूतों की अलमारी ढक दें।',
  },
  {
    id: 'meeting', label: 'Residents’ meeting', kind: 'meeting', title: 'Residents’ meeting', dated: true, rsvp: true,
    body: 'Please come. We will talk about:\n1. [first point]\n2. [second point]\n3. Anything you want to raise\n\nकृपया ज़रूर आएं। सबकी बात सुनी जाएगी।',
  },
  {
    id: 'festival', label: 'Festival', kind: 'event', title: '[Festival] together', dated: true, rsvp: true,
    body: 'Come down with your family for [what is planned]. Food is from [time]. Tell us how many of you are coming, so there is enough for everyone.\n\nपरिवार के साथ आइए। [time] से खाना है। कितने लोग आएंगे, यह बता दें ताकि सबके लिए इंतज़ाम हो सके।',
  },
  {
    id: 'safety', label: 'Fire drill', kind: 'urgent', title: 'Fire drill on [day] at [time]', needsAck: true, dated: true,
    body: 'When the alarm rings, leave by the stairs and gather at [place]. Do not use the lifts. Tell the guard on your floor if someone at home needs help to come down.\n\nअलार्म बजते ही सीढ़ियों से उतर कर [place] पर इकट्ठा हों। लिफ्ट का इस्तेमाल न करें। किसी को नीचे आने में मदद चाहिए तो गार्ड को बताएं।',
  },
]

export const blanksIn = (text: string): string[] => [...new Set(text.match(/\[[^\]\n]{1,40}\]/g) ?? [])]
