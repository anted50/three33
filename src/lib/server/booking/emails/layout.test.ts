import { describe, expect, it } from 'vitest'
import { localStamp, localStampWithDay, render } from './layout'

describe('booking email layout', () => {
  it('writes times in Ulaanbaatar time', () => {
    expect(localStamp(new Date('2030-01-04T02:00:00Z'))).toBe('2030.01.04 10:00')
    // 20:00 UTC on the 3rd is already Friday the 4th in Ulaanbaatar.
    expect(localStampWithDay(new Date('2030-01-03T20:00:00Z'))).toBe('2030.01.04 Баасан (Friday) 04:00')
    expect(localStampWithDay(new Date('2026-12-16T03:00:00Z'))).toBe('2026.12.16 Лхагва (Wednesday) 11:00')
  })

  it('escapes whatever the customer typed', () => {
    const { html, text } = render({
      to: { email: 'a@b.c', name: 'x' },
      subject: 's',
      heading: 'Цаг баталгаажлаа',
      headline: '2030.01.04 10:00',
      rows: [['Нэр', '<script>alert(1)</script>']],
      footnote: 'note',
    })
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(text).toContain('Нэр: <script>alert(1)</script>') // plain text is not HTML
  })
})
