import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CrudSection, type FieldConfig } from '../components/CrudSection'
import { AttachmentButton } from '../components/AttachmentPanel'
import { EmptyState } from '../components/EmptyState'
import { useAuth } from '../auth/AuthContext'
import { useApplicationSettings } from '../hooks/useApplicationSettings'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { supabase } from '../integrations/supabase/client'

type Currency = 'KES' | 'USD' | 'EUR' | 'GBP'
type TransactionType = 'buy' | 'sell' | 'deposit' | 'withdrawal' | 'dividend' | 'interest' | 'distribution' | 'fee' | 'tax' | 'other'
type ContributionSource = 'salary' | 'forex_withdrawal' | 'software_income' | 'freelancing' | 'business' | 'other'
type Provider = { id: string; name: string }
type Account = { id: string; name: string; provider_id: string; currency: Currency; is_active: boolean }
type Asset = { id: string; name: string; symbol: string | null; asset_class: string; currency: Currency; is_active: boolean }
type InvestmentTransaction = {
  id: string; investment_account_id: string; investment_asset_id: string | null; transaction_type: TransactionType
  transaction_date: string; quantity: number | null; unit_price: number | null; amount: number; currency: Currency
  base_amount: number; base_currency: Currency; fee_amount: number; tax_amount: number
  provider_ref: string | null; verification_reference: string | null; status: string; notes: string | null
}
type Position = {
  investment_account_id: string; account_name: string; provider_name: string; investment_asset_id: string
  symbol: string | null; asset_name: string; asset_class: string; currency: Currency; quantity_held: number
  cost_basis_base: number; average_cost_base: number; realised_gain_base: number
}
type Portfolio = {
  currency: Currency; contributions_base: number; contributions_usd: number; market_value: number
  unrealised_return: number; realised_return: number; dividends: number; interest: number; total_return: number
  valued_holdings: number; total_holdings: number
}
type IncomeTransaction = { id: string; stage: string; amount: number; currency: Currency; transaction_date: string; reference: string | null }
type Valuation = { id: string; investment_account_id: string; investment_asset_id: string; valuation_date: string; amount: number; currency: Currency; base_amount: number }
type Contribution = { id: string; source: ContributionSource; contribution_date: string; amount: number; currency: Currency; amount_usd: number; status: string; investment_tx_id: string }
type MonthlyContribution = { month: string; source: ContributionSource; amount_usd: number; contribution_count: number }
type ContributionTarget = { id: string; name: string; target_amount: number; currency: Currency; start_date: string; deadline: string; is_active: boolean }
type InvestmentAllocationPlan = { id: string; plan_group_id: string; asset_class: string; amount: number; currency: Currency; plan_date: string; status: string; notes: string | null }

const currencies: Currency[] = ['KES', 'USD', 'EUR', 'GBP']
const assetClasses = ['nse_equity', 'intl_equity', 'etf', 'money_market', 't_bill', 't_bond', 'reit', 'real_estate', 'gold', 'commodity', 'currency', 'intellectual_capital', 'crypto', 'custom']
const transactionTypes: TransactionType[] = ['buy', 'sell', 'deposit', 'withdrawal', 'dividend', 'interest', 'distribution', 'fee', 'tax', 'other']
const contributionSources: ContributionSource[] = ['salary', 'forex_withdrawal', 'software_income', 'freelancing', 'business', 'other']

function todayNairobi() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(new Date())
}

function money(value: number | null | undefined, currency: string) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—'
  return new Intl.NumberFormat('en-KE', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(value))
}

function estimatedCompletionDate(
  target: ContributionTarget,
  contributions: Contribution[],
  today: string,
) {
  const actual = contributions
    .filter((item) => item.status === 'confirmed')
    .reduce((sum, item) => sum + Number(item.amount_usd), 0)
  const remaining = Math.max(0, Number(target.target_amount) - actual)
  if (remaining === 0) return 'Target achieved'
  if (today < target.start_date || actual <= 0) return 'Estimate unavailable until contributions accrue'

  const start = new Date(`${target.start_date}T00:00:00Z`)
  const current = new Date(`${today}T00:00:00Z`)
  const elapsedMonths = Math.max(1, (current.getUTCFullYear() - start.getUTCFullYear()) * 12
    + current.getUTCMonth() - start.getUTCMonth() + 1)
  const monthlyAverage = actual / elapsedMonths
  const monthsRemaining = Math.ceil(remaining / monthlyAverage)
  current.setUTCDate(1)
  current.setUTCMonth(current.getUTCMonth() + monthsRemaining)
  return current.toISOString().slice(0, 7)
}

function useInvestmentQuery<T>(key: string, userId: string | undefined, queryFn: () => Promise<T>) {
  return useQuery({ queryKey: [key, userId], enabled: Boolean(supabase && userId), queryFn })
}

export function InvestmentsPage() {
  const { session } = useAuth()
  const settings = useApplicationSettings()
  const isOnline = useOnlineStatus()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const [accountId, setAccountId] = useState('')
  const [assetId, setAssetId] = useState('')
  const [txType, setTxType] = useState<TransactionType>('buy')
  const [txDate, setTxDate] = useState(todayNairobi)
  const [quantity, setQuantity] = useState('')
  const [unitPrice, setUnitPrice] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState<Currency>('KES')
  const [fee, setFee] = useState('0')
  const [tax, setTax] = useState('0')
  const [providerRef, setProviderRef] = useState('')
  const [verificationRef, setVerificationRef] = useState('')
  const [notes, setNotes] = useState('')
  const [countContribution, setCountContribution] = useState(false)
  const [contributionSource, setContributionSource] = useState<Exclude<ContributionSource, 'forex_withdrawal'>>('salary')
  const [incomeTransactionId, setIncomeTransactionId] = useState('')
  const [valuationAccountId, setValuationAccountId] = useState('')
  const [valuationAssetId, setValuationAssetId] = useState('')
  const [valuationAmount, setValuationAmount] = useState('')
  const [valuationCurrency, setValuationCurrency] = useState<Currency>('KES')
  const [valuationDate, setValuationDate] = useState(todayNairobi)
  const [formError, setFormError] = useState('')
  const [valuationError, setValuationError] = useState('')
  const [contributionError, setContributionError] = useState('')
  const [reversalReason, setReversalReason] = useState<Record<string, string>>({})
  const [allocationError, setAllocationError] = useState('')
  const [quickPlanOpen, setQuickPlanOpen] = useState(false)
  const [quickPlanAmount, setQuickPlanAmount] = useState('')
  const [quickPlanCurrency, setQuickPlanCurrency] = useState<Currency>('KES')
  const [quickPlanClasses, setQuickPlanClasses] = useState<string[]>(['money_market'])
  const [quickPlanError, setQuickPlanError] = useState('')
  const [transferError, setTransferError] = useState('')
  const [transferFromId, setTransferFromId] = useState('')
  const [transferToId, setTransferToId] = useState('')
  const [transferAmount, setTransferAmount] = useState('')
  const [transferCurrency, setTransferCurrency] = useState<Currency>('KES')
  const [transferDate, setTransferDate] = useState(todayNairobi)
  const [transferReference, setTransferReference] = useState('')
  const [transferNotes, setTransferNotes] = useState('')
  const baseCurrency = settings.data?.base_currency ?? 'KES'

  const providersQuery = useInvestmentQuery<Provider[]>('investment-providers', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('investment_providers').select('id,name').order('name')
    if (error) throw error
    return data ?? []
  })
  const accountsQuery = useInvestmentQuery<Account[]>('investment-accounts', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('investment_accounts').select('id,name,provider_id,currency,is_active').order('name')
    if (error) throw error
    return data ?? []
  })
  const assetsQuery = useInvestmentQuery<Asset[]>('investment-assets', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('investment_assets').select('id,name,symbol,asset_class,currency,is_active').order('name')
    if (error) throw error
    return data ?? []
  })
  const allocationPlansQuery = useInvestmentQuery<InvestmentAllocationPlan[]>('investment-allocation-plans', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('investment_allocation_plans')
      .select('id,plan_group_id,asset_class,amount,currency,plan_date,status,notes')
      .order('plan_date', { ascending: false }).limit(100)
    if (error) throw error
    return (data ?? []) as InvestmentAllocationPlan[]
  })
  const transactionsQuery = useInvestmentQuery<InvestmentTransaction[]>('investment-transactions', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('investment_transactions').select('*').order('transaction_date', { ascending: false }).limit(1000)
    if (error) throw error
    return (data ?? []) as InvestmentTransaction[]
  })
  const positionsQuery = useInvestmentQuery<Position[]>('investment-positions', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('v_investment_positions').select('*').order('asset_name')
    if (error) throw error
    return (data ?? []) as Position[]
  })
  const portfolioQuery = useInvestmentQuery<Portfolio>('portfolio-summary', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('v_portfolio_summary').select('*').single()
    if (error) throw error
    return data as Portfolio
  })
  const allocationQuery = useInvestmentQuery<Array<Record<string, unknown>>>('allocation-actual-target', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('v_allocation_actual_vs_target').select('*').order('asset_class')
    if (error) throw error
    return data ?? []
  })
  const providerAllocationQuery = useInvestmentQuery<Array<Record<string, unknown>>>('provider-allocation', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('v_provider_allocation').select('*').order('market_value', { ascending: false })
    if (error) throw error
    return data ?? []
  })
  const currencyExposureQuery = useInvestmentQuery<Array<Record<string, unknown>>>('currency-exposure', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('v_currency_exposure').select('*').order('market_value', { ascending: false })
    if (error) throw error
    return data ?? []
  })
  const valuationsQuery = useInvestmentQuery<Valuation[]>('investment-valuations', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('v_investment_latest_valuation').select('*').order('valuation_date', { ascending: false })
    if (error) throw error
    return (data ?? []) as Valuation[]
  })
  const contributionsQuery = useInvestmentQuery<Contribution[]>('investment-contributions', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('investment_contributions').select('*').order('contribution_date', { ascending: false })
    if (error) throw error
    return (data ?? []) as Contribution[]
  })
  const monthlyContributionsQuery = useInvestmentQuery<MonthlyContribution[]>('contribution-monthly', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('v_contribution_monthly').select('*').order('month')
    if (error) throw error
    return (data ?? []) as MonthlyContribution[]
  })
  const contributionTargetQuery = useInvestmentQuery<ContributionTarget[]>('contribution-target', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('contribution_targets').select('*').eq('is_active', true).limit(1)
    if (error) throw error
    return (data ?? []) as ContributionTarget[]
  })
  const incomeQuery = useInvestmentQuery<IncomeTransaction[]>('investment-income-sources', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('income_transactions')
      .select('id,stage,amount,currency,transaction_date,reference').eq('stage', 'received')
      .order('transaction_date', { ascending: false }).limit(500)
    if (error) throw error
    return (data ?? []) as IncomeTransaction[]
  })
  const marketDataQuery = useInvestmentQuery<Array<{ status: string; heartbeat_at: string | null }>>('market-data-status', session?.user.id, async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.from('integration_status').select('status,heartbeat_at').eq('integration', 'market_data').limit(1)
    if (error) throw error
    return data ?? []
  })

  const providers = providersQuery.data ?? []
  const accounts = accountsQuery.data ?? []
  const activeAccounts = accounts.filter((item) => item.is_active)
  const assets = assetsQuery.data ?? []
  const positions = positionsQuery.data ?? []
  const transactions = transactionsQuery.data ?? []
  const incomeRows = incomeQuery.data ?? []
  const portfolio = portfolioQuery.data
  const target = contributionTargetQuery.data?.[0]
  const computedAmount = txType === 'buy' || txType === 'sell'
    ? Number(quantity || 0) * Number(unitPrice || 0)
    : Number(amount || 0)
  const contributionMonths = useMemo(() => {
    const totals = new Map<string, number>()
    for (const row of monthlyContributionsQuery.data ?? []) {
      const month = String(row.month).slice(0, 7)
      totals.set(month, (totals.get(month) ?? 0) + Number(row.amount_usd))
    }
    return [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([month, amount_usd]) => ({ month, amount_usd }))
  }, [monthlyContributionsQuery.data])
  const sourceTotals = useMemo(() => {
    const totals = new Map<string, number>()
    for (const item of contributionsQuery.data ?? []) {
      if (item.status === 'confirmed') totals.set(item.source, (totals.get(item.source) ?? 0) + Number(item.amount_usd))
    }
    return [...totals].map(([source, amount_usd]) => ({ source: source.replaceAll('_', ' '), amount_usd }))
  }, [contributionsQuery.data])

  const refresh = async () => {
    if (!session) return
    await Promise.all([
      'investment-providers', 'investment-accounts', 'investment-assets', 'investment-allocation-plans', 'investment-transactions',
      'investment-positions', 'portfolio-summary', 'allocation-actual-target', 'provider-allocation',
      'currency-exposure', 'investment-valuations', 'investment-contributions', 'contribution-monthly',
      'contribution-target', 'investment-income-sources',
    ].map((key) => queryClient.invalidateQueries({ queryKey: [key, session.user.id] })))
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['dashboard-contribution', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-portfolio', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-net-worth', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-goals', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['forex-withdrawals', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['forex-contribution-chains', session.user.id] }),
    ])
  }

  const addTransaction = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (!isOnline) throw new Error('Connect to the internet before changing investment records.')
      const chosenAccount = activeAccounts.find((item) => item.id === accountId) ?? activeAccounts[0]
      if (!chosenAccount) throw new Error('Create an investment provider and account first.')
      if (!Number.isFinite(computedAmount) || computedAmount <= 0) throw new Error('Enter a positive transaction amount.')
      const isTrade = txType === 'buy' || txType === 'sell'
      const { data, error } = await supabase.rpc('rpc_record_investment_transaction', {
        p_investment_account_id: chosenAccount.id,
        p_transaction_type: txType,
        p_amount: computedAmount,
        p_currency: currency,
        p_transaction_date: txDate,
        p_investment_asset_id: isTrade ? assetId : null,
        p_quantity: isTrade ? Number(quantity) : null,
        p_unit_price: isTrade ? Number(unitPrice) : null,
        p_fee_amount: Number(fee || 0),
        p_tax_amount: Number(tax || 0),
        p_provider_ref: providerRef.trim() || null,
        p_verification_reference: verificationRef.trim() || null,
        p_notes: notes.trim() || null,
      })
      if (error) throw error
      if (countContribution) {
        const contribution = await supabase.rpc('rpc_confirm_contribution', {
          p_investment_tx_id: data,
          p_source: contributionSource,
          p_income_transaction_id: ['salary', 'software_income', 'freelancing', 'business'].includes(contributionSource)
            ? incomeTransactionId
            : null,
        })
        if (contribution.error) throw contribution.error
      }
    },
    onSuccess: async () => {
      setFormError('')
      setQuantity('')
      setUnitPrice('')
      setAmount('')
      setFee('0')
      setTax('0')
      setProviderRef('')
      setVerificationRef('')
      setNotes('')
      setCountContribution(false)
      await refresh()
    },
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Investment transaction could not be recorded.'),
  })

  const addValuation = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (!isOnline) throw new Error('Connect to the internet before recording a valuation.')
      const amountValue = Number(valuationAmount)
      if (!valuationAccountId || !valuationAssetId || !Number.isFinite(amountValue) || amountValue < 0) {
        throw new Error('Choose a held asset and enter a non-negative market value.')
      }
      const { error } = await supabase.from('investment_valuations').insert({
        user_id: session.user.id,
        investment_account_id: valuationAccountId,
        investment_asset_id: valuationAssetId,
        valuation_date: valuationDate,
        amount: amountValue,
        currency: valuationCurrency,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setValuationAmount('')
      setValuationError('')
      await refresh()
    },
    onError: (error) => setValuationError(error instanceof Error ? error.message : 'Valuation could not be saved.'),
  })

  const confirmContribution = useMutation({
    mutationFn: async (txId: string) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.rpc('rpc_confirm_contribution', {
        p_investment_tx_id: txId, p_source: 'other', p_income_transaction_id: null,
      })
      if (error) throw error
    },
    onSuccess: async () => { setContributionError(''); await refresh() },
    onError: (error) => setContributionError(error instanceof Error ? error.message : 'Contribution could not be confirmed.'),
  })
  const reverseTransaction = useMutation({
    mutationFn: async (id: string) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const reason = reversalReason[id]?.trim()
      if (!reason) throw new Error('Enter a reason before reversing this transaction.')
      const { error } = await supabase.rpc('rpc_reverse_investment_transaction', { p_investment_tx_id: id, p_reason: reason })
      if (error) throw error
    },
    onSuccess: async () => { setFormError(''); await refresh() },
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Transaction could not be reversed.'),
  })
  const saveAllocations = useMutation({
    mutationFn: async (allocations: Array<{ asset_class: string; target_pct: number }>) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!isOnline) throw new Error('Connect to the internet before changing allocation targets.')
      const { error } = await supabase.rpc('rpc_set_target_allocations', { p_allocations: allocations })
      if (error) throw error
    },
    onSuccess: async () => { setAllocationError(''); await refresh() },
    onError: (error) => setAllocationError(error instanceof Error ? error.message : 'Allocation targets could not be saved.'),
  })
  const saveQuickAllocationPlan = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (!isOnline) throw new Error('Connect to the internet to save an allocation plan.')
      const total = Number(quickPlanAmount)
      if (!Number.isFinite(total) || total <= 0) throw new Error('Enter an allocation amount greater than zero.')
      if (!quickPlanClasses.length) throw new Error('Select at least one asset class.')
      const groupId = crypto.randomUUID()
      const share = Number((total / quickPlanClasses.length).toFixed(4))
      const rows = quickPlanClasses.map((assetClass, index) => ({
        user_id: session.user.id,
        plan_group_id: groupId,
        asset_class: assetClass,
        amount: index === quickPlanClasses.length - 1
          ? Number((total - share * (quickPlanClasses.length - 1)).toFixed(4))
          : share,
        currency: quickPlanCurrency,
        plan_date: todayNairobi(),
        status: 'planned',
        notes: 'Created from Quick Allocation. This is a plan only; record the actual buy transaction when the investment is executed.',
      }))
      const { error } = await supabase.from('investment_allocation_plans').insert(rows)
      if (error) throw error
    },
    onSuccess: async () => {
      setQuickPlanError('')
      setQuickPlanAmount('')
      setQuickPlanOpen(false)
      await refresh()
    },
    onError: (error) => setQuickPlanError(error instanceof Error ? error.message : 'Allocation plan could not be saved.'),
  })

  const transferAccounts = useMutation({
    mutationFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!isOnline) throw new Error('Connect to the internet before transferring investment funds.')
      const fromAccountId = transferFromId || activeAccounts[0]?.id
      const toAccountId = transferToId || activeAccounts.find((item) => item.id !== fromAccountId)?.id
      const value = Number(transferAmount)
      if (!fromAccountId || !toAccountId || fromAccountId === toAccountId || !Number.isFinite(value) || value <= 0) {
        throw new Error('Choose two different active accounts and enter a positive transfer amount.')
      }
      const { error } = await supabase.rpc('rpc_transfer_between_investment_accounts', {
        p_from_account_id: fromAccountId,
        p_to_account_id: toAccountId,
        p_amount: value,
        p_currency: transferCurrency,
        p_transfer_date: transferDate,
        p_reference: transferReference.trim() || null,
        p_notes: transferNotes.trim() || null,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setTransferError('')
      setTransferAmount('')
      setTransferReference('')
      setTransferNotes('')
      await refresh()
    },
    onError: (error) => setTransferError(error instanceof Error ? error.message : 'Investment transfer could not be recorded.'),
  })

  const errors = [providersQuery, accountsQuery, assetsQuery, allocationPlansQuery, transactionsQuery, positionsQuery, portfolioQuery,
    allocationQuery, providerAllocationQuery, currencyExposureQuery, valuationsQuery, contributionsQuery,
    monthlyContributionsQuery, contributionTargetQuery, incomeQuery, marketDataQuery].find((item) => item.isError)
  const providerFields: FieldConfig[] = [
    { key: 'name', label: 'Provider name', required: true },
    { key: 'provider_type', label: 'Provider type', required: true },
    { key: 'website', label: 'Website' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ]
  const accountFields: FieldConfig[] = [
    { key: 'name', label: 'Account name', required: true },
    { key: 'provider_id', label: 'Provider', type: 'select', required: true, options: providers.map((item) => item.id), optionLabels: Object.fromEntries(providers.map((item) => [item.id, item.name])) },
    { key: 'account_type', label: 'Account type', required: true },
    { key: 'currency', label: 'Account currency', type: 'select', required: true, options: currencies },
    { key: 'is_active', label: 'Active', type: 'checkbox' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ]
  const assetFields: FieldConfig[] = [
    { key: 'symbol', label: 'Ticker / symbol' },
    { key: 'name', label: 'Asset name', required: true },
    { key: 'asset_class', label: 'Asset class', type: 'select', required: true, options: assetClasses },
    { key: 'currency', label: 'Currency', type: 'select', required: true, options: currencies },
    { key: 'exchange', label: 'Exchange' },
    { key: 'country', label: 'Country' },
    { key: 'is_active', label: 'Active', type: 'checkbox' },
    { key: 'is_custom', label: 'Custom catalogue entry', type: 'checkbox' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ]

  function submitTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    addTransaction.mutate()
  }

  function submitAllocations(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAllocationError('')
    const formData = new FormData(event.currentTarget)
    const allocations = assetClasses.map((asset_class) => ({
      asset_class,
      target_pct: Number(formData.get(asset_class)),
    }))
    const total = allocations.reduce((sum, item) => sum + item.target_pct, 0)
    if (allocations.some((item) => !Number.isFinite(item.target_pct) || item.target_pct < 0 || item.target_pct > 100)
      || Math.round(total * 100) !== 10000) {
      setAllocationError(`Allocation targets must total 100%. Current total: ${total.toFixed(2)}%.`)
      return
    }
    saveAllocations.mutate(allocations)
  }

  return <div className="investments-page">
    <div className="page-heading"><div><p className="eyebrow">Portfolio</p><h1>Investments</h1><p className="page-subtitle">Manual transactions and valuations only. No prices or holdings are fabricated.</p></div></div>
    <div className="integration-note"><strong>Market data:</strong> {marketDataQuery.data?.[0]?.status === 'configured' ? 'Configured' : 'Not configured'} · prices and valuations are manual.</div>
    {!isOnline && <p className="inline-error" role="status">You're offline – changes to investment records need a connection.</p>}
    {errors && <p className="inline-error" role="alert">{errors.error instanceof Error ? errors.error.message : 'Investment data could not be loaded.'}</p>}

    <section className="stage3-stat-grid">
      <article className="panel stage3-stat"><span>Portfolio market value · {portfolio?.currency ?? baseCurrency}</span><strong>{portfolio ? money(Number(portfolio.market_value), portfolio.currency) : '—'}</strong></article>
      <article className="panel stage3-stat"><span>Contributions · {portfolio?.currency ?? baseCurrency}</span><strong>{portfolio ? money(Number(portfolio.contributions_base), portfolio.currency) : '—'}</strong></article>
      <article className="panel stage3-stat"><span>Unrealised return</span><strong>{portfolio ? money(Number(portfolio.unrealised_return), portfolio.currency) : '—'}</strong></article>
      <article className="panel stage3-stat"><span>Realised return</span><strong>{portfolio ? money(Number(portfolio.realised_return), portfolio.currency) : '—'}</strong></article>
      <article className="panel stage3-stat"><span>Dividends / interest</span><strong>{portfolio ? `${money(Number(portfolio.dividends), portfolio.currency)} / ${money(Number(portfolio.interest), portfolio.currency)}` : '—'}</strong></article>
      <article className="panel stage3-stat"><span>Total return</span><strong>{portfolio ? money(Number(portfolio.total_return), portfolio.currency) : '—'}</strong></article>
    </section>
    {portfolio && <p className="field-hint">{portfolio.valued_holdings} of {portfolio.total_holdings} holdings valued. Unvalued holdings and prices are excluded from market value.</p>}

    <section className="stage3-two-column">
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Contribution tracker</h2><span className="status-badge neutral">USD contributions only</span></div>
        {target ? <><div className="contribution-progress" role="progressbar" aria-label="Contribution target progress" aria-valuenow={Number((portfolio?.contributions_usd ?? 0) / Number(target.target_amount) * 100)} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${Math.min(100, Number(portfolio?.contributions_usd ?? 0) / Number(target.target_amount) * 100)}%` }} />
        </div><div className="record-meta contribution-summary">
          <span>Target {money(Number(target.target_amount), target.currency)}</span>
          <span>Actual {money(Number(portfolio?.contributions_usd ?? 0), 'USD')}</span>
          <span>Remaining {money(Math.max(0, Number(target.target_amount) - Number(portfolio?.contributions_usd ?? 0)), 'USD')}</span>
          <span>{Math.min(100, Number(portfolio?.contributions_usd ?? 0) / Number(target.target_amount) * 100).toFixed(1)}%</span>
        </div><p className="field-hint">Target period {target.start_date} to {target.deadline}. Estimated completion: {estimatedCompletionDate(target, contributionsQuery.data ?? [], todayNairobi())}. This is an estimate, not a guarantee.</p></>
          : <EmptyState title="No active contribution target" />}
        {contributionError && <p className="inline-error" role="alert">{contributionError}</p>}
        {!contributionsQuery.data?.length && <EmptyState title="No verified contributions yet" action="Record an eligible external deposit; purchases and transfers do not count." />}
        {!!contributionsQuery.data?.length && <div className="record-list">{contributionsQuery.data.map((item) => <article className="record-card" key={item.id}>
          <div className="record-card-main"><strong>{item.source.replaceAll('_', ' ')} · {item.status}</strong><div className="record-meta">
            <span>{item.contribution_date}</span><span>{money(Number(item.amount), item.currency)}</span><span>{money(Number(item.amount_usd), 'USD')} at saved rate</span>
          </div></div>
        </article>)}</div>}
      </section>
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Contribution history by month</h2></div>
        {!contributionMonths.length ? <EmptyState title="No monthly contribution history yet" /> :
          <div className="stage3-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={contributionMonths}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="month" stroke="var(--muted)" /><YAxis stroke="var(--muted)" />
            <Tooltip formatter={(value) => money(Number(value), 'USD')} /><Line type="monotone" dataKey="amount_usd" name="Contributions USD" stroke="var(--gold)" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
          </LineChart></ResponsiveContainer></div>}
        {!!sourceTotals.length && <div className="record-meta">{sourceTotals.map((item) => <span key={item.source}>{item.source}: {money(item.amount_usd, 'USD')}</span>)}</div>}
      </section>
    </section>

    <section className="stage3-two-column">
      <section className="panel stage3-panel"><div className="panel-heading"><h2>Holdings · average cost</h2></div>
        {!positions.length ? <EmptyState title="No investment holdings" action="Record a buy transaction to create a position." /> :
          <div className="table-scroll"><table className="data-table"><thead><tr><th>Asset / account</th><th>Quantity</th><th>Average cost · base</th><th>Realised · base</th><th>Market value</th></tr></thead><tbody>
            {positions.map((position) => {
              const valuation = valuationsQuery.data?.find((item) => item.investment_account_id === position.investment_account_id && item.investment_asset_id === position.investment_asset_id)
              return <tr key={`${position.investment_account_id}:${position.investment_asset_id}`}>
                <td>{position.symbol || position.asset_name}<small>{position.account_name} · {position.provider_name}</small></td>
                <td>{Number(position.quantity_held)}</td><td>{money(Number(position.average_cost_base), portfolio?.currency ?? baseCurrency)}</td>
                <td>{money(Number(position.realised_gain_base), portfolio?.currency ?? baseCurrency)}</td>
                <td>{valuation ? money(Number(valuation.base_amount), portfolio?.currency ?? baseCurrency) : 'Not valued'}</td>
              </tr>
            })}
          </tbody></table></div>}
      </section>
      <section className="panel stage3-panel"><div className="panel-heading"><h2>Record manual valuation</h2><span className="field-hint">Only securities currently held can be valued.</span></div>
        <form className="form-grid" onSubmit={(event) => { event.preventDefault(); setValuationError(''); addValuation.mutate() }}>
          <label>Investment account<select value={valuationAccountId} onChange={(event) => setValuationAccountId(event.target.value)} required><option value="">Choose account</option>
            {accounts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Asset<select value={valuationAssetId} onChange={(event) => setValuationAssetId(event.target.value)} required><option value="">Choose asset</option>
            {positions.filter((item) => !valuationAccountId || item.investment_account_id === valuationAccountId).map((item) => <option key={item.investment_asset_id} value={item.investment_asset_id}>{item.symbol || item.asset_name}</option>)}</select></label>
          <label>Market value<input type="number" min="0" step="any" value={valuationAmount} onChange={(event) => setValuationAmount(event.target.value)} required /></label>
          <label>Currency<select value={valuationCurrency} onChange={(event) => setValuationCurrency(event.target.value as Currency)}>{currencies.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Valuation date<input type="date" value={valuationDate} onChange={(event) => setValuationDate(event.target.value)} required /></label>
          {valuationError && <p className="inline-error span-two" role="alert">{valuationError}</p>}
          <div className="form-actions span-two"><button className="primary-button" disabled={!isOnline || addValuation.isPending || !positions.length}>{addValuation.isPending ? 'Saving…' : 'Save valuation'}</button></div>
        </form>
      </section>
    </section>

    <section className="panel stage3-panel quick-allocation-panel">
      <div className="panel-heading">
        <div><h2>Quick investment allocation</h2><p className="field-hint">Choose an amount and the asset classes you want to allocate it across.</p></div>
        <button type="button" className="secondary-button compact" aria-expanded={quickPlanOpen} onClick={() => setQuickPlanOpen((value) => !value)}>{quickPlanOpen ? 'Close allocator' : 'Plan an investment'}</button>
      </div>
      {quickPlanOpen && <form className="form-grid" onSubmit={(event) => { event.preventDefault(); setQuickPlanError(''); saveQuickAllocationPlan.mutate() }}>
        <label>Amount to allocate<input type="number" min="0.01" step="0.01" value={quickPlanAmount} onChange={(event) => setQuickPlanAmount(event.target.value)} required /></label>
        <label>Currency<select value={quickPlanCurrency} onChange={(event) => setQuickPlanCurrency(event.target.value as Currency)}>{currencies.map((item) => <option key={item}>{item}</option>)}</select></label>
        <div className="quick-allocation-choices span-two">
          <strong>Choose asset classes</strong>
          <p className="field-hint">The amount is split equally between selected classes. You can adjust target percentages separately below.</p>
          <div className="quick-allocation-grid">
            {assetClasses.filter((item) => item !== 'crypto' && item !== 'custom').map((assetClass) => <label className="checkbox-field" key={assetClass}>
              <input type="checkbox" checked={quickPlanClasses.includes(assetClass)} onChange={(event) => setQuickPlanClasses((current) => event.target.checked ? [...current, assetClass] : current.filter((item) => item !== assetClass))} />
              <span>{assetClass.replaceAll('_', ' ')}</span>
            </label>)}
          </div>
          {quickPlanAmount && quickPlanClasses.length > 0 && <p className="field-hint">Estimated allocation: {money(Number(quickPlanAmount) / quickPlanClasses.length, quickPlanCurrency)} per asset class across {quickPlanClasses.length} selections.</p>}
        </div>
        {quickPlanError && <p className="inline-error span-two" role="alert">{quickPlanError}</p>}
        <div className="form-actions span-two"><button className="primary-button" disabled={!isOnline || saveQuickAllocationPlan.isPending}>{saveQuickAllocationPlan.isPending ? 'Saving…' : 'Save allocation plan'}</button></div>
      </form>}
      <p className="field-hint">Plans are kept separate from executed investments. Saving here does not create a trade, increase invested principal, or count as a contribution. Record the actual transaction after you invest.</p>
      {!!allocationPlansQuery.data?.length && <div className="table-scroll"><table className="data-table"><thead><tr><th>Plan date</th><th>Asset class</th><th>Allocated</th><th>Status</th></tr></thead><tbody>
        {allocationPlansQuery.data.map((plan) => <tr key={plan.id}><td>{plan.plan_date}</td><td>{plan.asset_class.replaceAll('_', ' ')}</td><td>{money(Number(plan.amount), plan.currency)}</td><td>{plan.status}</td></tr>)}
      </tbody></table></div>}
    </section>

    <section className="stage3-two-column">
      <section className="panel stage3-panel"><div className="panel-heading"><h2>Target vs actual allocation</h2><span className="field-hint">Target changes save atomically and must total 100%.</span></div>
        <form className="form-grid" onSubmit={submitAllocations}>
          {assetClasses.map((assetClass) => {
            const row = allocationQuery.data?.find((item) => item.asset_class === assetClass)
            return <label key={assetClass}>{assetClass.replaceAll('_', ' ')} target %
              <input name={assetClass} type="number" min="0" max="100" step="0.01"
                defaultValue={Number(row?.target_pct ?? 0)} required />
              <small>Actual {Number(row?.actual_pct ?? 0).toFixed(1)}% · deviation {Number(row?.deviation_pct ?? 0).toFixed(1)}%</small>
            </label>
          })}
          {allocationError && <p className="inline-error span-two" role="alert">{allocationError}</p>}
          <div className="form-actions span-two"><button className="primary-button" disabled={!isOnline || saveAllocations.isPending}>
            {saveAllocations.isPending ? 'Saving…' : 'Save allocation targets'}
          </button></div>
        </form>
      </section>
      <section className="panel stage3-panel"><div className="panel-heading"><h2>Exposure</h2></div>
        <strong>By provider</strong>{!providerAllocationQuery.data?.length ? <p className="field-hint">No provider valuations yet.</p> : <div className="record-meta">{providerAllocationQuery.data.map((row) => <span key={String(row.provider_id)}>{String(row.provider_name)}: {money(Number(row.market_value), portfolio?.currency ?? baseCurrency)} ({Number(row.allocation_pct).toFixed(1)}%)</span>)}</div>}
        <strong>By asset currency</strong>{!currencyExposureQuery.data?.length ? <p className="field-hint">No currency exposures valued.</p> : <div className="record-meta">{currencyExposureQuery.data.map((row) => <span key={String(row.currency)}>{String(row.currency)}: {money(Number(row.market_value), portfolio?.currency ?? baseCurrency)} ({Number(row.exposure_pct).toFixed(1)}%)</span>)}</div>}
      </section>
    </section>

    <section className="panel stage3-panel">
      <div className="panel-heading"><h2>Transfer between investment accounts</h2><span className="field-hint">Internal transfers are paired and never counted as contributions.</span></div>
      <form className="form-grid" onSubmit={(event) => { event.preventDefault(); setTransferError(''); transferAccounts.mutate() }}>
        <label>From account<select value={transferFromId || activeAccounts[0]?.id || ''} onChange={(event) => setTransferFromId(event.target.value)} required>
          <option value="">Choose account</option>{activeAccounts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>To account<select value={transferToId || activeAccounts.find((item) => item.id !== (transferFromId || activeAccounts[0]?.id))?.id || ''} onChange={(event) => setTransferToId(event.target.value)} required>
          <option value="">Choose account</option>{activeAccounts.filter((item) => item.id !== (transferFromId || activeAccounts[0]?.id)).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Amount<input type="number" min="0.0001" step="any" value={transferAmount} onChange={(event) => setTransferAmount(event.target.value)} required /></label>
        <label>Currency<select value={transferCurrency} onChange={(event) => setTransferCurrency(event.target.value as Currency)}>{currencies.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Transfer date<input type="date" value={transferDate} onChange={(event) => setTransferDate(event.target.value)} required /></label>
        <label>Reference<input value={transferReference} onChange={(event) => setTransferReference(event.target.value)} /></label>
        <label className="span-two">Notes<textarea value={transferNotes} onChange={(event) => setTransferNotes(event.target.value)} /></label>
        {transferError && <p className="inline-error span-two" role="alert">{transferError}</p>}
        <div className="form-actions span-two"><button className="primary-button" disabled={!isOnline || transferAccounts.isPending || activeAccounts.length < 2}>
          {transferAccounts.isPending ? 'Transferring…' : 'Record internal transfer'}
        </button></div>
      </form>
    </section>

    <section className="panel stage3-panel">
      <div className="panel-heading"><h2>Record investment transaction</h2><span className="field-hint">Original currency and base-currency conversion are saved with the transaction date.</span></div>
      <form className="form-grid" onSubmit={submitTransaction}>
        <label>Investment account<select value={accountId || activeAccounts[0]?.id || ''} onChange={(event) => setAccountId(event.target.value)} required><option value="">Choose account</option>{activeAccounts.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.currency}</option>)}</select>
          {!activeAccounts.length && <span className="field-hint">First add a provider and account in <a href="#investment-setup">investment setup</a>.</span>}
        </label>
        <label>Transaction type<select value={txType} onChange={(event) => setTxType(event.target.value as TransactionType)}>{transactionTypes.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        {(txType === 'buy' || txType === 'sell') && <label>Investment asset<select value={assetId} onChange={(event) => { setAssetId(event.target.value); const selected = assets.find((item) => item.id === event.target.value); if (selected) setCurrency(selected.currency) }} required><option value="">Choose asset</option>{assets.filter((item) => item.is_active).map((item) => <option key={item.id} value={item.id}>{item.symbol ? `${item.symbol} · ` : ''}{item.name}</option>)}</select>
          {!assets.some((item) => item.is_active) && <span className="field-hint">Add your asset in <a href="#investment-setup">investment setup</a>.</span>}
        </label>}
        {txType === 'buy' || txType === 'sell' ? <>
          <label>Quantity<input type="number" min="0.00000001" step="any" value={quantity} onChange={(event) => setQuantity(event.target.value)} required /></label>
          <label>Unit price<input type="number" min="0.00000001" step="any" value={unitPrice} onChange={(event) => setUnitPrice(event.target.value)} required /></label>
          <label>Total amount<input value={computedAmount || ''} readOnly /></label>
        </> : <label>Amount<input type="number" min="0.0001" step="any" value={amount} onChange={(event) => setAmount(event.target.value)} required /></label>}
        <label>Currency<select value={currency} onChange={(event) => setCurrency(event.target.value as Currency)}>{currencies.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Transaction date<input type="date" value={txDate} onChange={(event) => setTxDate(event.target.value)} required /></label>
        <label>Fees<input type="number" min="0" step="any" value={fee} onChange={(event) => setFee(event.target.value)} /></label>
        <label>Taxes<input type="number" min="0" step="any" value={tax} onChange={(event) => setTax(event.target.value)} /></label>
        <label>Provider reference<input value={providerRef} onChange={(event) => setProviderRef(event.target.value)} /></label>
        {(txType === 'deposit' || countContribution) && <label>Verified bank/broker reference<input value={verificationRef} onChange={(event) => setVerificationRef(event.target.value)} required /></label>}
        {txType === 'deposit' && <label className="checkbox-field span-two"><input type="checkbox" checked={countContribution} onChange={(event) => setCountContribution(event.target.checked)} /> Count as a verified external personal contribution</label>}
        {countContribution && <><label>Contribution source<select value={contributionSource} onChange={(event) => setContributionSource(event.target.value as typeof contributionSource)}>{contributionSources.filter((source) => source !== 'forex_withdrawal').map((source) => <option key={source} value={source}>{source.replaceAll('_', ' ')}</option>)}</select></label>
          {['salary', 'software_income', 'freelancing', 'business'].includes(contributionSource) && <label>Received income reference<select value={incomeTransactionId} onChange={(event) => setIncomeTransactionId(event.target.value)} required><option value="">Choose received income</option>{incomeRows.map((income) => <option key={income.id} value={income.id}>{income.reference || income.id} · {income.amount} {income.currency} · {income.transaction_date}</option>)}</select></label>}</>}
        <label className="span-two">Notes<textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
        {formError && <p className="inline-error span-two" role="alert">{formError}</p>}
        <div className="form-actions span-two"><button className="primary-button" disabled={!isOnline || addTransaction.isPending || !activeAccounts.length}>{addTransaction.isPending ? 'Saving…' : 'Record transaction'}</button></div>
      </form>
    </section>

    <section className="stage3-two-column" id="investment-setup">
      <CrudSection title="Investment providers" table="investment_providers" fields={providerFields} requiredFields={['name','provider_type']} offlineSensitive />
      <CrudSection title="Investment accounts" table="investment_accounts" fields={accountFields} requiredFields={['name','provider_id','account_type','currency']} offlineSensitive />
      <CrudSection title="Investment asset catalogue" table="investment_assets" fields={assetFields} requiredFields={['name','asset_class','currency']} offlineSensitive />
      <CrudSection title="Target allocations" table="target_allocations" fields={[
        { key: 'asset_class', label: 'Asset class', type: 'select', required: true, options: assetClasses },
        { key: 'target_pct', label: 'Target percentage', type: 'number', required: true },
      ]} requiredFields={['asset_class','target_pct']} offlineSensitive />
      <CrudSection title="Contribution plans (plans only)" table="contribution_plans" fields={[
        { key: 'name', label: 'Plan name', required: true },
        { key: 'source', label: 'Source', type: 'select', required: true, options: contributionSources },
        { key: 'planned_amount', label: 'Planned amount', type: 'number', required: true },
        { key: 'currency', label: 'Currency', type: 'select', required: true, options: currencies },
        { key: 'frequency', label: 'Frequency', type: 'select', required: true, options: ['weekly','monthly','quarterly','annual','one_time'] },
        { key: 'start_date', label: 'Start date', type: 'date', required: true },
        { key: 'end_date', label: 'End date', type: 'date' },
        { key: 'is_active', label: 'Active', type: 'checkbox' },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ]} requiredFields={['name','source','planned_amount','currency','start_date']} offlineSensitive />
    </section>

    <section className="panel stage3-panel"><div className="panel-heading"><h2>Investment transaction history</h2></div>
      <p className="field-hint">To correct a posted financial transaction, reverse it with a reason and record the corrected transaction. This preserves the audit trail and contribution history.</p>
      {!transactions.length ? <EmptyState title="No investment transactions yet" action="Record a buy, deposit, dividend, or other transaction." /> :
        <div className="record-list">{transactions.map((transaction) => {
          const transactionAccount = accounts.find((item) => item.id === transaction.investment_account_id)
          const transactionAsset = assets.find((item) => item.id === transaction.investment_asset_id)
          const contribution = contributionsQuery.data?.find((item) => item.investment_tx_id === transaction.id)
          const isEligibleDeposit = transaction.transaction_type === 'deposit' && transaction.status === 'confirmed' && !contribution
          return <article className="record-card" key={transaction.id}>
            <div className="record-card-main"><strong>{transaction.transaction_type} · {transactionAsset?.symbol || transactionAsset?.name || transactionAccount?.name || 'Investment'} · {transaction.status}</strong>
              <div className="record-meta"><span>{transaction.transaction_date}</span>
                <span>{money(Number(transaction.amount), transaction.currency)} · {money(Number(transaction.base_amount), transaction.base_currency)} base</span>
                {transaction.quantity !== null && <span>Qty {Number(transaction.quantity)} @ {transaction.unit_price}</span>}
                {transaction.provider_ref && <span>Ref {transaction.provider_ref}</span>}
                {transaction.verification_reference && <span>Verified {transaction.verification_reference}</span>}
                {contribution && <span>Contribution {money(Number(contribution.amount_usd), 'USD')} USD</span>}
              </div>
              {isEligibleDeposit && <button className="secondary-button compact" onClick={() => confirmContribution.mutate(transaction.id)}>Confirm as manual contribution</button>}
              {transaction.status === 'confirmed' && <div className="transaction-reversal"><input aria-label="Reversal reason" placeholder="Reversal reason" value={reversalReason[transaction.id] ?? ''} onChange={(event) => setReversalReason((current) => ({ ...current, [transaction.id]: event.target.value }))} />
                <button className="danger-link" disabled={!isOnline || reverseTransaction.isPending} onClick={() => reverseTransaction.mutate(transaction.id)}>Reverse</button></div>}
              <AttachmentButton entityTable="investment_transactions" entityId={transaction.id} />
            </div>
          </article>
        })}</div>}
    </section>
    {searchParams.get('create') === 'transaction' && <p className="field-hint">Quick Add selected: use the transaction form above.</p>}
  </div>
}
