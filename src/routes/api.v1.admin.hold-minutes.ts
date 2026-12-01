import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { assert } from '~/lib/assert'
import { isHoldMinutes } from '~/lib/booking/hold-time'
import { readBody } from '~/lib/server/api/input'
import { adminOnly } from '~/lib/server/api/middleware'
import { handle } from '~/lib/server/api/respond'
import { loadHoldMinutes, saveHoldMinutes } from '~/lib/server/settings'

/**
 * GET /api/v1/admin/hold-minutes — { holdMinutes }
 * PUT /api/v1/admin/hold-minutes — { holdMinutes }   5, 10, 15, 20 or 30
 *
 * How long a customer has to pay the booking fee before the time is let go.
 * Applies to holds made after the change; a waiting hold keeps its deadline.
 *
 * Auth   admin (adminOnly)
 * 200    { holdMinutes }
 */
const holdInput = z.object({
  holdMinutes: z.number().int().refine(isHoldMinutes, { message: '5, 10, 15, 20 эсвэл 30 минут' }),
})

export const Route = createFileRoute('/api/v1/admin/hold-minutes')({
  server: {
    middleware: [adminOnly],
    handlers: {
      GET: () => handle(async () => ({ holdMinutes: await loadHoldMinutes() })),
      PUT: ({ request }) =>
        handle(async () => {
          const { holdMinutes } = await readBody(request, holdInput)
          assert(isHoldMinutes(holdMinutes), 'holdInput admits only the choices')
          await saveHoldMinutes(holdMinutes)
          return { holdMinutes }
        }),
    },
  },
})
