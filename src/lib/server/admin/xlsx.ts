import { zipSync, strToU8 } from 'fflate'
import { assert } from '~/lib/assert'

/**
 * A minimal .xlsx writer: one sheet, string and number cells, a bold header
 * row and fixed column widths. That is everything the order export needs.
 *
 * Why not a spreadsheet library: exceljs (the previous choice) carried
 * unfixed advisories through unzipper, archiver and glob, and was most of the
 * Worker bundle. The alternatives either pull the same archiver family back
 * in (write-excel-file) or have their own advisories (the npm `xlsx`). An
 * .xlsx file is a zip of a few XML parts, so we write those parts here and
 * leave only the zipping to fflate, which has no dependencies.
 *
 * Strings are written inline (`t="inlineStr"`) rather than through a shared
 * strings table: one fewer part to keep consistent, and Excel, LibreOffice,
 * Numbers and Google Sheets all read it.
 */

export type XlsxCell = string | number

export interface XlsxColumn {
  header: string
  /** In Excel's character-width units, as in the column width dialog. */
  width: number
}

/** Columns A to Z. The export has seven; past Z the reference needs two letters. */
const XLSX_COLUMNS_MAX = 26
/** Excel's own sheet limit, header row included. */
const XLSX_ROWS_MAX = 1_048_576
/** Excel refuses longer sheet names. */
const XLSX_SHEET_NAME_LENGTH_MAX = 31
/** Excel's limit for the text in one cell. */
const XLSX_CELL_TEXT_LENGTH_MAX = 32_767

/** Index into styles.xml's cellXfs: 0 is the default, 1 is bold. */
const STYLE_INDEX_BOLD = 1

export function writeXlsx(options: {
  sheetName: string
  columns: readonly XlsxColumn[]
  rows: readonly (readonly XlsxCell[])[]
}): Uint8Array {
  const { sheetName, columns, rows } = options
  assertSheetName(sheetName)
  assert(columns.length > 0, 'xlsx needs at least one column')
  assert(columns.length <= XLSX_COLUMNS_MAX, 'xlsx column count within A..Z')
  assert(rows.length + 1 <= XLSX_ROWS_MAX, 'xlsx row count within the Excel limit')
  for (const row of rows) {
    assert(row.length === columns.length, 'xlsx row has one cell per column')
  }

  const sheetXml = sheetXmlFor(columns, rows)
  const bytes = zipSync(
    {
      '[Content_Types].xml': strToU8(CONTENT_TYPES_XML),
      '_rels/.rels': strToU8(ROOT_RELS_XML),
      'xl/workbook.xml': strToU8(workbookXmlFor(sheetName)),
      'xl/_rels/workbook.xml.rels': strToU8(WORKBOOK_RELS_XML),
      'xl/styles.xml': strToU8(STYLES_XML),
      'xl/worksheets/sheet1.xml': strToU8(sheetXml),
    },
    { level: 6 },
  )

  // A zip starts with a local file header, "PK\x03\x04".
  assert(bytes[0] === 0x50, 'xlsx output is a zip (P)')
  assert(bytes[1] === 0x4b, 'xlsx output is a zip (K)')
  return bytes
}

function assertSheetName(sheetName: string) {
  assert(sheetName.length > 0, 'xlsx sheet name is not empty')
  assert(sheetName.length <= XLSX_SHEET_NAME_LENGTH_MAX, 'xlsx sheet name within 31 characters')
  assert(!/[[\]:*?/\\]/.test(sheetName), 'xlsx sheet name has none of [ ] : * ? / \\')
}

function sheetXmlFor(columns: readonly XlsxColumn[], rows: readonly (readonly XlsxCell[])[]): string {
  const columnsXml = columns
    .map((column, index) => {
      assert(Number.isFinite(column.width), 'xlsx column width is finite')
      assert(column.width > 0, 'xlsx column width is positive')
      const number = index + 1
      return `<col min="${number}" max="${number}" width="${column.width}" customWidth="1"/>`
    })
    .join('')

  const headerXml = rowXmlFor(
    1,
    columns.map((column) => column.header),
    STYLE_INDEX_BOLD,
  )
  const bodyXml = rows.map((row, index) => rowXmlFor(index + 2, row, null)).join('')

  return (
    XML_DECLARATION +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<cols>${columnsXml}</cols>` +
    `<sheetData>${headerXml}${bodyXml}</sheetData>` +
    `</worksheet>`
  )
}

/** `rowNumber` is Excel's: the header is row 1. */
function rowXmlFor(rowNumber: number, cells: readonly XlsxCell[], styleIndex: number | null): string {
  assert(Number.isInteger(rowNumber), 'xlsx row number is an integer')
  assert(rowNumber >= 1, 'xlsx row numbers start at 1')
  const styleAttribute = styleIndex === null ? '' : ` s="${styleIndex}"`
  const cellsXml = cells
    .map((cell, index) => {
      const reference = `${columnLetter(index)}${rowNumber}`
      if (typeof cell === 'number') {
        assert(Number.isFinite(cell), 'xlsx number cell is finite')
        return `<c r="${reference}"${styleAttribute}><v>${cell}</v></c>`
      } else {
        assert(cell.length <= XLSX_CELL_TEXT_LENGTH_MAX, 'xlsx text cell within the Excel limit')
        return (
          `<c r="${reference}" t="inlineStr"${styleAttribute}>` +
          `<is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`
        )
      }
    })
    .join('')
  return `<row r="${rowNumber}">${cellsXml}</row>`
}

/** 0 → A, 25 → Z. */
function columnLetter(columnIndex: number): string {
  assert(Number.isInteger(columnIndex), 'xlsx column index is an integer')
  assert(columnIndex >= 0, 'xlsx column index is not negative')
  assert(columnIndex < XLSX_COLUMNS_MAX, 'xlsx column index within A..Z')
  return String.fromCharCode(0x41 + columnIndex)
}

/**
 * Escapes text for an XML element body, and drops the control characters XML
 * 1.0 cannot hold at all (everything below U+0020 but tab, line feed and
 * carriage return). An address pasted with a stray control character would
 * otherwise make Excel call the whole file corrupt.
 */
export function escapeXml(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function workbookXmlFor(sheetName: string): string {
  return (
    XML_DECLARATION +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="${escapeXml(sheetName).replace(/"/g, '&quot;')}" sheetId="1" r:id="rId1"/></sheets>` +
    `</workbook>`
  )
}

const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

const CONTENT_TYPES_XML =
  XML_DECLARATION +
  `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
  `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
  `<Default Extension="xml" ContentType="application/xml"/>` +
  `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
  `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
  `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
  `</Types>`

const ROOT_RELS_XML =
  XML_DECLARATION +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
  `</Relationships>`

const WORKBOOK_RELS_XML =
  XML_DECLARATION +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
  `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
  `</Relationships>`

/**
 * The smallest styles part Excel accepts without a repair prompt: it insists
 * on one fill of pattern "none" and one of "gray125", in that order. cellXfs
 * index 0 is the default style and index 1 (STYLE_INDEX_BOLD) uses font 1.
 */
const STYLES_XML =
  XML_DECLARATION +
  `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>` +
  `<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
  `<fills count="2"><fill><patternFill patternType="none"/></fill>` +
  `<fill><patternFill patternType="gray125"/></fill></fills>` +
  `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
  `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>` +
  `</styleSheet>`
