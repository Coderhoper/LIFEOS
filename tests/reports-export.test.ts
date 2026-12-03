import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { buildCsv, buildXlsx } from '../src/features/reports/export'

describe('report exports', () => {
  it('escapes CSV fields and neutralizes formula-leading values', () => {
    const csv = buildCsv(
      [{ key: 'name', label: 'Name' }, { key: 'amount', label: 'Amount' }],
      [{ name: '=HYPERLINK("https://example.test")', amount: 125.5 }],
    )

    expect(csv).toContain(`"'=HYPERLINK(""https://example.test"")"`)
    expect(csv).toContain('"125.5"')
  })

  it('writes strings as escaped inline text and numbers as numeric XLSX cells', () => {
    const archive = unzipSync(buildXlsx(
      [{ key: 'description', label: 'Description & notes' }, { key: 'amount', label: 'Amount' }],
      [{ description: '=1+1 <not a formula>', amount: 125.5 }],
      'Quarterly/Forecast',
    ))
    const workbook = strFromU8(archive['xl/workbook.xml'])
    const worksheet = strFromU8(archive['xl/worksheets/sheet1.xml'])

    expect(workbook).toContain('name="Quarterly_Forecast"')
    expect(worksheet).toContain('Description &amp; notes')
    expect(worksheet).toContain('=1+1 &lt;not a formula&gt;')
    expect(worksheet).toContain('<c r="B2"><v>125.5</v></c>')
    expect(worksheet).not.toContain('<f>')
  })

  it('rejects invalid numbers and reports larger than the XLSX row limit', () => {
    expect(() => buildXlsx([{ key: 'value', label: 'Value' }], [{ value: Number.NaN }], 'Report'))
      .toThrow('finite numbers')
    expect(() => buildXlsx([], [], 'Report')).toThrow('spreadsheet dimensions')
  })
})
