import handler from '@tanstack/react-start/server-entry'
import { ApiError } from '~/lib/server/api/errors'
import { healthResponse } from '~/lib/server/health'
import { retiredPathRedirect } from '~/lib/server/retired-paths'
import { type JobName, runJob } from '~/lib/server/jobs'

/**
 * The Worker entry (wrangler.jsonc `main`).
 *
 * `fetch` is TanStack Start's handler — SSR, server functions and the API
 * routes. Static files in public/ and the hashed client bundle never reach it:
 * Workers static assets serve them first.
 *
 * `scheduled` is the clock. It replaces the Node server's setInterval timers;
 * the jobs themselves are the same functions POST /api/v1/jobs/* runs.
 */

/**
 * Cron expression -> jobs, run one after another. Must match
 * `triggers.crons` in wrangler.jsonc exactly — Cloudflare hands the
 * expression back verbatim, and an unmatched one is logged as an error
 * rather than guessed at. Sharing a tick saves a trigger.
 */
const CRON_JOBS: Record<string, JobName[]> = {
  '*/5 * * * *': ['booking-sweep', 'booking-reminders'],
  '7 * * * *': ['reconcile'],
  '17 19 * * *': ['cleanup'],
}

/**
 * www.three33barber.com is attached to the Worker only to send people on:
 * one canonical address keeps cookies, QPay callbacks and search results on
 * a single host. Permanent, keeping the path and query.
 */
function wwwToApex(request: Request): Response | null {
  const url = new URL(request.url)
  if (!url.hostname.startsWith('www.')) return null
  url.hostname = url.hostname.slice(4)
  return Response.redirect(url.toString(), 301)
}

async function runScheduled(cron: string): Promise<void> {
  const jobs = CRON_JOBS[cron]
  if (!jobs) {
    console.error(`[cron] no job mapped to "${cron}" — check CRON_JOBS in src/server.ts`)
    return
  }
  // Each job on its own: one failing still lets the next run, then the tick
  // is reported failed.
  const failures: unknown[] = []
  for (const job of jobs) {
    try {
      await runOne(job)
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length > 0) throw failures[0]
}

async function runOne(job: JobName): Promise<void> {
  try {
    const run = await runJob(job)
    console.log(JSON.stringify({ event: 'scheduled_job_finished', job, outcome: 'succeeded', durationMs: run.durationMs }))
  } catch (error) {
    // The previous run is still going (a slow sweep meeting its next tick).
    // Same as the old timers: skip this tick, it is not a failure.
    if (error instanceof ApiError && error.code === 'JOB_RUNNING') {
      console.warn(`[cron] ${job}: still running, skipping this tick`)
      return
    }
    console.error(JSON.stringify({ event: 'scheduled_job_finished', job, outcome: 'failed', error: String(error) }))
    // Rethrown so the invocation shows as failed in the Workers dashboard.
    throw error
  }
}

export default {
  // Not `fetch: handler.fetch` — its second parameter is TanStack's request
  // options, and Workers would pass `env` there. Bindings are read through
  // process.env (nodejs_compat) instead.
  // Status checks first, ahead of even the www redirect: a probe must get
  // its 200 from any hostname, never a Location header (health.ts).
  // Retired addresses (retired-paths.ts) after it, so www.…/shop goes to the
  // apex first and then home: two hops, but each rule stays one line.
  fetch: (request) =>
    healthResponse(request) ?? wwwToApex(request) ?? retiredPathRedirect(request) ?? handler.fetch(request),

  async scheduled(controller, _env, ctx) {
    ctx.waitUntil(runScheduled(controller.cron))
  },
} satisfies ExportedHandler<Env>
