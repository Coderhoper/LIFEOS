import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../integrations/supabase/client'

type ModuleKey = 'income' | 'forex' | 'investments' | 'software' | 'productivity' | 'habits'
type AnalyticsRow = Record<string, string | number | null>
type AnalyticsData = Record<ModuleKey, AnalyticsRow[]>
type ChartPoint = { month: string; value: number }
type ModuleDefinition = { key: ModuleKey; title: string; metric: string; unit: string; dateColumn: string }

const modules: ModuleDefinition[] = [
  { key: 'income', title: 'Income', metric: 'amount', unit: 'base currency', dateColumn: 'month' },
  { key: 'forex', title: 'Forex', metric: 'net_pl', unit: 'base currency', dateColumn: 'month' },
  { key: 'investments', title: 'Investment contributions', metric: 'amount_usd', unit: 'USD', dateColumn: 'month' },
  { key: 'software', title: 'Software learning', metric: 'actual_hours', unit: 'hours', dateColumn: 'session_date' },
  { key: 'productivity', title: 'Productivity', metric: 'completed_count', unit: 'completions', dateColumn: 'month' },
  { key: 'habits', title: 'Habits', metric: 'consistency_pct', unit: 'consistency %', dateColumn: 'month' },
]

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

function asNumber(value: string | number | null | undefined) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

function monthOf(value: string | number | null | undefined) {
  return String(value ?? '').slice(0, 7)
}

function pointsFor(rows: AnalyticsRow[], dateColumn: string, valueColumn: string, average = false): ChartPoint[] {
  const monthly = new Map<string, { total: number; count: number }>()
  for (const row of rows) {
    const month = monthOf(row[dateColumn])
    if (!month) continue
    const current = monthly.get(month) ?? { total: 0, count: 0 }
    current.total += asNumber(row[valueColumn])
    current.count += 1
    monthly.set(month, current)
  }
  return [...monthly.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([month, values]) => ({ month, value: average ? values.total / values.count : values.total }))
}

function AnalyticsChart({ definition, rows }: { definition: ModuleDefinition; rows: AnalyticsRow[] }) {
  const points = useMemo(() => pointsFor(
    rows,
    definition.dateColumn,
    definition.metric,
    definition.key === 'habits',
  ), [rows, definition])
  const latest = points.at(-1)
  return <section className="panel stage7-chart-panel">
    <div className="panel-heading"><h2>{definition.title}</h2><span className="field-hint">{definition.unit}</span></div>
    <div className="stage7-chart stage7-chart-small">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={points}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="month" minTickGap={18} tickLine={false} axisLine={false} />
          <YAxis tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: "var(--green-soft)" }} contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--border-strong)", borderRadius: 10 }} formatter={(value) => [`${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${definition.unit}`, definition.title]} />
          <Bar dataKey="value" fill="var(--chart-green)" radius={[5, 5, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
    <p className="field-hint">{points.length ? `${points.length} periods · latest ${latest?.month}: ${latest?.value.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${definition.unit}` : 'No records in this range.'}</p>
  </section>
}

export function AnalyticsPage() {
  const { session } = useAuth()
  const [dateRange, setDateRange] = useState(() => {
    const now = new Date()
    const yearAgo = new Date(now)
    yearAgo.setUTCMonth(yearAgo.getUTCMonth() - 11, 1)
    return { from: isoDate(yearAgo), to: isoDate(now) }
  })
  const { from, to } = dateRange
  const [selectedModule, setSelectedModule] = useState<'all' | ModuleKey>('all')

  const analyticsQuery = useQuery({
    queryKey: ['stage7-analytics', session?.user.id, from, to],
    enabled: Boolean(supabase && session?.user.id && from && to && from <= to),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const results = await Promise.all([
        supabase.from('v_ai_income_monthly').select('month,amount,currency,transaction_count').gte('month', from).lte('month', to),
        supabase.from('v_ai_forex_monthly').select('month,net_pl,currency,trade_count').gte('month', from).lte('month', to),
        supabase.from('v_ai_contributions').select('month,amount_usd,source,contribution_count').gte('month', from).lte('month', to),
        supabase.from('v_ai_learning_hours').select('session_date,actual_hours,project_name,topic').gte('session_date', from).lte('session_date', to),
        supabase.from('v_ai_activity_monthly').select('month,completed_count,completed_minutes').gte('month', from).lte('month', to),
        supabase.from('v_ai_habit_monthly').select('month,consistency_pct,completed_count,logged_count').gte('month', from).lte('month', to),
      ])
      const error = results.find((result) => result.error)?.error
      if (error) throw error
      return {
        income: (results[0].data ?? []) as AnalyticsRow[],
        forex: (results[1].data ?? []) as AnalyticsRow[],
        investments: (results[2].data ?? []) as AnalyticsRow[],
        software: (results[3].data ?? []) as AnalyticsRow[],
        productivity: (results[4].data ?? []) as AnalyticsRow[],
        habits: (results[5].data ?? []) as AnalyticsRow[],
      } satisfies AnalyticsData
    },
  })

  const data = analyticsQuery.data
  const visibleModules = selectedModule === 'all' ? modules : modules.filter((item) => item.key === selectedModule)
  const monthlyRows = useMemo(() => visibleModules.flatMap((definition) => {
    const rows = data?.[definition.key] ?? []
    return pointsFor(rows, definition.dateColumn, definition.metric, definition.key === 'habits')
      .map((point) => ({ id: `${definition.key}-${point.month}`, month: point.month, module: definition.title, value: point.value, unit: definition.unit }))
  }), [data, visibleModules])

  return <div className="stage7-page">
    <div className="page-heading"><div><p className="eyebrow">Insights</p><h1>Analytics Centre</h1><p className="page-subtitle">Explore your records across finance, work, and personal routines.</p></div></div>
    <section className="panel stage7-panel">
      <div className="form-grid">
        <label>From<input type="date" value={from} max={to} onChange={(event) => setDateRange((range) => ({ ...range, from: event.target.value }))} /></label>
        <label>To<input type="date" value={to} min={from} onChange={(event) => setDateRange((range) => ({ ...range, to: event.target.value }))} /></label>
        <label className="span-two">Module filter<select value={selectedModule} onChange={(event) => setSelectedModule(event.target.value as 'all' | ModuleKey)}>
          <option value="all">All modules</option>
          {modules.map((item) => <option key={item.key} value={item.key}>{item.title}</option>)}
        </select></label>
      </div>
    </section>
    {from > to && <p className="inline-error" role="alert">Start date must be on or before end date.</p>}
    {analyticsQuery.isPending && <p className="field-hint">Loading analytics…</p>}
    {analyticsQuery.isError && <p className="inline-error" role="alert">{analyticsQuery.error.message}</p>}
    {data && <>
      <div className="stage7-chart-grid">
        {visibleModules.map((definition) => <AnalyticsChart key={definition.key} definition={definition} rows={data[definition.key]} />)}
      </div>
      <section className="panel stage7-panel">
        <div className="panel-heading"><h2>Monthly comparison</h2><span className="field-hint">Metrics retain their native units; values are not combined.</span></div>
        <div className="table-scroll"><table>
          <thead><tr><th>Month</th><th>Module</th><th>Value</th><th>Unit</th></tr></thead>
          <tbody>{monthlyRows.map((row) => <tr key={row.id}><td>{row.month}</td><td>{row.module}</td><td>{row.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td><td>{row.unit}</td></tr>)}
            {!monthlyRows.length && <tr><td colSpan={4} className="table-empty">No records in this range</td></tr>}
          </tbody>
        </table></div>
      </section>
    </>}
  </div>
}
