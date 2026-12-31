import type { Job } from './core/jobs'
import { assetJobs } from './modules/assets'
import { billingJobs } from './modules/billing'
import { careJobs } from './modules/care'
import { gateJobs } from './modules/gate.jobs'
import { teamJobs } from './modules/team'
import { ticketJobs } from './modules/tickets'

/** Everything the society app does without being asked. */
export const allJobs: readonly Job[] = [...gateJobs, ...ticketJobs, ...assetJobs, ...billingJobs, ...careJobs, ...teamJobs]
