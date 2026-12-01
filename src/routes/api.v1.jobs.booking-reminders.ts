import { createFileRoute } from '@tanstack/react-router'
import { jobToken } from '~/lib/server/api/middleware'
import { handle } from '~/lib/server/api/respond'
import { runJob } from '~/lib/server/jobs'

/**
 * POST /api/v1/jobs/booking-reminders
 *
 * Tells the admin devices that turned notifications on about each booked
 * client due within the reminder lead time (admin's setting), once per
 * booking. Production runs it every 5 minutes on the booking-sweep's Cron
 * Trigger — see docs/scheduled-jobs.md.
 *
 * Auth   Authorization: Bearer <JOBS_API_TOKEN> (jobToken). No body.
 * 200    { job, durationMs, result }
 *        result { reminded }
 * 401    UNAUTHORIZED       missing or wrong token
 * 409    JOB_RUNNING        already running in this isolate
 * 503    JOBS_API_DISABLED  JOBS_API_TOKEN is not set
 */
export const Route = createFileRoute('/api/v1/jobs/booking-reminders')({
  server: {
    middleware: [jobToken],
    handlers: {
      POST: () => handle(() => runJob('booking-reminders')),
    },
  },
})
