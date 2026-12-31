import type { Dice } from './tools'

const words = (text: string): string[] => text.split(' ')

interface Community {
  men: string[]
  women: string[]
  /** For parents who live with their children, and for homes in senior societies. */
  elderMen: string[]
  elderWomen: string[]
  boys: string[]
  girls: string[]
  surnames: string[]
}

const BOYS = 'Aarav Vihaan Reyansh Ishaan Advait Rudra Kabir Atharv Vivaan Shaurya Krish Neil'
const GIRLS = 'Diya Myra Aadhya Saanvi Kiara Pari Ira Navya Anika Riya Siya Mahi'

/** People come from everywhere. Every list is made of common names; no combination is meant to be anybody. */
const COMMUNITIES = {
  north: {
    men: words('Amit Sandeep Manish Alok Nitin Pankaj Vivek Saurabh Gaurav Ashish Mohit Tarun Naveen Yogesh Abhishek Harsh Vaibhav Siddharth'),
    women: words('Neha Swati Ritu Shalini Nidhi Anjali Kavita Archana Preeti Shweta Garima Megha Divya Pallavi Vandana Richa Shilpa Tanvi'),
    elderMen: words('Jagdish Harish Omprakash Shyam Brijesh Vinod Satish Ramakant Girish Devendra'),
    elderWomen: words('Savitri Sarla Shanti Sushila Saroj Kamla Vimla Urmila Kusum Indu'),
    boys: words(BOYS), girls: words(GIRLS),
    surnames: words('Gupta Agarwal Verma Mishra Tiwari Srivastava Saxena Bhatnagar Jain Goyal Bansal Tandon Chaturvedi Dubey Rastogi Nigam'),
  },
  rajasthan: {
    men: words('Mahendra Hemant Lokesh Jitendra Surendra Kuldeep Pradeep Ghanshyam Himmat Bhupendra Praveen Dilip Narpat Vikas'),
    women: words('Hemlata Kiran Manju Bhavna Jyoti Sarita Usha Chandrakala Rukmini Santosh Pooja Seema Monika Deepika'),
    elderMen: words('Bhanwarlal Kishanlal Madanlal Gopal Nathulal Mohanlal Prabhudayal Ramniwas'),
    elderWomen: words('Gulab Mohini Bhagwati Kesar Parvati Lalita Suraj Dakha'),
    boys: words(BOYS), girls: words(GIRLS),
    surnames: words('Rathore Choudhary Bhati Meena Solanki Sisodia Purohit Vyas Ojha Khandelwal Maheshwari Saini Paliwal Kothari Bohra Sankhla'),
  },
  punjab: {
    men: words('Gurpreet Harjeet Jaspreet Kulwinder Navdeep Paramjit Satnam Tejinder Amandeep Ravinder Sukhbir'),
    women: words('Harleen Jasleen Simran Navneet Gurleen Amrit Rupinder Parminder Manjeet Kirandeep'),
    elderMen: words('Balwant Joginder Mohinder Surjit Darshan Kirpal'),
    elderWomen: words('Surinder Gurmeet Harbans Satwant Balbir'),
    boys: words('Angad Fateh Arman Jovan Zorawar Agam'), girls: words('Meher Avneet Seerat Kirat Mannat Nimrat'),
    surnames: words('Gill Sandhu Dhillon Grewal Bedi Ahluwalia Arora Bhatia Sethi Chawla Bajwa Kalra'),
  },
  muslim: {
    men: words('Imran Faisal Arif Nadeem Tariq Asif Zubair Salim Rizwan Adnan Kashif Shoaib Danish Farhan'),
    women: words('Ayesha Sana Nazia Farhana Shabnam Rubina Saba Tabassum Yasmin Huma Rukhsar Afreen Shaheen'),
    elderMen: words('Abdul Mohammed Iqbal Yusuf Habib Mushtaq'),
    elderWomen: words('Zubeida Kulsum Hamida Naseem Razia Khadija'),
    boys: words('Ayaan Rehan Zaid Hamza Yusuf Rayyan'), girls: words('Inaya Zara Alina Maryam Hania Amaira'),
    surnames: words('Ansari Qureshi Hussain Sheikh Farooqui Usmani Beg Siddiqui Naqvi Rizvi Pathan Syed'),
  },
  tamil: {
    men: words('Karthik Senthil Murugan Balaji Ganesh Prabhu Saravanan Vignesh Dinesh Ashwin Bharath Sridhar'),
    women: words('Revathi Malathi Sudha Geetha Kavitha Chitra Shanthi Bhuvana Nithya Priyanka Gayathri Subhashini'),
    elderMen: words('Ramanathan Narasimhan Venkatesan Sethuraman Gopalan Varadarajan Mani Krishnan'),
    elderWomen: words('Kamala Janaki Vasantha Padma Saroja Rajeswari Alamelu Thangam Visalakshi Ambujam'),
    boys: words('Pranav Aditya Nikhil Rohan Sanjay Madhav'), girls: words('Nila Keerthana Dhanya Akshara Janani Yazhini'),
    surnames: words('Subramanian Raghavan Narayanan Venkataraman Sundaram Ramachandran Rajagopalan Chandrasekaran Viswanathan Parthasarathy Selvam Arumugam'),
  },
  south: {
    men: words('Praveen Sudheer Rajesh Anoop Vinod Manoj Jayan Chaitanya Raghavendra Kishore Santhosh Phani Ramesh'),
    women: words('Lavanya Sravani Deepa Asha Bindu Reshma Rekha Sowmya Vidya Swapna Shruthi Sushma Remya'),
    elderMen: words('Narayana Seetharam Madhava Govindan Venkateswara Damodaran Achuthan Sudhakar'),
    elderWomen: words('Saraswathi Leela Ammini Sulochana Parvathi Vijaya Nagamma Devaki'),
    boys: words('Dhruv Aarush Nandan Vedant Tejas Ujwal'), girls: words('Anvi Ishika Meghana Nandana Tanvi Sahana'),
    surnames: words('Reddy Naidu Hegde Shetty Gowda Bhat Kamath Nair Menon Pillai Kurup Nambiar Rao'),
  },
  west: {
    men: words('Jignesh Hiren Mehul Nilesh Paresh Chirag Prasad Sameer Mandar Omkar Tushar Hardik Rahul Amol'),
    women: words('Hetal Komal Bhavika Dipti Nisha Rupal Snehal Manasi Gauri Vaishali Mrunal Sayali Krupa'),
    elderMen: words('Vasant Suresh Jayantilal Shantilal Madhukar Arvind Dattatray Narendra'),
    elderWomen: words('Sushma Kokila Hansa Mangala Sulabha Ranjan Pramila Shobhana'),
    boys: words('Arnav Vedant Yash Parth Sahil Soham'), girls: words('Kavya Isha Tanaya Rutuja Khushi Ovi'),
    surnames: words('Patel Desai Mehta Trivedi Joshi Kulkarni Deshpande Patil Jadhav Gokhale Sawant Bhosale Kelkar Shah'),
  },
  east: {
    men: words('Anirban Debashish Tapan Arindam Sanjib Biswajit Himanshu Subrata Indranil Pranab Sudipta Bikash'),
    women: words('Moumita Debjani Sanchita Paromita Jharna Bidisha Rimjhim Madhumita Ipsita Lopamudra Swagata Papiya'),
    elderMen: words('Nirmal Ashim Dilip Haradhan Bimal Rabindra'),
    elderWomen: words('Aparna Bharati Malati Namita Purnima Sabita'),
    boys: words('Rik Arka Souhardya Debayan Rohan Aniket'), girls: words('Mishti Rai Adrija Srija Pihu Oishi'),
    surnames: words('Banerjee Mukherjee Ghosh Sen Dutta Das Chakraborty Sarkar Mohanty Panda Sahoo Baruah Hazarika Mahato'),
  },
  christian: {
    men: words('Joseph Mathew Anthony Savio Melwyn Jacob Alwyn Kevin Roshan Denzil'),
    women: words('Mary Annie Sherin Rosamma Philomena Jennifer Elizabeth Merlin Juliet Anita'),
    elderMen: words('Thomas Xavier Sebastian Chacko Lawrence'),
    elderWomen: words('Theresa Mariamma Agnes Stella Lucy'),
    boys: words('Aaron Ethan Joel Ryan Noel'), girls: words('Anna Sarah Rhea Angela Tina'),
    surnames: words('DSouza Fernandes Pereira Rodrigues Varghese Kurian Philip Lobo Pinto Cherian').map((s) => s.replace('DSouza', "D'Souza")),
  },
} satisfies Record<string, Community>
export type CommunityId = keyof typeof COMMUNITIES
/** How common each community is in a society. */
export type Mix = readonly (readonly [CommunityId, number])[]

/** Two common names can still add up to somebody people know. Those pairs are never made. */
const KNOWN = new Set([
  'Abhishek Verma', 'Adnan Siddiqui', 'Alok Verma', 'Amit Mishra', 'Anoop Menon', 'Aparna Sen', 'Arif Naqvi', 'Arindam Chakraborty', 'Arvind Mehta', 'Arvind Trivedi', 'Ashwin Sundaram', 'Asif Ansari', 'Ayesha Siddiqui', 'Bharati Mukherjee', 'Bikash Panda', 'Danish Siddiqui', 'Debashish Sen', 'Dilip Ghosh', 'Dinesh Selvam', 'Divya Agarwal',
  'Faisal Farooqui', 'Faisal Qureshi', 'Farhan Qureshi', 'Ganesh Raghavan', 'Gauri Deshpande', 'Gurpreet Sandhu', 'Hansa Mehta', 'Hardik Patel', 'Hardik Shah', 'Harsh Goyal', 'Harsh Jain', 'Huma Qureshi', 'Imran Hussain', 'Indranil Sen', 'Iqbal Ansari', 'Janaki Ramachandran', 'Jyoti Mehta', 'Karthik Subramanian', 'Kevin Philip', 'Kiran Choudhary',
  'Kirandeep Gill', 'Kishore Reddy', 'Mahendra Choudhary', 'Manish Tiwari', 'Mary Fernandes', 'Megha Gupta', 'Mohit Rathore', 'Mohit Saxena', 'Mrunal Kulkarni', 'Naveen Jain', 'Navneet Dhillon', 'Nidhi Agarwal', 'Padma Subramanian', 'Paresh Mehta', 'Pradeep Bhati', 'Pradeep Solanki', 'Pranab Mukherjee', 'Praveen Bhati', 'Praveen Naidu',
  'Raghavendra Rao', 'Rahul Desai', 'Rahul Deshpande', 'Rahul Jadhav', 'Rahul Shah', 'Rajesh Pillai', 'Rajesh Rao', 'Ramesh Rao', 'Ravinder Grewal', 'Saba Naqvi', 'Salim Ansari', 'Sameer Joshi', 'Sana Sheikh', 'Sanjib Banerjee', 'Satish Mishra', 'Saurabh Dubey', 'Shilpa Gupta', 'Shweta Tiwari', 'Siddharth Gupta', 'Siddharth Jain', 'Simran Sethi',
  'Sowmya Rao', 'Sowmya Reddy', 'Subrata Mukherjee', 'Sulabha Deshpande', 'Suresh Joshi', 'Suresh Mehta', 'Suresh Patil', 'Sushma Rao', 'Swapna Patil', 'Tanvi Gupta', 'Vasant Desai', 'Vidya Rao', 'Vikas Bohra', 'Vinod Agarwal', 'Vivek Agarwal', 'Vivek Gupta', 'Yogesh Mishra', 'Yusuf Pathan',
])

export interface NamePicker {
  /** A family with one surname, or a single person. */
  community: () => CommunityId
  surname: (c: CommunityId) => string
  full: (c: CommunityId, who: 'men' | 'women' | 'elderMen' | 'elderWomen' | 'boys' | 'girls', surname: string) => string
}

/** Names for one society. Two grown-ups there never share a full name, so a search finds one person. */
export function namePicker(d: Dice, mix: Mix, taken: Iterable<string> = []): NamePicker {
  const used = new Set(taken)
  return {
    community: () => d.draw(mix),
    surname: (c) => d.pick(COMMUNITIES[c].surnames),
    full: (c, who, surname) => {
      const from = COMMUNITIES[c][who]
      // Children may share a name with somebody. Grown-ups get another first name, or another surname when all are taken.
      for (let tries = 0; ; tries++) {
        const last = tries < 12 ? surname : d.pick(COMMUNITIES[c].surnames)
        const name = `${d.pick(from)} ${last}`
        if (KNOWN.has(name) || (used.has(name) && who !== 'boys' && who !== 'girls')) continue
        used.add(name)
        return name
      }
    },
  }
}
