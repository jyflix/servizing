import { expenseLabels, type ExpenseCategory } from '@shared/billing'
import type { Tone } from '@/ui/Lamp'
import type { Out } from '@/lib/api'

export type Expense = Out['expenses']['list']['items'][number]

const hi: Record<ExpenseCategory, string> = { staff: 'स्टाफ़ का वेतन', security: 'सुरक्षा', housekeeping: 'सफ़ाई', electricity: 'बिजली', diesel: 'डीज़ल', water: 'पानी', repairs: 'मरम्मत', amc: 'सर्विस कॉन्ट्रैक्ट', garden: 'बगीचा', events: 'कार्यक्रम', admin: 'ऑफ़िस', other: 'अन्य' }
export const kindOfSpending = (c: ExpenseCategory): { en: string; hi: string } => ({ en: expenseLabels[c], hi: hi[c] })

export const spendingStates: Record<Expense['status'], { tone: Tone; en: string; hi: string }> = {
  pending: { tone: 'bay', en: 'Waiting', hi: 'मंज़ूरी बाकी' },
  approved: { tone: 'enamel', en: 'Approved, not paid yet', hi: 'मंज़ूर, भुगतान बाकी' },
  paid: { tone: 'go', en: 'Paid', hi: 'भुगतान हो गया' },
  rejected: { tone: 'off', en: 'Not approved', hi: 'मंज़ूर नहीं' },
}
