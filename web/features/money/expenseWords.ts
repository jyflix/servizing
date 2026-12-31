import { Broom, Confetti, DesktopTower, Drop, Files, GasPump, Lightning, Plant, ShieldCheck, UsersThree, Wrench, DotsThreeCircle, type Icon } from '@phosphor-icons/react'
import type { ExpenseCategory } from '@shared/billing'
import type { Tone } from '@/ui/Lamp'
import type { Expense } from './words'

export const categoryIcon: Record<ExpenseCategory, Icon> = {
  staff: UsersThree, security: ShieldCheck, housekeeping: Broom, electricity: Lightning, diesel: GasPump, water: Drop, repairs: Wrench, amc: Files, garden: Plant, events: Confetti, admin: DesktopTower, other: DotsThreeCircle,
}

const states: Record<Expense['status'], { tone: Tone; words: string }> = {
  pending: { tone: 'bay', words: 'To approve' },
  approved: { tone: 'enamel', words: 'To pay' },
  paid: { tone: 'go', words: 'Paid' },
  rejected: { tone: 'off', words: 'Refused' },
}
export const expenseState = (s: Expense['status']): { tone: Tone; words: string } => states[s]
