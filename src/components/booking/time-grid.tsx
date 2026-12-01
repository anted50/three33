import { DAY_PART_LABEL, dayPart, slotTime } from '~/lib/booking/calendar'
import type { DayPart } from '~/lib/booking/calendar'

const PARTS: DayPart[] = ['morning', 'day', 'evening']

/**
 * Free start times in three groups — "ӨГЛӨӨ", "ӨДӨР", "ОРОЙ" — each headed
 * with its first and last time, as plain bordered boxes; the picked one black.
 */
export function TimeGrid({ slots, selected, onSelect }: { slots: string[]; selected: string | null; onSelect: (slot: string) => void }) {
  const picked = selected === null ? null : new Date(selected).getTime()
  return (
    <div className="bk-parts">
      {PARTS.map((part) => {
        const inPart = slots.filter((slot) => dayPart(slot) === part)
        if (inPart.length === 0) return null
        return (
          <div key={part} className="bk-part">
            <div className="bk-part__head">
              <span>{DAY_PART_LABEL[part]}</span>
              <span>
                {slotTime(inPart[0]!)} — {slotTime(inPart.at(-1)!)}
              </span>
            </div>
            <div className="bk-times">
              {inPart.map((slot) => {
                const on = new Date(slot).getTime() === picked
                return (
                  <button key={slot} type="button" className="bk-time" data-selected={on} aria-pressed={on} onClick={() => onSelect(slot)}>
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
