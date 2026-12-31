import { Broom, Confetti, DesktopTower, Drop, Files, GasPump, Lightning, Plant, ShieldCheck, UsersThree, Wrench, DotsThreeCircle, type Icon } from '@phosphor-icons/react'
import type { ExpenseCategory } from '@shared/billing'
import type { Tone } from '@/ui/Lamp'
import type { Expense } from './words'

export const categoryIcon: Record<ExpenseCategory, Icon> = {
  staff: UsersThree, security: ShieldCheck, housekeeping: Broom, electricity: Lightning, diesel: GasPump, water: Drop, repairs: Wrench, amc: Files, garden: Plant, events: Confetti, admin: DesktopTower, other: DotsThreeCircle,
}

const states: Record<Expense['status'], { tone: Tone; words: [string, string] }> = {
  pending: { tone: 'bay', words: ['To approve', 'मंज़ूरी बाकी'] },
  approved: { tone: 'enamel', words: ['To pay', 'भुगतान बाकी'] },
  paid: { tone: 'go', words: ['Paid', 'भुगतान हुआ'] },
  rejected: { tone: 'off', words: ['Refused', 'नामंज़ूर'] },
}
export const expenseState = (s: Expense['status'], t: (en: string, hi: string) => string): { tone: Tone; words: string } => ({ tone: states[s].tone, words: t(...states[s].words) })
