import type { Skill, TreeId } from '@shared/catalog'
import type { Shift } from '@shared/duty'
import type { StaffRole } from '@shared/roles'
import type { Mix } from './names'

export interface StaffSpec {
  /** How the story refers to them. */
  key: string
  name: string
  role: StaffRole
  title: string
  skills?: Skill[]
  shift?: Shift
  post?: string
  /** Days from today to their next weekly day off. 0 is today. */
  off: number
}

export interface Profile {
  code: string
  name: string
  tree: TreeId
  kind: 'family' | 'senior' | 'premium'
  city: string
  state: string
  address: string
  pincode: string
  lat: number
  lng: number
  towers: { name: string; floors: number; perFloor: number }[]
  /** One for each place on a floor. */
  homes: { layout: string; area: number }[]
  /** The year the first keys were given. */
  since: number
  mix: Mix
  plates: string[]
  /** Share of all flats somebody lives in, and share of those that are rented. */
  occupied: number
  rented: number
  bills: {
    /** 0 while the society is not live. */
    months: number
    perSqft: number
    servicePct: number
    capital: number
    power: number
    water: number
    dueDays: number
    lateMonthlyPct: number
    /** Share of flats that pay a month's bill within that month: this month first, then going back. */
    inMonth: number[]
    /** Share that has paid by the end of the month after. Starts with last month's bill. */
    byNext: number[]
    toCheck: number
  }
  complaints: {
    /** Fixed in the last 30 days, the 30 before, and so on. */
    fixed: number[]
    /** For the same stretches. */
    onTime: number[]
    firstVisit: number
    /** How often people give one star, two stars, up to five. */
    stars: [number, number, number, number, number]
    /** How many of them were still open this time last month, so that today's list has something to be held against. */
    openBefore: number
    /** What is going on right now. `lateSince` is how many of the late ones were late a week ago. Gulmohar Greens has its own story. */
    open?: { late: number; lateSince: number; going: number; fresh: number; held: number; toConfirm: number }
  }
  /** Share of rings that are answered, and share after which the guard lets somebody in all the same. */
  gate: { visitsADay: number; answered: number; overridden: number }
  /** Resident score this quarter, last quarter and the one before, and about how many answer. */
  nps: [number, number, number]
  answers: number
  /** Licences by name with days left. */
  licences: [title: string, authority: string, daysLeft: number][]
  staff: StaffSpec[]
}

const north: Mix = [['north', 40], ['rajasthan', 18], ['punjab', 10], ['muslim', 9], ['west', 7], ['east', 7], ['south', 5], ['tamil', 2], ['christian', 2]]
const tower = (names: string, floors: number[], perFloor: number) => [...names].map((name, i) => ({ name, floors: floors[i]!, perFloor }))

/** A crew for the smaller stories: names in this order, one job each. */
const crew = (names: string, more: StaffSpec[] = []): StaffSpec[] => {
  const seats: Omit<StaffSpec, 'name' | 'off'>[] = [
    { key: 'admin', role: 'admin', title: 'Society admin', post: 'Office' },
    { key: 'desk', role: 'helpdesk', title: 'Helpdesk', post: 'Office' },
    { key: 'supervisor', role: 'supervisor', title: 'Supervisor', post: 'Office' },
    { key: 'guardA', role: 'guard', title: 'Guard, main gate', shift: 'A', post: 'Main gate' },
    { key: 'guardB', role: 'guard', title: 'Guard, main gate', shift: 'B', post: 'Main gate' },
    { key: 'guardC', role: 'guard', title: 'Guard, main gate', shift: 'C', post: 'Main gate' },
    { key: 'plumber', role: 'technician', title: 'Plumber', skills: ['plumber'] },
    { key: 'electrician', role: 'technician', title: 'Electrician', skills: ['electrician'] },
    { key: 'multi', role: 'technician', title: 'Multi-skilled technician', skills: ['multi_skill'] },
    { key: 'cleaner', role: 'technician', title: 'Housekeeping', skills: ['housekeeping', 'gardener'], shift: 'A' },
    { key: 'accounts', role: 'accountant', title: 'Accounts', post: 'Office' },
  ]
  // The plumber is off today. Nobody was off yesterday, because the gate's night shift began then.
  return [...names.split(', ').map((name, i) => ({ ...seats[i]!, name, off: seats[i]!.key === 'plumber' ? 0 : 1 + (i % 5) })), ...more]
}

export const PROFILES: Profile[] = [
  {
    code: 'GUL', name: 'Gulmohar Greens', tree: 'gulmohar', kind: 'family', city: 'Jaipur', state: 'Rajasthan', address: 'Lake Road, Jagatpura', pincode: '302017', lat: 26.8236, lng: 75.8648,
    towers: tower('ABCD', [12, 12, 10, 8], 4), since: 2019,
    homes: [{ layout: '3 BHK', area: 1450 }, { layout: '2 BHK', area: 1120 }, { layout: '2 BHK', area: 1120 }, { layout: '3 BHK', area: 1480 }],
    mix: [['rajasthan', 26], ['north', 26], ['west', 11], ['east', 9], ['punjab', 8], ['muslim', 8], ['tamil', 5], ['south', 5], ['christian', 2]], plates: ['RJ14', 'RJ45', 'RJ14', 'DL3C'],
    occupied: 0.86, rented: 0.25,
    // The due date moves with the day the demo starts, so that the month's bill is always a few days from due. See `dueDaysFor`.
    bills: { months: 6, perSqft: 210, servicePct: 25, capital: 40, power: 450_00, water: 200_00, dueDays: 0, lateMonthlyPct: 1.5, inMonth: [0.74, 0.76, 0.76, 0.77, 0.78, 0.78], byNext: [0.965, 0.965, 0.965, 0.97, 0.97], toCheck: 3 },
    complaints: { fixed: [52, 46, 32], openBefore: 12, onTime: [0.89, 0.86, 0.83], firstVisit: 0.85, stars: [2, 4, 10, 30, 54] },
    gate: { visitsADay: 46, answered: 0.92, overridden: 0.012 },
    nps: [46, 41, 37], answers: 64,
    licences: [['Fire safety certificate', 'Municipal fire department', 19], ['Lift licence, all towers', 'Electrical inspectorate', 212], ['Consent to run the sewage plant', 'State pollution control board', 148], ['Generator inspection', 'Electrical inspectorate', 305], ['Swimming pool water test', 'District health laboratory', 74], ['Society registration', 'Registrar of societies', 930], ['Building insurance', 'Policy held by the society', 121]],
    staff: [
      { key: 'farah', name: 'Farah Siddiqui', role: 'admin', title: 'Society admin', post: 'Office', off: 5 },
      { key: 'vikram', name: 'Vikram Joshi', role: 'accountant', title: 'Accounts', post: 'Office', off: 3 },
      { key: 'pooja', name: 'Pooja Nair', role: 'helpdesk', title: 'Helpdesk', post: 'Office', off: 4 },
      { key: 'alwyn', name: 'Alwyn Pinto', role: 'helpdesk', title: 'Helpdesk, evening', shift: 'B', post: 'Office', off: 1 },
      { key: 'anil', name: 'Anil Sharma', role: 'supervisor', title: 'Maintenance supervisor', off: 2 },
      { key: 'kavita', name: 'Kavita Rathore', role: 'supervisor', title: 'Housekeeping supervisor', shift: 'A', off: 6 },
      { key: 'suresh', name: 'Suresh Yadav', role: 'guard', title: 'Guard, main gate', post: 'Main gate', off: 2 },
      { key: 'mohan', name: 'Mohan Gurjar', role: 'guard', title: 'Guard, main gate', post: 'Main gate', off: 4 },
      { key: 'devendra', name: 'Devendra Tanwar', role: 'guard', title: 'Guard, main gate', post: 'Main gate', off: 6 },
      { key: 'omveer', name: 'Omveer Dagar', role: 'guard', title: 'Guard, reliever', shift: 'A', post: 'Service gate', off: 3 },
      { key: 'balwant', name: 'Balwant Singh', role: 'guard', title: 'Head guard', shift: 'G', post: 'Main gate', off: 5 },
      { key: 'rafiq', name: 'Rafiq Mansuri', role: 'guard', title: 'Guard, towers', shift: 'A', post: 'Tower lobbies', off: 1 },
      { key: 'bharat', name: 'Bharat Meena', role: 'guard', title: 'Guard, towers', shift: 'B', post: 'Tower lobbies', off: 3 },
      { key: 'tejpal', name: 'Tejpal Rawat', role: 'guard', title: 'Guard, towers', shift: 'C', post: 'Tower lobbies', off: 5 },
      { key: 'lakhan', name: 'Lakhan Chauhan', role: 'guard', title: 'Guard, service gate', shift: 'A', post: 'Service gate', off: 0 },
      { key: 'kishan', name: 'Kishan Bhati', role: 'guard', title: 'Guard, service gate', shift: 'B', post: 'Service gate', off: 6 },
      { key: 'ramesh', name: 'Ramesh Kumar', role: 'technician', title: 'Plumber', skills: ['plumber'], off: 3 },
      { key: 'deepak', name: 'Deepak Verma', role: 'technician', title: 'Electrician', skills: ['electrician'], off: 5 },
      { key: 'irfan', name: 'Irfan Sheikh', role: 'technician', title: 'Lift technician', skills: ['lift', 'electrician'], off: 6 },
      { key: 'harish', name: 'Harish Tanwar', role: 'technician', title: 'Carpenter', skills: ['carpenter', 'multi_skill'], off: 1 },
      { key: 'shivlal', name: 'Shivlal Choudhary', role: 'technician', title: 'Mason and painter', skills: ['mason'], off: 4 },
      { key: 'mukesh', name: 'Mukesh Saini', role: 'technician', title: 'Multi-skilled technician, night', skills: ['multi_skill'], shift: 'C', off: 4 },
      { key: 'santosh', name: 'Santosh Rawat', role: 'technician', title: 'Plant operator', skills: ['plant'], shift: 'A', off: 5 },
      { key: 'naresh', name: 'Naresh Pareek', role: 'technician', title: 'Plant operator', skills: ['plant', 'electrician'], shift: 'B', off: 3 },
      { key: 'kamla', name: 'Kamla Devi', role: 'technician', title: 'Housekeeping lead', skills: ['housekeeping'], shift: 'A', off: 2 },
      { key: 'sunita', name: 'Sunita Sharma', role: 'technician', title: 'Housekeeping', skills: ['housekeeping'], shift: 'A', off: 4 },
      { key: 'raju', name: 'Raju Solanki', role: 'technician', title: 'Housekeeping', skills: ['housekeeping'], shift: 'B', off: 5 },
      { key: 'geeta', name: 'Geeta Rawat', role: 'technician', title: 'Housekeeping', skills: ['housekeeping'], shift: 'A', off: 0 },
      { key: 'ratan', name: 'Ratan Choudhary', role: 'technician', title: 'Gardener', skills: ['gardener', 'pest'], off: 6 },
    ],
  },
  {
    code: 'AMA', name: 'Amaltas Park', tree: 'amaltas', kind: 'family', city: 'Bhiwadi', state: 'Rajasthan', address: 'Hill View Road', pincode: '301019', lat: 28.209, lng: 76.8606,
    towers: tower('ABCDE', [10, 10, 9, 8, 8], 4), since: 2020, homes: [{ layout: '2 BHK', area: 980 }, { layout: '2 BHK', area: 1060 }, { layout: '2 BHK', area: 1060 }, { layout: '3 BHK', area: 1290 }],
    mix: north, plates: ['RJ40', 'RJ02', 'HR26', 'DL8C'], occupied: 0.84, rented: 0.34,
    bills: { months: 3, perSqft: 200, servicePct: 22, capital: 35, power: 420_00, water: 180_00, dueDays: 12, lateMonthlyPct: 1.5, inMonth: [0.79, 0.78, 0.78], byNext: [0.985, 0.985], toCheck: 2 },
    complaints: { fixed: [18, 16], openBefore: 7, onTime: [0.84, 0.82], firstVisit: 0.8, stars: [4, 7, 16, 36, 37], open: { late: 3, lateSince: 3, going: 5, fresh: 2, held: 1, toConfirm: 2 } },
    gate: { visitsADay: 11, answered: 0.86, overridden: 0.02 }, nps: [34, 31, 28], answers: 40,
    licences: [['Fire safety certificate', 'Municipal fire department', 164], ['Lift licence, all towers', 'Electrical inspectorate', 88], ['Consent to run the sewage plant', 'State pollution control board', 233]],
    staff: crew('Rohini Bhardwaj, Preeti Yadav, Dharampal Tanwar, Satbir Dagar, Jagat Rawat, Aslam Mohammed, Kailash Nath, Bablu Chauhan, Pawan Rawat, Shanti Devi, Naveen Kaushik'),
  },
  {
    code: 'JAC', name: 'Jacaranda Heights', tree: 'jacaranda', kind: 'premium', city: 'Gurugram', state: 'Haryana', address: 'Golf Extension Road', pincode: '122102', lat: 28.4089, lng: 77.0926,
    towers: tower('ABC', [22, 21, 20], 4), since: 2021, homes: [{ layout: '4 BHK', area: 3150 }, { layout: '3 BHK', area: 2280 }, { layout: '3 BHK', area: 2280 }, { layout: '4 BHK', area: 3220 }],
    mix: [['north', 36], ['punjab', 20], ['west', 10], ['east', 9], ['south', 8], ['muslim', 7], ['tamil', 5], ['christian', 3], ['rajasthan', 2]], plates: ['HR26', 'DL3C', 'DL12', 'HR26'], occupied: 0.83, rented: 0.3,
    bills: { months: 3, perSqft: 450, servicePct: 20, capital: 60, power: 1200_00, water: 400_00, dueDays: 15, lateMonthlyPct: 1.5, inMonth: [0.84, 0.83, 0.83], byNext: [0.985, 0.985], toCheck: 2 },
    complaints: { fixed: [22, 20], openBefore: 9, onTime: [0.87, 0.85], firstVisit: 0.83, stars: [3, 6, 13, 33, 45], open: { late: 2, lateSince: 1, going: 7, fresh: 2, held: 2, toConfirm: 3 } },
    gate: { visitsADay: 13, answered: 0.89, overridden: 0.01 }, nps: [38, 40, 36], answers: 46,
    licences: [['Fire safety certificate', 'Municipal fire department', 251], ['Lift licence, all towers', 'Lift inspectorate', 47], ['Consent to run the sewage plant', 'State pollution control board', 190], ['Generator inspection', 'Electrical inspectorate', 96]],
    staff: crew('Aditi Malhotra, Nandini Bose, Rajveer Dahiya, Bijender Rathi, Yashpal Sangwan, Tek Thapa, Monu Rawat, Vinay Kaushik, Kuldeep Bisht, Rina Mondal, Sumit Khurana', [{ key: 'lift', name: 'Jaideep Rana', role: 'technician', title: 'Lift technician', skills: ['lift'], off: 4 }]),
  },
  {
    code: 'NEE', name: 'Neem Grove', tree: 'neem', kind: 'senior', city: 'Bhiwadi', state: 'Rajasthan', address: 'Orchard Lane', pincode: '301019', lat: 28.1982, lng: 76.8412,
    towers: tower('ABCD', [6, 6, 6, 6], 6), since: 2018, homes: [{ layout: '1 BHK', area: 620 }, { layout: '2 BHK', area: 880 }, { layout: '2 BHK', area: 880 }, { layout: '2 BHK', area: 910 }, { layout: '2 BHK', area: 880 }, { layout: '1 BHK', area: 640 }],
    mix: [['north', 48], ['punjab', 16], ['east', 11], ['tamil', 7], ['west', 7], ['south', 5], ['christian', 4], ['muslim', 2]], plates: ['DL3C', 'HR26', 'RJ40', 'UP14'], occupied: 0.88, rented: 0.08,
    bills: { months: 3, perSqft: 560, servicePct: 25, capital: 45, power: 380_00, water: 180_00, dueDays: 10, lateMonthlyPct: 1, inMonth: [0.95, 0.95, 0.95], byNext: [1, 1], toCheck: 1 },
    complaints: { fixed: [17, 15], openBefore: 4, onTime: [0.96, 0.94], firstVisit: 0.94, stars: [0, 1, 3, 17, 79], open: { late: 0, lateSince: 0, going: 2, fresh: 1, held: 0, toConfirm: 1 } },
    gate: { visitsADay: 7, answered: 0.97, overridden: 0 }, nps: [79, 76, 74], answers: 58,
    licences: [['Fire safety certificate', 'Municipal fire department', 288], ['Lift licence, all towers', 'Electrical inspectorate', 175], ['Clinic registration', 'District health office', 402], ['Kitchen food licence', 'Food safety department', 133]],
    staff: crew('Sudhir Wadhwa, Jincy Abraham, Omkar Nath, Ram Avtar, Hoshiyar Gurjar, Bhupender Rawat, Lalit Kumar, Yameen Khan, Trilok Chand, Bimla Devi, Mamta Goyal'),
  },
  {
    code: 'PAL', name: 'Palash Enclave', tree: 'palash', kind: 'family', city: 'Jodhpur', state: 'Rajasthan', address: 'Old Residency Road', pincode: '342008', lat: 26.2389, lng: 73.0243,
    towers: tower('ABCDEF', [4, 4, 4, 4, 4, 4], 4), since: 2014, homes: [{ layout: '2 BHK', area: 860 }, { layout: '1 BHK', area: 610 }, { layout: '1 BHK', area: 610 }, { layout: '2 BHK', area: 880 }],
    mix: [['rajasthan', 58], ['north', 18], ['muslim', 12], ['west', 8], ['christian', 2], ['east', 2]], plates: ['RJ19', 'RJ19', 'RJ14'], occupied: 0.81, rented: 0.42,
    bills: { months: 3, perSqft: 190, servicePct: 20, capital: 30, power: 360_00, water: 220_00, dueDays: 10, lateMonthlyPct: 1.5, inMonth: [0.42, 0.57, 0.65], byNext: [0.72, 0.82], toCheck: 2 },
    complaints: { fixed: [17, 20], openBefore: 9, onTime: [0.53, 0.75], firstVisit: 0.6, stars: [16, 20, 26, 24, 14], open: { late: 11, lateSince: 4, going: 3, fresh: 3, held: 2, toConfirm: 1 } },
    gate: { visitsADay: 12, answered: 0.68, overridden: 0.08 }, nps: [-19, 4, 17], answers: 41,
    licences: [['Fire safety certificate', 'Municipal fire department', -6], ['Borewell permission', 'Ground water board', 26], ['Electrical safety audit', 'Electrical inspectorate', 118]],
    staff: crew('Mahipal Inda, Ravina Bishnoi, Bhoma Ram, Sawai Singh, Jetha Ram, Khurshid Alam, Pema Ram, Ashok Parihar, Dungar Singh, Suwa Devi, Kanchan Vyas'),
  },
  {
    code: 'KAC', name: 'Kachnar Court', tree: 'kachnar', kind: 'family', city: 'Jamshedpur', state: 'Jharkhand', address: 'Riverside Road, Kadma', pincode: '831005', lat: 22.8046, lng: 86.1684,
    towers: tower('ABC', [9, 9, 9], 4), since: 2017, homes: [{ layout: '3 BHK', area: 1340 }, { layout: '2 BHK', area: 1010 }, { layout: '2 BHK', area: 1010 }, { layout: '3 BHK', area: 1360 }],
    mix: [['east', 52], ['north', 22], ['muslim', 9], ['christian', 7], ['tamil', 4], ['punjab', 4], ['south', 2]], plates: ['JH05', 'JH05', 'WB02'], occupied: 0.87, rented: 0.22,
    bills: { months: 3, perSqft: 215, servicePct: 22, capital: 35, power: 400_00, water: 160_00, dueDays: 12, lateMonthlyPct: 1.5, inMonth: [0.75, 0.74, 0.74], byNext: [0.98, 0.98], toCheck: 1 },
    complaints: { fixed: [14, 13], openBefore: 6, onTime: [0.8, 0.78], firstVisit: 0.79, stars: [4, 8, 18, 36, 34], open: { late: 2, lateSince: 2, going: 4, fresh: 1, held: 1, toConfirm: 1 } },
    gate: { visitsADay: 8, answered: 0.84, overridden: 0.02 }, nps: [27, 24, 22], answers: 36,
    licences: [['Lift licence, all towers', 'Electrical inspectorate', 12], ['Fire safety certificate', 'State fire service', 201], ['Generator inspection', 'Electrical inspectorate', 77]],
    staff: crew('Rashmi Toppo, Priti Kujur, Bishnu Pradhan, Birsa Hansda, Raghunath Mahato, Shamim Akhtar, Laxman Tudu, Ajay Sinha, Nilkanth Pradhan, Phulmani Devi, Sanjoy Mahato'),
  },
  {
    code: 'CHA', name: 'Champa Vihar', tree: 'champa', kind: 'senior', city: 'Chennai', state: 'Tamil Nadu', address: 'Temple Tank Street, Navalur', pincode: '600130', lat: 12.8459, lng: 80.2265,
    towers: tower('ABC', [5, 5, 5], 6), since: 2019, homes: [{ layout: '1 BHK', area: 590 }, { layout: '2 BHK', area: 840 }, { layout: '2 BHK', area: 840 }, { layout: '2 BHK', area: 860 }, { layout: '2 BHK', area: 840 }, { layout: '1 BHK', area: 600 }],
    mix: [['tamil', 66], ['south', 22], ['christian', 8], ['muslim', 2], ['north', 2]], plates: ['TN14', 'TN07', 'TN22'], occupied: 0.86, rented: 0.07,
    bills: { months: 3, perSqft: 520, servicePct: 24, capital: 40, power: 420_00, water: 260_00, dueDays: 10, lateMonthlyPct: 1, inMonth: [0.93, 0.93, 0.92], byNext: [1, 1], toCheck: 1 },
    complaints: { fixed: [14, 12], openBefore: 3, onTime: [0.93, 0.92], firstVisit: 0.92, stars: [0, 2, 5, 22, 71], open: { late: 0, lateSince: 0, going: 2, fresh: 1, held: 1, toConfirm: 1 } },
    gate: { visitsADay: 6, answered: 0.95, overridden: 0 }, nps: [68, 65, 63], answers: 42,
    licences: [['Fire safety certificate', 'State fire and rescue service', 226], ['Lift licence, all towers', 'Lift inspectorate', 310], ['Kitchen food licence', 'Food safety department', 58]],
    staff: crew('Vasudha Ramesh, Jessy Samuel, Palani Velu, Muthu Kumar, Anbu Selvan, Kumar Rajan, Selvaraj Mani, Baskar Pandian, Ezhil Arasan, Kanaga Valli, Elango Murthy'),
  },
  {
    code: 'KAD', name: 'Kadamb Rise', tree: 'kadamb', kind: 'family', city: 'Pune', state: 'Maharashtra', address: 'Mahalunge Road, Hinjawadi', pincode: '411057', lat: 18.5913, lng: 73.7389,
    towers: tower('AB', [14, 14], 4), since: 0, homes: [{ layout: '2 BHK', area: 920 }, { layout: '2 BHK', area: 920 }, { layout: '3 BHK', area: 1260 }, { layout: '3 BHK', area: 1280 }],
    mix: [['west', 56], ['north', 14], ['south', 10], ['muslim', 7], ['east', 5], ['tamil', 4], ['christian', 4]], plates: ['MH12', 'MH14', 'MH12'], occupied: 0.17, rented: 0,
    // Maharashtra allows 12% a year on late bills.
    bills: { months: 0, perSqft: 240, servicePct: 20, capital: 40, power: 450_00, water: 200_00, dueDays: 15, lateMonthlyPct: 1, inMonth: [], byNext: [], toCheck: 0 },
    complaints: { fixed: [12, 5], openBefore: 3, onTime: [0.84, 0.8], firstVisit: 0.76, stars: [3, 8, 20, 36, 33], open: { late: 1, lateSince: 0, going: 5, fresh: 2, held: 1, toConfirm: 1 } },
    gate: { visitsADay: 4, answered: 0.92, overridden: 0 }, nps: [44, 0, 0], answers: 9,
    licences: [['Occupancy certificate, Tower B', 'Municipal corporation', 34], ['Fire safety certificate', 'City fire brigade', 340], ['Lift licence, both towers', 'Lift inspectorate', 330]],
    staff: crew('Sneha Chavan, Akshay Mohite, Dattu Shinde, Santosh More, Ganpat Lokhande, Rafiq Attar, Vilas Kadam, Nitin Gaikwad, Sunil Jagtap'),
  },
]
