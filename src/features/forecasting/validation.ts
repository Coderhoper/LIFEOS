import { z } from 'zod'

const numericText = (label: string, minimum: number, maximum: number) => z.string()
  .trim()
  .min(1, `${label} is required.`)
  .refine((value) => /^[+-]?(?:\d{1,14}(?:\.\d{0,4})?|\.\d{1,4})$/.test(value), {
    message: `${label} must have at most 14 integer and 4 decimal digits.`,
  })
  .transform(Number)
  .refine(Number.isFinite, `${label} must be a finite number.`)
  .refine((value) => value >= minimum && value <= maximum, {
    message: `${label} must be between ${minimum} and ${maximum}.`,
  })

const fxPathSchema = z.string()
  .trim()
  .transform((value) => value ? value.split(',').map((rate) => rate.trim()) : [])
  .pipe(z.array(z.string().min(1, 'FX path entries cannot be empty.')).max(50, 'FX path supports up to 50 annual rates.'))
  .transform((rates) => rates.map(Number))
  .refine((rates) => rates.every((rate) => Number.isFinite(rate) && rate > 0), {
    message: 'Each FX path rate must be a positive finite number.',
  })

export const forecastDraftSchema = z.object({
  name: z.string().trim().min(1, 'Scenario name is required.').max(80, 'Scenario name must be 80 characters or fewer.'),
  scenario_type: z.enum(['conservative', 'moderate', 'optimistic', 'custom']),
  projection_months: numericText('Projection months', 1, 600)
    .refine(Number.isInteger, 'Projection months must be a whole number.'),
  monthly_salary_contribution_usd: numericText('Monthly salary contribution', 0, 99_999_999_999_999),
  annual_contribution_increase_pct: numericText('Annual contribution increase', 0, 100),
  monthly_forex_withdrawals_usd: numericText('Monthly Forex withdrawals', 0, 99_999_999_999_999),
  monthly_software_income_usd: numericText('Monthly software income', 0, 99_999_999_999_999),
  monthly_freelance_income_usd: numericText('Monthly freelance income', 0, 99_999_999_999_999),
  monthly_other_income_usd: numericText('Monthly other income', 0, 99_999_999_999_999),
  fx_path: fxPathSchema,
  annual_return_pct: numericText('Annual return', -99.9999, 100),
  annual_fees_pct: numericText('Annual fees', 0, 50),
  annual_inflation_pct: numericText('Annual inflation', 0, 100),
})

export type ForecastDraftInput = z.input<typeof forecastDraftSchema>
