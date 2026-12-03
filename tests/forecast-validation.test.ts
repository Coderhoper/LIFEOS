import { describe, expect, it } from 'vitest'
import { forecastDraftSchema } from '../src/features/forecasting/validation'

const validDraft = {
  name: '  My forecast  ',
  scenario_type: 'moderate' as const,
  projection_months: '120',
  monthly_salary_contribution_usd: '125.2500',
  annual_contribution_increase_pct: '3.5',
  monthly_forex_withdrawals_usd: '0',
  monthly_software_income_usd: '0',
  monthly_freelance_income_usd: '0',
  monthly_other_income_usd: '0',
  fx_path: '130.5, 132',
  annual_return_pct: '7.25',
  annual_fees_pct: '0.5',
  annual_inflation_pct: '2',
}

describe('forecast assumptions validation', () => {
  it('trims names, parses bounded numbers, and normalizes the FX path', () => {
    const result = forecastDraftSchema.safeParse(validDraft)

    expect(result.success).toBe(true)
    if (!result.success) return
    expect(result.data.name).toBe('My forecast')
    expect(result.data.projection_months).toBe(120)
    expect(result.data.monthly_salary_contribution_usd).toBe(125.25)
    expect(result.data.fx_path).toEqual([130.5, 132])
  })

  it.each([
    ['fractional projection length', { projection_months: '1.5' }],
    ['out-of-range return', { annual_return_pct: '-100' }],
    ['too many decimals for numeric(18,4)', { monthly_salary_contribution_usd: '1.23456' }],
    ['empty FX entry', { fx_path: '130,,132' }],
    ['zero FX rate', { fx_path: '0' }],
    ['too many FX rates', { fx_path: Array(51).fill('1').join(',') }],
    ['empty name', { name: '   ' }],
  ])('rejects %s', (_description, changes) => {
    expect(forecastDraftSchema.safeParse({ ...validDraft, ...changes }).success).toBe(false)
  })

  it('accepts the lowest four-decimal return supported by the database check', () => {
    expect(forecastDraftSchema.safeParse({ ...validDraft, annual_return_pct: '-99.9999' }).success).toBe(true)
  })
})
