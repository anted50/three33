import { DAY_PART_LABEL, dayPart, slotTime } from '~/lib/booking/calendar'
import type { DayPart } from '~/lib/booking/calendar'
import { cn } from '~/lib/utils'

const PARTS: DayPart[] = ['morning', 'day', 'evening']

/**
 * Free start times in three groups — "ӨГЛӨӨ", "ӨДӨР", "ОРОЙ" — each headed
 * with its first and last time, as plain bordered boxes; the picked one black.
 */
export function TimeGrid({ slots, selected, onSelect }: { slots: string[]; selected: string | null; onSelect: (slot: string) => void }) {
  const picked = selected === null ? null : new Date(selected).getTime()
  return (
    <div className="flex flex-col gap-4.5 xl:gap-3.5">
      {PARTS.map((part) => {
        const inPart = slots.filter((slot) => dayPart(slot) === part)
        if (inPart.length === 0) return null
        return (
          <div key={part} className="flex flex-col gap-2.5">
            <div className="flex justify-between text-2xs tracking-caps text-muted-foreground uppercase">
              <span>{DAY_PART_LABEL[part]}</span>
              <span>
                {slotTime(inPart[0]!)} — {slotTime(inPart.at(-1)!)}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2 xl:flex xl:flex-wrap xl:gap-1.5">
              {inPart.map((slot) => {
                const on = new Date(slot).getTime() === picked
                return (
                  <button
                    key={slot}
                    type="button"
                    className={cn(
                      'flex h-10 items-center justify-center border bg-white text-sm tabular-nums xl:h-9 xl:w-13 xl:text-xs',
                      on ? 'border-ink bg-ink font-semibold text-white' : 'xl:hover:border-ink',
                    )}
                    aria-pressed={on}
                    onClick={() => onSelect(slot)}
                  >
                    {slotTime(slot)}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
