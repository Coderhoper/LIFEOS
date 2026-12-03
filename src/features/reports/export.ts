import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { strToU8, zipSync } from 'fflate'

export type ExportColumn = { key: string; label: string }
export type ExportRow = Record<string, string | number | null>

const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

function cellValue(value: string | number | null | undefined) {
  const text = value === null || value === undefined ? '' : String(value)
  return /^[\t\r=+\-@]/.test(text) ? `'${text}` : text
}

function escapeXml(value: string) {
  return [...value]
    .filter((character) => {
      const codePoint = character.codePointAt(0) ?? 0
      return !((codePoint < 0x20 && codePoint !== 0x09 && codePoint !== 0x0a && codePoint !== 0x0d)
        || codePoint === 0xfffe || codePoint === 0xffff)
    })
    .join('')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function columnName(index: number) {
  let value = index + 1
  let name = ''
  while (value > 0) {
    value -= 1
    name = String.fromCharCode(65 + value % 26) + name
    value = Math.floor(value / 26)
  }
  return name
}

function safeSheetName(value: string) {
  const name = [...value]
    .map((character) => '\\/:*?[]'.includes(character) ? '_' : character)
    .join('')
    .replace(/^'+|'+$/g, '')
    .slice(0, 31)
  return name || 'Report'
}

export function buildXlsx(
  columns: ExportColumn[],
  rows: ExportRow[],
  sheetName: string,
) {
  if (columns.length === 0 || columns.length > 16_384 || rows.length + 1 > 1_048_576) {
    throw new RangeError('The report exceeds the supported spreadsheet dimensions.')
  }

  const allRows = [
    columns.map((column) => column.label),
    ...rows.map((row) => columns.map((column) => row[column.key] ?? '')),
  ]
  const sheetRows = allRows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      const reference = `${columnName(columnIndex)}${rowIndex + 1}`
      if (typeof value === 'number') {
        if (!Number.isFinite(value)) throw new TypeError('Spreadsheet values must be finite numbers.')
        return `<c r="${reference}"><v>${value}</v></c>`
      }
      return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(value))}</t></is></c>`
    }).join('')
    return `<row r="${rowIndex + 1}">${cells}</row>`
  }).join('')

  const fileContents = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escapeXml(safeSheetName(sheetName))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`,
  }
  const files = Object.fromEntries(
    Object.entries(fileContents).map(([path, content]) => [path, strToU8(content)]),
  )

  return zipSync(files, { level: 6 })
}

export function buildCsv(columns: ExportColumn[], rows: ExportRow[]) {
  const quote = (value: string | number | null | undefined) => `"${cellValue(value).replaceAll('"', '""')}"`
  return [
    columns.map((column) => quote(column.label)).join(','),
    ...rows.map((row) => columns.map((column) => quote(row[column.key])).join(',')),
  ].join('\r\n')
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function downloadCsv(columns: ExportColumn[], rows: ExportRow[], filename: string) {
  downloadBlob(new Blob([buildCsv(columns, rows)], { type: 'text/csv;charset=utf-8' }), filename)
}

export function downloadXlsx(columns: ExportColumn[], rows: ExportRow[], filename: string, sheetName: string) {
  const bytes = buildXlsx(columns, rows, sheetName)
  const buffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(buffer).set(bytes)
  downloadBlob(new Blob([buffer], { type: XLSX_MIME_TYPE }), filename)
}

export function downloadPdf(columns: ExportColumn[], rows: ExportRow[], title: string, subtitle: string, filename: string) {
  const document = new jsPDF({ orientation: 'landscape' })
  document.setFontSize(16)
  document.text(title, 14, 16)
  document.setFontSize(9)
  document.text(subtitle, 14, 22)
  autoTable(document, {
    startY: 28,
    head: [columns.map((column) => column.label)],
    body: rows.map((row) => columns.map((column) => String(row[column.key] ?? ''))),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [30, 32, 38] },
    margin: { left: 14, right: 14 },
  })
  document.save(filename)
}
