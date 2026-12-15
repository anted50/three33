import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { escapeXml, writeXlsx } from './xlsx'

/**
 * Writes a workbook, unzips it again and reads the XML parts back, so the
 * test checks what a spreadsheet app would actually open rather than the
 * writer's internals.
 */
function writeAndUnzip(options: Parameters<typeof writeXlsx>[0]) {
  const parts = unzipSync(writeXlsx(options))
  return Object.fromEntries(Object.entries(parts).map(([name, bytes]) => [name, strFromU8(bytes)]))
}

const columns = [
  { header: 'Дугаар', width: 20 },
  { header: 'Дүн (₮)', width: 14 },
]

describe('writeXlsx', () => {
  it('writes every part a spreadsheet app needs', () => {
    const parts = writeAndUnzip({ sheetName: 'Захиалга', columns, rows: [] })
    expect(Object.keys(parts).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
    ])
    expect(parts['xl/workbook.xml']).toContain('<sheet name="Захиалга" sheetId="1" r:id="rId1"/>')
  })

  it('writes a bold header, widths, and one row per input row', () => {
    const parts = writeAndUnzip({
      sheetName: 'Захиалга',
      columns,
      rows: [
        ['A-1', 12500],
        ['A-2', 0.5],
      ],
    })
    const sheet = parts['xl/worksheets/sheet1.xml'] ?? ''
    expect(sheet).toContain('<col min="1" max="1" width="20" customWidth="1"/>')
    expect(sheet).toContain('<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Дугаар</t></is></c>')
    expect(sheet).toContain('<c r="B2"><v>12500</v></c>')
    expect(sheet).toContain('<c r="B3"><v>0.5</v></c>')
    expect(sheet.match(/<row /g)).toHaveLength(3)
  })

  it('escapes markup and drops characters XML cannot hold', () => {
    expect(escapeXml('a & b <c> "d"')).toBe('a &amp; b &lt;c&gt; "d"')
    expect(escapeXml('line\nnext\ttab\u0007bell')).toBe('line\nnext\ttabbell')
  })

  it('refuses input Excel would reject', () => {
    expect(() => writeXlsx({ sheetName: 'a/b', columns, rows: [] })).toThrow(/sheet name/)
    expect(() => writeXlsx({ sheetName: 'x'.repeat(32), columns, rows: [] })).toThrow(/31/)
    expect(() => writeXlsx({ sheetName: 's', columns, rows: [['only one']] })).toThrow(/one cell per column/)
    expect(() => writeXlsx({ sheetName: 's', columns, rows: [['n', Number.NaN]] })).toThrow(/finite/)
    const tooWide = Array.from({ length: 27 }, () => ({ header: 'h', width: 5 }))
    expect(() => writeXlsx({ sheetName: 's', columns: tooWide, rows: [] })).toThrow(/A\.\.Z/)
  })
})
