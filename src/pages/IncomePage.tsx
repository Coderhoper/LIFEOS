import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CrudSection, type FieldConfig } from '../components/CrudSection'
import { AttachmentButton } from '../components/AttachmentPanel'
import { EmptyState } from '../components/EmptyState'
import { useAuth } from '../auth/AuthContext'
import { useApplicationSettings } from '../hooks/useApplicationSettings'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { supabase } from '../integrations/supabase/client'

type Currency = 'KES' | 'USD' | 'EUR' | 'GBP'
type IncomeSource = { id: string; name: string; category: string; is_active: boolean }
type PersonalAccount = { id: string; name: string }
type IncomeTransaction = {
  id: string
  income_source_id: string
  stage: 'expected' | 'earned' | 'received'
  transaction_date: string
  expected_date: string | null
  amount: number
  currency: Currency
  rate_to_base: number
  base_amount: number
  reference: string | null
  notes: string | null
  withdrawable: boolean
  reinvested: boolean
}
type LedgerEntry = {
  id: string
  source_table: string
  source_id: string
  entry_type: string
  economic_entry_type: string | null
  amount: number
  currency: Currency
  base_amount: number
  entry_date: string
  reference: string | null
  notes: string | null
  reversal_of_id: string | null
}
type MonthlyIncome = { month: string; earned_base: number; received_base: number }
type AnnualIncome = { year: number; earned_base: number; received_base: number }
type ExpectedActual = { month: string; expected_base: number; earned_base: number }
type Concentration = { source_name: string; earned_base: number; income_share: number; hhi: number }

const currencies: Currency[] = ['KES', 'USD', 'EUR', 'GBP']
const sourceFields: FieldConfig[] = [
  { key: 'name', label: 'Source name', required: true },
  { key: 'category', label: 'Category', required: true },
  { key: 'source_type', label: 'Source type', type: 'select', required: true, options: ['employment', 'business', 'freelancing', 'investment', 'other'] },
  { key: 'payer', label: 'Payer' },
  { key: 'expected_amount', label: 'Expected amount', type: 'number' },
  { key: 'expected_frequency', label: 'Expected frequency' },
  { key: 'currency', label: 'Default currency', type: 'select', required: true, options: currencies },
  { key: 'is_active', label: 'Active', type: 'checkbox' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
]
const starterIncomeSources = [
  { name: 'Salary', category: 'Employment', source_type: 'employment' },
  { name: 'Freelance income', category: 'Freelancing', source_type: 'freelancing' },
  { name: 'Business income', category: 'Business', source_type: 'business' },
  { name: 'Investment income', category: 'Investment', source_type: 'investment' },
  { name: 'Other income', category: 'Other', source_type: 'other' },
]
const accountFields: FieldConfig[] = [
  { key: 'name', label: 'Account name', required: true },
  { key: 'account_type', label: 'Account type', type: 'select', required: true, options: ['checking', 'savings', 'cash', 'mobile_money', 'investment', 'other'] },
  { key: 'institution', label: 'Institution' },
  { key: 'currency', label: 'Currency', type: 'select', required: true, options: currencies },
  { key: 'opening_balance', label: 'Opening balance', type: 'number', required: true },
  { key: 'notes', label: 'Notes', type: 'textarea' },
]

function todayNairobi() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(new Date())
}

function formatMoney(value: number, currency: string) {
  return new Intl.NumberFormat('en-KE', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value)
}

function formatMonth(value: string) {
  return new Intl.DateTimeFormat('en', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
}

export function IncomePage() {
  const { session } = useAuth()
  const settings = useApplicationSettings()
  const isOnline = useOnlineStatus()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [creating, setCreating] = useState(searchParams.get('create') === '1')
  const [stage, setStage] = useState<IncomeTransaction['stage']>('earned')
  const [sourceId, setSourceId] = useState('')
  const [date, setDate] = useState(todayNairobi)
  const [expectedDate, setExpectedDate] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState<Currency>('KES')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [withdrawable, setWithdrawable] = useState(false)
  const [reinvested, setReinvested] = useState(false)
  const [formError, setFormError] = useState('')
  const [basis, setBasis] = useState<'earned' | 'received'>('earned')
  const [correctionId, setCorrectionId] = useState<string | null>(null)
  const [correctionReason, setCorrectionReason] = useState('')
  const [correctedAmount, setCorrectedAmount] = useState('')
  const [correctionError, setCorrectionError] = useState('')

  const sourcesQuery = useQuery({
    queryKey: ['income-sources', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('income_sources').select('id,name,category,is_active').order('name')
      if (error) throw error
      return (data ?? []) as IncomeSource[]
    },
  })
  const categoriesQuery = useQuery({
    queryKey: ['profile-records', session?.user.id, 'income_category_lookup'],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('income_category_lookup').select('id,name').order('name')
      if (error) throw error
      return (data ?? []) as Array<{ id: string; name: string }>
    },
  })
  const accountsQuery = useQuery({
    queryKey: ['profile-records', session?.user.id, 'personal_accounts'],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('personal_accounts').select('id,name').order('name')
      if (error) throw error
      return (data ?? []) as PersonalAccount[]
    },
  })
  const transactionsQuery = useQuery({
    queryKey: ['income-transactions', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('income_transactions').select('*').order('transaction_date', { ascending: false }).limit(500)
      if (error) throw error
      return (data ?? []) as IncomeTransaction[]
    },
  })
  const ledgerQuery = useQuery({
    queryKey: ['income-ledger', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('ledger_entries')
        .select('id,source_table,source_id,entry_type,economic_entry_type,amount,currency,base_amount,entry_date,reference,notes,reversal_of_id')
        .order('created_at', { ascending: false }).limit(500)
      if (error) throw error
      return (data ?? []) as LedgerEntry[]
    },
  })
  const monthlyQuery = useQuery({
    queryKey: ['income-monthly', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_income_monthly').select('*').order('month')
      if (error) throw error
      return (data ?? []) as MonthlyIncome[]
    },
  })
  const annualQuery = useQuery({
    queryKey: ['income-annual', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_income_annual').select('*').order('year')
      if (error) throw error
      return (data ?? []) as AnnualIncome[]
    },
  })
  const expectedQuery = useQuery({
    queryKey: ['income-expected-vs-actual', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_income_expected_vs_actual').select('*').order('month')
      if (error) throw error
      return (data ?? []) as ExpectedActual[]
    },
  })
  const concentrationQuery = useQuery({
    queryKey: ['income-concentration', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_income_concentration').select('*').order('earned_base', { ascending: false })
      if (error) throw error
      return (data ?? []) as Concentration[]
    },
  })
  const addStarterSources = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('Sign in before adding income sources.')
      if (!settings.data?.base_currency) throw new Error('Set your base currency in Settings before adding income sources.')
      const { error: categoriesError } = await supabase.from('income_category_lookup').upsert(
        [...new Set(starterIncomeSources.map((source) => source.category))]
          .map((name) => ({ user_id: session.user.id, name })),
        { onConflict: 'user_id,name', ignoreDuplicates: true },
      )
      if (categoriesError) throw categoriesError

      const { error: sourcesError } = await supabase.from('income_sources').upsert(
        starterIncomeSources.map((source) => ({
          ...source,
          user_id: session.user.id,
          currency: settings.data.base_currency,
          is_active: true,
        })),
        { onConflict: 'user_id,name', ignoreDuplicates: true },
      )
      if (sourcesError) throw sourcesError
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['income-sources', session?.user.id] }),
        queryClient.invalidateQueries({ queryKey: ['profile-records', session?.user.id, 'income_category_lookup'] }),
      ])
    },
  })
  const rateQuery = useQuery({
    queryKey: ['income-rate', session?.user.id, currency, settings.data?.base_currency, date],
    enabled: Boolean(supabase && session && settings.data?.base_currency && date),
    queryFn: async () => {
      if (!supabase || !settings.data?.base_currency) throw new Error('Choose a base currency first.')
      const { data, error } = await supabase.rpc('fn_rate', {
        p_base: currency,
        p_quote: settings.data.base_currency,
        p_date: date,
      })
      if (error) throw error
      return Number(data)
    },
  })

  const sources = sourcesQuery.data ?? []
  const sourceNames = new Map(sources.map((source) => [source.id, source.name]))
  const activeSourceCount = sources.filter((source) => source.is_active).length
  const monthly = monthlyQuery.data ?? []
  const annual = annualQuery.data ?? []
  const currentMonth = todayNairobi().slice(0, 7)
  const monthIncome = monthly.find((row) => row.month.slice(0, 7) === currentMonth)
  const previousMonthDate = new Date(`${currentMonth}-01T00:00:00Z`)
  previousMonthDate.setUTCMonth(previousMonthDate.getUTCMonth() - 1)
  const previousMonth = previousMonthDate.toISOString().slice(0, 7)
  const previousMonthIncome = monthly.find((row) => row.month.slice(0, 7) === previousMonth)
  const selectedIncomeTotal = monthly.reduce((total, row) => total + Number(row[basis === 'earned' ? 'earned_base' : 'received_base']), 0)
  const selectedMonthTotal = Number(monthIncome?.[basis === 'earned' ? 'earned_base' : 'received_base'] ?? 0)
  const previousMonthTotal = Number(previousMonthIncome?.[basis === 'earned' ? 'earned_base' : 'received_base'] ?? 0)
  const monthGrowth = previousMonthTotal > 0 ? ((selectedMonthTotal - previousMonthTotal) / previousMonthTotal) * 100 : null
  const baseCurrency = settings.data?.base_currency ?? 'KES'

  const refresh = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['income-transactions', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['income-ledger', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['income-monthly', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['income-annual', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['income-expected-vs-actual', session?.user.id] }),
    queryClient.invalidateQueries({ queryKey: ['income-concentration', session?.user.id] }),
  ])
  const recordIncome = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (!isOnline) throw new Error('Connect to the internet before changing financial records.')
      const numericAmount = Number(amount)
      if (!sourceId) throw new Error('Choose an income source.')
      if (!Number.isFinite(numericAmount) || numericAmount <= 0) throw new Error('Enter an amount greater than zero.')
      if (rateQuery.isError || !Number.isFinite(rateQuery.data)) throw new Error('A valid exchange rate is required before saving.')
      const { error } = await supabase.rpc('rpc_record_income', {
        p_income_source_id: sourceId,
        p_stage: stage,
        p_transaction_date: date,
        p_expected_date: expectedDate || null,
        p_amount: numericAmount,
        p_currency: currency,
        p_reference: reference.trim() || null,
        p_notes: notes.trim() || null,
        p_withdrawable: withdrawable,
        p_reinvested: reinvested,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setCreating(false)
      setSearchParams({})
      setAmount('')
      setReference('')
      setNotes('')
      setExpectedDate('')
      setWithdrawable(false)
      setReinvested(false)
      setFormError('')
      await refresh()
    },
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Income could not be recorded.'),
  })
  const markReceived = useMutation({
    mutationFn: async (id: string) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!isOnline) throw new Error('Connect to the internet before changing financial records.')
      const { error } = await supabase.rpc('rpc_mark_income_received', { p_income_transaction_id: id })
      if (error) throw error
    },
    onSuccess: refresh,
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Income could not be marked received.'),
  })
  const markEarned = useMutation({
    mutationFn: async (id: string) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!isOnline) throw new Error('Connect to the internet before changing financial records.')
      const { error } = await supabase.rpc('rpc_mark_income_earned', { p_income_transaction_id: id })
      if (error) throw error
    },
    onSuccess: refresh,
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Income could not be marked earned.'),
  })
  const correctEntry = useMutation({
    mutationFn: async (id: string) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!isOnline) throw new Error('Connect to the internet before correcting financial records.')
      const adjustment = correctedAmount.trim() === '' ? null : Number(correctedAmount)
      if (!correctionReason.trim()) throw new Error('Enter a correction reason.')
      if (adjustment !== null && (!Number.isFinite(adjustment) || adjustment < 0)) throw new Error('Corrected amount must be zero or greater.')
      const { error } = await supabase.rpc('rpc_reverse_ledger_entry', {
        p_entry_id: id,
        p_reason: correctionReason.trim(),
        p_adjusted_amount: adjustment,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setCorrectionId(null)
      setCorrectionReason('')
      setCorrectedAmount('')
      setCorrectionError('')
      await refresh()
    },
    onError: (error) => setCorrectionError(error instanceof Error ? error.message : 'Ledger entry could not be corrected.'),
  })

  function submitIncome(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    recordIncome.mutate()
  }

  const transactions = transactionsQuery.data ?? []
  const ledger = ledgerQuery.data ?? []
  const sourceTransactions = new Map(transactions.map((transaction) => [transaction.id, transaction]))
  const correctableEntries = ledger.filter((entry) =>
    entry.source_table === 'income_transactions'
    && ['income_earned', 'income_received'].includes(entry.entry_type)
    && !ledger.some((candidate) => candidate.reversal_of_id === entry.id),
  )

  return <div>
    <div className="page-heading">
      <div><p className="eyebrow">Money</p><h1>Income</h1><p className="page-subtitle">Track expected, earned, and received income using your selected base currency.</p></div>
      <button className="primary-button" onClick={() => { setCreating((value) => !value); setFormError('') }} disabled={!isOnline}>
        {creating ? 'Close form' : 'Add income'}
      </button>
    </div>
    {!isOnline && <p className="inline-error" role="status">You're offline – income changes need a connection.</p>}
    {(sourcesQuery.isError || categoriesQuery.isError || accountsQuery.isError || transactionsQuery.isError || ledgerQuery.isError || monthlyQuery.isError || annualQuery.isError || expectedQuery.isError || concentrationQuery.isError) &&
      <p className="inline-error" role="alert">{sourcesQuery.error?.message ?? categoriesQuery.error?.message ?? accountsQuery.error?.message ?? transactionsQuery.error?.message ?? ledgerQuery.error?.message ?? monthlyQuery.error?.message ?? annualQuery.error?.message ?? expectedQuery.error?.message ?? concentrationQuery.error?.message}</p>}
    {sourcesQuery.isSuccess && sources.length === 0 && <section className="panel">
      <div className="panel-heading"><h2>Set up income sources</h2></div>
      <p className="field-hint">Your account starts with no sources. Add common editable templates, or create your own under Income sources below. This creates no income transactions or amounts.</p>
      {addStarterSources.isError && <p className="inline-error" role="alert">{addStarterSources.error.message}</p>}
      {!settings.data?.base_currency && <p className="field-hint">Set your base currency in Settings before adding sources.</p>}
      <button className="secondary-button" disabled={!isOnline || addStarterSources.isPending || !settings.data?.base_currency} onClick={() => addStarterSources.mutate()}>
        {addStarterSources.isPending ? 'Adding sources…' : 'Add common source templates'}
      </button>
    </section>}

    {creating && <section className="panel form-panel mobile-sheet-open">
      <div className="panel-heading"><h2>Record income</h2><button className="icon-button" aria-label="Close income form" onClick={() => setCreating(false)}>×</button></div>
      <form className="form-grid" onSubmit={submitIncome}>
        <label>Income source<select value={sourceId} onChange={(event) => setSourceId(event.target.value)} required>
          <option value="">Choose a source</option>{sources.filter((source) => source.is_active).map((source) => <option key={source.id} value={source.id}>{source.name} · {source.category}</option>)}
        </select></label>
        {activeSourceCount === 0 && <p className="field-hint span-two">No active income sources yet. Add templates above or <a href="#income-source-setup">create a custom source below</a> before recording income.</p>}
        <label>Stage<select value={stage} onChange={(event) => setStage(event.target.value as IncomeTransaction['stage'])}>
          <option value="expected">Expected</option><option value="earned">Earned</option><option value="received">Received</option>
        </select></label>
        <label>Transaction date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
        {stage === 'expected' && <label>Expected date<input type="date" value={expectedDate} onChange={(event) => setExpectedDate(event.target.value)} /></label>}
        <label>Amount<input type="number" min="0.0001" step="0.0001" value={amount} onChange={(event) => setAmount(event.target.value)} required /></label>
        <label>Currency<select value={currency} onChange={(event) => setCurrency(event.target.value as Currency)}>{currencies.map((value) => <option key={value}>{value}</option>)}</select></label>
        <div className="span-two rate-preview" role="status">
          {rateQuery.isPending ? 'Checking exchange rate…' : rateQuery.isError
            ? <span className="inline-error">No exchange rate is available for this date. Add a manual rate in Settings before saving.</span>
            : `Rate ${rateQuery.data} ${baseCurrency}/${currency} · Base equivalent ${amount && Number.isFinite(Number(amount)) ? formatMoney(Number(amount) * Number(rateQuery.data), baseCurrency) : formatMoney(0, baseCurrency)}`}
        </div>
        <label>Reference<input value={reference} onChange={(event) => setReference(event.target.value)} /></label>
        <div className="financial-checkboxes">
          <label><input type="checkbox" checked={withdrawable} onChange={(event) => setWithdrawable(event.target.checked)} /> Withdrawable</label>
          <label><input type="checkbox" checked={reinvested} onChange={(event) => setReinvested(event.target.checked)} /> Reinvested</label>
        </div>
        <label className="span-two">Notes<textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
        {formError && <p className="inline-error span-two" role="alert">{formError}</p>}
        {!activeSourceCount && <p className="field-hint span-two">Create an income source below before recording a transaction.</p>}
        <div className="form-actions span-two">
          <button type="button" className="secondary-button" onClick={() => setCreating(false)}>Cancel</button>
          <button className="primary-button" disabled={!isOnline || recordIncome.isPending || rateQuery.isPending || rateQuery.isError || !activeSourceCount}>
            {recordIncome.isPending ? 'Saving…' : 'Save income'}
          </button>
        </div>
      </form>
    </section>}

    <section className="stage3-stat-grid">
      <article className="panel stage3-stat"><span>All-time {basis}</span><strong>{formatMoney(selectedIncomeTotal, baseCurrency)}</strong></article>
      <article className="panel stage3-stat"><span>This month {basis}</span><strong>{formatMoney(selectedMonthTotal, baseCurrency)}</strong></article>
      <article className="panel stage3-stat"><span>Monthly growth vs prior month</span><strong>{monthGrowth === null ? '—' : `${monthGrowth >= 0 ? '+' : ''}${monthGrowth.toFixed(1)}%`}</strong></article>
      <article className="panel stage3-stat"><span>Active sources</span><strong>{activeSourceCount}</strong></article>
      <article className="panel stage3-stat"><span>Recorded transactions</span><strong>{transactions.length}</strong></article>
    </section>

    <section className="panel stage3-panel">
      <div className="panel-heading"><h2>Income trends</h2><div className="segmented-control" aria-label="Income analytics basis">
        <button className={basis === 'earned' ? 'active' : ''} onClick={() => setBasis('earned')}>Earned</button>
        <button className={basis === 'received' ? 'active' : ''} onClick={() => setBasis('received')}>Received</button>
      </div></div>
      {!monthly.length ? <EmptyState title="No posted income yet" action="Record an earned or received transaction to start the trend." /> :
        <div className="stage3-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={monthly}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="month" tickFormatter={formatMonth} stroke="var(--muted)" />
          <YAxis stroke="var(--muted)" />
          <Tooltip formatter={(value) => formatMoney(Number(value), baseCurrency)} labelFormatter={(value) => formatMonth(String(value))} />
          <Line type="monotone" dataKey={basis === 'earned' ? 'earned_base' : 'received_base'} name={basis} stroke="var(--gold)" strokeWidth={2} dot={false} />
        </LineChart></ResponsiveContainer></div>}
    </section>

    <div className="stage3-two-column">
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Expected vs actual</h2></div>
        {!expectedQuery.data?.length ? <EmptyState title="No expected income entered" action="Expected records appear here beside earned income." /> :
          <div className="stage3-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={expectedQuery.data}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="month" tickFormatter={formatMonth} stroke="var(--muted)" />
            <YAxis stroke="var(--muted)" />
            <Tooltip formatter={(value) => formatMoney(Number(value), baseCurrency)} labelFormatter={(value) => formatMonth(String(value))} />
            <Bar dataKey="expected_base" name="Expected" fill="var(--muted)" />
            <Bar dataKey="earned_base" name="Earned" fill="var(--gold)" />
          </BarChart></ResponsiveContainer></div>}
      </section>
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Annual comparison</h2></div>
        {!annual.length ? <EmptyState title="No annual income history" /> :
          <div className="stage3-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={annual}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="year" stroke="var(--muted)" />
            <YAxis stroke="var(--muted)" />
            <Tooltip formatter={(value) => formatMoney(Number(value), baseCurrency)} />
            <Bar dataKey={basis === 'earned' ? 'earned_base' : 'received_base'} name={basis} fill="var(--gold)" />
          </BarChart></ResponsiveContainer></div>}
      </section>
    </div>

    <section className="panel stage3-panel">
      <div className="panel-heading"><h2>Income concentration</h2>{concentrationQuery.data?.[0] && <span className="field-hint">HHI {Number(concentrationQuery.data[0].hhi).toFixed(0)} / 10,000</span>}</div>
      {!concentrationQuery.data?.length ? <EmptyState title="No earned income by source yet" /> :
        <div className="stage3-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={concentrationQuery.data} layout="vertical">
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis type="number" stroke="var(--muted)" />
          <YAxis type="category" dataKey="source_name" width={120} stroke="var(--muted)" />
          <Tooltip formatter={(value, name) => name === 'Share' ? `${(Number(value) * 100).toFixed(1)}%` : formatMoney(Number(value), baseCurrency)} />
          <Bar dataKey="income_share" name="Share" fill="var(--gold)" />
        </BarChart></ResponsiveContainer></div>}
      {!!concentrationQuery.data?.length && <div className="record-list">{concentrationQuery.data.map((item) =>
        <article className="record-card" key={item.source_name}><strong>{item.source_name}</strong><span>{formatMoney(Number(item.earned_base), baseCurrency)} · {(Number(item.income_share) * 100).toFixed(1)}%</span></article>)}</div>}
    </section>

    <section className="panel stage3-panel">
      <div className="panel-heading"><h2>Income transactions</h2><span className="field-hint">Amounts are preserved with their recorded exchange-rate snapshot.</span></div>
      {transactionsQuery.isPending && <div className="skeleton-list"><span /><span /></div>}
      {!transactions.length && !transactionsQuery.isPending && <EmptyState title="No income transactions" action="Add a source and record income when ready." />}
      {!!transactions.length && <div className="record-list">{transactions.map((transaction) => <article className="record-card" key={transaction.id}>
        <div className="record-card-main"><strong>{sourceNames.get(transaction.income_source_id) ?? 'Income source'}</strong>
          <div className="record-meta"><span>{transaction.stage} · {transaction.transaction_date}</span><span>{formatMoney(Number(transaction.amount), transaction.currency)} · {formatMoney(Number(transaction.base_amount), baseCurrency)}</span>
            {transaction.reference && <span>Ref: {transaction.reference}</span>}{transaction.withdrawable && <span>Withdrawable</span>}{transaction.reinvested && <span>Reinvested</span>}</div>
        </div>
        {transaction.stage === 'expected' && <button className="secondary-button compact" disabled={!isOnline || markEarned.isPending} onClick={() => markEarned.mutate(transaction.id)}>Mark earned</button>}
        {transaction.stage === 'earned' && <button className="secondary-button compact" disabled={!isOnline || markReceived.isPending} onClick={() => markReceived.mutate(transaction.id)}>Mark received</button>}
        <AttachmentButton entityTable="income_transactions" entityId={transaction.id} />
      </article>)}</div>}
      {formError && !creating && <p className="inline-error" role="alert">{formError}</p>}
    </section>

    <section className="panel stage3-panel">
      <div className="panel-heading"><h2>Posted ledger history</h2><span className="field-hint">Corrections append reversals; posted rows are never edited.</span></div>
      {!ledger.length ? <EmptyState title="No posted ledger entries" /> : <div className="record-list">
        {ledger.map((entry) => {
          const transaction = entry.source_table === 'income_transactions' ? sourceTransactions.get(entry.source_id) : null
          const original = entry.reversal_of_id ? ledger.find((row) => row.id === entry.reversal_of_id) : null
          const txId = transaction?.id ?? (original?.source_table === 'income_transactions' ? original.source_id : null)
          return <article className="record-card" key={entry.id}>
            <div className="record-card-main"><strong>{entry.entry_type.replaceAll('_', ' ')}</strong>
              <div className="record-meta"><span>{sourceNames.get(txId ? sourceTransactions.get(txId)?.income_source_id ?? '' : '') ?? 'Income source'}</span><span>{entry.entry_date}</span>
                <span>{formatMoney(Number(entry.amount), entry.currency)} · {formatMoney(Number(entry.base_amount), baseCurrency)}</span>
                {entry.notes && <span>{entry.notes}</span>}</div>
            </div>
            {correctableEntries.some((item) => item.id === entry.id) && <button className="text-button" disabled={!isOnline} onClick={() => {
              setCorrectionId(entry.id)
              setCorrectionReason('')
              setCorrectedAmount('')
              setCorrectionError('')
            }}>Correct this entry</button>}
          </article>
        })}
      </div>}
    </section>
    {correctionId && <section className="panel form-panel mobile-sheet-open">
      <div className="panel-heading"><h2>Correct ledger entry</h2><button className="icon-button" aria-label="Close correction form" onClick={() => setCorrectionId(null)}>×</button></div>
      <p className="field-hint">This will append a reversal. If a replacement amount is entered, an adjustment is appended separately.</p>
      <form className="form-grid" onSubmit={(event) => { event.preventDefault(); setCorrectionError(''); correctEntry.mutate(correctionId) }}>
        <label className="span-two">Reason<input value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} required /></label>
        <label className="span-two">Replacement amount (optional)<input type="number" min="0" step="0.0001" value={correctedAmount} onChange={(event) => setCorrectedAmount(event.target.value)} /></label>
        {correctionError && <p className="inline-error span-two" role="alert">{correctionError}</p>}
        <div className="form-actions span-two"><button type="button" className="secondary-button" onClick={() => setCorrectionId(null)}>Cancel</button>
          <button className="primary-button" disabled={!isOnline || correctEntry.isPending}>Append correction</button></div>
      </form>
    </section>}

    <div className="stage3-two-column">
      <CrudSection title="Income categories" table="income_category_lookup" fields={[
        { key: 'name', label: 'Category name', required: true },
      ]} requiredFields={['name']} offlineSensitive />
      <div id="income-source-setup">
        <CrudSection title="Income sources" table="income_sources" fields={sourceFields.map((field) => field.key === 'category'
          ? { ...field, type: 'select', options: (categoriesQuery.data ?? []).map((category) => category.name) }
          : field)} requiredFields={['name','category']} offlineSensitive />
      </div>
      <CrudSection title="Personal accounts" table="personal_accounts" fields={accountFields} requiredFields={['name','account_type']} offlineSensitive />
    </div>
    <CrudSection
      title="Internal fund transfers"
      table="fund_transfers"
      fields={[
        { key: 'from_account_id', label: 'From account', type: 'select', required: true, options: (accountsQuery.data ?? []).map((account) => account.id), optionLabels: Object.fromEntries((accountsQuery.data ?? []).map((account) => [account.id, account.name])) },
        { key: 'to_account_id', label: 'To account', type: 'select', required: true, options: (accountsQuery.data ?? []).map((account) => account.id), optionLabels: Object.fromEntries((accountsQuery.data ?? []).map((account) => [account.id, account.name])) },
        { key: 'amount', label: 'Amount', type: 'number', required: true },
        { key: 'currency', label: 'Currency', type: 'select', required: true, options: currencies },
        { key: 'transferred_on', label: 'Transfer date', type: 'date', required: true },
        { key: 'reference', label: 'Reference' },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ]}
      requiredFields={['amount','transferred_on']}
      offlineSensitive
    />
  </div>
}
