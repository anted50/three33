import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { assert } from '~/lib/assert'
import { readBody } from '~/lib/server/api/input'
import { adminOnly } from '~/lib/server/api/middleware'
import { handle } from '~/lib/server/api/respond'
import { isSlotStep } from '~/lib/booking/slot-step'
import { loadSlotStep, saveSlotStep } from '~/lib/server/settings'

/**
 * GET /api/v1/admin/slot-step — { slotStep }
 * PUT /api/v1/admin/slot-step — { slotStep }   15, 30, 45 or 60
 *
 * Minutes between the start times the booking page offers. A change shows
 * on the next load of the page; existing bookings keep their times.
 *
 * Auth   admin (adminOnly)
 * 200    { slotStep }
 */
const stepInput = z.object({
  slotStep: z.number().int().refine(isSlotStep, { message: '15, 30, 45 эсвэл 60 минут' }),
})

export const Route = createFileRoute('/api/v1/admin/slot-step')({
  server: {
    middleware: [adminOnly],
    handlers: {
      GET: () => handle(async () => ({ slotStep: await loadSlotStep() })),
      PUT: ({ request }) =>
        handle(async () => {
          const { slotStep } = await readBody(request, stepInput)
          assert(isSlotStep(slotStep), 'stepInput admits only the choices')
          await saveSlotStep(slotStep)
          return { slotStep }
        }),
    },
  },
})
