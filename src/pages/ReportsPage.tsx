import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { HypotheticalBanner } from '../components/HypotheticalBanner'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../integrations/supabase/client'
import { downloadCsv, downloadPdf, downloadXlsx, type ExportColumn, type ExportRow } from '../features/reports/export'

type ReportKey =
  | 'monthly-income' | 'annual-income' | 'forex-performance' | 'investment-contributions'
  | 'portfolio-valuation' | 'asset-allocation' | 'dividends-interest' | 'investment-returns'
  | 'net-worth' | 'forecasts' | 'software-productivity' | 'project-completion'
  | 'goal-achievement' | 'activity-performance' | 'habit-consistency'
type ReportDefinition = {
  key: ReportKey
  title: string
  description: string
  dateDependent: boolean
  totalStrategy: 'sum' | 'average' | 'latest' | 'none'
}
type RawRow = Record<string, unknown>
type ReportData = {
  income: RawRow[]
  forex: RawRow[]
  contributions: RawRow[]
  valuations: RawRow[]
  assets: RawRow[]
  allocations: RawRow[]
  transactions: RawRow[]
  portfolio: RawRow[]
  netWorth: RawRow[]
  scenarioResults: RawRow[]
  scenarios: RawRow[]
  learningHours: RawRow[]
  projects: RawRow[]
  goals: RawRow[]
  activities: RawRow[]
  habits: RawRow[]
}
type ReportRow = { id: string; period: string; category: string; value: number | null; unit: string; records: number }
type Total = { unit: string; value: number }

const reports: ReportDefinition[] = [
  { key: 'monthly-income', title: 'Monthly income', description: 'Recorded earned and received income by month and currency.', dateDependent: true, totalStrategy: 'sum' },
  { key: 'annual-income', title: 'Annual income', description: 'Recorded earned and received income by year and currency.', dateDependent: true, totalStrategy: 'sum' },
  { key: 'forex-performance', title: 'Forex performance', description: 'Closed trade results grouped by month and quote currency.', dateDependent: true, totalStrategy: 'sum' },
  { key: 'investment-contributions', title: 'Investment contributions', description: 'Confirmed contributions, denominated in USD.', dateDependent: true, totalStrategy: 'sum' },
  { key: 'portfolio-valuation', title: 'Portfolio valuation', description: 'Latest recorded values for currently held investments.', dateDependent: false, totalStrategy: 'sum' },
  { key: 'asset-allocation', title: 'Asset allocation', description: 'Current recorded allocation compared with your targets.', dateDependent: false, totalStrategy: 'sum' },
  { key: 'dividends-interest', title: 'Dividends & interest', description: 'Recorded investment income net of recorded fees and taxes.', dateDependent: true, totalStrategy: 'sum' },
  { key: 'investment-returns', title: 'Investment returns', description: 'Current return components from the portfolio summary.', dateDependent: false, totalStrategy: 'none' },
  { key: 'net-worth', title: 'Net worth', description: 'Recorded net-worth snapshots in the selected period.', dateDependent: true, totalStrategy: 'latest' },
  { key: 'forecasts', title: 'Forecasts', description: 'Saved contribution milestones and portfolio projections.', dateDependent: true, totalStrategy: 'none' },
  { key: 'software-productivity', title: 'Software productivity', description: 'Logged learning hours by project and month.', dateDependent: true, totalStrategy: 'sum' },
  { key: 'project-completion', title: 'Project completion', description: 'Current completion percentages from project tasks and milestones.', dateDependent: false, totalStrategy: 'average' },
  { key: 'goal-achievement', title: 'Goal achievement', description: 'Current recorded progress for goals.', dateDependent: false, totalStrategy: 'average' },
  { key: 'activity-performance', title: 'Activity performance', description: 'Completed activities and recorded duration by month.', dateDependent: true, totalStrategy: 'sum' },
  { key: 'habit-consistency', title: 'Habit consistency', description: 'Average logged habit completion rate by month.', dateDependent: true, totalStrategy: 'average' },
]

const exportColumns: ExportColumn[] = [
  { key: 'period', label: 'Period' },
  { key: 'category', label: 'Category' },
  { key: 'value', label: 'Value' },
  { key: 'unit', label: 'Unit' },
  { key: 'records', label: 'Records' },
]

function rowString(row: RawRow, key: string) {
  return String(row[key] ?? '')
}

function rowNumber(row: RawRow, key: string) {
  const value = Number(row[key] ?? 0)
  return Number.isFinite(value) ? value : 0
}

function isWithinRange(value: string, from: string, to: string) {
  const day = value.slice(0, 10)
  return Boolean(day && day >= from && day <= to)
}

function dateRangeForPriorPeriod(from: string, to: string) {
  const start = new Date(`${from}T00:00:00Z`)
  const end = new Date(`${to}T00:00:00Z`)
  const days = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1)
  const priorEnd = new Date(start)
  priorEnd.setUTCDate(priorEnd.getUTCDate() - 1)
  const priorStart = new Date(priorEnd)
  priorStart.setUTCDate(priorStart.getUTCDate() - days + 1)
  return { from: priorStart.toISOString().slice(0, 10), to: priorEnd.toISOString().slice(0, 10) }
}

function groupedRows(
  records: RawRow[],
  period: (row: RawRow) => string,
  category: (row: RawRow) => string,
  value: (row: RawRow) => number,
  unit: (row: RawRow) => string,
  count: (row: RawRow) => number = () => 1,
) {
  const groups = new Map<string, ReportRow>()
  for (const record of records) {
    const periodValue = period(record)
    if (!periodValue) continue
    const categoryValue = category(record)
    const unitValue = unit(record)
    const id = `${periodValue}\u0000${categoryValue}\u0000${unitValue}`
    const existing = groups.get(id) ?? { id, period: periodValue, category: categoryValue, value: 0, unit: unitValue, records: 0 }
    existing.value = (existing.value ?? 0) + value(record)
    existing.records += count(record)
    groups.set(id, existing)
  }
  return [...groups.values()].sort((left, right) => left.period.localeCompare(right.period) || left.category.localeCompare(right.category))
}

function buildRows(key: ReportKey, data: ReportData, from: string, to: string): ReportRow[] {
  switch (key) {
    case 'monthly-income':
      return groupedRows(data.income.filter((row) => isWithinRange(rowString(row, 'month'), from, to)),
        (row) => rowString(row, 'month').slice(0, 7),
        (row) => `${rowString(row, 'category')} · ${rowString(row, 'stage')}`,
        (row) => rowNumber(row, 'amount'),
        (row) => rowString(row, 'currency'),
        (row) => rowNumber(row, 'transaction_count'))
    case 'annual-income':
      return groupedRows(data.income.filter((row) => isWithinRange(rowString(row, 'month'), from, to)),
        (row) => rowString(row, 'month').slice(0, 4),
        (row) => `${rowString(row, 'category')} · ${rowString(row, 'stage')}`,
        (row) => rowNumber(row, 'amount'),
        (row) => rowString(row, 'currency'),
        (row) => rowNumber(row, 'transaction_count'))
    case 'forex-performance':
      return groupedRows(data.forex.filter((row) => isWithinRange(rowString(row, 'month'), from, to)),
        (row) => rowString(row, 'month').slice(0, 7),
        () => 'Closed trades',
        (row) => rowNumber(row, 'net_pl'),
        (row) => rowString(row, 'currency'),
        (row) => rowNumber(row, 'trade_count'))
    case 'investment-contributions':
      return groupedRows(data.contributions.filter((row) => isWithinRange(rowString(row, 'month'), from, to)),
        (row) => rowString(row, 'month').slice(0, 7),
        (row) => rowString(row, 'source'),
        (row) => rowNumber(row, 'amount_usd'),
        () => 'USD',
        (row) => rowNumber(row, 'contribution_count'))
    case 'portfolio-valuation': {
      const assets = new Map(data.assets.map((asset) => [rowString(asset, 'id'), asset]))
      return data.valuations.map((valuation) => {
        const asset = assets.get(rowString(valuation, 'investment_asset_id'))
        return {
          id: rowString(valuation, 'investment_asset_id'),
          period: 'Current snapshot',
          category: `${rowString(asset ?? {}, 'name') || 'Investment'} · ${rowString(asset ?? {}, 'asset_class') || 'Unclassified'}`,
          value: rowNumber(valuation, 'current_base_amount'),
          unit: rowString(valuation, 'current_currency'),
          records: 1,
        }
      })
    }
    case 'asset-allocation':
      return data.allocations.map((allocation) => ({
        id: rowString(allocation, 'asset_class'),
        period: 'Current snapshot',
        category: `${rowString(allocation, 'asset_class')} · target ${rowNumber(allocation, 'target_pct').toFixed(2)}% · value ${rowNumber(allocation, 'actual_value').toLocaleString()}`,
        value: rowNumber(allocation, 'actual_pct'),
        unit: 'allocation %',
        records: 1,
      }))
    case 'dividends-interest':
      return groupedRows(data.transactions.filter((row) =>
        ['dividend', 'interest'].includes(rowString(row, 'transaction_type'))
        && rowString(row, 'status') === 'confirmed'
        && isWithinRange(rowString(row, 'transaction_date'), from, to)),
      (row) => rowString(row, 'transaction_date').slice(0, 7),
      (row) => rowString(row, 'transaction_type'),
      (row) => rowNumber(row, 'base_amount') - rowNumber(row, 'fee_base_amount') - rowNumber(row, 'tax_base_amount'),
      (row) => rowString(row, 'base_currency'))
    case 'investment-returns': {
      const summary = data.portfolio[0]
      if (!summary) return []
      return [
        ['Unrealised return', 'unrealised_return'],
        ['Realised return', 'realised_return'],
        ['Dividends', 'dividends'],
        ['Interest', 'interest'],
        ['Total return', 'total_return'],
      ].map(([label, field]) => ({
        id: field,
        period: 'Current snapshot',
        category: label,
        value: rowNumber(summary, field),
        unit: rowString(summary, 'currency'),
        records: 1,
      }))
    }
    case 'net-worth':
      return data.netWorth.filter((row) => isWithinRange(rowString(row, 'snapshot_date'), from, to)).map((row) => ({
        id: rowString(row, 'snapshot_date'),
        period: rowString(row, 'snapshot_date'),
        category: 'Recorded net worth',
        value: rowNumber(row, 'net_worth'),
        unit: rowString(row, 'currency'),
        records: 1,
      }))
    case 'forecasts': {
      const scenarios = new Map(data.scenarios.map((scenario) => [rowString(scenario, 'id'), scenario]))
      return data.scenarioResults.filter((row) => isWithinRange(rowString(row, 'computed_at'), from, to)).flatMap((row) => {
        const scenario = scenarios.get(rowString(row, 'scenario_id'))
        const result = row.result && typeof row.result === 'object' ? row.result as Record<string, unknown> : {}
        const name = rowString(scenario ?? {}, 'name') || 'Scenario'
        const milestones = Array.isArray(result.milestones) ? result.milestones as Array<Record<string, unknown>> : []
        const points = Array.isArray(result.portfolio_series) ? result.portfolio_series as Array<Record<string, unknown>> : []
        const lastPoint = points.at(-1)
        const forecastRows: ReportRow[] = milestones.map((milestone, index) => {
          const month = milestone.month === null || milestone.month === undefined ? null : Number(milestone.month)
          return {
            id: `${row.id}-milestone-${index}`,
            period: rowString(row, 'computed_at').slice(0, 10),
            category: `${name} · USD ${Number(milestone.target_usd ?? 0).toLocaleString()} contributions`,
            value: month,
            unit: month === null ? 'months · not reached' : 'months',
            records: 1,
          }
        })
        if (lastPoint && typeof lastPoint.portfolio_value_base === 'number') {
          forecastRows.push({
            id: `${row.id}-portfolio`,
            period: rowString(row, 'computed_at').slice(0, 10),
            category: `${name} · projected portfolio at horizon`,
            value: lastPoint.portfolio_value_base,
            unit: rowString(result, 'base_currency'),
            records: 1,
          })
        }
        return forecastRows
      })
    }
    case 'software-productivity':
      return groupedRows(data.learningHours.filter((row) => isWithinRange(rowString(row, 'session_date'), from, to)),
        (row) => rowString(row, 'session_date').slice(0, 7),
        (row) => rowString(row, 'project_name') || rowString(row, 'topic'),
        (row) => rowNumber(row, 'actual_hours'),
        () => 'hours')
    case 'project-completion':
      return data.projects.map((row) => ({
        id: rowString(row, 'name'),
        period: 'Current snapshot',
        category: rowString(row, 'name'),
        value: rowNumber(row, 'progress_pct'),
        unit: 'completion %',
        records: rowNumber(row, 'completed_tasks') + rowNumber(row, 'completed_milestones'),
      }))
    case 'goal-achievement':
      return data.goals.map((row) => ({
        id: rowString(row, 'title'),
        period: 'Current snapshot',
        category: `${rowString(row, 'title')} · ${rowString(row, 'status')}`,
        value: rowNumber(row, 'progress_pct'),
        unit: 'progress %',
        records: 1,
      }))
    case 'activity-performance':
      return data.activities.filter((row) => isWithinRange(rowString(row, 'month'), from, to)).flatMap((row) => [
        {
          id: `${rowString(row, 'month')}-completions`,
          period: rowString(row, 'month').slice(0, 7),
          category: 'Completed activities',
          value: rowNumber(row, 'completed_count'),
          unit: 'activities',
          records: rowNumber(row, 'completed_count'),
        },
        {
          id: `${rowString(row, 'month')}-minutes`,
          period: rowString(row, 'month').slice(0, 7),
          category: 'Completed duration',
          value: rowNumber(row, 'completed_minutes'),
          unit: 'minutes',
          records: rowNumber(row, 'completed_count'),
        },
      ])
    case 'habit-consistency':
      return data.habits.filter((row) => isWithinRange(rowString(row, 'month'), from, to)).map((row) => ({
        id: rowString(row, 'month'),
        period: rowString(row, 'month').slice(0, 7),
        category: 'Logged habit consistency',
        value: rowNumber(row, 'consistency_pct'),
        unit: 'consistency %',
        records: rowNumber(row, 'logged_count'),
      }))
  }
}

function filteredRows(rows: ReportRow[], filter: string, unit: string) {
  const normalizedFilter = filter.trim().toLowerCase()
  return rows.filter((row) => (unit === 'all' || row.unit === unit)
    && (!normalizedFilter || `${row.period} ${row.category} ${row.unit}`.toLowerCase().includes(normalizedFilter)))
}

function totalsFor(rows: ReportRow[], strategy: ReportDefinition['totalStrategy']): Total[] {
  if (strategy === 'none') return []
  const groups = new Map<string, ReportRow[]>()
  for (const row of rows) {
    if (row.value === null) continue
    groups.set(row.unit, [...(groups.get(row.unit) ?? []), row])
  }
  return [...groups.entries()].map(([unit, group]) => {
    const value = strategy === 'average'
      ? group.reduce((sum, row) => sum + (row.value ?? 0), 0) / group.length
      : strategy === 'latest'
        ? [...group].sort((a, b) => a.period.localeCompare(b.period)).at(-1)?.value ?? 0
        : group.reduce((sum, row) => sum + (row.value ?? 0), 0)
    return { unit, value }
  }).sort((left, right) => left.unit.localeCompare(right.unit))
}

function exportRows(current: ReportRow[], previous: ReportRow[], totals: Total[], previousTotals: Total[], dateRange: { from: string; to: string }): ExportRow[] {
  const comparisonRows: ReportRow[] = previous.map((row) => ({ ...row, period: `Prior period · ${row.period}` }))
  const totalRows: ReportRow[] = [
    ...totals.map((total) => ({ id: `total-${total.unit}`, period: 'Current total', category: 'Total', value: total.value, unit: total.unit, records: current.length })),
    ...previousTotals.map((total) => ({ id: `prior-total-${total.unit}`, period: `Prior total (${dateRange.from} to ${dateRange.to})`, category: 'Comparison total', value: total.value, unit: total.unit, records: previous.length })),
  ]
  return [...current, ...comparisonRows, ...totalRows].map((row) => ({
    period: row.period,
    category: row.category,
    value: row.value,
    unit: row.unit,
    records: row.records,
  }))
}

export function ReportsPage() {
  const { session } = useAuth()
  const [dateRange, setDateRange] = useState(() => {
    const today = new Date()
    const yearAgo = new Date(today)
    yearAgo.setUTCMonth(yearAgo.getUTCMonth() - 11, 1)
    return { from: yearAgo.toISOString().slice(0, 10), to: today.toISOString().slice(0, 10) }
  })
  const { from, to } = dateRange
  const [selectedKey, setSelectedKey] = useState<ReportKey>('monthly-income')
  const [filter, setFilter] = useState('')
  const [unitFilter, setUnitFilter] = useState('all')
  const priorPeriod = useMemo(() => dateRangeForPriorPeriod(from, to), [from, to])
  const comparisonStart = priorPeriod.from
  const definition = reports.find((report) => report.key === selectedKey) ?? reports[0]

  const reportQuery = useQuery({
    queryKey: ['stage7-reports', session?.user.id, comparisonStart, to],
    enabled: Boolean(supabase && session?.user.id && from && to && from <= to),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const queries = await Promise.all([
        supabase.from('v_ai_income_monthly').select('month,category,stage,currency,amount,transaction_count').gte('month', comparisonStart).lte('month', to).limit(5000),
        supabase.from('v_ai_forex_monthly').select('month,currency,trade_count,net_pl').gte('month', comparisonStart).lte('month', to).limit(5000),
        supabase.from('v_ai_contributions').select('month,source,amount_usd,contribution_count').gte('month', comparisonStart).lte('month', to).limit(5000),
        supabase.from('v_investment_latest_valuation').select('investment_asset_id,valuation_date,current_base_amount,current_currency').limit(5000),
        supabase.from('investment_assets').select('id,name,asset_class'),
        supabase.from('v_allocation_actual_vs_target').select('asset_class,target_pct,actual_value,actual_pct'),
        supabase.from('investment_transactions').select('transaction_date,transaction_type,amount,base_amount,base_currency,fee_base_amount,tax_base_amount,status').gte('transaction_date', comparisonStart).lte('transaction_date', to).limit(5000),
        supabase.from('v_ai_portfolio_summary').select('currency,contributions_base,market_value,unrealised_return,realised_return,dividends,interest,total_return'),
        supabase.from('v_ai_net_worth_history').select('snapshot_date,currency,total_assets,total_liabilities,net_worth').gte('snapshot_date', comparisonStart).lte('snapshot_date', to).limit(5000),
        supabase.from('scenario_results').select('id,scenario_id,result,computed_at').gte('computed_at', `${comparisonStart}T00:00:00`).lte('computed_at', `${to}T23:59:59`).order('computed_at', { ascending: false }).limit(200),
        supabase.from('financial_scenarios').select('id,name,scenario_type'),
        supabase.from('v_ai_learning_hours').select('session_date,actual_hours,topic,project_name').gte('session_date', comparisonStart).lte('session_date', to).limit(5000),
        supabase.from('v_ai_project_progress').select('name,status,total_tasks,completed_tasks,total_milestones,completed_milestones,progress_pct'),
        supabase.from('v_ai_goal_progress').select('title,status,progress_pct'),
        supabase.from('v_ai_activity_monthly').select('month,completed_count,completed_minutes').gte('month', comparisonStart).lte('month', to).limit(5000),
        supabase.from('v_ai_habit_monthly').select('month,consistency_pct,completed_count,logged_count').gte('month', comparisonStart).lte('month', to).limit(5000),
      ])
      const queryError = queries.find((query) => query.error)?.error
      if (queryError) throw queryError
      const rows = (index: number) => (queries[index].data ?? []) as RawRow[]
      return {
        income: rows(0), forex: rows(1), contributions: rows(2), valuations: rows(3),
        assets: rows(4), allocations: rows(5), transactions: rows(6), portfolio: rows(7),
        netWorth: rows(8), scenarioResults: rows(9), scenarios: rows(10), learningHours: rows(11),
        projects: rows(12), goals: rows(13), activities: rows(14), habits: rows(15),
      } satisfies ReportData
    },
  })

  const data = reportQuery.data
  const currentRows = useMemo(() => data ? buildRows(selectedKey, data, from, to) : [], [data, selectedKey, from, to])
  const previousRows = useMemo(() => data && definition.dateDependent
    ? buildRows(selectedKey, data, priorPeriod.from, priorPeriod.to)
    : [], [data, selectedKey, definition.dateDependent, priorPeriod])
  const units = useMemo(() => [...new Set(currentRows.map((row) => row.unit))].sort(), [currentRows])
  const displayedRows = useMemo(() => filteredRows(currentRows, filter, unitFilter), [currentRows, filter, unitFilter])
  const displayedPreviousRows = useMemo(() => filteredRows(previousRows, filter, unitFilter), [previousRows, filter, unitFilter])
  const totals = totalsFor(displayedRows, definition.totalStrategy)
  const previousTotals = totalsFor(displayedPreviousRows, definition.totalStrategy)
  const comparisonByUnit = new Map(previousTotals.map((item) => [item.unit, item.value]))
  const exportData = exportRows(displayedRows, displayedPreviousRows, totals, previousTotals, priorPeriod)
  const chartRows = displayedRows.filter((row) => row.value !== null)
  const chartUnits = new Set(chartRows.map((row) => row.unit))
  const chartCanCompare = unitFilter !== 'all' || chartUnits.size <= 1
  const chartData = chartRows.map((row) => ({
    label: `${row.period} · ${row.category}`.slice(0, 48),
    value: row.value,
  }))
  const isForecast = selectedKey === 'forecasts'

  return <div className="stage7-page reports-page">
    <div className="page-heading"><div><p className="eyebrow">Output</p><h1>Reports</h1><p className="page-subtitle">Fifteen account-scoped reports with matching screen and export totals.</p></div></div>
    <section className="panel stage7-panel">
      <div className="form-grid">
        <label className="span-two">Report<select value={selectedKey} onChange={(event) => {
          setSelectedKey(event.target.value as ReportKey)
          setUnitFilter('all')
          setFilter('')
        }}>
          {reports.map((report) => <option key={report.key} value={report.key}>{report.title}</option>)}
        </select></label>
        <label>From<input type="date" value={from} max={to} onChange={(event) => setDateRange((range) => ({ ...range, from: event.target.value }))} disabled={!definition.dateDependent} /></label>
        <label>To<input type="date" value={to} min={from} onChange={(event) => setDateRange((range) => ({ ...range, to: event.target.value }))} disabled={!definition.dateDependent} /></label>
        <label>Filter rows<input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Search category or period" /></label>
        <label>Unit filter<select value={unitFilter} onChange={(event) => setUnitFilter(event.target.value)}>
          <option value="all">All units</option>{units.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
        </select></label>
      </div>
      <p className="field-hint">{definition.description}{definition.dateDependent ? ` Range ${from} to ${to}; comparison uses ${priorPeriod.from} to ${priorPeriod.to}.` : ' This report is a current snapshot; date range does not apply.'}</p>
    </section>
    {from > to && <p className="inline-error" role="alert">Start date must be on or before end date.</p>}
    {reportQuery.isPending && <p className="field-hint">Loading report data…</p>}
    {reportQuery.isError && <p className="inline-error" role="alert">{reportQuery.error.message}</p>}

    {data && <>
      {totals.length > 0 && <section className="stage7-total-grid" aria-label="Report totals">
        {totals.map((total) => {
          const previous = comparisonByUnit.get(total.unit)
          return <article className="stage7-total" key={total.unit}>
            <span>{definition.totalStrategy === 'average' ? 'Current average' : 'Current total'} · {total.unit}</span>
            <strong>{total.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong>
            {definition.dateDependent && <small>{previous === undefined
              ? 'No prior-period records'
              : `Prior: ${previous.toLocaleString(undefined, { maximumFractionDigits: 2 })} · Change: ${(total.value - previous).toLocaleString(undefined, { maximumFractionDigits: 2 })}`}</small>}
          </article>
        })}
        {!totals.length && <p className="field-hint">No numeric totals are available for this report.</p>}
      </section>}
      {isForecast && <HypotheticalBanner>Hypothetical projection values only; no guaranteed returns.</HypotheticalBanner>}
      <section className="panel stage7-panel">
        <div className="panel-heading"><h2>{definition.title}</h2><div className="stage7-export-actions">
          <button className="secondary-button compact" type="button" disabled={!displayedRows.length} onClick={() => downloadCsv(exportColumns, exportData, `${selectedKey}.csv`)}>CSV</button>
          <button className="secondary-button compact" type="button" disabled={!displayedRows.length} onClick={() => downloadXlsx(exportColumns, exportData, `${selectedKey}.xlsx`, 'Report')}>Excel</button>
          <button className="secondary-button compact" type="button" disabled={!displayedRows.length} onClick={() => downloadPdf(exportColumns, exportData, definition.title, `${definition.dateDependent ? `${from} to ${to}` : 'Current snapshot'} · totals and comparison included`, `${selectedKey}.pdf`)}>PDF</button>
        </div></div>
        {isForecast && <HypotheticalBanner>Forecast report: hypothetical only. The contribution schedule excludes returns; portfolio projections are not guaranteed outcomes.</HypotheticalBanner>}
        {chartRows.length > 0 && chartCanCompare
          ? <div className="stage7-chart stage7-report-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" interval="preserveStartEnd" angle={-18} textAnchor="end" height={72} tickLine={false} axisLine={false} />
                <YAxis tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: "var(--green-soft)" }} contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--border-strong)", borderRadius: 10 }} formatter={(value) => [Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 }), 'Value']} />
                <Bar dataKey="value" fill="var(--chart-green)" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          : <p className="field-hint">{chartRows.length ? 'Choose a single unit to chart metrics that use different units.' : 'No chart data is available for this filter.'}</p>}
        <div className="table-scroll"><table>
          <thead><tr>{exportColumns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
          <tbody>{displayedRows.map((row) => <tr key={row.id}>
            <td>{row.period}</td><td>{row.category}</td>
            <td>{row.value === null ? 'Not reached' : row.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
            <td>{row.unit}</td><td>{row.records.toLocaleString()}</td>
          </tr>)}
            {!displayedRows.length && <tr><td colSpan={5} className="table-empty">No records match this report and filter</td></tr>}
          </tbody>
        </table></div>
        {definition.dateDependent && <p className="field-hint">Prior-period totals are calculated from the same rows and filters as the displayed report. Exports include current rows, prior-period rows, and both totals.</p>}
      </section>
    </>}
  </div>
}
