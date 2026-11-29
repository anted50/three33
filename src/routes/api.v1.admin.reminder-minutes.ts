import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { assert } from '~/lib/assert'
import { isReminderMinutes } from '~/lib/booking/reminder'
import { readBody } from '~/lib/server/api/input'
import { adminOnly } from '~/lib/server/api/middleware'
import { handle } from '~/lib/server/api/respond'
import { loadReminderMinutes, saveReminderMinutes } from '~/lib/server/settings'

/**
 * GET /api/v1/admin/reminder-minutes — { reminderMinutes }
 * PUT /api/v1/admin/reminder-minutes — { reminderMinutes }   10, 15, 30 or 60
 *
 * How many minutes before a booking the barber's "next client" notification
 * goes out. Read by the booking-reminders job on its next run.
 *
 * Auth   admin (adminOnly)
 * 200    { reminderMinutes }
 */
const reminderInput = z.object({
  reminderMinutes: z.number().int().refine(isReminderMinutes, { message: '10, 15, 30 эсвэл 60 минут' }),
})

export const Route = createFileRoute('/api/v1/admin/reminder-minutes')({
  server: {
    middleware: [adminOnly],
    handlers: {
      GET: () => handle(async () => ({ reminderMinutes: await loadReminderMinutes() })),
      PUT: ({ request }) =>
        handle(async () => {
          const { reminderMinutes } = await readBody(request, reminderInput)
          assert(isReminderMinutes(reminderMinutes), 'reminderInput admits only the choices')
          await saveReminderMinutes(reminderMinutes)
          return { reminderMinutes }
        }),
    },
  },
})
