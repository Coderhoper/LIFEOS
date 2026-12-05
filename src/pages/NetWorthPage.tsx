import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CrudSection, type FieldConfig } from '../components/CrudSection'
import { EmptyState } from '../components/EmptyState'
import { useAuth } from '../auth/AuthContext'
import { useApplicationSettings } from '../hooks/useApplicationSettings'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { supabase } from '../integrations/supabase/client'

type Currency = 'KES' | 'USD' | 'EUR' | 'GBP'
type Asset = { id: string; name: string; category: string; linked_investment_account_id: string | null }
type Liability = { id: string; name: string; category: string }
type InvestmentAccount = { id: string; name: string }
type Valuation = {
  id: string
  asset_id?: string
  liability_id?: string
  valuation_date: string
  amount: number
  currency: Currency
  rate_to_base: number
  base_amount: number
  current_base_amount: number
  notes: string | null
}
type Snapshot = { id: string; snapshot_date: string; currency: Currency; total_assets: number; total_liabilities: number; net_worth: number; current_currency: Currency; current_total_assets: number; current_total_liabilities: number; current_net_worth: number }
type Current = { user_id: string; currency: Currency; total_assets: number; total_liabilities: number; net_worth: number }

const currencies: Currency[] = ['KES', 'USD', 'EUR', 'GBP']
const assetCategories = ['nse_equity', 'intl_equity', 'etf', 'money_market', 't_bill', 't_bond', 'reit', 'gold', 'commodity', 'crypto', 'custom']
const liabilityCategories = ['mortgage', 'personal_loan', 'credit_card', 'other']
const liabilityFields: FieldConfig[] = [
  { key: 'name', label: 'Liability name', required: true },
  { key: 'category', label: 'Liability category', type: 'select', required: true, options: liabilityCategories },
  { key: 'creditor', label: 'Creditor' },
  { key: 'description', label: 'Description', type: 'textarea' },
]

function todayNairobi() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(new Date())
}

function formatMoney(value: number, currency: string) {
  return new Intl.NumberFormat('en-KE', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value)
}

function latestBy<T extends { valuation_date: string }>(rows: T[], key: (row: T) => string) {
  const latest = new Map<string, T>()
  for (const row of rows) {
    const id = key(row)
    if (!latest.has(id) || row.valuation_date > latest.get(id)!.valuation_date) latest.set(id, row)
  }
  return [...latest.values()]
}

export function NetWorthPage() {
  const { session } = useAuth()
  const settings = useApplicationSettings()
  const isOnline = useOnlineStatus()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const [valuationType, setValuationType] = useState<'asset' | 'liability'>('asset')
  const [recordId, setRecordId] = useState('')
  const [valuationAmount, setValuationAmount] = useState('')
  const [valuationCurrency, setValuationCurrency] = useState<Currency>('KES')
  const [valuationDate, setValuationDate] = useState(todayNairobi)
  const [valuationNotes, setValuationNotes] = useState('')
  const [formError, setFormError] = useState('')
  const [snapshotError, setSnapshotError] = useState('')
  const baseCurrency = settings.data?.base_currency ?? 'KES'

  const assetsQuery = useQuery({
    queryKey: ['profile-records', session?.user.id, 'assets'],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('assets').select('id,name,category,linked_investment_account_id').order('name')
      if (error) throw error
      return (data ?? []) as Asset[]
    },
  })
  const investmentAccountsQuery = useQuery({
    queryKey: ['investment-accounts', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('investment_accounts').select('id,name').order('name')
      if (error) throw error
      return (data ?? []) as InvestmentAccount[]
    },
  })
  const liabilitiesQuery = useQuery({
    queryKey: ['profile-records', session?.user.id, 'liabilities'],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('liabilities').select('id,name,category').order('name')
      if (error) throw error
      return (data ?? []) as Liability[]
    },
  })
  const currentQuery = useQuery({
    queryKey: ['net-worth-current', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_net_worth_current').select('*').single()
      if (error) throw error
      return data as Current
    },
  })
  const monthlyAvailability = useQuery({
    queryKey: ['monthly-snapshot-availability', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.rpc('rpc_monthly_snapshots_available')
      if (error) throw error
      return Boolean(data)
    },
  })
  const assetValuesQuery = useQuery({
    queryKey: ['asset-valuations', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_asset_valuations_current').select('*').order('valuation_date', { ascending: false }).limit(1000)
      if (error) throw error
      return (data ?? []) as Valuation[]
    },
  })
  const liabilityValuesQuery = useQuery({
    queryKey: ['liability-valuations', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_liability_valuations_current').select('*').order('valuation_date', { ascending: false }).limit(1000)
      if (error) throw error
      return (data ?? []) as Valuation[]
    },
  })
  const snapshotsQuery = useQuery({
    queryKey: ['net-worth-snapshots', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_net_worth_snapshot_history').select('*').order('snapshot_date')
      if (error) throw error
      return (data ?? []) as Snapshot[]
    },
  })
  const rateQuery = useQuery({
    queryKey: ['valuation-rate', session?.user.id, valuationCurrency, baseCurrency, valuationDate],
    enabled: Boolean(supabase && session && valuationDate),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.rpc('fn_rate', {
        p_base: valuationCurrency, p_quote: baseCurrency, p_date: valuationDate,
      })
      if (error) throw error
      return Number(data)
    },
  })

  const assets = assetsQuery.data ?? []
  const investmentAccounts = investmentAccountsQuery.data ?? []
  const liabilities = liabilitiesQuery.data ?? []
  const assetValues = assetValuesQuery.data ?? []
  const liabilityValues = liabilityValuesQuery.data ?? []
  const snapshots = snapshotsQuery.data ?? []
  const assetNames = new Map(assets.map((asset) => [asset.id, asset.name]))
  const liabilityNames = new Map(liabilities.map((liability) => [liability.id, liability.name]))
  const latestAssets = latestBy(assetValues, (row) => row.asset_id ?? '')
  const latestLiabilities = latestBy(liabilityValues, (row) => row.liability_id ?? '')
  const categoryTotals = new Map<string, number>()
  const liabilityCategoryTotals = new Map<string, number>()
  for (const valuation of latestAssets) {
    const asset = assets.find((item) => item.id === valuation.asset_id)
    if (asset) categoryTotals.set(asset.category, (categoryTotals.get(asset.category) ?? 0) + Number(valuation.current_base_amount))
  }
  for (const valuation of latestLiabilities) {
    const liability = liabilities.find((item) => item.id === valuation.liability_id)
    if (liability) liabilityCategoryTotals.set(liability.category, (liabilityCategoryTotals.get(liability.category) ?? 0) + Number(valuation.current_base_amount))
  }
  const current = currentQuery.data
  const currentMonth = todayNairobi().slice(0, 7)
  const previousMonthDate = new Date(`${currentMonth}-01T00:00:00Z`)
  previousMonthDate.setUTCMonth(previousMonthDate.getUTCMonth() - 1)
  const previousMonth = previousMonthDate.toISOString().slice(0, 7)
  const previous = snapshots.filter((snapshot) => snapshot.snapshot_date.slice(0, 7) === previousMonth).at(-1)
  const change = current && previous ? Number(current.net_worth) - Number(previous.net_worth) : null
  const records = valuationType === 'asset' ? assets : liabilities
  const table = valuationType === 'asset' ? 'asset_valuations' : 'liability_valuations'
  const foreignKey = valuationType === 'asset' ? 'asset_id' : 'liability_id'
  const assetFields: FieldConfig[] = [
    { key: 'name', label: 'Asset name', required: true },
    { key: 'category', label: 'Asset category', type: 'select', required: true, options: assetCategories },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'acquired_on', label: 'Acquired on', type: 'date' },
    { key: 'linked_investment_account_id', label: 'Investment account to exclude from manual assets', type: 'select',
      options: investmentAccounts.map((account) => account.id),
      optionLabels: Object.fromEntries(investmentAccounts.map((account) => [account.id, account.name])) },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ]

  const refresh = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['net-worth-current', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['asset-valuations', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['liability-valuations', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['net-worth-snapshots', session?.user.id] }),
  ])
  const addValuation = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (!isOnline) throw new Error('Connect to the internet before changing financial records.')
      const amount = Number(valuationAmount)
      if (!recordId) throw new Error(`Choose an ${valuationType} first.`)
      if (!Number.isFinite(amount) || amount < 0) throw new Error('Value must be zero or greater.')
      if (rateQuery.isError || !Number.isFinite(rateQuery.data)) throw new Error('An exchange rate is required before saving.')
      const { error } = await supabase.from(table).insert({
        user_id: session.user.id,
        [foreignKey]: recordId,
        valuation_date: valuationDate,
        amount,
        currency: valuationCurrency,
        notes: valuationNotes.trim() || null,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setValuationAmount('')
      setValuationNotes('')
      setFormError('')
      await refresh()
    },
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Valuation could not be saved.'),
  })
  const saveSnapshot = useMutation({
    mutationFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!isOnline) throw new Error('Connect to the internet before saving a snapshot.')
      const { data, error } = await supabase.rpc('rpc_take_net_worth_snapshot')
      if (error) throw error
      return data as Snapshot
    },
    onSuccess: async () => {
      setSnapshotError('')
      await queryClient.invalidateQueries({ queryKey: ['net-worth-snapshots', session?.user.id] })
    },
    onError: (error) => setSnapshotError(error instanceof Error ? error.message : 'Snapshot could not be saved.'),
  })
  const setMonthlySnapshots = useMutation({
    mutationFn: async (enabled: boolean) => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (!isOnline) throw new Error('Connect to the internet before changing financial records.')
      if (!monthlyAvailability.data) throw new Error('Automatic monthly snapshots are not configured in this database.')
      const { error } = await supabase.from('application_settings').update({ monthly_snapshot_enabled: enabled }).eq('user_id', session.user.id)
      if (error) throw error
    },
    onSuccess: async () => {
      setSnapshotError('')
      await queryClient.invalidateQueries({ queryKey: ['application-settings', session?.user.id] })
    },
    onError: (error) => setSnapshotError(error instanceof Error ? error.message : 'Monthly snapshot preference could not be saved.'),
  })

  function submitValuation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    addValuation.mutate()
  }

  return <div className="net-worth-page">
    <div className="page-heading">
      <div><p className="eyebrow">Money</p><h1>Net Worth</h1><p className="page-subtitle">A current view using the latest asset and liability valuations.</p></div>
      <button className="primary-button" disabled={!isOnline || saveSnapshot.isPending} onClick={() => saveSnapshot.mutate()}>{saveSnapshot.isPending ? 'Saving…' : 'Take snapshot'}</button>
    </div>
    <section className="panel settings-panel monthly-snapshot-setting">
      <div><h2>Automatic monthly snapshots</h2><p className="field-hint">When configured, LIFEOS records month-end net worth on the first day of the following month.</p></div>
      {monthlyAvailability.isError && <p className="inline-error" role="alert">{monthlyAvailability.error.message}</p>}
      <label className="monthly-snapshot-toggle">
        <input type="checkbox" checked={settings.data?.monthly_snapshot_enabled ?? false}
          disabled={!isOnline || !monthlyAvailability.data || setMonthlySnapshots.isPending}
          onChange={(event) => setMonthlySnapshots.mutate(event.target.checked)} />
        {monthlyAvailability.isPending ? 'Checking scheduler…' : monthlyAvailability.data ? 'Enable monthly snapshots' : 'Not configured in this database'}
      </label>
    </section>
    <p className="field-hint">Investment portfolio valuations are included once. Link an investment account to a manual asset to exclude that asset's separate valuation and prevent double counting.</p>
    {!isOnline && <p className="inline-error" role="status">You're offline – changes to financial records need a connection.</p>}
    {snapshotError && <p className="inline-error" role="alert">{snapshotError}</p>}
    {(assetsQuery.isError || investmentAccountsQuery.isError || liabilitiesQuery.isError || currentQuery.isError || assetValuesQuery.isError || liabilityValuesQuery.isError || snapshotsQuery.isError) &&
      <p className="inline-error" role="alert">{assetsQuery.error?.message ?? investmentAccountsQuery.error?.message ?? liabilitiesQuery.error?.message ?? currentQuery.error?.message ?? assetValuesQuery.error?.message ?? liabilityValuesQuery.error?.message ?? snapshotsQuery.error?.message}</p>}

    <section className="stage3-stat-grid">
      <article className="panel stage3-stat"><span>Total assets</span><strong>{formatMoney(Number(current?.total_assets ?? 0), current?.currency ?? baseCurrency)}</strong></article>
      <article className="panel stage3-stat"><span>Total liabilities</span><strong>{formatMoney(Number(current?.total_liabilities ?? 0), current?.currency ?? baseCurrency)}</strong></article>
      <article className="panel stage3-stat"><span>Net worth</span><strong>{formatMoney(Number(current?.net_worth ?? 0), current?.currency ?? baseCurrency)}</strong></article>
      <article className="panel stage3-stat"><span>Change vs previous month</span><strong>{change === null ? '—' : formatMoney(change, current?.currency ?? baseCurrency)}</strong></article>
    </section>

    <div className="stage3-two-column">
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Asset composition</h2></div>
        {!categoryTotals.size ? <EmptyState title="No asset valuations yet" action="Create an asset and record its current value." /> :
          <div className="stage3-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={[...categoryTotals].map(([category, value]) => ({ category: category.replaceAll('_', ' '), value }))}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="category" stroke="var(--muted)" /><YAxis stroke="var(--muted)" />
            <Tooltip formatter={(value) => formatMoney(Number(value), current?.currency ?? baseCurrency)} /><Bar dataKey="value" fill="var(--chart-green)" />
          </BarChart></ResponsiveContainer></div>}
      </section>
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Liability composition</h2></div>
        {!liabilityCategoryTotals.size ? <EmptyState title="No liability valuations yet" /> :
          <div className="stage3-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={[...liabilityCategoryTotals].map(([category, value]) => ({ category: category.replaceAll('_', ' '), value }))}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="category" stroke="var(--muted)" /><YAxis stroke="var(--muted)" />
            <Tooltip formatter={(value) => formatMoney(Number(value), current?.currency ?? baseCurrency)} /><Bar dataKey="value" fill="var(--chart-red)" />
          </BarChart></ResponsiveContainer></div>}
      </section>
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Net worth history</h2></div>
        {!snapshots.length ? <EmptyState title="No net-worth snapshots yet" action="Take a snapshot to start tracking changes." /> :
          <div className="stage3-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={snapshots}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="snapshot_date" stroke="var(--muted)" /><YAxis stroke="var(--muted)" />
            <Tooltip formatter={(value) => formatMoney(Number(value), current?.currency ?? baseCurrency)} />
            <Line type="monotone" dataKey="current_net_worth" name="Net worth" stroke="var(--gold)" strokeWidth={2} />
          </LineChart></ResponsiveContainer></div>}
      </section>
    </div>

    <div className="stage3-two-column">
      <CrudSection title="Assets" table="assets" fields={assetFields} requiredFields={['name','category']} offlineSensitive initiallyCreating={searchParams.get('create') === 'asset'} attachmentEntityTable="assets" />
      <CrudSection title="Liabilities" table="liabilities" fields={liabilityFields} requiredFields={['name','category']} offlineSensitive initiallyCreating={searchParams.get('create') === 'liability'} attachmentEntityTable="liabilities" />
    </div>

    <section className="panel form-panel valuation-panel">
      <div className="panel-heading"><h2>Record valuation</h2><div className="segmented-control">
        <button className={valuationType === 'asset' ? 'active' : ''} onClick={() => { setValuationType('asset'); setRecordId('') }}>Asset</button>
        <button className={valuationType === 'liability' ? 'active' : ''} onClick={() => { setValuationType('liability'); setRecordId('') }}>Liability</button>
      </div></div>
      <form className="form-grid" onSubmit={submitValuation}>
        <label>{valuationType === 'asset' ? 'Asset' : 'Liability'}<select value={recordId} onChange={(event) => setRecordId(event.target.value)} required>
          <option value="">Choose a record</option>{records.map((record) => <option value={record.id} key={record.id}>{record.name}</option>)}
        </select></label>
        <label>Valuation date<input type="date" value={valuationDate} onChange={(event) => setValuationDate(event.target.value)} required /></label>
        <label>Amount<input type="number" min="0" step="0.0001" value={valuationAmount} onChange={(event) => setValuationAmount(event.target.value)} required /></label>
        <label>Currency<select value={valuationCurrency} onChange={(event) => setValuationCurrency(event.target.value as Currency)}>{currencies.map((currency) => <option key={currency}>{currency}</option>)}</select></label>
        <p className="field-hint span-two rate-preview">{rateQuery.isPending ? 'Checking exchange rate…' : rateQuery.isError
          ? 'No exchange rate is available for this date. Add a manual rate in Settings before saving.'
          : `Rate ${rateQuery.data} ${baseCurrency}/${valuationCurrency} · Base equivalent ${valuationAmount && Number.isFinite(Number(valuationAmount)) ? formatMoney(Number(valuationAmount) * Number(rateQuery.data), baseCurrency) : formatMoney(0, baseCurrency)}`}</p>
        <label className="span-two">Notes<input value={valuationNotes} onChange={(event) => setValuationNotes(event.target.value)} /></label>
        {formError && <p className="inline-error span-two" role="alert">{formError}</p>}
        <div className="form-actions span-two"><button className="primary-button" disabled={!isOnline || addValuation.isPending || rateQuery.isPending || rateQuery.isError}>
          {addValuation.isPending ? 'Saving…' : 'Save valuation'}</button></div>
      </form>
    </section>

    <section className="panel stage3-panel">
      <div className="panel-heading"><h2>Valuation history</h2></div>
      {!assetValues.length && !liabilityValues.length ? <EmptyState title="No valuation history yet" /> :
        <div className="record-list">
          {[...assetValues.map((item) => ({ ...item, type: 'Asset', name: assetNames.get(item.asset_id ?? '') ?? 'Asset' })),
            ...liabilityValues.map((item) => ({ ...item, type: 'Liability', name: liabilityNames.get(item.liability_id ?? '') ?? 'Liability' }))]
            .sort((left, right) => right.valuation_date.localeCompare(left.valuation_date))
            .map((item) => <article className="record-card" key={`${item.type}:${item.id}`}>
              <div className="record-card-main"><strong>{item.name} · {item.type}</strong><div className="record-meta">
                <span>{item.valuation_date}</span><span>{formatMoney(Number(item.amount), item.currency)} · {formatMoney(Number(item.current_base_amount), baseCurrency)}</span>{item.notes && <span>{item.notes}</span>}
              </div></div>
            </article>)}
        </div>}
    </section>
  </div>
}
