import { router } from './core/trpc'
import { amenitiesRouter } from './modules/amenities'
import { assetsRouter } from './modules/assets'
import { authRouter } from './modules/auth'
import { billingRouter } from './modules/billing'
import { careRouter } from './modules/care'
import { communityRouter } from './modules/community'
import { expensesRouter } from './modules/expenses'
import { gateRouter } from './modules/gate'
import { helpersRouter } from './modules/helpers'
import { meRouter } from './modules/me'
import { orgRouter } from './modules/org'
import { peopleRouter } from './modules/people'
import { reportsRouter } from './modules/reports'
import { securityRouter } from './modules/security'
import { societyRouter } from './modules/society'
import { stockRouter } from './modules/stock'
import { teamRouter } from './modules/team'
import { ticketsRouter } from './modules/tickets'

/** Keys match `AREAS` in shared/live.ts, so a live event can name what to refresh. */
export const appRouter = router({
  auth: authRouter,
  me: meRouter,
  gate: gateRouter,
  helpers: helpersRouter,
  security: securityRouter,
  tickets: ticketsRouter,
  stock: stockRouter,
  assets: assetsRouter,
  team: teamRouter,
  people: peopleRouter,
  billing: billingRouter,
  expenses: expensesRouter,
  community: communityRouter,
  amenities: amenitiesRouter,
  society: societyRouter,
  org: orgRouter,
  care: careRouter,
  reports: reportsRouter,
})
export type AppRouter = typeof appRouter
