import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthContext'
import { useApplicationSettings } from '../hooks/useApplicationSettings'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { supabase } from '../integrations/supabase/client'

type Expense = {
  id: string
  budget_id: string | null
  expense_date: string
  category: string
  description: string
  merchant: string | null
  amount: number
  currency: string
  base_amount: number
  base_currency: string
  payment_method: string | null
  notes: string | null
}

type Budget = { id: string; budget_month: string; total_limit: number; currency: string; notes: string | null }
type CategoryLimit = { id: string; budget_id: string; category: string; limit_amount: number }

const categories = [
  'Housing', 'Food & groceries', 'Transport', 'Utilities', 'Debt repayments',
  'Health', 'Education', 'Subscriptions', 'Personal care', 'Shopping',
  'Entertainment', 'Family & giving', 'Insurance', 'Savings', 'Other',
]

function nairobiToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(new Date())
}

function nextMonth(month: string) {
  const date = new Date(`${month}-01T00:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() + 1)
  return date.toISOString().slice(0, 7)
}

function formatMoney(value: number, currency: string) {
  return new Intl.NumberFormat('en-KE', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value)
}

export function BudgetPage() {
  const { session } = useAuth()
  const settings = useApplicationSettings()
  const isOnline = useOnlineStatus()
  const queryClient = useQueryClient()
  const baseCurrency = settings.data?.base_currency ?? 'KES'
  const [month, setMonth] = useState(() => nairobiToday().slice(0, 7))
  const [budgetAmount, setBudgetAmount] = useState('')
  const [budgetNotes, setBudgetNotes] = useState('')
  const [categoryLimits, setCategoryLimits] = useState<Record<string, string>>({})
  const [expenseDate, setExpenseDate] = useState(nairobiToday)
  const [expenseCategory, setExpenseCategory] = useState(categories[0])
  const [description, setDescription] = useState('')
  const [merchant, setMerchant] = useState('')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('mobile_money')
  const [expenseNotes, setExpenseNotes] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState('')

  const budgetQuery = useQuery({
    queryKey: ['monthly-budget', session?.user.id, month],
    enabled: Boolean(supabase && session?.user.id && month),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('monthly_budgets')
        .select('id,budget_month,total_limit,currency,notes')
        .eq('budget_month', `${month}-01`)
        .maybeSingle()
      if (error) throw error
      return data as Budget | null
    },
  })

  const expensesQuery = useQuery({
    queryKey: ['monthly-expenses', session?.user.id, month],
    enabled: Boolean(supabase && session?.user.id && month),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('expenses')
        .select('id,budget_id,expense_date,category,description,merchant,amount,currency,base_amount,base_currency,payment_method,notes')
        .gte('expense_date', `${month}-01`)
        .lt('expense_date', `${nextMonth(month)}-01`)
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as Expense[]
    },
  })

  const limitsQuery = useQuery({
    queryKey: ['budget-category-limits', session?.user.id, budgetQuery.data?.id],
    enabled: Boolean(supabase && session?.user.id && budgetQuery.data?.id),
    queryFn: async () => {
      if (!supabase || !budgetQuery.data?.id) return []
      const { data, error } = await supabase.from('budget_category_limits')
        .select('id,budget_id,category,limit_amount')
        .eq('budget_id', budgetQuery.data.id)
      if (error) throw error
      return (data ?? []) as CategoryLimit[]
    },
  })

  useEffect(() => {
    setBudgetAmount(budgetQuery.data ? String(budgetQuery.data.total_limit) : '')
    setBudgetNotes(budgetQuery.data?.notes ?? '')
  }, [budgetQuery.data?.id, budgetQuery.data?.total_limit, budgetQuery.data?.notes, month])

  useEffect(() => {
    setCategoryLimits(Object.fromEntries((limitsQuery.data ?? []).map((item) => [item.category, String(item.limit_amount)])))
  }, [limitsQuery.data, budgetQuery.data?.id])

  const expenses = expensesQuery.data ?? []
  const totalSpent = useMemo(() => expenses.reduce((sum, item) => sum + Number(item.base_amount), 0), [expenses])
  const categorySpent = useMemo(() => {
    const totals: Record<string, number> = {}
    for (const item of expenses) totals[item.category] = (totals[item.category] ?? 0) + Number(item.base_amount)
    return totals
  }, [expenses])
  const totalLimit = Number(budgetQuery.data?.total_limit ?? 0)
  const remaining = totalLimit - totalSpent
  const spentPct = totalLimit > 0 ? Math.min(100, totalSpent / totalLimit * 100) : 0
  const overLimitCategories = (limitsQuery.data ?? []).filter((item) => (categorySpent[item.category] ?? 0) > Number(item.limit_amount))

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['monthly-budget', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['monthly-expenses', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['budget-category-limits', session?.user.id] }),
      queryClient.invalidateQueries({ queryKey: ['stage7-analytics', session?.user.id] }),
    ])
  }

  const saveBudget = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (!isOnline) throw new Error('Connect to the internet to save a budget.')
      const value = Number(budgetAmount)
      if (!Number.isFinite(value) || value <= 0) throw new Error('Enter a monthly budget greater than zero.')
      const { error } = await supabase.from('monthly_budgets').upsert({
        user_id: session.user.id,
        budget_month: `${month}-01`,
        total_limit: value,
        currency: baseCurrency,
        notes: budgetNotes.trim() || null,
      }, { onConflict: 'user_id,budget_month' })
      if (error) throw error
    },
    onSuccess: async () => { setErrorMessage(''); await refresh() },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Budget could not be saved.'),
  })

  const saveLimits = useMutation({
    mutationFn: async () => {
      const client = supabase
      if (!client || !session || !budgetQuery.data?.id) throw new Error('Save the monthly budget before setting category limits.')
      if (!isOnline) throw new Error('Connect to the internet to save category limits.')
      const budgetId = budgetQuery.data.id
      const updates = categories.map(async (category) => {
        const value = Number(categoryLimits[category] ?? 0)
        if (value > 0 && Number.isFinite(value)) {
          const { error } = await client.from('budget_category_limits').upsert({
            user_id: session.user.id, budget_id: budgetId, category, limit_amount: value,
          }, { onConflict: 'user_id,budget_id,category' })
          if (error) throw error
        } else {
          const { error } = await client.from('budget_category_limits').delete()
            .eq('budget_id', budgetId).eq('category', category)
          if (error) throw error
        }
      })
      await Promise.all(updates)
    },
    onSuccess: async () => { setErrorMessage(''); await refresh() },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Category limits could not be saved.'),
  })

  const saveExpense = useMutation({
    mutationFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      if (!isOnline) throw new Error('Connect to the internet to record expenditure.')
      const value = Number(expenseAmount)
      if (!description.trim() || !Number.isFinite(value) || value <= 0) throw new Error('Enter a description and an amount greater than zero.')
      const payload = {
        budget_id: budgetQuery.data?.id ?? null,
        expense_date: expenseDate,
        category: expenseCategory,
        description: description.trim(),
        merchant: merchant.trim() || null,
        amount: value,
        currency: baseCurrency,
        base_currency: baseCurrency,
        rate_to_base: 1,
        base_amount: value,
        payment_method: paymentMethod || null,
        notes: expenseNotes.trim() || null,
      }
      const result = editingId
        ? await supabase.from('expenses').update(payload).eq('id', editingId)
        : await supabase.from('expenses').insert({ ...payload, user_id: session.user.id })
      if (result.error) throw result.error
    },
    onSuccess: async () => {
      setErrorMessage('')
      resetExpenseForm()
      await refresh()
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Expense could not be saved.'),
  })

  const deleteExpense = useMutation({
    mutationFn: async (id: string) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!isOnline) throw new Error('Connect to the internet to delete an expense.')
      const { error } = await supabase.from('expenses').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: refresh,
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Expense could not be deleted.'),
  })

  function resetExpenseForm() {
    setEditingId(null)
    setExpenseDate(nairobiToday())
    setExpenseCategory(categories[0])
    setDescription('')
    setMerchant('')
    setExpenseAmount('')
    setPaymentMethod('mobile_money')
    setExpenseNotes('')
  }

  function editExpense(item: Expense) {
    setEditingId(item.id)
    setExpenseDate(item.expense_date)
    setExpenseCategory(item.category)
    setDescription(item.description)
    setMerchant(item.merchant ?? '')
    setExpenseAmount(String(item.amount))
    setPaymentMethod(item.payment_method ?? '')
    setExpenseNotes(item.notes ?? '')
    setErrorMessage('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function submitExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage('')
    saveExpense.mutate()
  }

  return <div className="budget-page">
    <div className="page-heading"><div><p className="eyebrow">Cash flow control</p><h1>Budget & Expenses</h1><p className="page-subtitle">Track every expense, set monthly limits, and see overspending before it compounds.</p></div></div>
    <section className="panel budget-toolbar">
      <label>Budget month<input type="month" value={month} onChange={(event) => { setMonth(event.target.value); resetExpenseForm() }} /></label>
      <span className="field-hint">All amounts are recorded in your LIFEOS base currency ({baseCurrency}).</span>
    </section>

    {(budgetQuery.isError || expensesQuery.isError || limitsQuery.isError) && <p className="inline-error" role="alert">{budgetQuery.error?.message ?? expensesQuery.error?.message ?? limitsQuery.error?.message}</p>}
    {!isOnline && <p className="inline-error" role="status">You're offline. Existing records remain visible, but changes need a connection.</p>}

    <section className="budget-summary-grid">
      <article className="panel budget-summary"><span>Monthly limit</span><strong>{totalLimit ? formatMoney(totalLimit, baseCurrency) : 'Not set'}</strong></article>
      <article className="panel budget-summary"><span>Recorded expenditure</span><strong>{formatMoney(totalSpent, baseCurrency)}</strong></article>
      <article className="panel budget-summary"><span>{remaining >= 0 ? 'Budget remaining' : 'Over budget'}</span><strong className={remaining < 0 ? 'budget-negative' : ''}>{totalLimit ? formatMoney(Math.abs(remaining), baseCurrency) : '—'}</strong></article>
      <article className="panel budget-summary"><span>Budget used</span><strong>{totalLimit ? `${(totalSpent / totalLimit * 100).toFixed(1)}%` : '—'}</strong></article>
    </section>

    {totalLimit > 0 && <section className="panel budget-progress-panel">
      <div className="panel-heading"><h2>Monthly spending progress</h2><strong>{formatMoney(totalSpent, baseCurrency)} / {formatMoney(totalLimit, baseCurrency)}</strong></div>
      <div className="budget-progress" role="progressbar" aria-label="Monthly budget used" aria-valuenow={Math.min(100, totalSpent / totalLimit * 100)} aria-valuemin={0} aria-valuemax={100}>
        <span className={totalSpent > totalLimit ? 'over' : ''} style={{ width: `${spentPct}%` }} />
      </div>
      {remaining < 0 && <p className="budget-alert" role="alert">You have exceeded this month's budget by {formatMoney(Math.abs(remaining), baseCurrency)}.</p>}
      {overLimitCategories.length > 0 && <p className="budget-alert" role="alert">Category limits exceeded: {overLimitCategories.map((item) => item.category).join(', ')}.</p>}
    </section>}

    <section className="budget-two-column">
      <section className="panel budget-panel">
        <div className="panel-heading"><h2>Set monthly budget</h2></div>
        <form className="form-grid" onSubmit={(event) => { event.preventDefault(); saveBudget.mutate() }}>
          <label>Monthly spending limit ({baseCurrency})<input type="number" min="0.01" step="0.01" value={budgetAmount} onChange={(event) => setBudgetAmount(event.target.value)} required /></label>
          <label className="span-two">Notes<textarea value={budgetNotes} onChange={(event) => setBudgetNotes(event.target.value)} placeholder="What this month's budget should cover" /></label>
          <div className="form-actions span-two"><button className="primary-button" disabled={!isOnline || saveBudget.isPending}>{saveBudget.isPending ? 'Saving…' : 'Save monthly budget'}</button></div>
        </form>
      </section>
      <section className="panel budget-panel">
        <div className="panel-heading"><h2>Category spending limits</h2><span className="field-hint">Optional sub-limits within your monthly budget.</span></div>
        {!budgetQuery.data && <p className="field-hint">Save a monthly budget first to configure category limits.</p>}
        <form className="budget-category-grid" onSubmit={(event) => { event.preventDefault(); saveLimits.mutate() }}>
          {categories.map((category) => <label key={category}>{category}<input type="number" min="0" step="0.01" value={categoryLimits[category] ?? ''} onChange={(event) => setCategoryLimits((current) => ({ ...current, [category]: event.target.value }))} placeholder="No limit" /><small>Spent: {formatMoney(categorySpent[category] ?? 0, baseCurrency)}</small></label>)}
          <div className="form-actions span-two"><button className="secondary-button" disabled={!isOnline || !budgetQuery.data || saveLimits.isPending}>{saveLimits.isPending ? 'Saving…' : 'Save category limits'}</button></div>
        </form>
      </section>
    </section>

    <section className="budget-two-column">
      <section className="panel budget-panel">
        <div className="panel-heading"><h2>{editingId ? 'Edit expense' : 'Record expenditure'}</h2><span className="field-hint">Record purchases and bills as they happen.</span></div>
        <form className="form-grid" onSubmit={submitExpense}>
          <label>Date<input type="date" value={expenseDate} onChange={(event) => setExpenseDate(event.target.value)} required /></label>
          <label>Category<select value={expenseCategory} onChange={(event) => setExpenseCategory(event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Description<input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="e.g. weekly groceries" required maxLength={160} /></label>
          <label>Merchant / payee<input value={merchant} onChange={(event) => setMerchant(event.target.value)} placeholder="Optional" /></label>
          <label>Amount ({baseCurrency})<input type="number" min="0.01" step="0.01" value={expenseAmount} onChange={(event) => setExpenseAmount(event.target.value)} required /></label>
          <label>Payment method<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="mobile_money">Mobile money</option><option value="cash">Cash</option><option value="bank">Bank</option><option value="card">Card</option><option value="standing_order">Standing order</option><option value="other">Other</option></select></label>
          <label className="span-two">Notes<textarea value={expenseNotes} onChange={(event) => setExpenseNotes(event.target.value)} /></label>
          {errorMessage && <p className="inline-error span-two" role="alert">{errorMessage}</p>}
          <div className="form-actions span-two">
            <button className="primary-button" disabled={!isOnline || saveExpense.isPending}>{saveExpense.isPending ? 'Saving…' : editingId ? 'Update expense' : 'Record expense'}</button>
            {editingId && <button type="button" className="secondary-button" onClick={resetExpenseForm}>Cancel edit</button>}
          </div>
        </form>
      </section>
      <section className="panel budget-panel">
        <div className="panel-heading"><h2>Category breakdown</h2></div>
        <div className="budget-breakdown-list">
          {categories.filter((category) => (categorySpent[category] ?? 0) > 0 || (limitsQuery.data ?? []).some((item) => item.category === category)).map((category) => {
            const limit = Number(limitsQuery.data?.find((item) => item.category === category)?.limit_amount ?? 0)
            const spent = categorySpent[category] ?? 0
            const pct = limit > 0 ? Math.min(100, spent / limit * 100) : 0
            return <div className="budget-breakdown-item" key={category}>
              <div><strong>{category}</strong><span>{formatMoney(spent, baseCurrency)}{limit > 0 ? ` / ${formatMoney(limit, baseCurrency)}` : ''}</span></div>
              {limit > 0 && <div className="budget-progress"><span className={spent > limit ? 'over' : ''} style={{ width: `${pct}%` }} /></div>}
            </div>
          })}
          {!expenses.length && <p className="field-hint">Your category spending will appear here as you record expenses.</p>}
        </div>
      </section>
    </section>

    <section className="panel budget-panel">
      <div className="panel-heading"><h2>Expense history</h2><span className="field-hint">{expenses.length} records · {month}</span></div>
      {!expenses.length ? <p className="field-hint">No expenditure recorded for this month yet.</p> :
        <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Payee</th><th>Amount</th><th>Actions</th></tr></thead><tbody>
          {expenses.map((item) => <tr key={item.id}>
            <td>{item.expense_date}</td><td>{item.category}</td><td>{item.description}</td><td>{item.merchant || '—'}</td>
            <td>{formatMoney(Number(item.base_amount), item.base_currency)}</td>
            <td><div className="record-actions"><button className="text-button" onClick={() => editExpense(item)}>Edit</button><button className="text-button danger-text" disabled={!isOnline || deleteExpense.isPending} onClick={() => { if (window.confirm('Delete this expense record?')) deleteExpense.mutate(item.id) }}>Delete</button></div></td>
          </tr>)}
        </tbody></table></div>}
    </section>
  </div>
}
