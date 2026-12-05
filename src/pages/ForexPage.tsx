import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import { CrudSection, type FieldConfig } from '../components/CrudSection'
import { AttachmentButton } from '../components/AttachmentPanel'
import { EmptyState } from '../components/EmptyState'
import { FileUploader } from '../components/FileUploader'
import { useAuth } from '../auth/AuthContext'
import { useApplicationSettings } from '../hooks/useApplicationSettings'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { supabase } from '../integrations/supabase/client'
import { parseCsv } from '../features/trading/csv'

type Currency = 'KES' | 'USD' | 'EUR' | 'GBP'
type Account = {
  account_id: string
  name: string
  broker: string
  masked_identifier: string
  account_type: string
  currency: Currency
  balance: number
  equity: number
  margin_used: number | null
  realised_pl?: number
  equity_reported: boolean
  is_active: boolean
}
type Instrument = {
  id: string
  symbol: string
  base_currency: Currency
  quote_currency: Currency
  contract_size: number
  pip_size: number
  is_active: boolean
}
type Strategy = { id: string; name: string; is_active: boolean }
type InvestmentAccount = { id: string; name: string; currency: Currency; is_active: boolean }
type ContributionChain = { forex_withdrawal_id: string; investment_transfer_id: string | null; investment_contribution_id: string | null }
type Trade = {
  id: string
  account_id: string
  instrument_id: string
  strategy_id: string | null
  direction: 'buy' | 'sell'
  status: 'open' | 'closed'
  opened_at: string
  closed_at: string | null
  session: string
  entry_price: number
  exit_price: number | null
  stop_loss: number | null
  take_profit: number | null
  lots: number
  commission: number
  swap: number
  net_pl: number | null
  r_multiple: number | null
  notes: string | null
}
type Drawdown = {
  trade_id: string
  closed_at: string
  net_pl: number
  cumulative_pl: number
  drawdown: number
  drawdown_pct: number | null
}
type Stats = {
  currency: Currency
  total_trades: number
  wins: number
  losses: number
  breakeven: number
  win_rate_pct: number
  average_win: number | null
  average_loss: number | null
  gross_profit: number
  gross_loss: number
  profit_factor: number | null
  net_pl: number
  expectancy: number | null
  max_drawdown: number
  average_r: number | null
  max_consecutive_wins: number
  max_consecutive_losses: number
  best_instrument: string | null
  worst_instrument: string | null
  best_session: string | null
  best_strategy: string | null
  strategy_performance: Array<{ strategy_name: string; trade_count: number; net_pl: number }>
}
type PersonalAccount = { id: string; name: string; currency: Currency }
type ImportField =
  | 'account' | 'instrument' | 'direction' | 'opened_at' | 'closed_at'
  | 'entry_price' | 'exit_price' | 'stop_loss' | 'take_profit' | 'lots'
  | 'commission' | 'swap' | 'session' | 'notes'
type MappedTrade = {
  account_id: string
  instrument_id: string
  strategy_id: null
  direction: 'buy' | 'sell'
  opened_at: string
  closed_at: string
  entry_price: number
  exit_price: number
  stop_loss: number | null
  take_profit: number | null
  lots: number
  commission: number
  swap: number
  session: string | null
  notes: string | null
}
type ImportPreview = { line: number; row: string[]; trade?: MappedTrade; error?: string }

const currencies: Currency[] = ['KES', 'USD', 'EUR', 'GBP']
const sessions = ['tokyo', 'london', 'london_new_york_overlap', 'new_york', 'sydney', 'other']
const noAccounts: Account[] = []
const noInstruments: Instrument[] = []
const noStrategies: Strategy[] = []
const noTrades: Trade[] = []
const noDrawdown: Drawdown[] = []
const importFields: Array<{ key: ImportField; label: string; aliases: string[] }> = [
  { key: 'account', label: 'Trading account', aliases: ['account', 'account_name', 'broker_account'] },
  { key: 'instrument', label: 'Instrument / pair', aliases: ['symbol', 'instrument', 'pair', 'ticker'] },
  { key: 'direction', label: 'Direction', aliases: ['direction', 'side', 'type'] },
  { key: 'opened_at', label: 'Opened at', aliases: ['opened_at', 'open_time', 'open_date', 'entry_time'] },
  { key: 'closed_at', label: 'Closed at', aliases: ['closed_at', 'close_time', 'close_date', 'exit_time'] },
  { key: 'entry_price', label: 'Entry price', aliases: ['entry_price', 'open_price', 'entry'] },
  { key: 'exit_price', label: 'Exit price', aliases: ['exit_price', 'close_price', 'exit'] },
  { key: 'stop_loss', label: 'Stop loss (optional)', aliases: ['stop_loss', 'sl'] },
  { key: 'take_profit', label: 'Take profit (optional)', aliases: ['take_profit', 'tp'] },
  { key: 'lots', label: 'Lots (optional)', aliases: ['lots', 'volume', 'quantity'] },
  { key: 'commission', label: 'Commission (optional)', aliases: ['commission', 'commissions'] },
  { key: 'swap', label: 'Swap (optional)', aliases: ['swap', 'rollover'] },
  { key: 'session', label: 'Session (optional)', aliases: ['session', 'trading_session'] },
  { key: 'notes', label: 'Notes (optional)', aliases: ['notes', 'comment', 'comments'] },
]
const accountFields: FieldConfig[] = [
  { key: 'name', label: 'Account name', required: true },
  { key: 'broker', label: 'Broker', required: true },
  { key: 'masked_identifier', label: 'Masked account reference (e.g. ****1234)', required: true },
  { key: 'account_type', label: 'Account type', type: 'select', required: true, options: ['demo', 'live', 'prop', 'other'] },
  { key: 'currency', label: 'Account currency', type: 'select', required: true, options: currencies },
  { key: 'initial_balance', label: 'Initial balance', type: 'number', required: true },
  { key: 'reported_equity', label: 'Broker-reported equity (optional)', type: 'number' },
  { key: 'margin_used', label: 'Margin used (optional)', type: 'number' },
  { key: 'is_active', label: 'Active', type: 'checkbox' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
]
const instrumentFields: FieldConfig[] = [
  { key: 'symbol', label: 'Symbol', required: true },
  { key: 'base_currency', label: 'Base currency', type: 'select', required: true, options: currencies },
  { key: 'quote_currency', label: 'Quote currency', type: 'select', required: true, options: currencies },
  { key: 'contract_size', label: 'Contract size', type: 'number', required: true },
  { key: 'pip_size', label: 'Pip size', type: 'number', required: true },
  { key: 'is_active', label: 'Active', type: 'checkbox' },
]
const strategyFields: FieldConfig[] = [
  { key: 'name', label: 'Strategy name', required: true },
  { key: 'description', label: 'Description', type: 'textarea' },
  { key: 'entry_rules', label: 'Entry rules', type: 'textarea' },
  { key: 'exit_rules', label: 'Exit rules', type: 'textarea' },
  { key: 'risk_rules', label: 'Risk rules', type: 'textarea' },
  { key: 'instruments', label: 'Instruments (comma-separated)', type: 'array' },
  { key: 'timeframes', label: 'Timeframes (comma-separated)', type: 'array' },
  { key: 'is_active', label: 'Active', type: 'checkbox' },
]

function todayNairobi() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(new Date())
}

function formatMoney(value: number | null | undefined, currency: string) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—'
  return new Intl.NumberFormat('en-KE', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(value))
}

function normalizeHeader(value: string) {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_')
}

function csvNumber(value: string | undefined, field: string, optional = false): number | null {
  if (value === undefined || value.trim() === '') {
    if (optional) return null
    throw new Error(`${field} is required.`)
  }
  const parsed = Number(value.replaceAll(',', '').trim())
  if (!Number.isFinite(parsed)) throw new Error(`${field} must be a number.`)
  return parsed
}

function csvDate(value: string | undefined, field: string) {
  if (!value?.trim()) throw new Error(`${field} is required.`)
  const parsed = new Date(value)
  if (!Number.isFinite(parsed.getTime())) throw new Error(`${field} is not a valid date/time.`)
  return parsed.toISOString()
}

function periodLabel(value: string) {
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(value))
}

function periodRows(trades: Drawdown[], period: 'day' | 'week' | 'month') {
  const totals = new Map<string, number>()
  for (const trade of trades) {
    const date = new Date(trade.closed_at)
    let key = trade.closed_at.slice(0, 10)
    if (period === 'month') key = key.slice(0, 7)
    if (period === 'week') {
      const weekday = (date.getUTCDay() + 6) % 7
      date.setUTCDate(date.getUTCDate() - weekday)
      key = date.toISOString().slice(0, 10)
    }
    totals.set(key, (totals.get(key) ?? 0) + Number(trade.net_pl))
  }
  return [...totals].sort(([left], [right]) => left.localeCompare(right)).map(([date, net_pl]) => ({ date, net_pl }))
}

function validateImportRow(
  line: number,
  row: string[],
  headers: string[],
  mapping: Record<ImportField, string>,
  accounts: Account[],
  instruments: Instrument[],
): ImportPreview {
  try {
    const value = (key: ImportField) => {
      const column = mapping[key]
      return column ? row[headers.indexOf(column)] ?? '' : ''
    }
    const account = accounts.find((item) => item.name.toLowerCase() === value('account').trim().toLowerCase())
    if (!account) throw new Error('Account name does not match an account in LIFEOS.')
    const instrument = instruments.find((item) => item.symbol.toLowerCase() === value('instrument').trim().toLowerCase())
    if (!instrument) throw new Error('Instrument symbol does not match an instrument in LIFEOS.')
    const direction = value('direction').trim().toLowerCase()
    if (direction !== 'buy' && direction !== 'sell') throw new Error('Direction must be buy or sell.')
    const openedAt = csvDate(value('opened_at'), 'Opened at')
    const closedAt = csvDate(value('closed_at'), 'Closed at')
    if (new Date(closedAt) < new Date(openedAt)) throw new Error('Close time cannot be before open time.')
    const entryPrice = csvNumber(value('entry_price'), 'Entry price')
    const exitPrice = csvNumber(value('exit_price'), 'Exit price')
    const stopLoss = csvNumber(value('stop_loss'), 'Stop loss', true)
    const takeProfit = csvNumber(value('take_profit'), 'Take profit', true)
    const lots = csvNumber(value('lots') || '1', 'Lots')
    const commission = csvNumber(value('commission') || '0', 'Commission')
    const swap = csvNumber(value('swap') || '0', 'Swap')
    if (entryPrice === null || exitPrice === null || lots === null || commission === null || swap === null) {
      throw new Error('Entry, exit, lots, commission, or swap is missing.')
    }
    if (entryPrice <= 0 || exitPrice <= 0 || lots <= 0 || commission < 0 || swap < 0) {
      throw new Error('Prices and lots must be positive; costs cannot be negative.')
    }
    return {
      line,
      row,
      trade: {
        account_id: account.account_id,
        instrument_id: instrument.id,
        strategy_id: null,
        direction,
        opened_at: openedAt,
        closed_at: closedAt,
        entry_price: entryPrice,
        exit_price: exitPrice,
        stop_loss: stopLoss,
        take_profit: takeProfit,
        lots,
        commission,
        swap,
        session: value('session').trim() || null,
        notes: value('notes').trim() || null,
      },
    }
  } catch (error) {
    return { line, row, error: error instanceof Error ? error.message : 'Row is invalid.' }
  }
}

export function ForexPage() {
  const { session } = useAuth()
  const settings = useApplicationSettings()
  const baseCurrency = settings.data?.base_currency ?? 'KES'
  const isOnline = useOnlineStatus()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [creating, setCreating] = useState(searchParams.get('create') === 'trade')
  const [tradeAccountId, setTradeAccountId] = useState('')
  const [tradeInstrumentId, setTradeInstrumentId] = useState('')
  const [tradeStrategyId, setTradeStrategyId] = useState('')
  const [direction, setDirection] = useState<'buy' | 'sell'>('buy')
  const [openedAt, setOpenedAt] = useState(() => new Date().toISOString().slice(0, 16))
  const [entryPrice, setEntryPrice] = useState('')
  const [stopLoss, setStopLoss] = useState('')
  const [takeProfit, setTakeProfit] = useState('')
  const [lots, setLots] = useState('0.01')
  const [tradeSession, setTradeSession] = useState('auto')
  const [tradeNotes, setTradeNotes] = useState('')
  const [formError, setFormError] = useState('')
  const [closeTradeId, setCloseTradeId] = useState('')
  const [exitPrice, setExitPrice] = useState('')
  const [commission, setCommission] = useState('0')
  const [swap, setSwap] = useState('0')
  const [closeError, setCloseError] = useState('')
  const [depositAccountId, setDepositAccountId] = useState('')
  const [depositAmount, setDepositAmount] = useState('')
  const [depositReference, setDepositReference] = useState('')
  const [depositError, setDepositError] = useState('')
  const [withdrawAccountId, setWithdrawAccountId] = useState('')
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [withdrawType, setWithdrawType] = useState<'profit' | 'capital_return'>('profit')
  const [withdrawReference, setWithdrawReference] = useState('')
  const [withdrawError, setWithdrawError] = useState('')
  const [confirmWithdrawalId, setConfirmWithdrawalId] = useState('')
  const [transferAccountIds, setTransferAccountIds] = useState<Record<string, string>>({})
  const [receiptAccountId, setReceiptAccountId] = useState('')
  const [receiptAmount, setReceiptAmount] = useState('')
  const [receiptFee, setReceiptFee] = useState('0')
  const [receiptRate, setReceiptRate] = useState('1')
  const [receiptError, setReceiptError] = useState('')
  const [mediaTradeId, setMediaTradeId] = useState('')
  const [mediaStage, setMediaStage] = useState<'before' | 'after'>('before')
  const [mediaError, setMediaError] = useState('')
  const [mediaPreview, setMediaPreview] = useState<{ name: string; url: string } | null>(null)
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('month')
  const [equityAccountId, setEquityAccountId] = useState('')
  const [csvFileName, setCsvFileName] = useState('')
  const [csvHeaders, setCsvHeaders] = useState<string[]>([])
  const [csvRows, setCsvRows] = useState<string[][]>([])
  const [csvMapping, setCsvMapping] = useState<Record<ImportField, string>>({} as Record<ImportField, string>)
  const [csvError, setCsvError] = useState('')
  const [csvMessage, setCsvMessage] = useState('')

  const accountsQuery = useQuery({
    queryKey: ['trading-account-balances', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_trading_account_balances').select('*').order('name')
      if (error) throw error
      return (data ?? []) as Account[]
    },
  })
  const ambitionRateQuery = useQuery({
    queryKey: ['forex-ambition-rate', session?.user.id, baseCurrency, todayNairobi()],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.rpc('fn_rate', {
        p_base: baseCurrency, p_quote: 'USD', p_date: todayNairobi(),
      })
      if (error) throw error
      return Number(data)
    },
  })
  const instrumentsQuery = useQuery({
    queryKey: ['trading-instruments', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('trading_instruments')
        .select('id,symbol,base_currency,quote_currency,contract_size,pip_size,is_active').order('symbol')
      if (error) throw error
      return (data ?? []) as Instrument[]
    },
  })
  const strategiesQuery = useQuery({
    queryKey: ['trading-strategies', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('trading_strategies').select('id,name,is_active').order('name')
      if (error) throw error
      return (data ?? []) as Strategy[]
    },
  })
  const tradesQuery = useQuery({
    queryKey: ['forex-trades', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('forex_trades').select('*').order('opened_at', { ascending: false }).limit(2000)
      if (error) throw error
      return (data ?? []) as Trade[]
    },
  })
  const statsQuery = useQuery({
    queryKey: ['forex-trade-stats', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_forex_trade_stats').select('*').maybeSingle()
      if (error) throw error
      return data as Stats | null
    },
  })
  const drawdownQuery = useQuery({
    queryKey: ['forex-drawdown', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_forex_drawdown').select('*').order('closed_at')
      if (error) throw error
      return (data ?? []) as Drawdown[]
    },
  })
  const equityQuery = useQuery({
    queryKey: ['forex-equity-curve', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_forex_equity_curve').select('*').order('event_date')
      if (error) throw error
      return (data ?? []) as Array<{ account_id: string; event_date: string; balance: number; currency: Currency }>
    },
  })
  const cashMovementsQuery = useQuery({
    queryKey: ['forex-account-cash-movements', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('account_cash_movements')
        .select('id,account_id,movement_type,status,amount,currency,movement_date,reference')
        .order('movement_date', { ascending: false }).limit(100)
      if (error) throw error
      return data ?? []
    },
  })
  const monthlyQuery = useQuery({
    queryKey: ['forex-monthly-realised', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_forex_monthly_realised').select('*').order('month')
      if (error) throw error
      return (data ?? []) as Array<{ month: string; net_pl: number; currency: Currency; trade_count: number }>
    },
  })
  const withdrawableQuery = useQuery({
    queryKey: ['forex-withdrawable', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('v_forex_withdrawable_profit').select('*').order('account_name')
      if (error) throw error
      return (data ?? []) as Array<{
        account_id: string; account_name: string; currency: Currency; realised_gross_pl: number
        trading_costs: number; realised_net_pl: number; reserved_profit: number; withdrawable_profit: number
      }>
    },
  })
  const withdrawalsQuery = useQuery({
    queryKey: ['forex-withdrawals', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('forex_withdrawals').select('*').order('created_at', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
  const personalAccountsQuery = useQuery({
    queryKey: ['personal-accounts', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('personal_accounts').select('id,name,currency').order('name')
      if (error) throw error
      return (data ?? []) as PersonalAccount[]
    },
  })
  const investmentAccountsQuery = useQuery({
    queryKey: ['forex-investment-accounts', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('investment_accounts').select('id,name,currency,is_active').eq('is_active', true).order('name')
      if (error) throw error
      return (data ?? []) as InvestmentAccount[]
    },
  })
  const contributionChainsQuery = useQuery({
    queryKey: ['forex-contribution-chains', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('contribution_chain_links')
        .select('forex_withdrawal_id,investment_transfer_id,investment_contribution_id')
      if (error) throw error
      return (data ?? []) as ContributionChain[]
    },
  })
  const mediaQuery = useQuery({
    queryKey: ['trade-media', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('trade_media').select('*').order('created_at', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
  const batchesQuery = useQuery({
    queryKey: ['trade-import-batches', session?.user.id],
    enabled: Boolean(supabase && session),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('import_batches').select('*').order('created_at', { ascending: false }).limit(20)
      if (error) throw error
      return data ?? []
    },
  })

  const accounts = accountsQuery.data ?? noAccounts
  const instruments = instrumentsQuery.data ?? noInstruments
  const strategies = strategiesQuery.data ?? noStrategies
  const trades = tradesQuery.data ?? noTrades
  const drawdown = drawdownQuery.data ?? noDrawdown
  const activeAccounts = accounts.filter((account) => account.is_active)
  const activeInstruments = instruments.filter((instrument) => instrument.is_active)
  const selectedTradeAccount = activeAccounts.find((account) => account.account_id === tradeAccountId) ?? activeAccounts[0]
  const personalAccounts = personalAccountsQuery.data ?? []
  const investmentAccounts = investmentAccountsQuery.data ?? []
  const csvPreview = useMemo(() => csvRows.map((row, index) => validateImportRow(
    index + 2, row, csvHeaders, csvMapping, accounts, instruments,
  )), [csvRows, csvHeaders, csvMapping, accounts, instruments])
  const periodData = useMemo(() => periodRows(drawdown, period), [drawdown, period])
  const pairData = useMemo(() => {
    const pairs = new Map<string, { wins: number; total: number }>()
    for (const trade of trades.filter((item) => item.status === 'closed')) {
      const symbol = instruments.find((item) => item.id === trade.instrument_id)?.symbol ?? 'Unknown'
      const current = pairs.get(symbol) ?? { wins: 0, total: 0 }
      current.total += 1
      if (Number(trade.net_pl) > 0) current.wins += 1
      pairs.set(symbol, current)
    }
    return [...pairs].map(([symbol, values]) => ({
      symbol, win_rate: values.total ? values.wins / values.total * 100 : 0,
    })).sort((left, right) => left.symbol.localeCompare(right.symbol))
  }, [trades, instruments])
  const rDistribution = useMemo(() => {
    const buckets = new Map<string, number>([['≤ -2R', 0], ['-2 to -1R', 0], ['-1 to 0R', 0], ['0 to 1R', 0], ['1 to 2R', 0], ['> 2R', 0]])
    for (const trade of trades.filter((item) => item.status === 'closed' && item.r_multiple !== null)) {
      const value = Number(trade.r_multiple)
      const key = value <= -2 ? '≤ -2R' : value <= -1 ? '-2 to -1R' : value <= 0 ? '-1 to 0R'
        : value <= 1 ? '0 to 1R' : value <= 2 ? '1 to 2R' : '> 2R'
      buckets.set(key, (buckets.get(key) ?? 0) + 1)
    }
    return [...buckets].map(([bucket, count]) => ({ bucket, count }))
  }, [trades])
  const strategyStats = (statsQuery.data?.strategy_performance ?? []) as Stats['strategy_performance']
  const currentMonth = todayNairobi().slice(0, 7)
  const currentMonthPl = Number(monthlyQuery.data?.find((row) => row.month.slice(0, 7) === currentMonth)?.net_pl ?? 0)
  const currentMonthUsd = ambitionRateQuery.isError || ambitionRateQuery.data === undefined
    ? null
    : currentMonthPl * ambitionRateQuery.data
  const ambitionProgressPct = currentMonthUsd === null ? null : Math.max(0, Math.min(100, currentMonthUsd / 500 * 100))

  async function refreshTrading() {
    if (!session) return
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['trading-account-balances', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['trading-instruments', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['trading-strategies', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['forex-trades', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['forex-trade-stats', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['forex-drawdown', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['forex-equity-curve', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['forex-account-cash-movements', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['forex-monthly-realised', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['forex-ambition-rate', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['forex-withdrawable', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['forex-withdrawals', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['forex-investment-accounts', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['forex-contribution-chains', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['investment-accounts', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['investment-transactions', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['investment-contributions', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['portfolio-summary', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-contribution', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-portfolio', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-net-worth', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['trade-media', session.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['trade-import-batches', session.user.id] }),
    ])
  }

  const createTrade = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (!isOnline) throw new Error('Connect to the internet before changing trading records.')
      if (!selectedTradeAccount) throw new Error('Create a trading account before adding a trade.')
      const instrument = activeInstruments.find((item) => item.id === tradeInstrumentId) ?? activeInstruments[0]
      if (!instrument) throw new Error('Create or activate an instrument before adding a trade.')
      const entry = Number(entryPrice)
      const quantity = Number(lots)
      const stop = stopLoss.trim() ? Number(stopLoss) : null
      const target = takeProfit.trim() ? Number(takeProfit) : null
      if (!Number.isFinite(entry) || entry <= 0 || !Number.isFinite(quantity) || quantity <= 0) {
        throw new Error('Entry price and lots must be positive numbers.')
      }
      const start = new Date(openedAt)
      if (!Number.isFinite(start.getTime())) throw new Error('Enter a valid opening date and time.')
      const { error } = await supabase.from('forex_trades').insert({
        user_id: session.user.id,
        account_id: selectedTradeAccount.account_id,
        instrument_id: instrument.id,
        strategy_id: tradeStrategyId || null,
        direction,
        opened_at: start.toISOString(),
        session: tradeSession,
        entry_price: entry,
        stop_loss: stop,
        take_profit: target,
        lots: quantity,
        notes: tradeNotes.trim() || null,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setCreating(false)
      setSearchParams({})
      setEntryPrice('')
      setStopLoss('')
      setTakeProfit('')
      setTradeNotes('')
      setFormError('')
      await refreshTrading()
    },
    onError: (error) => setFormError(error instanceof Error ? error.message : 'Trade could not be opened.'),
  })
  const closeTrade = useMutation({
    mutationFn: async (id: string) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!isOnline) throw new Error('Connect to the internet before closing a trade.')
      const exit = Number(exitPrice)
      const costs = Number(commission)
      const financing = Number(swap)
      if (!Number.isFinite(exit) || exit <= 0 || !Number.isFinite(costs) || costs < 0 || !Number.isFinite(financing) || financing < 0) {
        throw new Error('Exit price must be positive and costs cannot be negative.')
      }
      const { error } = await supabase.rpc('rpc_close_trade', {
        p_trade_id: id,
        p_exit_price: exit,
        p_closed_at: new Date().toISOString(),
        p_commission: costs,
        p_swap: financing,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setCloseTradeId('')
      setExitPrice('')
      setCloseError('')
      await refreshTrading()
    },
    onError: (error) => setCloseError(error instanceof Error ? error.message : 'Trade could not be closed.'),
  })
  const deposit = useMutation({
    mutationFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!isOnline) throw new Error('Connect to the internet before recording a deposit.')
      const amount = Number(depositAmount)
      if (!depositAccountId || !Number.isFinite(amount) || amount <= 0) throw new Error('Choose an account and enter a positive deposit.')
      const { error } = await supabase.rpc('rpc_record_account_deposit', {
        p_account_id: depositAccountId,
        p_amount: amount,
        p_movement_date: todayNairobi(),
        p_reference: depositReference.trim() || null,
        p_notes: null,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setDepositAmount('')
      setDepositReference('')
      setDepositError('')
      await refreshTrading()
    },
    onError: (error) => setDepositError(error instanceof Error ? error.message : 'Deposit could not be recorded.'),
  })
  const requestWithdrawal = useMutation({
    mutationFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!isOnline) throw new Error('Connect to the internet before requesting a withdrawal.')
      const amount = Number(withdrawAmount)
      if (!withdrawAccountId || !Number.isFinite(amount) || amount <= 0) throw new Error('Choose an account and enter a positive withdrawal.')
      const { error } = await supabase.rpc('rpc_request_forex_withdrawal', {
        p_account_id: withdrawAccountId,
        p_amount: amount,
        p_withdrawal_type: withdrawType,
        p_request_date: todayNairobi(),
        p_reference: withdrawReference.trim() || null,
        p_notes: null,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setWithdrawAmount('')
      setWithdrawReference('')
      setWithdrawError('')
      await refreshTrading()
    },
    onError: (error) => setWithdrawError(error instanceof Error ? error.message : 'Withdrawal could not be requested.'),
  })
  const confirmReceipt = useMutation({
    mutationFn: async (withdrawalId: string) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!isOnline) throw new Error('Connect to the internet before confirming a receipt.')
      const amount = Number(receiptAmount)
      const fee = Number(receiptFee)
      const rate = Number(receiptRate)
      const personalAccount = personalAccounts.find((account) => account.id === receiptAccountId)
      if (!personalAccount || !Number.isFinite(amount) || amount <= 0
        || !Number.isFinite(fee) || fee < 0 || !Number.isFinite(rate) || rate <= 0) {
        throw new Error('Choose a personal account and enter valid receipt, fee, and FX details.')
      }
      const { error } = await supabase.rpc('rpc_confirm_withdrawal_receipt', {
        p_withdrawal_id: withdrawalId,
        p_personal_account_id: personalAccount.id,
        p_received_amount: amount,
        p_receipt_currency: personalAccount.currency,
        p_fee_amount: fee,
        p_exchange_rate: rate,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setConfirmWithdrawalId('')
      setReceiptError('')
      setReceiptAmount('')
      setReceiptFee('0')
      await refreshTrading()
    },
    onError: (error) => setReceiptError(error instanceof Error ? error.message : 'Receipt could not be confirmed.'),
  })
  const transferToInvestment = useMutation({
    mutationFn: async ({ withdrawalId, accountId }: { withdrawalId: string; accountId: string }) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!isOnline) throw new Error('Connect to the internet before transferring an investment contribution.')
      if (!accountId) throw new Error('Choose an active investment account.')
      const { error } = await supabase.rpc('rpc_transfer_to_investment', {
        p_forex_withdrawal_id: withdrawalId,
        p_investment_account_id: accountId,
      })
      if (error) throw error
    },
    onSuccess: async () => await refreshTrading(),
    onError: (error) => setWithdrawError(error instanceof Error ? error.message : 'Forex receipt could not be transferred.'),
  })
  const uploadMedia = useMutation({
    mutationFn: async (file: File) => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (!isOnline) throw new Error('Connect to the internet before uploading trade media.')
      if (!mediaTradeId) throw new Error('Choose a trade before attaching a screenshot.')
      const trade = trades.find((item) => item.id === mediaTradeId)
      if (!trade) throw new Error('The selected trade was not found.')
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Use a JPG, PNG, or WebP screenshot.')
      if (file.size > 20 * 1024 * 1024) throw new Error('Screenshots must be 20 MB or smaller.')
      const objectPath = `${session.user.id}/${trade.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, '_')}`
      const storage = supabase.storage.from('trade-media')
      const uploaded = await storage.upload(objectPath, file, { contentType: file.type, upsert: false })
      if (uploaded.error) throw uploaded.error
      const { error } = await supabase.from('trade_media').insert({
        user_id: session.user.id,
        trade_id: trade.id,
        media_stage: mediaStage,
        object_path: objectPath,
        file_name: file.name,
        content_type: file.type,
        file_size: file.size,
      })
      if (error) {
        const cleanup = await storage.remove([objectPath])
        if (cleanup.error) throw new Error(`${error.message}; uploaded file cleanup failed: ${cleanup.error.message}`)
        throw error
      }
    },
    onSuccess: async () => {
      setMediaError('')
      await queryClient.invalidateQueries({ queryKey: ['trade-media', session?.user.id] })
    },
    onError: (error) => setMediaError(error instanceof Error ? error.message : 'Screenshot could not be uploaded.'),
  })
  const importCsv = useMutation({
    mutationFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!isOnline) throw new Error('Connect to the internet before importing trades.')
      const validRows = csvPreview.filter((item): item is ImportPreview & { trade: MappedTrade } => Boolean(item.trade))
      if (!validRows.length) throw new Error('There are no valid rows to import.')
      if (validRows.length > 5000) throw new Error('Import batches are limited to 5,000 rows.')
      const { data, error } = await supabase.rpc('rpc_import_trades', {
        p_source_name: csvFileName || 'trade-history.csv',
        p_rows: validRows.map((item) => item.trade),
      })
      if (error) throw error
      return {
        ...(data as { imported: number; duplicates: number; rejected: number }),
        previewRejected: csvPreview.length - validRows.length,
      }
    },
    onSuccess: async (result) => {
      setCsvMessage(`Imported ${result.imported}; duplicates ${result.duplicates}; rejected ${result.rejected + result.previewRejected} (${result.rejected} server, ${result.previewRejected} preview).`)
      setCsvError('')
      await refreshTrading()
    },
    onError: (error) => setCsvError(error instanceof Error ? error.message : 'CSV import failed.'),
  })

  async function selectCsv(file: File) {
    try {
      const parsed = parseCsv(await file.text())
      if (parsed.length < 2) throw new Error('CSV needs a header row and at least one data row.')
      if (parsed.length > 5001) throw new Error('CSV files are limited to 5,000 data rows.')
      const headers = parsed[0].map((header) => header.trim())
      if (headers.some((header) => !header)) throw new Error('Each CSV column must have a header.')
      const mapping = Object.fromEntries(importFields.map(({ key, aliases }) => {
        const found = headers.find((header) => aliases.includes(normalizeHeader(header)))
        return [key, found ?? '']
      })) as Record<ImportField, string>
      setCsvFileName(file.name)
      setCsvHeaders(headers)
      setCsvRows(parsed.slice(1).filter((row) => row.some((value) => value.trim() !== '')))
      setCsvMapping(mapping)
      setCsvMessage('')
      setCsvError('')
    } catch (error) {
      setCsvFileName('')
      setCsvHeaders([])
      setCsvRows([])
      setCsvError(error instanceof Error ? error.message : 'CSV could not be read.')
    }
  }

  async function openPrivateMedia(path: string, name: string) {
    if (!supabase) return
    const { data, error } = await supabase.storage.from('trade-media').createSignedUrl(path, 60)
    if (error) {
      setMediaError(error.message)
      return
    }
    setMediaPreview({ name, url: data.signedUrl })
  }

  function submitTrade(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    createTrade.mutate()
  }

  const allErrors = [
    accountsQuery, instrumentsQuery, strategiesQuery, tradesQuery, statsQuery, drawdownQuery,
    equityQuery, cashMovementsQuery, monthlyQuery, withdrawableQuery, withdrawalsQuery, personalAccountsQuery,
    investmentAccountsQuery, contributionChainsQuery, mediaQuery, batchesQuery,
  ].find((query) => query.isError)
  const selectedEquityAccount = equityAccountId || accounts[0]?.account_id || ''
  const selectedAccountEquity = equityQuery.data?.filter((item) => item.account_id === selectedEquityAccount) ?? []

  return <div className="forex-page">
    <div className="page-heading">
      <div><p className="eyebrow">Trading</p><h1>Forex Trading</h1><p className="page-subtitle">Trade records and analytics use closed positions only. No broker credentials or live prices are stored.</p></div>
      <button className="primary-button" disabled={!isOnline} onClick={() => { setCreating((value) => !value); setFormError('') }}>
        {creating ? 'Close form' : 'Add trade'}
      </button>
    </div>
    {!isOnline && <p className="inline-error" role="status">You're offline – changes to trading records need a connection.</p>}
    {allErrors && <p className="inline-error" role="alert">{allErrors.error instanceof Error ? allErrors.error.message : 'Forex data could not be loaded.'}</p>}
    <div className="integration-note"><strong>Broker API:</strong> Not configured / optional. Trades are entered manually or imported from CSV.</div>

    {creating && <section className="panel form-panel mobile-sheet-open">
      <div className="panel-heading"><h2>Open trade</h2><button className="icon-button" aria-label="Close trade form" onClick={() => setCreating(false)}>×</button></div>
      <form className="form-grid" onSubmit={submitTrade}>
        <label>Trading account<select value={tradeAccountId || selectedTradeAccount?.account_id || ''} onChange={(event) => setTradeAccountId(event.target.value)} required>
          <option value="">Choose account</option>{activeAccounts.map((account) => <option key={account.account_id} value={account.account_id}>{account.name} · {account.currency}</option>)}
        </select></label>
        {!activeAccounts.length && <p className="field-hint span-two">Create your trading account first in <a href="#trading-account-management">Trading accounts</a>. Use a masked account reference only.</p>}
        <label>Instrument<select value={tradeInstrumentId || activeInstruments[0]?.id || ''} onChange={(event) => setTradeInstrumentId(event.target.value)} required>
          <option value="">Choose instrument</option>{activeInstruments.map((instrument) => <option key={instrument.id} value={instrument.id}>{instrument.symbol}</option>)}
        </select></label>
        <label>Strategy<select value={tradeStrategyId} onChange={(event) => setTradeStrategyId(event.target.value)}>
          <option value="">Unassigned</option>{strategies.filter((strategy) => strategy.is_active).map((strategy) => <option key={strategy.id} value={strategy.id}>{strategy.name}</option>)}
        </select></label>
        <label>Direction<select value={direction} onChange={(event) => setDirection(event.target.value as 'buy' | 'sell')}><option value="buy">Buy</option><option value="sell">Sell</option></select></label>
        <label>Opened at<input type="datetime-local" value={openedAt} onChange={(event) => setOpenedAt(event.target.value)} required /></label>
        <label>Session<select value={tradeSession} onChange={(event) => setTradeSession(event.target.value)}><option value="auto">Auto from open time</option>{sessions.map((value) => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></label>
        <label>Entry price<input type="number" min="0.00000001" step="any" value={entryPrice} onChange={(event) => setEntryPrice(event.target.value)} required /></label>
        <label>Lots<input type="number" min="0.000001" step="any" value={lots} onChange={(event) => setLots(event.target.value)} required /></label>
        <label>Stop loss (optional)<input type="number" min="0.00000001" step="any" value={stopLoss} onChange={(event) => setStopLoss(event.target.value)} /></label>
        <label>Take profit (optional)<input type="number" min="0.00000001" step="any" value={takeProfit} onChange={(event) => setTakeProfit(event.target.value)} /></label>
        <label className="span-two">Notes<textarea value={tradeNotes} onChange={(event) => setTradeNotes(event.target.value)} /></label>
        {formError && <p className="inline-error span-two" role="alert">{formError}</p>}
        <div className="form-actions span-two"><button type="button" className="secondary-button" onClick={() => setCreating(false)}>Cancel</button>
          <button className="primary-button" disabled={!isOnline || createTrade.isPending || !activeAccounts.length || !activeInstruments.length}>{createTrade.isPending ? 'Saving…' : 'Open trade'}</button>
        </div>
      </form>
    </section>}

    <section className="stage3-stat-grid">
      {statsQuery.data?.total_trades ? <>
        <article className="panel stage3-stat"><span>Closed trades</span><strong>{statsQuery.data.total_trades}</strong></article>
        <article className="panel stage3-stat"><span>Win rate</span><strong>{Number(statsQuery.data.win_rate_pct).toFixed(1)}%</strong></article>
        <article className="panel stage3-stat"><span>Net realised P/L</span><strong>{formatMoney(Number(statsQuery.data.net_pl), statsQuery.data.currency)}</strong></article>
        <article className="panel stage3-stat"><span>Profit factor</span><strong>{statsQuery.data.profit_factor === null ? '—' : Number(statsQuery.data.profit_factor).toFixed(2)}</strong></article>
        <article className="panel stage3-stat"><span>Average win / loss</span><strong>{formatMoney(statsQuery.data.average_win, statsQuery.data.currency)} / {formatMoney(statsQuery.data.average_loss, statsQuery.data.currency)}</strong></article>
        <article className="panel stage3-stat"><span>Gross profit / loss</span><strong>{formatMoney(Number(statsQuery.data.gross_profit), statsQuery.data.currency)} / {formatMoney(Number(statsQuery.data.gross_loss), statsQuery.data.currency)}</strong></article>
        <article className="panel stage3-stat"><span>Expectancy / trade</span><strong>{formatMoney(statsQuery.data.expectancy, statsQuery.data.currency)}</strong></article>
        <article className="panel stage3-stat"><span>Max drawdown</span><strong>{formatMoney(Number(statsQuery.data.max_drawdown), statsQuery.data.currency)}</strong></article>
        <article className="panel stage3-stat"><span>Average R</span><strong>{statsQuery.data.average_r === null ? '—' : `${Number(statsQuery.data.average_r).toFixed(2)}R`}</strong></article>
        <article className="panel stage3-stat"><span>Longest W / L streak</span><strong>{statsQuery.data.max_consecutive_wins} / {statsQuery.data.max_consecutive_losses}</strong></article>
        <article className="panel stage3-stat"><span>Wins / losses / BE</span><strong>{statsQuery.data.wins} / {statsQuery.data.losses} / {statsQuery.data.breakeven}</strong></article>
        <article className="panel stage3-stat"><span>Best instrument / session</span><strong>{statsQuery.data.best_instrument ?? '—'} / {(statsQuery.data.best_session ?? '—').replaceAll('_', ' ')}</strong></article>
      </> : <article className="panel stage3-stat"><span>Trade analytics</span><strong>No closed trades yet</strong></article>}
    </section>
    {statsQuery.data?.total_trades ? <p className="field-hint">Best instrument: {statsQuery.data.best_instrument ?? '—'} · Worst instrument: {statsQuery.data.worst_instrument ?? '—'} · Best strategy: {statsQuery.data.best_strategy ?? 'Unassigned'}</p> : null}

    <section className="stage3-two-column">
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Equity curve</h2>
          <label className="equity-account-select">Account<select value={selectedEquityAccount} onChange={(event) => setEquityAccountId(event.target.value)}>
            {accounts.map((account) => <option key={account.account_id} value={account.account_id}>{account.name}</option>)}
          </select></label>
        </div>
        <p className="field-hint">Trading account currency · closed P/L and confirmed cash movements</p>
        {!selectedAccountEquity.length ? <EmptyState title="No account balance history" action="Create a trading account to begin." /> :
          <div className="stage3-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={selectedAccountEquity}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="event_date" stroke="var(--muted)" /><YAxis stroke="var(--muted)" />
            <Tooltip formatter={(value) => formatMoney(Number(value), selectedAccountEquity[0]?.currency ?? 'USD')} />
            <Line type="monotone" dataKey="balance" name="Balance" stroke="var(--gold)" strokeWidth={2} dot={false} />
          </LineChart></ResponsiveContainer></div>}
      </section>
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Realised P/L by period</h2><div className="segmented-control">
          {(['day', 'week', 'month'] as const).map((value) => <button key={value} className={period === value ? 'active' : ''} onClick={() => setPeriod(value)}>{value}</button>)}
        </div></div>
        {!periodData.length ? <EmptyState title="No realised results yet" /> :
          <div className="stage3-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={periodData}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="date" tickFormatter={periodLabel} stroke="var(--muted)" /><YAxis stroke="var(--muted)" />
            <Tooltip formatter={(value) => formatMoney(Number(value), statsQuery.data?.currency ?? baseCurrency)} labelFormatter={(value) => String(value)} />
            <Bar dataKey="net_pl" name="Net P/L" fill="var(--gold)" />
          </BarChart></ResponsiveContainer></div>}
      </section>
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Win rate by pair</h2></div>
        {!pairData.length ? <EmptyState title="No closed trades to compare" /> :
          <div className="stage3-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={pairData}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="symbol" stroke="var(--muted)" /><YAxis domain={[0, 100]} stroke="var(--muted)" />
            <Tooltip formatter={(value) => `${Number(value).toFixed(1)}%`} /><Bar dataKey="win_rate" name="Win rate" fill="var(--gold)" />
          </BarChart></ResponsiveContainer></div>}
      </section>
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Drawdown</h2></div>
        {!drawdown.length ? <EmptyState title="No drawdown history yet" /> :
          <div className="stage3-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={drawdown}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="closed_at" tickFormatter={(value) => periodLabel(String(value))} stroke="var(--muted)" /><YAxis stroke="var(--muted)" />
            <Tooltip formatter={(value) => formatMoney(Number(value), statsQuery.data?.currency ?? baseCurrency)} />
            <Line type="monotone" dataKey="drawdown" name="Drawdown" stroke="var(--chart-red)" strokeWidth={2} dot={false} />
          </LineChart></ResponsiveContainer></div>}
      </section>
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>R-multiple distribution</h2></div>
        {trades.every((trade) => trade.status !== 'closed' || trade.r_multiple === null) ? <EmptyState title="No risk-based R results" action="Add a stop loss to trades to calculate R." /> :
          <div className="stage3-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={rDistribution}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="bucket" stroke="var(--muted)" /><YAxis allowDecimals={false} stroke="var(--muted)" />
            <Tooltip /><Bar dataKey="count" name="Trades" fill="var(--gold)" />
          </BarChart></ResponsiveContainer></div>}
      </section>
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Strategy comparison</h2></div>
        {!strategyStats.length ? <EmptyState title="No strategy results" /> :
          <div className="stage3-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={strategyStats}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="strategy_name" stroke="var(--muted)" /><YAxis stroke="var(--muted)" />
            <Tooltip formatter={(value) => formatMoney(Number(value), statsQuery.data?.currency ?? baseCurrency)} />
            <Bar dataKey="net_pl" name="Net P/L" fill="var(--gold)" />
          </BarChart></ResponsiveContainer></div>}
      </section>
    </section>

    <section className="panel stage3-panel" id="trading-account-management">
      <div className="panel-heading"><h2>Trading accounts</h2><span className="field-hint">Broker-reported equity is used when entered; otherwise equity equals realised balance (no live prices).</span></div>
      {!accounts.length ? <EmptyState title="No trading accounts yet" action="Add your broker account details below. Store only a masked reference." /> :
        <div className="record-list">{accounts.map((account) => <article className="record-card" key={account.account_id}>
          <div className="record-card-main"><strong>{account.name} · {account.broker}</strong><div className="record-meta">
            <span>{account.account_type} · {account.currency}</span><span>{account.masked_identifier}</span>
            <span>Balance {formatMoney(Number(account.balance), account.currency)}</span><span>Equity {formatMoney(Number(account.equity), account.currency)}</span>
            <span>Realised P/L {formatMoney(Number(account.realised_pl ?? 0), account.currency)}</span>
            {account.margin_used !== null && <span>Margin {formatMoney(Number(account.margin_used), account.currency)}</span>}
          </div></div>
        </article>)}</div>}
      <CrudSection title="Accounts" table="trading_accounts" fields={accountFields} requiredFields={['name','broker','masked_identifier','account_type','currency']} offlineSensitive />
    </section>

    <section className="stage3-two-column">
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Record account deposit</h2><span className="field-hint">Deposits affect account balance only, never trade P/L.</span></div>
        <form className="form-grid" onSubmit={(event) => { event.preventDefault(); setDepositError(''); deposit.mutate() }}>
          <label>Trading account<select value={depositAccountId} onChange={(event) => setDepositAccountId(event.target.value)} required><option value="">Choose account</option>
            {accounts.map((account) => <option key={account.account_id} value={account.account_id}>{account.name} · {account.currency}</option>)}</select></label>
          <label>Amount<input type="number" min="0.0001" step="0.0001" value={depositAmount} onChange={(event) => setDepositAmount(event.target.value)} required /></label>
          <label className="span-two">Reference<input value={depositReference} onChange={(event) => setDepositReference(event.target.value)} /></label>
          {depositError && <p className="inline-error span-two" role="alert">{depositError}</p>}
          <div className="form-actions span-two"><button className="primary-button" disabled={!isOnline || deposit.isPending || !accounts.length}>{deposit.isPending ? 'Saving…' : 'Record deposit'}</button></div>
        </form>
        {!!cashMovementsQuery.data?.length && <div className="record-list cash-movement-list">{cashMovementsQuery.data.map((movement) => {
          const account = accounts.find((item) => item.account_id === movement.account_id)
          return <article className="record-card" key={movement.id}>
            <div className="record-card-main"><strong>{movement.movement_type === 'deposit' ? 'Deposit' : 'Withdrawal'} · {movement.status}</strong>
              <div className="record-meta"><span>{account?.name ?? 'Account'}</span><span>{formatMoney(Number(movement.amount), movement.currency)}</span>
                <span>{movement.movement_date}</span>{movement.reference && <span>Ref: {movement.reference}</span>}</div>
            </div>
          </article>
        })}</div>}
      </section>
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Monthly ambition</h2></div>
        <div className="stage3-stat"><span>Realised this month · {baseCurrency}</span><strong>{formatMoney(currentMonthPl, baseCurrency)}</strong></div>
        {currentMonthUsd === null
          ? <p className="field-hint">USD conversion is waiting for a configured exchange rate.</p>
          : <><div className="ambition-progress" role="progressbar" aria-label="Monthly ambition progress" aria-valuenow={Math.round(ambitionProgressPct ?? 0)} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${ambitionProgressPct}%` }} />
          </div><p className="field-hint">{formatMoney(currentMonthUsd, 'USD')} of $500 ambition · {ambitionProgressPct?.toFixed(1)}% (capped)</p></>}
        <p className="ambition-banner">Ambition — not a guaranteed outcome. This is not a forecast or promised result.</p>
      </section>
    </section>

    <section className="panel stage3-panel withdrawal-stepper">
      <div className="panel-heading"><h2>Forex withdrawal workflow</h2></div>
      <ol className="withdrawal-steps">
        <li>Realised profit</li><li>Trading costs</li><li>Withdrawable profit</li><li>Broker withdrawal</li>
        <li>Confirm personal-account receipt</li><li>Investment transfer</li><li>Contribution</li>
      </ol>
      <div className="record-list">{(withdrawableQuery.data ?? []).map((item) => <article className="record-card" key={item.account_id}>
        <div className="record-card-main"><strong>{item.account_name}</strong><div className="record-meta">
          <span>Realised gross {formatMoney(Number(item.realised_gross_pl), item.currency)}</span>
          <span>Costs {formatMoney(Number(item.trading_costs), item.currency)}</span>
          <span>Realised net {formatMoney(Number(item.realised_net_pl), item.currency)}</span>
          <span>Reserved {formatMoney(Number(item.reserved_profit), item.currency)}</span>
          <strong>Withdrawable {formatMoney(Number(item.withdrawable_profit), item.currency)}</strong>
        </div></div>
      </article>)}</div>
      <form className="form-grid" onSubmit={(event) => { event.preventDefault(); setWithdrawError(''); requestWithdrawal.mutate() }}>
        <label>Trading account<select value={withdrawAccountId} onChange={(event) => setWithdrawAccountId(event.target.value)} required><option value="">Choose account</option>
          {(withdrawableQuery.data ?? []).map((item) => <option key={item.account_id} value={item.account_id}>{item.account_name} · {item.currency}</option>)}</select></label>
        <label>Withdrawal amount<input type="number" min="0.0001" step="0.0001" value={withdrawAmount} onChange={(event) => setWithdrawAmount(event.target.value)} required /></label>
        <label>Withdrawal type<select value={withdrawType} onChange={(event) => setWithdrawType(event.target.value as 'profit' | 'capital_return')}>
          <option value="profit">Profit</option><option value="capital_return">Capital return</option></select></label>
        <label>Broker reference<input value={withdrawReference} onChange={(event) => setWithdrawReference(event.target.value)} /></label>
        <p className="field-hint span-two">Profit withdrawals cannot exceed the server-calculated withdrawable amount. Mark capital returned separately.</p>
        {withdrawError && <p className="inline-error span-two" role="alert">{withdrawError}</p>}
        <div className="form-actions span-two"><button className="primary-button" disabled={!isOnline || requestWithdrawal.isPending || !accounts.length}>{requestWithdrawal.isPending ? 'Recording…' : 'Record broker withdrawal'}</button></div>
      </form>
      <div className="record-list">{(withdrawalsQuery.data ?? []).map((withdrawal) => {
        const account = accounts.find((item) => item.account_id === withdrawal.account_id)
        const isConfirming = confirmWithdrawalId === withdrawal.id
        const chain = contributionChainsQuery.data?.find((item) => item.forex_withdrawal_id === withdrawal.id)
        return <article className="record-card" key={withdrawal.id}>
          <div className="record-card-main"><strong>{withdrawal.withdrawal_type.replaceAll('_', ' ')} · {withdrawal.status}</strong><div className="record-meta">
            <span>{formatMoney(Number(withdrawal.amount), withdrawal.currency)} · {withdrawal.request_date}</span>
            {withdrawal.reference && <span>Ref: {withdrawal.reference}</span>}
            {withdrawal.status === 'confirmed' && <span>Receipt: {formatMoney(Number(withdrawal.receipt_amount), withdrawal.receipt_currency)}</span>}
          </div></div>
          {withdrawal.status === 'requested' && <button className="secondary-button compact" onClick={() => {
            setConfirmWithdrawalId(isConfirming ? '' : withdrawal.id)
            setReceiptError('')
            setReceiptAccountId('')
            setReceiptAmount('')
          }}>{isConfirming ? 'Close receipt form' : 'Confirm receipt'}</button>}
          {isConfirming && <form className="form-grid span-two" onSubmit={(event) => { event.preventDefault(); setReceiptError(''); confirmReceipt.mutate(withdrawal.id) }}>
            <label>Personal account<select value={receiptAccountId} onChange={(event) => {
              const next = personalAccounts.find((item) => item.id === event.target.value)
              setReceiptAccountId(event.target.value)
              if (next && account) setReceiptRate(next.currency === account.currency ? '1' : '')
            }} required><option value="">Choose personal account</option>
              {personalAccounts.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.currency}</option>)}</select></label>
            <label>Received amount<input type="number" min="0.0001" step="0.0001" value={receiptAmount} onChange={(event) => setReceiptAmount(event.target.value)} required /></label>
            <label>Receipt fee<input type="number" min="0" step="0.0001" value={receiptFee} onChange={(event) => setReceiptFee(event.target.value)} required /></label>
            <label>Actual FX rate (receipt currency per broker currency)<input type="number" min="0.00000001" step="any" value={receiptRate} onChange={(event) => setReceiptRate(event.target.value)} required /></label>
            {receiptError && <p className="inline-error span-two" role="alert">{receiptError}</p>}
            <div className="form-actions span-two"><button className="primary-button" disabled={!isOnline || confirmReceipt.isPending || !personalAccounts.length}>{confirmReceipt.isPending ? 'Confirming…' : 'Confirm personal-account receipt'}</button></div>
          </form>}
          {withdrawal.status === 'confirmed' && <div className="forex-investment-step">
            {chain?.investment_contribution_id
              ? <p className="inline-success">Transfer and contribution confirmed. This Forex receipt cannot be reused.</p>
              : investmentAccounts.length
                ? <><label>Investment account<select value={transferAccountIds[withdrawal.id] ?? ''} onChange={(event) => setTransferAccountIds((current) => ({ ...current, [withdrawal.id]: event.target.value }))}>
                  <option value="">Choose account</option>{investmentAccounts.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.currency}</option>)}
                </select></label><button className="secondary-button" disabled={!isOnline || transferToInvestment.isPending || !transferAccountIds[withdrawal.id]}
                  onClick={() => transferToInvestment.mutate({ withdrawalId: withdrawal.id, accountId: transferAccountIds[withdrawal.id] })}>
                  {transferToInvestment.isPending ? 'Transferring…' : 'Transfer and count contribution'}
                </button></>
                : <p className="field-hint">Create an investment provider and account before transferring this confirmed receipt. <Link className="text-link" to="/investments">Open Investments</Link></p>}
          </div>}
        </article>
      })}</div>
      <div className="withdrawal-next-steps">
        <p>After confirming receipt, transfer the funds to an investment account. That action records the deposit and one contribution using the receipt-date exchange rate. The Forex receipt cannot be reused.</p>
      </div>
      {(withdrawalsQuery.data?.length ?? 0) === 0 && <EmptyState title="No forex withdrawals recorded" action="The server will enforce profit limits and step order." />}
    </section>

    <section className="stage3-two-column">
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>CSV trade import</h2><span className="field-hint">Map columns, review each row, then import valid records. Re-imports are deduplicated.</span></div>
        <FileUploader accept=".csv,text/csv" maxBytes={10 * 1024 * 1024} onSelect={(file) => void selectCsv(file)} disabled={!isOnline} />
        {csvFileName && <p className="field-hint">{csvFileName} · {csvRows.length} rows</p>}
        {csvHeaders.length > 0 && <div className="form-grid">
          {importFields.map(({ key, label }) => <label key={key}>{label}<select value={csvMapping[key] ?? ''} onChange={(event) => setCsvMapping((current) => ({ ...current, [key]: event.target.value }))}>
            <option value="">Not mapped</option>{csvHeaders.map((header) => <option key={header} value={header}>{header}</option>)}
          </select></label>)}
        </div>}
        {csvError && <p className="inline-error" role="alert">{csvError}</p>}
        {csvMessage && <p className="notice success-notice" role="status">{csvMessage}</p>}
        {csvPreview.length > 0 && <div className="table-scroll"><table className="data-table"><thead><tr><th>CSV row</th><th>Status</th><th>Validation</th></tr></thead>
          <tbody>{csvPreview.slice(0, 20).map((item) => <tr key={item.line}><td>{item.line}</td><td>{item.trade ? 'Valid' : 'Rejected'}</td><td>{item.error ?? 'Ready to import'}</td></tr>)}</tbody>
        </table>{csvPreview.length > 20 && <p className="field-hint">Previewing 20 of {csvPreview.length} rows.</p>}</div>}
        {csvRows.length > 0 && <button className="primary-button" disabled={!isOnline || importCsv.isPending || !csvPreview.some((item) => item.trade)} onClick={() => importCsv.mutate()}>
          {importCsv.isPending ? 'Importing…' : `Import ${csvPreview.filter((item) => item.trade).length} valid rows`}
        </button>}
        {(batchesQuery.data?.length ?? 0) > 0 && <div className="record-list">{batchesQuery.data?.map((batch) => <article className="record-card" key={batch.id}>
          <div className="record-card-main"><strong>{batch.source_name}</strong><div className="record-meta">
            <span>{batch.created_at.slice(0, 10)}</span><span>Imported {batch.imported_count}</span>
            <span>Duplicates {batch.duplicate_count}</span><span>Rejected {batch.rejected_count}</span>
          </div></div></article>)}</div>}
      </section>
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Private trade screenshots</h2><span className="field-hint">Private storage · signed links expire after one minute.</span></div>
        <label>Trade<select value={mediaTradeId} onChange={(event) => setMediaTradeId(event.target.value)}><option value="">Choose a trade</option>
          {trades.map((trade) => <option key={trade.id} value={trade.id}>{instruments.find((item) => item.id === trade.instrument_id)?.symbol ?? 'Trade'} · {trade.opened_at.slice(0, 10)}</option>)}</select></label>
        <label>Screenshot stage<select value={mediaStage} onChange={(event) => setMediaStage(event.target.value as 'before' | 'after')}>
          <option value="before">Before trade</option><option value="after">After trade</option>
        </select></label>
        <FileUploader accept="image/*" maxBytes={20 * 1024 * 1024} onSelect={(file) => uploadMedia.mutate(file)} disabled={!isOnline || uploadMedia.isPending} />
        {mediaError && <p className="inline-error" role="alert">{mediaError}</p>}
        {(mediaQuery.data?.length ?? 0) === 0 && <EmptyState title="No trade screenshots yet" action="Choose a trade, then add a before/after screenshot." />}
        <div className="record-list">{mediaQuery.data?.map((media) => <article className="record-card" key={media.id}>
          <div className="record-card-main"><strong>{media.file_name}</strong><div className="record-meta"><span>{media.media_stage}</span><span>{Math.ceil(Number(media.file_size) / 1024)} KB</span></div></div>
          <button className="secondary-button compact" onClick={() => void openPrivateMedia(media.object_path, media.file_name)}>View securely</button>
        </article>)}</div>
        {mediaPreview && <section className="media-preview"><div className="panel-heading"><strong>{mediaPreview.name}</strong><button className="icon-button" onClick={() => setMediaPreview(null)} aria-label="Close screenshot preview">×</button></div>
          <img src={mediaPreview.url} alt={mediaPreview.name} /></section>}
      </section>
    </section>

    <section className="panel stage3-panel">
      <div className="panel-heading"><h2>Trade journal</h2></div>
      <CrudSection title="Journal notes" table="trading_journal" fields={[
        { key: 'trade_id', label: 'Trade (optional)', type: 'select', options: trades.map((trade) => trade.id), optionLabels: Object.fromEntries(trades.map((trade) => [
          trade.id, `${instruments.find((item) => item.id === trade.instrument_id)?.symbol ?? 'Trade'} · ${trade.opened_at.slice(0, 10)}`,
        ])) },
        { key: 'strategy_id', label: 'Strategy (optional)', type: 'select', options: strategies.map((strategy) => strategy.id), optionLabels: Object.fromEntries(strategies.map((strategy) => [strategy.id, strategy.name])) },
        { key: 'entry_thesis', label: 'Entry thesis', type: 'textarea' },
        { key: 'execution_notes', label: 'Execution notes', type: 'textarea' },
        { key: 'emotional_state', label: 'Emotional state' },
        { key: 'lessons', label: 'Lessons', type: 'textarea' },
        { key: 'tags', label: 'Tags (comma-separated)', type: 'array' },
      ]} requiredFields={['entry_thesis']} offlineSensitive />
    </section>

    <section className="panel stage3-panel">
      <div className="panel-heading"><h2>Trade history</h2><span className="field-hint">Open trades do not contribute to realised analytics.</span>
        <button className="secondary-button compact" onClick={() => {
          const rows = trades.map((trade) => [
            trade.id, instruments.find((item) => item.id === trade.instrument_id)?.symbol ?? '',
            trade.direction, trade.status, trade.opened_at, trade.closed_at ?? '',
            trade.entry_price, trade.exit_price ?? '', trade.net_pl ?? '', trade.r_multiple ?? '',
          ])
          const csv = [['id','symbol','direction','status','opened_at','closed_at','entry_price','exit_price','net_pl','r_multiple'], ...rows]
            .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n')
          const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
          const anchor = document.createElement('a')
          anchor.href = url
          anchor.download = 'lifeos-forex-trades.csv'
          anchor.click()
          URL.revokeObjectURL(url)
        }}>Export CSV</button>
      </div>
      {!trades.length ? <EmptyState title="No trades recorded" action="Open a trade or import a CSV when ready." /> :
        <div className="record-list">{trades.map((trade) => {
          const symbol = instruments.find((item) => item.id === trade.instrument_id)?.symbol ?? 'Instrument'
          const account = accounts.find((item) => item.account_id === trade.account_id)
          const strategy = strategies.find((item) => item.id === trade.strategy_id)
          const isClosing = closeTradeId === trade.id
          return <article className="record-card" key={trade.id}>
            <div className="record-card-main"><strong>{symbol} · {trade.direction.toUpperCase()} · {trade.status}</strong><div className="record-meta">
              <span>{account?.name ?? 'Account'}</span><span>{strategy?.name ?? 'Unassigned strategy'}</span>
              <span>{trade.opened_at.slice(0, 16).replace('T', ' ')} · {trade.session.replaceAll('_', ' ')}</span>
              <span>Entry {trade.entry_price}{trade.exit_price !== null ? ` → ${trade.exit_price}` : ''}</span>
              {trade.status === 'closed' && <span>{formatMoney(Number(trade.net_pl), account?.currency ?? 'USD')} · {trade.r_multiple === null ? 'R not available' : `${Number(trade.r_multiple).toFixed(2)}R`}</span>}
              {trade.notes && <span>{trade.notes}</span>}
            </div></div>
            {trade.status === 'open' && <button className="secondary-button compact" onClick={() => {
              setCloseTradeId(isClosing ? '' : trade.id)
              setCloseError('')
              setExitPrice('')
            }}>{isClosing ? 'Cancel close' : 'Close trade'}</button>}
            <AttachmentButton entityTable="forex_trades" entityId={trade.id} />
            {isClosing && <form className="form-grid span-two" onSubmit={(event) => { event.preventDefault(); setCloseError(''); closeTrade.mutate(trade.id) }}>
              <label>Exit price<input type="number" min="0.00000001" step="any" value={exitPrice} onChange={(event) => setExitPrice(event.target.value)} required /></label>
              <label>Commission<input type="number" min="0" step="0.0001" value={commission} onChange={(event) => setCommission(event.target.value)} required /></label>
              <label>Swap<input type="number" min="0" step="0.0001" value={swap} onChange={(event) => setSwap(event.target.value)} required /></label>
              {closeError && <p className="inline-error span-two" role="alert">{closeError}</p>}
              <div className="form-actions span-two"><button className="primary-button" disabled={!isOnline || closeTrade.isPending}>{closeTrade.isPending ? 'Closing…' : 'Close and record ledger entries'}</button></div>
            </form>}
          </article>
        })}</div>}
    </section>

    <section className="stage3-two-column">
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Strategies</h2><span className="field-hint">CRT starts with blank rules for you to fill in.</span></div>
        <CrudSection title="Strategy library" table="trading_strategies" fields={strategyFields} requiredFields={['name']} offlineSensitive />
      </section>
      <section className="panel stage3-panel">
        <div className="panel-heading"><h2>Instruments</h2><span className="field-hint">XAUUSD, EURUSD, and GBPUSD are seeded for each user.</span></div>
        <CrudSection title="Trading instruments" table="trading_instruments" fields={instrumentFields} requiredFields={['symbol','base_currency','quote_currency']} offlineSensitive />
      </section>
    </section>
  </div>
}
