import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { HypotheticalBanner } from '../components/HypotheticalBanner'
import { StatCard } from '../components/StatCard'
import { useAuth } from '../auth/AuthContext'
import { forecastDraftSchema, type ForecastDraftInput } from '../features/forecasting/validation'
import { supabase } from '../integrations/supabase/client'

type ScenarioType = 'conservative' | 'moderate' | 'optimistic' | 'custom'
type Scenario = { id: string; name: string; scenario_type: ScenarioType; projection_months: number }
type Assumptions = {
  monthly_salary_contribution_usd: number
  annual_contribution_increase_pct: number
  monthly_forex_withdrawals_usd: number
  monthly_software_income_usd: number
  monthly_freelance_income_usd: number
  monthly_other_income_usd: number
  fx_path: number[]
  annual_return_pct: number
  annual_fees_pct: number
  annual_inflation_pct: number
  projection_months: number
}
type ContributionPoint = {
  month: number
  date: string
  monthly_contribution_usd: number
  cumulative_contributions_usd: number
}
type PortfolioPoint = {
  month: number
  date: string
  portfolio_value_base: number
  portfolio_value_real_base: number
  net_worth_base: number | null
  net_worth_real_base: number | null
  fx_usd_to_base: number
}
type ForecastResult = {
  scenario_id: string
  scenario_name: string
  scenario_type: ScenarioType
  as_of_date: string
  base_currency: string
  assumptions: Assumptions
  starting_values: {
    current_contributions_usd: number
    confirmed_contribution_records: number
    current_portfolio_value_base: number | null
    current_net_worth_base: number | null
    investment_valuation_records: number
    all_valuation_records: number
  }
  contribution_series: ContributionPoint[]
  portfolio_series: PortfolioPoint[]
  milestones: Array<{ target_usd: number; month: number | null }>
  missing_data: string[]
}
type ForecastRun = { result_id: string; result: ForecastResult }
type ResultRow = { id: string; scenario_id: string; result: ForecastResult; computed_at: string }

type AssumptionDraft = ForecastDraftInput

const blankDraft = (): AssumptionDraft => ({
  name: 'My scenario',
  scenario_type: 'conservative',
  projection_months: '120',
  monthly_salary_contribution_usd: '0',
  annual_contribution_increase_pct: '0',
  monthly_forex_withdrawals_usd: '0',
  monthly_software_income_usd: '0',
  monthly_freelance_income_usd: '0',
  monthly_other_income_usd: '0',
  fx_path: '',
  annual_return_pct: '0',
  annual_fees_pct: '0',
  annual_inflation_pct: '0',
})

function parseForecastRun(value: unknown): ForecastRun {
  if (!value || typeof value !== 'object') throw new Error('The forecast service returned an invalid response.')
  const record = value as Record<string, unknown>
  if (typeof record.result_id !== 'string' || !record.result || typeof record.result !== 'object') {
    throw new Error('The forecast service returned an incomplete response.')
  }
  return { result_id: record.result_id, result: record.result as ForecastResult }
}

function formatCurrency(value: number, currency: string) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value)
}

function toDraft(scenario: Scenario, assumptions: Assumptions): AssumptionDraft {
  return {
    name: scenario.name,
    scenario_type: scenario.scenario_type,
    projection_months: String(scenario.projection_months),
    monthly_salary_contribution_usd: String(assumptions.monthly_salary_contribution_usd),
    annual_contribution_increase_pct: String(assumptions.annual_contribution_increase_pct),
    monthly_forex_withdrawals_usd: String(assumptions.monthly_forex_withdrawals_usd),
    monthly_software_income_usd: String(assumptions.monthly_software_income_usd),
    monthly_freelance_income_usd: String(assumptions.monthly_freelance_income_usd),
    monthly_other_income_usd: String(assumptions.monthly_other_income_usd),
    fx_path: assumptions.fx_path.join(', '),
    annual_return_pct: String(assumptions.annual_return_pct),
    annual_fees_pct: String(assumptions.annual_fees_pct),
    annual_inflation_pct: String(assumptions.annual_inflation_pct),
  }
}

export function ForecastingPage() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const [selectedId, setSelectedId] = useState('')
  const [draftState, setDraftState] = useState<{ key: string; value: AssumptionDraft }>({ key: '__new__', value: blankDraft() })
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  const scenariosQuery = useQuery({
    queryKey: ['financial-scenarios', session?.user.id],
    enabled: Boolean(supabase && session?.user.id),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('financial_scenarios')
        .select('id,name,scenario_type,projection_months').order('created_at')
      if (error) throw error
      return (data ?? []) as Scenario[]
    },
  })
  const scenarios = scenariosQuery.data ?? []
  const currentScenario = selectedId === '__new__'
    ? null
    : scenarios.find((scenario) => scenario.id === selectedId) ?? scenarios[0] ?? null
  const activeScenarioId = currentScenario?.id ?? ''

  const assumptionsQuery = useQuery({
    queryKey: ['scenario-assumptions', session?.user.id, activeScenarioId],
    enabled: Boolean(supabase && session?.user.id && activeScenarioId),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('scenario_assumptions')
        .select('*').eq('scenario_id', activeScenarioId).single()
      if (error) throw error
      return data as Assumptions
    },
  })
  const draftKey = currentScenario?.id ?? '__new__'
  const draft = draftState.key === draftKey
    ? draftState.value
    : currentScenario && assumptionsQuery.data
      ? toDraft(currentScenario, assumptionsQuery.data)
      : blankDraft()

  const resultsQuery = useQuery({
    queryKey: ['scenario-results', session?.user.id, activeScenarioId],
    enabled: Boolean(supabase && session?.user.id && activeScenarioId),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('scenario_results')
        .select('id,scenario_id,result,computed_at')
        .eq('scenario_id', activeScenarioId)
        .order('computed_at', { ascending: false })
        .limit(10)
      if (error) throw error
      return (data ?? []) as ResultRow[]
    },
  })

  const saveScenario = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const parsed = forecastDraftSchema.safeParse(draft)
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Scenario assumptions are invalid.')
      const {
        name, scenario_type, projection_months, fx_path,
        monthly_salary_contribution_usd, annual_contribution_increase_pct,
        monthly_forex_withdrawals_usd, monthly_software_income_usd,
        monthly_freelance_income_usd, monthly_other_income_usd,
        annual_return_pct, annual_fees_pct, annual_inflation_pct,
      } = parsed.data
      const values = {
        monthly_salary_contribution_usd,
        annual_contribution_increase_pct,
        monthly_forex_withdrawals_usd,
        monthly_software_income_usd,
        monthly_freelance_income_usd,
        monthly_other_income_usd,
        annual_return_pct,
        annual_fees_pct,
        annual_inflation_pct,
      }

      let scenarioId = activeScenarioId
      if (scenarioId) {
        const { error } = await supabase.from('financial_scenarios')
          .update({ name, scenario_type, projection_months })
          .eq('id', scenarioId)
        if (error) throw error
      } else {
        const { data, error } = await supabase.from('financial_scenarios')
          .insert({ name, scenario_type, projection_months })
          .select('id')
          .single()
        if (error) throw error
        scenarioId = data.id
      }

      const { error: assumptionError } = await supabase.from('scenario_assumptions')
        .upsert({ scenario_id: scenarioId, ...values, fx_path }, { onConflict: 'user_id,scenario_id' })
      if (assumptionError) {
        if (!activeScenarioId) {
          const { error: cleanupError } = await supabase.from('financial_scenarios').delete().eq('id', scenarioId)
          if (cleanupError) {
            throw new Error(`Could not save assumptions (${assumptionError.message}) or remove the incomplete scenario (${cleanupError.message}).`)
          }
        }
        throw assumptionError
      }
      return scenarioId
    },
    onSuccess: async (scenarioId) => {
      setDraftState({ key: scenarioId, value: draft })
      setSelectedId(scenarioId)
      setMessage('Scenario assumptions saved.')
      setErrorMessage('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['financial-scenarios', session?.user.id] }),
        queryClient.invalidateQueries({ queryKey: ['scenario-assumptions', session?.user.id] }),
      ])
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Scenario could not be saved.'),
  })

  const runScenario = useMutation({
    mutationFn: async () => {
      if (!supabase || !activeScenarioId) throw new Error('Save a scenario before running it.')
      const { data, error } = await supabase.rpc('rpc_run_scenario', { p_scenario_id: activeScenarioId })
      if (error) throw error
      return parseForecastRun(data)
    },
    onSuccess: async () => {
      setMessage('Forecast calculated from your recorded contributions and valuations.')
      setErrorMessage('')
      await queryClient.invalidateQueries({ queryKey: ['scenario-results', session?.user.id, activeScenarioId] })
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Forecast could not be calculated.'),
  })

  const result = runScenario.data?.result
    ?? resultsQuery.data?.[0]?.result
    ?? null
  const contributionChartData = useMemo(() => result?.contribution_series.map((point) => ({
    ...point,
    period: point.month === 0 ? 'Now' : `${point.month} mo`,
  })) ?? [], [result])
  const portfolioChartData = useMemo(() => result?.portfolio_series.map((point) => ({
    ...point,
    period: `${point.month} mo`,
  })) ?? [], [result])

  function updateDraft<Key extends keyof AssumptionDraft>(key: Key, value: AssumptionDraft[Key]) {
    setDraftState((current) => ({
      key: draftKey,
      value: { ...(current.key === draftKey ? current.value : draft), [key]: value },
    }))
    setMessage('')
    setErrorMessage('')
  }

  function startNewScenario() {
    setSelectedId('__new__')
    setDraftState({ key: '__new__', value: blankDraft() })
    setMessage('')
    setErrorMessage('')
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    setErrorMessage('')
    saveScenario.mutate()
  }

  const latestMilestones = result?.milestones ?? []
  return (
    <div className="stage7-page">
      <div className="page-heading">
        <div><p className="eyebrow">Plan</p><h1>Forecasting</h1><p className="page-subtitle">Contributions stay separate from return-based portfolio scenarios.</p></div>
        <button className="secondary-button" type="button" onClick={startNewScenario}>New scenario</button>
      </div>
      {scenariosQuery.isError && <p className="inline-error" role="alert">{scenariosQuery.error.message}</p>}
      {assumptionsQuery.isError && <p className="inline-error" role="alert">{assumptionsQuery.error.message}</p>}
      {resultsQuery.isError && <p className="inline-error" role="alert">{resultsQuery.error.message}</p>}
      {errorMessage && <p className="inline-error" role="alert">{errorMessage}</p>}
      {message && <p className="inline-success" role="status">{message}</p>}

      <section className="panel stage7-panel">
        <div className="panel-heading"><h2>Scenario assumptions</h2>{scenarios.length > 0 && <span className="status-badge neutral">{scenarios.length} saved</span>}</div>
        <form className="form-grid" onSubmit={submit}>
          {scenarios.length > 0 && <label className="span-two">Saved scenario
            <select value={activeScenarioId} onChange={(event) => {
              setSelectedId(event.target.value || '__new__')
              setMessage('')
              setErrorMessage('')
            }}>
              {scenarios.map((scenario) => <option key={scenario.id} value={scenario.id}>{scenario.name} · {scenario.scenario_type}</option>)}
              {selectedId === '__new__' && <option value="">New scenario</option>}
            </select>
          </label>}
          <label>Scenario name<input value={draft.name} onChange={(event) => updateDraft('name', event.target.value)} maxLength={80} required /></label>
          <label>Scenario type<select value={draft.scenario_type} onChange={(event) => updateDraft('scenario_type', event.target.value as ScenarioType)}>
            {(['conservative', 'moderate', 'optimistic', 'custom'] as const).map((type) => <option key={type} value={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}
          </select></label>
          <label>Projection length (months)<input type="number" min="1" max="600" step="1" value={draft.projection_months} onChange={(event) => updateDraft('projection_months', event.target.value)} required /></label>
          <label>Monthly salary contribution (USD)<input type="number" min="0" step="0.0001" value={draft.monthly_salary_contribution_usd} onChange={(event) => updateDraft('monthly_salary_contribution_usd', event.target.value)} /></label>
          <label>Annual contribution increase (%)<input type="number" min="0" max="100" step="0.0001" value={draft.annual_contribution_increase_pct} onChange={(event) => updateDraft('annual_contribution_increase_pct', event.target.value)} /></label>
          <label>Monthly Forex withdrawals (USD)<input type="number" min="0" step="0.0001" value={draft.monthly_forex_withdrawals_usd} onChange={(event) => updateDraft('monthly_forex_withdrawals_usd', event.target.value)} /></label>
          <label>Monthly software income (USD)<input type="number" min="0" step="0.0001" value={draft.monthly_software_income_usd} onChange={(event) => updateDraft('monthly_software_income_usd', event.target.value)} /></label>
          <label>Monthly freelance income (USD)<input type="number" min="0" step="0.0001" value={draft.monthly_freelance_income_usd} onChange={(event) => updateDraft('monthly_freelance_income_usd', event.target.value)} /></label>
          <label>Monthly other income (USD)<input type="number" min="0" step="0.0001" value={draft.monthly_other_income_usd} onChange={(event) => updateDraft('monthly_other_income_usd', event.target.value)} /></label>
          <label className="span-two">Annual FX path (USD to base-currency rates, comma separated)
            <input placeholder="Leave blank to use your recorded USD exchange rate" value={draft.fx_path} onChange={(event) => updateDraft('fx_path', event.target.value)} />
            <small className="field-hint">Each rate applies for one year; the last entered rate continues after the final year. These are assumptions, not live rates.</small>
          </label>
          <label>Annual return assumption (%)<input type="number" min="-99.9999" max="100" step="0.0001" value={draft.annual_return_pct} onChange={(event) => updateDraft('annual_return_pct', event.target.value)} /></label>
          <label>Annual fees (%)<input type="number" min="0" max="50" step="0.0001" value={draft.annual_fees_pct} onChange={(event) => updateDraft('annual_fees_pct', event.target.value)} /></label>
          <label>Annual inflation (%)<input type="number" min="0" max="100" step="0.0001" value={draft.annual_inflation_pct} onChange={(event) => updateDraft('annual_inflation_pct', event.target.value)} /></label>
          <div className="form-actions">
            <button className="secondary-button" type="submit" disabled={saveScenario.isPending}>{saveScenario.isPending ? 'Saving…' : 'Save assumptions'}</button>
            <button className="primary-button" type="button" disabled={!activeScenarioId || saveScenario.isPending || runScenario.isPending} onClick={() => runScenario.mutate()}>
              {runScenario.isPending ? 'Calculating…' : 'Run forecast'}
            </button>
          </div>
        </form>
      </section>

      {scenarios.length === 0 && !scenariosQuery.isPending && <section className="panel">
        <p className="field-hint">No scenarios are saved yet. Enter assumptions above and save; starting values will be read from your recorded contributions and valuations.</p>
      </section>}

      {result && <>
        <section className="panel stage7-panel">
          <div className="panel-heading"><h2>Recorded starting values</h2><span className="field-hint">As of {result.as_of_date} · {result.base_currency}</span></div>
          <div className="dashboard-grid stage7-stats">
            <StatCard label="Confirmed contributions" value={formatCurrency(result.starting_values.current_contributions_usd, 'USD')} note={`${result.starting_values.confirmed_contribution_records} records`} />
            <StatCard label="Current portfolio" value={result.starting_values.current_portfolio_value_base === null ? 'Not available' : formatCurrency(result.starting_values.current_portfolio_value_base, result.base_currency)} note={`${result.starting_values.investment_valuation_records} current valuations`} />
            <StatCard label="Current net worth" value={result.starting_values.current_net_worth_base === null ? 'Not available' : formatCurrency(result.starting_values.current_net_worth_base, result.base_currency)} note={`${result.starting_values.all_valuation_records} current valuation records`} />
          </div>
          {result.missing_data.map((item) => <p className="field-hint" key={item}>{item}</p>)}
        </section>

        <section className="panel stage7-panel">
          <div className="panel-heading"><h2>Contribution-only milestones</h2><span className="field-hint">Returns, fees, inflation, and FX do not affect these dates.</span></div>
          <div className="dashboard-grid stage7-stats">
            {latestMilestones.map((milestone) => <StatCard
              key={milestone.target_usd}
              label={`USD ${milestone.target_usd.toLocaleString()} contributions`}
              value={milestone.month === null ? 'Not reached' : milestone.month === 0 ? 'Already reached' : `${milestone.month} months`}
              note="Cumulative contributions only"
            />)}
          </div>
        </section>

        <section className="panel stage7-panel">
          <div className="panel-heading"><h2>Cumulative contributions</h2></div>
          <HypotheticalBanner>Hypothetical contribution schedule only. It uses your confirmed contribution total plus the assumptions above; no investment returns are included.</HypotheticalBanner>
          <div className="stage7-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={contributionChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="period" minTickGap={24} />
                <YAxis tickFormatter={(value: number) => `$${Math.round(value / 1000)}k`} />
                <Tooltip formatter={(value) => formatCurrency(Number(value), 'USD')} />
                <Line type="monotone" dataKey="cumulative_contributions_usd" name="Cumulative contributions" stroke="#d6b86a" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="panel stage7-panel">
          <div className="panel-heading"><h2>Portfolio and net worth scenarios</h2><span className="field-hint">Nominal and inflation-adjusted values</span></div>
          <HypotheticalBanner>Hypothetical scenario, not a guaranteed return. Portfolio and net worth projections start only from recorded current valuations.</HypotheticalBanner>
          {portfolioChartData.length > 0
            ? <div className="stage7-chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={portfolioChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="period" minTickGap={24} />
                  <YAxis tickFormatter={(value: number) => `${Math.round(value / 1000)}k`} />
                  <Tooltip formatter={(value) => value === null ? 'Unavailable' : formatCurrency(Number(value), result.base_currency)} />
                  <Line type="monotone" dataKey="portfolio_value_base" name="Portfolio value" stroke="#d6b86a" dot={false} />
                  <Line type="monotone" dataKey="portfolio_value_real_base" name="Portfolio value (real)" stroke="#59c6a5" dot={false} />
                  <Line type="monotone" dataKey="net_worth_base" name="Net worth" stroke="#8aa7ff" dot={false} connectNulls={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            : <p className="field-hint">Portfolio projections are unavailable until a current investment valuation is recorded and an FX rate is available for the base currency.</p>}
        </section>
      </>}
    </div>
  )
}
