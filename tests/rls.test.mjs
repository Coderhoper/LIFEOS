import { createClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'

const url = process.env.SUPABASE_URL
const anonKey = process.env.SUPABASE_ANON_KEY
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!url || !anonKey || !serviceRoleKey) {
  throw new Error('Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY for a disposable local Supabase project.')
}

const admin = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
const documentContents = 'RLS private document'
const documentChecksum = createHash('sha256').update(documentContents).digest('hex')
const tableFixtures = (userA, ids) => {
  const documentId = ids.documentId ?? randomUUID()
  const documentPath = ids.documentPath ?? `${userA}/${documentId}/rls-document.txt`
  return ({
  projects: { fixture: { id: ids.projectId, user_id: userA, name: `RLS project ${randomUUID()}`, status: 'planned' }, filter: (row) => row.id === ids.projectId, update: { description: 'RLS update probe' } },
  application_settings: { fixture: { user_id: userA, theme: 'dark', base_currency: 'KES', timezone: 'Africa/Nairobi' }, filter: (row) => row.user_id === userA, update: { theme: 'light' } },
  profiles: { fixture: { user_id: userA, full_legal_name: 'RLS test profile' }, filter: (row) => row.user_id === userA, update: { preferred_name: 'RLS update probe' } },
  education: { fixture: { user_id: userA, institution: `RLS ${randomUUID()}` }, filter: (row) => row.id === row.id, update: { institution: 'RLS update probe' } },
  employment_history: { fixture: { user_id: userA, employer: `RLS ${randomUUID()}` }, filter: (row) => row.employer.startsWith('RLS '), update: { department: 'RLS update probe' } },
  skills: { fixture: { user_id: userA, name: `RLS ${randomUUID()}`, learning_status: 'unset' }, filter: (row) => row.name.startsWith('RLS '), update: { category: 'RLS update probe' } },
  skill_projects: { fixture: { user_id: userA, skill_id: ids.skillId, project_id: ids.projectId }, filter: (row) => row.skill_id === ids.skillId && row.project_id === ids.projectId, update: { project_id: ids.projectId } },
  certifications: { fixture: { user_id: userA, name: `RLS ${randomUUID()}` }, filter: (row) => row.name.startsWith('RLS '), update: { issuer: 'RLS update probe' } },
  book_records: { fixture: { user_id: userA, title: `RLS ${randomUUID()}` }, filter: (row) => row.title.startsWith('RLS '), update: { author: 'RLS update probe' } },
  learning_resources: { fixture: { user_id: userA, type: 'other', title: `RLS ${randomUUID()}` }, filter: (row) => row.title.startsWith('RLS '), update: { provider: 'RLS update probe' } },
  documents: { fixture: { id: documentId, user_id: userA, name: `RLS ${randomUUID()}`, category: 'other', storage_path: documentPath, mime_type: 'text/plain', size_bytes: Buffer.byteLength(documentContents), checksum: documentChecksum }, filter: (row) => row.id === documentId, update: { description: 'RLS update probe' } },
  tags: { fixture: { user_id: userA, name: `RLS ${randomUUID()}` }, filter: (row) => row.name.startsWith('RLS '), update: { name: `RLS changed ${randomUUID()}` } },
  taggables: { fixture: { user_id: userA, tag_id: ids.tagId, entity_table: 'profiles', entity_id: ids.profileId }, filter: (row) => row.tag_id === ids.tagId && row.entity_id === ids.profileId, update: { entity_id: randomUUID() } },
  document_links: { fixture: { user_id: userA, document_id: documentId, entity_table: 'profiles', entity_id: ids.profileId }, filter: (row) => row.document_id === documentId, update: { entity_id: randomUUID() } },
  document_tags: { fixture: { user_id: userA, document_id: documentId, tag_id: ids.tagId }, filter: (row) => row.document_id === documentId, update: { tag_id: randomUUID() } },
  data_export_jobs: { fixture: { user_id: userA, status: 'processing' }, filter: (row) => row.user_id === userA, update: { status: 'completed' } },
  financial_scenarios: { fixture: { id: ids.scenarioId, user_id: userA, name: `RLS scenario ${randomUUID()}`, scenario_type: 'custom', projection_months: 12 }, filter: (row) => row.id === ids.scenarioId, update: { name: 'RLS scenario updated' } },
  scenario_assumptions: { fixture: { user_id: userA, scenario_id: ids.scenarioId }, filter: (row) => row.scenario_id === ids.scenarioId, update: { monthly_salary_contribution_usd: 100 } },
  scenario_results: { fixture: { id: ids.scenarioResultId, user_id: userA, scenario_id: ids.scenarioId, assumptions_snapshot: {}, result: {} }, filter: (row) => row.id === ids.scenarioResultId, update: { result: { probe: true } } },
  ai_conversations: { fixture: { id: ids.conversationId, user_id: userA, title: 'RLS conversation' }, filter: (row) => row.id === ids.conversationId, update: { title: 'RLS conversation updated' } },
  ai_messages: { fixture: { id: ids.messageId, user_id: userA, conversation_id: ids.conversationId, role: 'user', content: 'RLS message' }, filter: (row) => row.id === ids.messageId, update: { content: 'RLS message updated' } },
  ai_reviews: { fixture: { id: ids.reviewId, user_id: userA, period_type: 'weekly', period_start: '2026-12-01', period_end: '2026-12-07', content: 'RLS review', data_snapshot: {}, source_views: [] }, filter: (row) => row.id === ids.reviewId, update: { content: 'RLS review updated' } },
  exchange_rates: { fixture: { user_id: userA, base: 'KES', quote: 'USD', rate: '1.00000000', rate_date: '2026-01-01', source: 'manual' }, filter: (row) => row.user_id === userA, update: { rate: '2.00000000' } },
  integration_status: { fixture: { user_id: userA, integration: `rls-${randomUUID()}`, status: 'not_configured' }, filter: (row) => row.integration.startsWith('rls-'), update: { status: 'manual' } },
  dashboard_layouts: { fixture: { user_id: userA, layout: [] }, filter: (row) => row.user_id === userA, update: { layout: [{ id: 'rls-probe', visible: true }] } },
  audit_logs: { fixture: { user_id: userA, table_name: 'rls_test', action: 'insert' }, filter: (row) => row.table_name === 'rls_test', update: { action: 'update' } },
  notifications: { fixture: { user_id: userA, title: `RLS ${randomUUID()}` }, filter: (row) => row.title.startsWith('RLS '), update: { read_at: new Date().toISOString() } },
  notification_rules: { fixture: { user_id: userA, name: `RLS ${randomUUID()}` }, filter: (row) => row.name.startsWith('RLS '), update: { enabled: false } },
  goal_categories: { fixture: { user_id: userA, name: `RLS ${randomUUID()}` }, filter: (row) => row.name.startsWith('RLS '), update: { colour: '#000000' } },
  activity_categories: { fixture: { user_id: userA, name: `RLS ${randomUUID()}` }, filter: (row) => row.name.startsWith('RLS '), update: { colour: '#000000' } },
  income_category_lookup: { fixture: { user_id: userA, name: `RLS ${randomUUID()}` }, filter: (row) => row.name.startsWith('RLS '), update: { is_system: false } },
  ledger_entries: { fixture: { user_id: userA, source_table: 'rls_test', source_id: randomUUID(), entry_type: 'income_earned', economic_entry_type: 'income_earned', amount: 1, currency: 'KES', base_currency: 'KES', rate_to_base: 1, base_amount: 1, entry_date: '2026-12-02' }, filter: (row) => row.source_table === 'rls_test', update: { notes: 'RLS update probe' } },
  personal_accounts: { fixture: { user_id: userA, name: `RLS account ${randomUUID()}`, account_type: 'checking', currency: 'KES' }, filter: (row) => row.name.startsWith('RLS account '), update: { notes: 'RLS update probe' } },
  fund_transfers: { fixture: { user_id: userA, from_account_id: ids.accountId, to_account_id: ids.accountId2, amount: 1, currency: 'KES', transferred_on: '2026-12-02' }, filter: (row) => row.from_account_id === ids.accountId, update: { notes: 'RLS update probe' } },
  income_sources: { fixture: { user_id: userA, name: `RLS source ${randomUUID()}`, category: 'RLS category', source_type: 'other' }, filter: (row) => row.name.startsWith('RLS source '), update: { notes: 'RLS update probe' } },
  income_transactions: { fixture: { user_id: userA, income_source_id: ids.incomeSourceId, stage: 'expected', transaction_date: '2026-12-02', amount: 1, currency: 'KES', base_currency: 'KES', rate_to_base: 1, base_amount: 1, reference: `RLS ${randomUUID()}` }, filter: (row) => row.reference?.startsWith('RLS '), update: { notes: 'RLS update probe' } },
  assets: { fixture: { user_id: userA, name: `RLS asset ${randomUUID()}`, category: 'custom' }, filter: (row) => row.name.startsWith('RLS asset '), update: { notes: 'RLS update probe' } },
  asset_valuations: { fixture: { user_id: userA, asset_id: ids.assetId, valuation_date: '2026-12-02', amount: 1500, currency: 'KES' }, filter: (row) => row.asset_id === ids.assetId, update: { notes: 'RLS update probe' } },
  liabilities: { fixture: { user_id: userA, name: `RLS liability ${randomUUID()}`, category: 'other' }, filter: (row) => row.name.startsWith('RLS liability '), update: { creditor: 'RLS update probe' } },
  liability_valuations: { fixture: { user_id: userA, liability_id: ids.liabilityId, valuation_date: new Date().toISOString().slice(0, 10), amount: 400, currency: 'KES' }, filter: (row) => row.liability_id === ids.liabilityId, update: { notes: 'RLS update probe' } },
  net_worth_snapshots: { fixture: { user_id: userA, snapshot_date: '2026-12-01', currency: 'KES', total_assets: 1500, total_liabilities: 400, net_worth: 1100 }, filter: (row) => row.snapshot_date === '2026-12-01', update: { net_worth: 0 } },
  goals: { fixture: { user_id: userA, category_id: ids.goalCategoryId, title: `RLS ${randomUUID()}`, measure: 'manual_percentage' }, filter: (row) => row.title.startsWith('RLS '), update: { description: 'RLS update probe' } },
  goal_milestones: { fixture: { user_id: userA, goal_id: ids.goalId, title: `RLS ${randomUUID()}` }, filter: (row) => row.title.startsWith('RLS '), update: { description: 'RLS update probe' } },
  goal_tasks: { fixture: { user_id: userA, goal_id: ids.goalId, title: `RLS ${randomUUID()}` }, filter: (row) => row.title.startsWith('RLS '), update: { description: 'RLS update probe' } },
  goal_notes: { fixture: { user_id: userA, goal_id: ids.goalId, body: `RLS ${randomUUID()}` }, filter: (row) => row.body.startsWith('RLS '), update: { body: 'RLS update probe' } },
  goal_progress_log: { fixture: { user_id: userA, goal_id: ids.customGoalId, source_type: 'custom_numeric', measured_value: 10 }, filter: (row) => row.goal_id === ids.customGoalId, update: { measured_value: 20 } },
  activities: { fixture: { user_id: userA, category_id: ids.activityCategoryId, title: `RLS ${randomUUID()}`, activity_date: '2026-12-02' }, filter: (row) => row.title.startsWith('RLS '), update: { notes: 'RLS update probe' } },
  recurrence_exceptions: { fixture: { user_id: userA, activity_id: ids.activityId, occurrence_date: '2026-12-03', exception_type: 'skip' }, filter: (row) => row.activity_id === ids.activityId, update: { exception_type: 'override' } },
  activity_completions: { fixture: { user_id: userA, activity_id: ids.activityId, occurrence_date: '2026-12-04', status: 'completed' }, filter: (row) => row.activity_id === ids.activityId, update: { notes: 'RLS update probe' } },
  habits: { fixture: { user_id: userA, name: `RLS ${randomUUID()}`, frequency: 'daily' }, filter: (row) => row.name.startsWith('RLS '), update: { description: 'RLS update probe' } },
  habit_logs: { fixture: { user_id: userA, habit_id: ids.habitId, log_date: '2026-12-02', completed: true }, filter: (row) => row.habit_id === ids.habitId, update: { completed: false } },
  habit_pauses: { fixture: { user_id: userA, habit_id: ids.habitId, starts_on: '2026-12-05', ends_on: '2026-12-06' }, filter: (row) => row.habit_id === ids.habitId, update: { ends_on: '2026-12-07' } },
  calendar_events: { fixture: { user_id: userA, title: `RLS ${randomUUID()}`, starts_at: '2026-12-10T09:00:00+03:00' }, filter: (row) => row.title.startsWith('RLS '), update: { description: 'RLS update probe' } },
  trading_accounts: { fixture: { user_id: userA, name: `RLS trading account ${randomUUID()}`, broker: 'RLS broker', masked_identifier: '****1234', account_type: 'live', currency: 'USD' }, filter: (row) => row.name.startsWith('RLS trading account '), update: { notes: 'RLS update probe' } },
  trading_instruments: { fixture: { user_id: userA, symbol: `RLS${randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase()}`, base_currency: 'EUR', quote_currency: 'USD' }, filter: (row) => row.symbol.startsWith('RLS'), update: { is_active: false } },
  trading_strategies: { fixture: { user_id: userA, name: `RLS strategy ${randomUUID()}` }, filter: (row) => row.name.startsWith('RLS strategy '), update: { description: 'RLS update probe' } },
  forex_trades: { fixture: { user_id: userA, account_id: ids.tradingAccountId, instrument_id: ids.tradingInstrumentId, direction: 'buy', entry_price: 1.1, opened_at: new Date().toISOString() }, filter: (row) => row.account_id === ids.tradingAccountId, update: { notes: 'RLS update probe' } },
  trade_media: { fixture: { user_id: userA, trade_id: ids.tradingTradeId, media_stage: 'before', object_path: `${userA}/${ids.tradingTradeId}/rls-media.jpg`, file_name: 'rls-media.jpg', content_type: 'image/jpeg', file_size: 16 }, filter: (row) => row.trade_id === ids.tradingTradeId, update: { media_stage: 'after' } },
  trading_journal: { fixture: { user_id: userA, trade_id: ids.tradingTradeId, strategy_id: ids.tradingStrategyId, entry_thesis: 'RLS journal fixture' }, filter: (row) => row.trade_id === ids.tradingTradeId, update: { lessons: 'RLS update probe' } },
  import_batches: { fixture: { user_id: userA, source_name: `RLS import ${randomUUID()}` }, filter: (row) => row.source_name.startsWith('RLS import '), update: { imported_count: 1 } },
  import_rows: { fixture: { user_id: userA, batch_id: ids.importBatchId, row_number: 1, source_hash: randomUUID().replaceAll('-', '').slice(0, 32), raw_data: { fixture: true }, status: 'imported', trade_id: ids.tradingTradeId }, filter: (row) => row.batch_id === ids.importBatchId, update: { status: 'duplicate' } },
  forex_withdrawals: { fixture: { user_id: userA, account_id: ids.tradingAccountId, withdrawal_type: 'capital_return', amount: 1, currency: 'USD', request_date: '2026-12-02', reference: `RLS withdrawal ${randomUUID()}` }, filter: (row) => row.account_id === ids.tradingAccountId && row.withdrawal_type === 'capital_return', update: { notes: 'RLS update probe' } },
  account_cash_movements: { fixture: { user_id: userA, account_id: ids.tradingAccountId, movement_type: 'deposit', status: 'confirmed', amount: 1, currency: 'USD', movement_date: '2026-12-02' }, filter: (row) => row.account_id === ids.tradingAccountId && row.movement_type === 'deposit', update: { notes: 'RLS update probe' } },
  contribution_chain_links: { fixture: { user_id: userA, forex_withdrawal_id: ids.confirmedWithdrawalId, receipt_confirmed_at: new Date().toISOString() }, filter: (row) => row.forex_withdrawal_id === ids.confirmedWithdrawalId, update: { investment_transfer_id: randomUUID() } },
  investment_providers: { fixture: { user_id: userA, name: `RLS provider ${randomUUID()}`, provider_type: 'brokerage' }, update: { notes: 'RLS update probe' } },
  investment_accounts: { fixture: { user_id: userA, provider_id: ids.investmentProviderId, name: `RLS investment account ${randomUUID()}`, account_type: 'brokerage', currency: 'KES' }, update: { notes: 'RLS update probe' } },
  investment_assets: { fixture: { user_id: userA, name: `RLS investment asset ${randomUUID()}`, asset_class: 'custom', currency: 'KES' }, update: { notes: 'RLS update probe' } },
  target_allocations: { fixture: { user_id: userA, asset_class: 'custom', target_pct: 0 }, update: { target_pct: 0 } },
  investment_transactions: { fixture: { user_id: userA, investment_account_id: ids.investmentAccountId, transaction_type: 'other', transaction_date: '2026-12-02', amount: 1, currency: 'KES' }, update: { notes: 'RLS update probe' } },
  investment_valuations: { fixture: { user_id: userA, investment_account_id: ids.investmentAccountId, investment_asset_id: ids.investmentAssetId, valuation_date: '2026-12-04', amount: 1, currency: 'KES' }, update: { notes: 'RLS update probe' } },
  contribution_targets: { fixture: { user_id: userA, name: `RLS target ${randomUUID()}`, target_amount: 1, currency: 'USD', start_date: '2026-12-02', deadline: '2026-12-03', is_active: false }, update: { name: `RLS target changed ${randomUUID()}` } },
  contribution_plans: { fixture: { user_id: userA, name: `RLS plan ${randomUUID()}`, source: 'other', planned_amount: 1, currency: 'KES', start_date: '2026-12-02' }, update: { notes: 'RLS update probe' } },
  investment_contributions: { fixture: { user_id: userA, investment_tx_id: ids.investmentTransactionId, source: 'other', contribution_date: '2026-12-02', amount: 1, currency: 'KES', usd_rate: 1, amount_usd: 1, base_currency: 'KES', base_rate: 1, base_amount: 1 }, update: { amount: 2 } },
  project_milestones: { fixture: { id: ids.projectMilestoneId, user_id: userA, project_id: ids.projectId, title: `RLS project milestone ${randomUUID()}` }, filter: (row) => row.id === ids.projectMilestoneId, update: { description: 'RLS update probe' } },
  project_tasks: { fixture: { id: ids.projectTaskId, user_id: userA, project_id: ids.projectId, title: `RLS project task ${randomUUID()}`, status: 'todo' }, filter: (row) => row.id === ids.projectTaskId, update: { description: 'RLS update probe' } },
  task_dependencies: { fixture: { id: ids.taskDependencyId, user_id: userA, project_id: ids.projectId, task_id: ids.projectTaskDependencyId, depends_on_task_id: ids.projectTaskId }, filter: (row) => row.id === ids.taskDependencyId, update: { depends_on_task_id: ids.projectTaskId } },
  learning_records: { fixture: { id: ids.learningRecordId, user_id: userA, topic: `RLS learning topic ${randomUUID()}`, skill_id: ids.skillId, related_project_id: ids.projectId }, filter: (row) => row.id === ids.learningRecordId, update: { objective: 'RLS update probe' } },
  learning_sessions: { fixture: { id: ids.learningSessionId, user_id: userA, learning_record_id: ids.learningRecordId, project_id: ids.projectId, task_id: ids.projectTaskId, goal_id: ids.goalId, duration_minutes: 15 }, filter: (row) => row.id === ids.learningSessionId, update: { notes: 'RLS update probe' } },
  goal_projects: { fixture: { user_id: userA, goal_id: ids.goalId, project_id: ids.projectId }, filter: (row) => row.goal_id === ids.goalId && row.project_id === ids.projectId, update: { project_id: ids.projectId } },
  project_media: { fixture: { id: ids.projectMediaId, user_id: userA, project_id: ids.projectId, media_kind: 'screenshot', object_path: `${userA}/${ids.projectId}/rls-project.jpg`, file_name: 'rls-project.jpg', content_type: 'image/jpeg', file_size: 16 }, filter: (row) => row.id === ids.projectMediaId, update: { file_name: 'RLS update probe.jpg' } },
  })
}

const tableNames = Object.keys(tableFixtures('user', {}))
const emailA = `lifeos-rls-a-${randomUUID()}@example.test`
const emailB = `lifeos-rls-b-${randomUUID()}@example.test`
const passwordA = `Rls-${randomUUID()}-aA1!`
const passwordB = `Rls-${randomUUID()}-bB1!`
const dateOffset = (offset) => {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}
let userA
let userB
let avatarPath
let tradeMediaPath
let projectMediaPath
let documentPath
let documentId

try {
  const createdA = await admin.auth.admin.createUser({ email: emailA, password: passwordA, email_confirm: true })
  assert.ifError(createdA.error)
  userA = createdA.data.user.id
  const createdB = await admin.auth.admin.createUser({ email: emailB, password: passwordB, email_confirm: true })
  assert.ifError(createdB.error)
  userB = createdB.data.user.id

  const goalCategory = await admin.from('goal_categories').insert({ user_id: userA, name: `RLS ${randomUUID()}` }).select('id').single()
  assert.ifError(goalCategory.error)
  const activityCategory = await admin.from('activity_categories').insert({
    user_id: userA, name: `RLS ${randomUUID()}`,
    field_schema: { focus_level: { label: 'Focus level', type: 'select', options: ['deep', 'light'] } },
  }).select('id').single()
  assert.ifError(activityCategory.error)
  const rootGoal = await admin.from('goals').insert({
    user_id: userA, category_id: goalCategory.data.id, title: `RLS root ${randomUUID()}`, measure: 'manual_percentage',
  }).select('id').single()
  assert.ifError(rootGoal.error)
  const customGoal = await admin.from('goals').insert({
    user_id: userA, category_id: goalCategory.data.id, title: `RLS custom ${randomUUID()}`,
    measure: 'custom_numeric', target_value: 100, target_currency: 'USD',
  }).select('id').single()
  assert.ifError(customGoal.error)
  const financialGoal = await admin.from('goals').select('id').eq('user_id', userA).eq('measure', 'financial_amount').limit(1).single()
  assert.ifError(financialGoal.error)
  const profile = await admin.from('profiles').select('id').eq('user_id', userA).single()
  assert.ifError(profile.error)
  const skill = await admin.from('skills').insert({ user_id: userA, name: `RLS link ${randomUUID()}` }).select('id').single()
  assert.ifError(skill.error)
  const tag = await admin.from('tags').insert({ user_id: userA, name: `RLS link ${randomUUID()}` }).select('id').single()
  assert.ifError(tag.error)
  const activity = await admin.from('activities').insert({
    user_id: userA, category_id: activityCategory.data.id, title: 'RLS recurrence probe',
    activity_date: dateOffset(-2), recurrence_rule: 'RRULE:FREQ=DAILY',
    custom_fields: { focus_level: 'deep' },
  }).select('id').single()
  assert.ifError(activity.error)
  const habit = await admin.from('habits').insert({
    user_id: userA, name: `RLS habit ${randomUUID()}`, frequency: 'daily', start_date: dateOffset(-6),
  }).select('id').single()
  assert.ifError(habit.error)
  const accountRows = await admin.from('personal_accounts').insert([
    { user_id: userA, name: `RLS account one ${randomUUID()}`, account_type: 'checking', currency: 'KES' },
    { user_id: userA, name: `RLS account two ${randomUUID()}`, account_type: 'savings', currency: 'KES' },
  ]).select('id')
  assert.ifError(accountRows.error)
  const incomeSource = await admin.from('income_sources').insert({
    user_id: userA, name: `RLS income source ${randomUUID()}`, category: 'RLS category', source_type: 'other',
  }).select('id').single()
  assert.ifError(incomeSource.error)
  const asset = await admin.from('assets').insert({ user_id: userA, name: `RLS net asset ${randomUUID()}`, category: 'custom' }).select('id').single()
  assert.ifError(asset.error)
  const liability = await admin.from('liabilities').insert({ user_id: userA, name: `RLS net liability ${randomUUID()}`, category: 'other' }).select('id').single()
  assert.ifError(liability.error)

  const dynamicActivity = await admin.from('activities').select('custom_fields').eq('id', activity.data.id).single()
  assert.ifError(dynamicActivity.error)
  assert.equal(dynamicActivity.data.custom_fields.focus_level, 'deep', 'category-defined custom activity fields must persist')

  const cycleParent = await admin.from('goals').insert({
    user_id: userA, category_id: goalCategory.data.id, title: `RLS cycle parent ${randomUUID()}`,
  }).select('id').single()
  assert.ifError(cycleParent.error)
  const cycleChild = await admin.from('goals').insert({
    user_id: userA, category_id: goalCategory.data.id, title: `RLS cycle child ${randomUUID()}`,
    parent_goal_id: cycleParent.data.id,
  }).select('id').single()
  assert.ifError(cycleChild.error)
  const cycleProbe = await admin.from('goals').update({ parent_goal_id: cycleChild.data.id }).eq('id', cycleParent.data.id)
  assert.equal(cycleProbe.error?.code, '23514', 'goal hierarchy cycles must be rejected')

  const milestoneGoal = await admin.from('goals').insert({
    user_id: userA, category_id: goalCategory.data.id, title: `RLS milestone goal ${randomUUID()}`,
    measure: 'milestone_completion',
  }).select('id').single()
  assert.ifError(milestoneGoal.error)
  const milestoneRecords = await admin.from('goal_milestones').insert([
    { user_id: userA, goal_id: milestoneGoal.data.id, title: 'Milestone A', due_date: dateOffset(3) },
    { user_id: userA, goal_id: milestoneGoal.data.id, title: 'Milestone B', due_date: dateOffset(4) },
  ]).select('id')
  assert.ifError(milestoneRecords.error)
  const firstMilestone = await admin.from('goal_milestones').update({ status: 'completed' }).eq('id', milestoneRecords.data[0].id)
  assert.ifError(firstMilestone.error)
  const halfProgress = await admin.from('v_goal_progress').select('progress_pct').eq('goal_id', milestoneGoal.data.id).single()
  assert.ifError(halfProgress.error)
  assert.equal(Number(halfProgress.data.progress_pct), 50, 'milestone completion should be derived from completed milestones')
  const secondMilestone = await admin.from('goal_milestones').update({ status: 'completed' }).eq('id', milestoneRecords.data[1].id)
  assert.ifError(secondMilestone.error)
  const fullProgress = await admin.from('v_goal_progress').select('progress_pct').eq('goal_id', milestoneGoal.data.id).single()
  assert.ifError(fullProgress.error)
  assert.equal(Number(fullProgress.data.progress_pct), 100)

  const taskGoal = await admin.from('goals').insert({
    user_id: userA, category_id: goalCategory.data.id, title: `RLS task goal ${randomUUID()}`, measure: 'completed_tasks',
  }).select('id').single()
  assert.ifError(taskGoal.error)
  const linkedTask = await admin.from('goal_tasks').insert({
    user_id: userA, goal_id: taskGoal.data.id, title: 'Complete through activity',
  }).select('id').single()
  assert.ifError(linkedTask.error)
  const linkedActivity = await admin.from('activities').insert({
    user_id: userA, category_id: activityCategory.data.id, title: 'Task completion activity',
    activity_date: dateOffset(-1), goal_task_id: linkedTask.data.id,
  }).select('id').single()
  assert.ifError(linkedActivity.error)
  const linkedCompletion = await admin.from('activity_completions').insert({
    user_id: userA, activity_id: linkedActivity.data.id, occurrence_date: dateOffset(-1), status: 'completed',
  })
  assert.ifError(linkedCompletion.error)
  const completedTask = await admin.from('goal_tasks').select('status').eq('id', linkedTask.data.id).single()
  assert.ifError(completedTask.error)
  assert.equal(completedTask.data.status, 'completed', 'activity completion should update linked tasks for completed-task goals')

  const timeGoal = await admin.from('goals').insert({
    user_id: userA, category_id: goalCategory.data.id, title: `RLS time goal ${randomUUID()}`,
    measure: 'time_spent', target_value: 60,
  }).select('id').single()
  assert.ifError(timeGoal.error)
  const unrelatedTask = await admin.from('goal_tasks').insert({
    user_id: userA, goal_id: timeGoal.data.id, title: 'Task not used for time progress',
  }).select('id').single()
  assert.ifError(unrelatedTask.error)
  const timedActivity = await admin.from('activities').insert({
    user_id: userA, category_id: activityCategory.data.id, title: 'Time measurement activity',
    activity_date: dateOffset(-1), goal_task_id: unrelatedTask.data.id,
  }).select('id').single()
  assert.ifError(timedActivity.error)
  const timedCompletion = await admin.from('activity_completions').insert({
    user_id: userA, activity_id: timedActivity.data.id, occurrence_date: dateOffset(-1),
    status: 'completed', duration_minutes: 30,
  })
  assert.ifError(timedCompletion.error)
  const unchangedTask = await admin.from('goal_tasks').select('status').eq('id', unrelatedTask.data.id).single()
  assert.ifError(unchangedTask.error)
  assert.equal(unchangedTask.data.status, 'todo', 'activity completion must not count linked tasks for non-task goals')
  const timeProgress = await admin.from('v_goal_progress').select('progress_pct').eq('goal_id', timeGoal.data.id).single()
  assert.ifError(timeProgress.error)
  assert.equal(Number(timeProgress.data.progress_pct), 50, 'time-spent goals should progress from recorded occurrence minutes')

  const clientA = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } })
  const signedInA = await clientA.auth.signInWithPassword({ email: emailA, password: passwordA })
  assert.ifError(signedInA.error)
  const seededProjects = await clientA.from('projects').select('id,seed_key,name').order('seed_key')
  assert.ifError(seededProjects.error)
  assert.deepEqual(seededProjects.data.map((project) => project.name).sort(), [
    'Billionaire Trader Academy',
    'Business Management System',
    'Internal Company Communication and Issue Management System',
    'LIFEOS',
  ], 'new users receive the four requested editable project seeds')
  const lifeosProject = seededProjects.data.find((project) => project.seed_key === 'lifeos')
  assert.ok(lifeosProject, 'the LIFEOS project seed has a stable key')
  const editSeededProject = await clientA.from('projects').update({ description: 'Editable project seed acceptance check' }).eq('id', lifeosProject.id)
  assert.ifError(editSeededProject.error)
  const repeatedSeed = await clientA.rpc('ensure_user_seed')
  assert.ifError(repeatedSeed.error)
  const seededAfterRepeat = await clientA.from('projects').select('id,name,description').order('name')
  assert.ifError(seededAfterRepeat.error)
  assert.equal(seededAfterRepeat.data.length, 4, 're-seeding does not duplicate or recreate renamed project seeds')
  assert.equal(seededAfterRepeat.data.find((project) => project.id === lifeosProject.id)?.description, 'Editable project seed acceptance check',
    're-seeding preserves edits to seeded projects')
  const forbiddenOverride = await clientA.from('goals').update({ manual_progress_pct: 25 }).eq('id', financialGoal.data.id)
  assert.equal(forbiddenOverride.error?.code, '23514', 'financial progress cannot be manually overridden')
  const stage3Ids = {
    accountId: accountRows.data[0].id,
    accountId2: accountRows.data[1].id,
    incomeSourceId: incomeSource.data.id,
    assetId: asset.data.id,
    liabilityId: liability.data.id,
  }

  const tradingAccount = await clientA.from('trading_accounts').insert({
    name: `Forex acceptance ${randomUUID()}`, broker: 'Test broker', masked_identifier: '****4321',
    account_type: 'demo', currency: 'USD', initial_balance: 1000,
  }).select('id').single()
  assert.ifError(tradingAccount.error)
  const seededInstrument = await clientA.from('trading_instruments').select('id,symbol,contract_size,quote_currency')
    .eq('symbol', 'EURUSD').single()
  assert.ifError(seededInstrument.error)
  const seededStrategy = await clientA.from('trading_strategies').select('id').eq('name', 'Candle Range Theory (CRT)').single()
  assert.ifError(seededStrategy.error)
  const rateDate = dateOffset(20)
  const forexRate = await admin.from('exchange_rates').insert({
    user_id: userA, base: 'USD', quote: 'KES', rate: 130, rate_date: rateDate, source: 'manual',
  })
  assert.ifError(forexRate.error)

  const fixtureOutcomes = [10, -5, 20, -10, 0, 15, -20, 5, 10, -5, 30, -15]
  const importedRows = fixtureOutcomes.map((netPl, index) => {
    const openedDate = dateOffset(30 + index)
    return {
      account_id: tradingAccount.data.id,
      instrument_id: seededInstrument.data.id,
      strategy_id: seededStrategy.data.id,
      direction: 'buy',
      opened_at: `${openedDate}T09:00:00.000Z`,
      closed_at: `${openedDate}T10:00:00.000Z`,
      entry_price: 1.1,
      exit_price: 1.1 + netPl / 1000,
      stop_loss: 1.09,
      take_profit: null,
      lots: 0.01,
      commission: 0,
      swap: 0,
      session: 'london',
      notes: `12-trade acceptance fixture ${index + 1}`,
    }
  })
  const firstImport = await clientA.rpc('rpc_import_trades', {
    p_source_name: 'stage4-acceptance-fixture.csv', p_rows: importedRows,
  })
  assert.ifError(firstImport.error)
  assert.deepEqual(firstImport.data.imported, 12)
  assert.deepEqual(firstImport.data.duplicates, 0)
  assert.deepEqual(firstImport.data.rejected, 0)
  const duplicateImport = await clientA.rpc('rpc_import_trades', {
    p_source_name: 'stage4-acceptance-fixture.csv', p_rows: importedRows,
  })
  assert.ifError(duplicateImport.error)
  assert.deepEqual(duplicateImport.data.imported, 0, 're-importing identical rows must create no duplicate trades')
  assert.deepEqual(duplicateImport.data.duplicates, 12)
  assert.deepEqual(duplicateImport.data.rejected, 0)

  const stage4StatsBeforeDeposit = await clientA.from('v_forex_trade_stats').select('*').single()
  assert.ifError(stage4StatsBeforeDeposit.error)
  const closeTo = (actual, expected, message) => {
    assert.ok(Math.abs(Number(actual) - expected) < 0.0002, `${message}: expected ${expected}, got ${actual}`)
  }
  assert.equal(stage4StatsBeforeDeposit.data.total_trades, 12, 'closed analytics must exclude open trades')
  assert.equal(stage4StatsBeforeDeposit.data.wins, 6)
  assert.equal(stage4StatsBeforeDeposit.data.losses, 5)
  assert.equal(stage4StatsBeforeDeposit.data.breakeven, 1)
  closeTo(stage4StatsBeforeDeposit.data.win_rate_pct, 50, 'win rate')
  closeTo(stage4StatsBeforeDeposit.data.gross_profit, 90 * 130, 'gross profit converted to base currency')
  closeTo(stage4StatsBeforeDeposit.data.gross_loss, 55 * 130, 'gross loss converted to base currency')
  closeTo(stage4StatsBeforeDeposit.data.net_pl, 35 * 130, 'net P/L converted to base currency')
  closeTo(stage4StatsBeforeDeposit.data.profit_factor, 90 / 55, 'profit factor')
  closeTo(stage4StatsBeforeDeposit.data.expectancy, 35 / 12 * 130, 'expectancy')
  closeTo(stage4StatsBeforeDeposit.data.max_drawdown, 20 * 130, 'maximum drawdown')
  closeTo(stage4StatsBeforeDeposit.data.average_r, 35 / 12 / 10, 'average R multiple')
  assert.equal(stage4StatsBeforeDeposit.data.max_consecutive_wins, 2)
  assert.equal(stage4StatsBeforeDeposit.data.max_consecutive_losses, 1)

  const importedTrades = await clientA.from('forex_trades').select('id,net_pl').eq('account_id', tradingAccount.data.id).eq('status', 'closed')
  assert.ifError(importedTrades.error)
  assert.equal(importedTrades.data.length, 12)
  closeTo(importedTrades.data.reduce((sum, trade) => sum + Number(trade.net_pl), 0), 35, 'raw imported P/L')
  const importedLedger = await clientA.from('ledger_entries').select('id').eq('source_table', 'forex_trades')
  assert.ifError(importedLedger.error)
  assert.equal(importedLedger.data.length, 11, 'each non-zero imported result must post its ledger entry once')

  const depositBefore = await clientA.from('v_forex_trade_stats').select('total_trades,net_pl').single()
  assert.ifError(depositBefore.error)
  const deposit = await clientA.rpc('rpc_record_account_deposit', {
    p_account_id: tradingAccount.data.id, p_amount: 100, p_movement_date: dateOffset(0),
    p_reference: `fixture-deposit-${randomUUID()}`, p_notes: null,
  })
  assert.ifError(deposit.error)
  const depositAfter = await clientA.from('v_forex_trade_stats').select('total_trades,net_pl').single()
  assert.ifError(depositAfter.error)
  assert.deepEqual(depositAfter.data, depositBefore.data, 'trading deposits must never affect realised P/L')

  const openTrade = await clientA.from('forex_trades').insert({
    account_id: tradingAccount.data.id, instrument_id: seededInstrument.data.id,
    strategy_id: seededStrategy.data.id, direction: 'buy',
    opened_at: `${dateOffset(42)}T09:00:00.000Z`,
    entry_price: 1.1, stop_loss: 1.09, lots: 0.01,
  }).select('id').single()
  assert.ifError(openTrade.error)
  const closeOpenStats = await clientA.from('v_forex_trade_stats').select('total_trades').single()
  assert.ifError(closeOpenStats.error)
  assert.equal(closeOpenStats.data.total_trades, 12, 'open trades remain excluded from realised statistics')
  const closeTrade = await clientA.rpc('rpc_close_trade', {
    p_trade_id: openTrade.data.id, p_exit_price: 1.11, p_closed_at: `${dateOffset(43)}T10:00:00.000Z`,
    p_commission: 1, p_swap: 0,
  })
  assert.ifError(closeTrade.error)
  const closedTradeLedger = await clientA.from('ledger_entries').select('id,entry_type')
    .eq('source_table', 'forex_trades').eq('source_id', openTrade.data.id)
  assert.ifError(closedTradeLedger.error)
  assert.equal(closedTradeLedger.data.length, 2, 'closing a profitable trade posts gross profit and costs')
  const repeatedClose = await clientA.rpc('rpc_close_trade', {
    p_trade_id: openTrade.data.id, p_exit_price: 1.12, p_closed_at: `${dateOffset(43)}T11:00:00.000Z`,
    p_commission: 0, p_swap: 0,
  })
  assert.equal(repeatedClose.error?.code, '22023', 'a closed trade cannot be posted a second time')
  const unchangedClosedLedger = await clientA.from('ledger_entries').select('id')
    .eq('source_table', 'forex_trades').eq('source_id', openTrade.data.id)
  assert.ifError(unchangedClosedLedger.error)
  assert.equal(unchangedClosedLedger.data.length, 2)
  const closedTradeStats = await clientA.from('v_forex_trade_stats').select('total_trades').single()
  assert.ifError(closedTradeStats.error)
  assert.equal(closedTradeStats.data.total_trades, 13)

  const accountBalance = await clientA.from('v_trading_account_balances').select('*')
    .eq('account_id', tradingAccount.data.id).single()
  assert.ifError(accountBalance.error)
  closeTo(accountBalance.data.balance, 1144, 'account balance includes initial balance, deposit, and closed P/L')
  closeTo(accountBalance.data.realised_pl, 44, 'account realised P/L')
  assert.equal(Object.keys(accountBalance.data).some((key) => /password|credential|api.?key|secret/i.test(key)), false,
    'trading account summaries must not expose credential fields')

  const withdrawalExcess = await clientA.rpc('rpc_request_forex_withdrawal', {
    p_account_id: tradingAccount.data.id, p_amount: 45, p_withdrawal_type: 'profit',
    p_request_date: dateOffset(0), p_reference: `excess-${randomUUID()}`, p_notes: null,
  })
  assert.equal(withdrawalExcess.error?.code, '22023', 'withdrawal above server-calculated withdrawable profit must be blocked')
  const withdrawalReference = `confirmed-${randomUUID()}`
  const requestedWithdrawal = await clientA.rpc('rpc_request_forex_withdrawal', {
    p_account_id: tradingAccount.data.id, p_amount: 10, p_withdrawal_type: 'profit',
    p_request_date: dateOffset(0), p_reference: withdrawalReference, p_notes: null,
  })
  assert.ifError(requestedWithdrawal.error)
  const outOfOrderLink = await admin.from('contribution_chain_links').insert({
    user_id: userA, forex_withdrawal_id: requestedWithdrawal.data, receipt_confirmed_at: new Date().toISOString(),
  })
  assert.equal(outOfOrderLink.error?.code, '22023', 'a contribution chain cannot begin before receipt confirmation')
  const confirmedReceipt = await clientA.rpc('rpc_confirm_withdrawal_receipt', {
    p_withdrawal_id: requestedWithdrawal.data,
    p_personal_account_id: stage3Ids.accountId,
    p_received_amount: 1300,
    p_receipt_currency: 'KES',
    p_fee_amount: 0,
    p_exchange_rate: 130,
  })
  assert.ifError(confirmedReceipt.error)
  const linkedReceipt = await clientA.from('contribution_chain_links').select('id')
    .eq('forex_withdrawal_id', requestedWithdrawal.data).single()
  assert.ifError(linkedReceipt.error)
  const reusedReceipt = await admin.from('contribution_chain_links').insert({
    user_id: userA, forex_withdrawal_id: requestedWithdrawal.data, receipt_confirmed_at: new Date().toISOString(),
  })
  assert.equal(reusedReceipt.error?.code, '23505', 'a confirmed receipt cannot be reused in another chain')
  const repeatedReceipt = await clientA.rpc('rpc_confirm_withdrawal_receipt', {
    p_withdrawal_id: requestedWithdrawal.data,
    p_personal_account_id: stage3Ids.accountId,
    p_received_amount: 1300,
    p_receipt_currency: 'KES',
    p_fee_amount: 0,
    p_exchange_rate: 130,
  })
  assert.equal(repeatedReceipt.error?.code, '22023', 'receipt confirmation must follow and occur once after a request')

  const rejectedFullIdentifier = await admin.from('trading_accounts').insert({
    user_id: userA, name: `Unsafe ${randomUUID()}`, broker: 'Test broker',
    masked_identifier: '1234567890123456', account_type: 'live', currency: 'USD',
  })
  assert.equal(rejectedFullIdentifier.error?.code, '23514', 'trading accounts must reject unmasked account identifiers')

  const investmentProvider = await clientA.from('investment_providers').insert({
    name: `Stage5 provider ${randomUUID()}`, provider_type: 'brokerage',
  }).select('id').single()
  assert.ifError(investmentProvider.error)
  const investmentAccount = await clientA.from('investment_accounts').insert({
    provider_id: investmentProvider.data.id, name: `Stage5 account ${randomUUID()}`,
    account_type: 'brokerage', currency: 'KES',
  }).select('id').single()
  assert.ifError(investmentAccount.error)
  const secondInvestmentAccount = await clientA.from('investment_accounts').insert({
    provider_id: investmentProvider.data.id, name: `Stage5 account two ${randomUUID()}`,
    account_type: 'brokerage', currency: 'KES',
  }).select('id').single()
  assert.ifError(secondInvestmentAccount.error)
  const investmentAsset = await clientA.from('investment_assets').insert({
    symbol: `STG5${randomUUID().replaceAll('-', '').slice(0, 6).toUpperCase()}`,
    name: 'Stage 5 test asset', asset_class: 'nse_equity', currency: 'KES',
  }).select('id').single()
  assert.ifError(investmentAsset.error)
  const stage5LiabilityValue = await admin.from('liability_valuations').insert({
    user_id: userA, liability_id: stage3Ids.liabilityId, valuation_date: dateOffset(-1), amount: 400, currency: 'KES',
  })
  assert.ifError(stage5LiabilityValue.error)
  const todayRate = await admin.from('exchange_rates').insert([
    { user_id: userA, base: 'USD', quote: 'KES', rate: 130, rate_date: dateOffset(0), source: 'manual' },
    { user_id: userA, base: 'KES', quote: 'USD', rate: 1 / 130, rate_date: dateOffset(0), source: 'manual' },
  ])
  assert.ifError(todayRate.error)

  const allocationSeed = await clientA.from('target_allocations').select('asset_class,target_pct')
  assert.ifError(allocationSeed.error)
  assert.equal(allocationSeed.data.reduce((sum, item) => sum + Number(item.target_pct), 0), 100,
    'seed allocation percentages must total 100')
  const invalidAllocations = await clientA.rpc('rpc_set_target_allocations', {
    p_allocations: [
      { asset_class: 'nse_equity', target_pct: 31 },
      { asset_class: 'intl_equity', target_pct: 30 },
      { asset_class: 'etf', target_pct: 20 },
      { asset_class: 'money_market', target_pct: 10 },
      { asset_class: 't_bill', target_pct: 10 },
    ],
  })
  assert.equal(invalidAllocations.error?.code, '23514', 'allocation updates that do not total 100% must fail atomically')
  const allocationPayload = [
    { asset_class: 'nse_equity', target_pct: 30 },
    { asset_class: 'intl_equity', target_pct: 30 },
    { asset_class: 'etf', target_pct: 20 },
    { asset_class: 'money_market', target_pct: 10 },
    { asset_class: 't_bill', target_pct: 10 },
    ...['t_bond', 'reit', 'gold', 'commodity', 'crypto', 'custom'].map((asset_class) => ({ asset_class, target_pct: 0 })),
  ]
  const savedAllocations = await clientA.rpc('rpc_set_target_allocations', { p_allocations: allocationPayload })
  assert.ifError(savedAllocations.error)
  const allocationAfterSave = await clientA.from('target_allocations').select('asset_class,target_pct')
  assert.ifError(allocationAfterSave.error)
  assert.equal(allocationAfterSave.data.reduce((sum, item) => sum + Number(item.target_pct), 0), 100)

  const recordInvestmentTransaction = async ({
    type, amount, currency = 'KES', assetId = null, quantity = null, unitPrice = null, reference = null,
  }) => {
    const result = await clientA.rpc('rpc_record_investment_transaction', {
      p_investment_account_id: investmentAccount.data.id,
      p_transaction_type: type,
      p_amount: amount,
      p_currency: currency,
      p_transaction_date: dateOffset(0),
      p_investment_asset_id: assetId,
      p_quantity: quantity,
      p_unit_price: unitPrice,
      p_fee_amount: 0,
      p_tax_amount: 0,
      p_provider_ref: null,
      p_verification_reference: reference,
      p_notes: null,
    })
    assert.ifError(result.error)
    return result.data
  }
  const initialPortfolio = await clientA.from('v_portfolio_summary').select('contributions_usd').single()
  assert.ifError(initialPortfolio.error)
  const purchaseId = await recordInvestmentTransaction({
    type: 'buy', amount: 1000, assetId: investmentAsset.data.id, quantity: 10, unitPrice: 100,
  })
  const saleId = await recordInvestmentTransaction({
    type: 'sell', amount: 600, assetId: investmentAsset.data.id, quantity: 4, unitPrice: 150,
  })
  const investmentPosition = await clientA.from('v_investment_positions').select('quantity_held,cost_basis_base,realised_gain_base')
    .eq('investment_account_id', investmentAccount.data.id).eq('investment_asset_id', investmentAsset.data.id).single()
  assert.ifError(investmentPosition.error)
  closeTo(investmentPosition.data.quantity_held, 6, 'average-cost position quantity after buy and sell')
  closeTo(investmentPosition.data.cost_basis_base, 600, 'remaining average-cost basis')
  closeTo(investmentPosition.data.realised_gain_base, 200, 'realised gain after partial sale')
  const oversell = await clientA.rpc('rpc_record_investment_transaction', {
    p_investment_account_id: investmentAccount.data.id, p_transaction_type: 'sell',
    p_amount: 700, p_currency: 'KES', p_transaction_date: dateOffset(0),
    p_investment_asset_id: investmentAsset.data.id, p_quantity: 7, p_unit_price: 100,
    p_fee_amount: 0, p_tax_amount: 0, p_provider_ref: null, p_verification_reference: null, p_notes: null,
  })
  assert.equal(oversell.error?.code, '22023', 'selling more than held units must be rejected')
  const manualValuation = await clientA.from('investment_valuations').insert({
    user_id: userA, investment_account_id: investmentAccount.data.id,
    investment_asset_id: investmentAsset.data.id, valuation_date: dateOffset(0), amount: 960, currency: 'KES',
  })
  assert.ifError(manualValuation.error)
  const valuedPortfolio = await clientA.from('v_portfolio_summary')
    .select('market_value,unrealised_return,realised_return,contributions_usd').single()
  assert.ifError(valuedPortfolio.error)
  assert.equal(Number(valuedPortfolio.data.market_value), 960, 'manual valuation updates portfolio market value')
  assert.equal(Number(valuedPortfolio.data.unrealised_return), 360, 'unrealised return uses valuation less remaining cost basis')
  assert.equal(Number(valuedPortfolio.data.realised_return), 200, 'realised gains include partial sales')
  assert.equal(Number(valuedPortfolio.data.contributions_usd), Number(initialPortfolio.data.contributions_usd),
    'valuations and purchases using existing cash do not increase contributions')

  const assetLink = await clientA.from('assets').update({ linked_investment_account_id: investmentAccount.data.id })
    .eq('id', stage3Ids.assetId)
  assert.ifError(assetLink.error)
  const netWorthWithPortfolio = await clientA.from('v_net_worth_current')
    .select('total_assets,total_liabilities,net_worth').single()
  assert.ifError(netWorthWithPortfolio.error)
  assert.equal(Number(netWorthWithPortfolio.data.total_assets), 960, 'linked manual asset is excluded while portfolio valuation is included once')
  assert.equal(Number(netWorthWithPortfolio.data.total_liabilities), 400)
  assert.equal(Number(netWorthWithPortfolio.data.net_worth), 560)

  const internalTransferBefore = await clientA.from('investment_contributions').select('id')
  assert.ifError(internalTransferBefore.error)
  const internalTransfer = await clientA.rpc('rpc_transfer_between_investment_accounts', {
    p_from_account_id: investmentAccount.data.id,
    p_to_account_id: secondInvestmentAccount.data.id,
    p_amount: 250,
    p_currency: 'KES',
    p_transfer_date: dateOffset(0),
    p_reference: `internal-${randomUUID()}`,
    p_notes: 'Acceptance transfer',
  })
  assert.ifError(internalTransfer.error)
  const transferContribution = await clientA.rpc('rpc_confirm_contribution', {
    p_investment_tx_id: internalTransfer.data.deposit_id, p_source: 'other', p_income_transaction_id: null,
  })
  assert.equal(transferContribution.error?.code, '22023', 'internal investment-account transfers cannot count as contributions')
  const internalTransferAfter = await clientA.from('investment_contributions').select('id')
  assert.ifError(internalTransferAfter.error)
  assert.equal(internalTransferAfter.data.length, internalTransferBefore.data.length)

  const receiptDate = dateOffset(-1)
  const receiptDateRates = await admin.from('exchange_rates').insert([
    { user_id: userA, base: 'KES', quote: 'USD', rate: 1 / 130, rate_date: receiptDate, source: 'manual' },
    { user_id: userA, base: 'USD', quote: 'KES', rate: 130, rate_date: receiptDate, source: 'manual' },
  ])
  assert.ifError(receiptDateRates.error)
  const backdatedReceipt = await admin.from('forex_withdrawals')
    .update({ confirmed_at: `${receiptDate}T10:00:00+03:00` })
    .eq('id', requestedWithdrawal.data)
  assert.ifError(backdatedReceipt.error)

  const forexTransfer = await clientA.rpc('rpc_transfer_to_investment', {
    p_forex_withdrawal_id: requestedWithdrawal.data, p_investment_account_id: investmentAccount.data.id,
  })
  assert.ifError(forexTransfer.error)
  const forexContribution = await clientA.from('investment_contributions').select('id,amount_usd,investment_tx_id')
    .eq('id', forexTransfer.data.contribution_id).single()
  assert.ifError(forexContribution.error)
  closeTo(forexContribution.data.amount_usd, 10, 'Forex receipt contribution is converted at its saved receipt-date rate')
  const forexTransferDate = await clientA.from('investment_transactions')
    .select('transaction_date')
    .eq('id', forexContribution.data.investment_tx_id)
    .single()
  assert.ifError(forexTransferDate.error)
  assert.equal(forexTransferDate.data.transaction_date, receiptDate,
    'delayed investment transfers must retain the original Forex receipt date for FX conversion')
  const repeatedForexTransfer = await clientA.rpc('rpc_transfer_to_investment', {
    p_forex_withdrawal_id: requestedWithdrawal.data, p_investment_account_id: investmentAccount.data.id,
  })
  assert.equal(repeatedForexTransfer.error?.code, '23505', 'a Forex receipt can create exactly one investment contribution')

  const recordUsdContribution = async (amount) => {
    const txId = await recordInvestmentTransaction({
      type: 'deposit', amount, currency: 'USD', reference: `verified-${randomUUID()}`,
    })
    const contribution = await clientA.rpc('rpc_confirm_contribution', {
      p_investment_tx_id: txId, p_source: 'other', p_income_transaction_id: null,
    })
    assert.ifError(contribution.error)
    return txId
  }
  const progressFor = async () => {
    const result = await clientA.from('v_contribution_progress').select('target_usd,actual_usd,progress_pct').single()
    assert.ifError(result.error)
    return result.data
  }
  const aboveTargetId = await recordUsdContribution(12000)
  let contributionProgress = await progressFor()
  assert.equal(Number(contributionProgress.target_usd), 10000)
  assert.equal(Number(contributionProgress.actual_usd), 12010)
  assert.equal(Number(contributionProgress.progress_pct), 100, 'progress is capped at 100% once actual contributions reach the target')
  const reverseAboveTarget = await clientA.rpc('rpc_reverse_investment_transaction', {
    p_investment_tx_id: aboveTargetId, p_reason: 'Replace contribution acceptance amount',
  })
  assert.ifError(reverseAboveTarget.error)
  const belowTargetId = await recordUsdContribution(8500)
  contributionProgress = await progressFor()
  assert.equal(Number(contributionProgress.actual_usd), 8510)
  assert.equal(Number(contributionProgress.progress_pct), 85.1, 'sub-target contributions report actual divided by target')
  const reverseBelowTarget = await clientA.rpc('rpc_reverse_investment_transaction', {
    p_investment_tx_id: belowTargetId, p_reason: 'Replace contribution acceptance amount',
  })
  assert.ifError(reverseBelowTarget.error)
  await recordUsdContribution(6000)
  contributionProgress = await progressFor()
  assert.equal(Number(contributionProgress.actual_usd), 6010)
  assert.equal(Number(contributionProgress.progress_pct), 60.1, 'a $6,000 contribution against a $10,000 target reports 60% before other sources')

  const eurRates = await admin.from('exchange_rates').insert([
    { user_id: userA, base: 'EUR', quote: 'USD', rate: 1.1, rate_date: dateOffset(0), source: 'manual' },
    { user_id: userA, base: 'EUR', quote: 'KES', rate: 143, rate_date: dateOffset(0), source: 'manual' },
  ])
  assert.ifError(eurRates.error)
  const eurDepositId = await recordInvestmentTransaction({
    type: 'deposit', amount: 100, currency: 'EUR', reference: `eur-verified-${randomUUID()}`,
  })
  const eurContributionResult = await clientA.rpc('rpc_confirm_contribution', {
    p_investment_tx_id: eurDepositId, p_source: 'other', p_income_transaction_id: null,
  })
  assert.ifError(eurContributionResult.error)
  const eurStored = await clientA.from('investment_contributions').select('amount,currency,usd_rate,amount_usd,base_currency,base_amount')
    .eq('id', eurContributionResult.data).single()
  assert.ifError(eurStored.error)
  assert.equal(eurStored.data.currency, 'EUR')
  assert.equal(eurStored.data.base_currency, 'KES')
  assert.equal(Number(eurStored.data.amount), 100)
  assert.equal(Number(eurStored.data.base_amount), 14300)
  assert.equal(Number(eurStored.data.amount_usd), 110)
  const laterEurRate = await admin.from('exchange_rates').insert({
    user_id: userA, base: 'EUR', quote: 'USD', rate: 1.2, rate_date: dateOffset(1), source: 'manual',
  })
  assert.ifError(laterEurRate.error)
  const frozenContribution = await clientA.from('investment_contributions').select('amount_usd,usd_rate')
    .eq('id', eurContributionResult.data).single()
  assert.ifError(frozenContribution.error)
  assert.equal(Number(frozenContribution.data.amount_usd), 110, 'later FX changes cannot rewrite the recorded USD equivalent')
  assert.equal(Number(frozenContribution.data.usd_rate), 1.1)
  const connectedGoalProgress = await clientA.from('v_goal_progress').select('progress_pct,waiting_for_data_source')
    .eq('goal_id', financialGoal.data.id).single()
  assert.ifError(connectedGoalProgress.error)
  assert.equal(Number(connectedGoalProgress.data.progress_pct), 61.2,
    'the seeded financial goal must read its progress from verified contribution history')
  assert.equal(connectedGoalProgress.data.waiting_for_data_source, false)

  const reverseSale = await clientA.rpc('rpc_reverse_investment_transaction', {
    p_investment_tx_id: saleId, p_reason: 'Stage 5 reversal acceptance',
  })
  assert.ifError(reverseSale.error)
  const reversePurchase = await clientA.rpc('rpc_reverse_investment_transaction', {
    p_investment_tx_id: purchaseId, p_reason: 'Stage 5 reversal acceptance',
  })
  assert.ifError(reversePurchase.error)
  const restoredPositions = await clientA.from('v_investment_positions').select('investment_asset_id')
    .eq('investment_account_id', investmentAccount.data.id)
  assert.ifError(restoredPositions.error)
  assert.equal(restoredPositions.data.length, 0, 'reversing a sale and its purchase restores holdings to the original state')
  const netWorthAfterPositionReversal = await clientA.from('v_net_worth_current').select('total_assets,total_liabilities,net_worth').single()
  assert.ifError(netWorthAfterPositionReversal.error)
  assert.equal(Number(netWorthAfterPositionReversal.data.total_assets), 0, 'stale valuations for sold holdings do not remain in portfolio or net worth')
  assert.equal(Number(netWorthAfterPositionReversal.data.net_worth), -400)
  const clearAssetLink = await clientA.from('assets').update({ linked_investment_account_id: null }).eq('id', stage3Ids.assetId)
  assert.ifError(clearAssetLink.error)

  const stage5Ids = {
    investmentProviderId: investmentProvider.data.id,
    investmentAccountId: investmentAccount.data.id,
    secondInvestmentAccountId: secondInvestmentAccount.data.id,
    investmentAssetId: investmentAsset.data.id,
    investmentTransactionId: eurDepositId,
    investmentContributionId: eurContributionResult.data,
  }

  const stage6Project = await clientA.from('projects').insert({
    name: `Stage6 project ${randomUUID()}`, status: 'active', tech_stack: ['TypeScript', 'PostgreSQL'],
  }).select('id').single()
  assert.ifError(stage6Project.error)
  const stage6TaskGoal = await clientA.from('goals').insert({
    category_id: goalCategory.data.id, title: `Stage6 completed tasks ${randomUUID()}`, measure: 'completed_tasks', status: 'active',
  }).select('id').single()
  assert.ifError(stage6TaskGoal.error)
  const stage6TimeGoal = await clientA.from('goals').insert({
    category_id: goalCategory.data.id, title: `Stage6 learning time ${randomUUID()}`,
    measure: 'time_spent', target_value: 120, status: 'active',
  }).select('id').single()
  assert.ifError(stage6TimeGoal.error)
  const stage6GoalLinks = await clientA.from('goal_projects').insert([
    { user_id: userA, goal_id: stage6TaskGoal.data.id, project_id: stage6Project.data.id },
    { user_id: userA, goal_id: stage6TimeGoal.data.id, project_id: stage6Project.data.id },
  ])
  assert.ifError(stage6GoalLinks.error)
  const stage6SkillLink = await clientA.from('skill_projects').insert({
    user_id: userA, skill_id: skill.data.id, project_id: stage6Project.data.id,
  })
  assert.ifError(stage6SkillLink.error)
  const saveStage6Task = (taskId, title, status, estimate, dependencyIds = []) => clientA.rpc('rpc_save_project_task', {
    p_task_id: taskId,
    p_project_id: stage6Project.data.id,
    p_title: title,
    p_description: null,
    p_status: status,
    p_priority: 'medium',
    p_assignee: null,
    p_due_date: null,
    p_estimated_hours: estimate,
    p_dependency_ids: dependencyIds,
  })
  const stage6TaskOne = await saveStage6Task(null, 'Stage6 completed task', 'completed', 1)
  assert.ifError(stage6TaskOne.error)
  const stage6TaskTwo = await saveStage6Task(null, 'Stage6 active task', 'in_progress', 2, [stage6TaskOne.data])
  assert.ifError(stage6TaskTwo.error)
  const stage6Cycle = await saveStage6Task(stage6TaskOne.data, 'Stage6 completed task', 'completed', 1, [stage6TaskTwo.data])
  assert.ok(stage6Cycle.error, 'the project task RPC must reject circular dependencies')
  assert.match(stage6Cycle.error.message, /cycle/i)
  const unchangedStage6Dependencies = await clientA.from('task_dependencies').select('id')
    .eq('task_id', stage6TaskTwo.data).eq('depends_on_task_id', stage6TaskOne.data)
  assert.ifError(unchangedStage6Dependencies.error)
  assert.equal(unchangedStage6Dependencies.data.length, 1, 'a rejected cycle must roll back dependency replacements')

  const stage6OtherProject = await clientA.from('projects').insert({ name: `Stage6 other project ${randomUUID()}` }).select('id').single()
  assert.ifError(stage6OtherProject.error)
  const stage6OtherTask = await clientA.from('project_tasks').insert({
    project_id: stage6OtherProject.data.id, title: 'Cross-project dependency probe',
  }).select('id').single()
  assert.ifError(stage6OtherTask.error)
  const crossProjectDependency = await clientA.from('task_dependencies').insert({
    project_id: stage6Project.data.id, task_id: stage6TaskTwo.data, depends_on_task_id: stage6OtherTask.data.id,
  })
  assert.ok(crossProjectDependency.error, 'task dependencies must be limited to tasks in the same project')

  const stage6Milestone = await clientA.from('project_milestones').insert({
    project_id: stage6Project.data.id, title: 'Stage6 completed milestone', status: 'completed',
  }).select('id,completed_at').single()
  assert.ifError(stage6Milestone.error)
  assert.ok(stage6Milestone.data.completed_at, 'completing a milestone records its completion time')
  const stage6LearningRecord = await clientA.from('learning_records').insert({
    topic: `Stage6 learning topic ${randomUUID()}`, skill_id: skill.data.id,
    related_project_id: stage6Project.data.id, planned_hours: 4, completion_pct: 25,
  }).select('id').single()
  assert.ifError(stage6LearningRecord.error)
  const stage6Session = await clientA.from('learning_sessions').insert({
    learning_record_id: stage6LearningRecord.data.id, duration_minutes: 90, started_at: new Date().toISOString(),
  }).select('id').single()
  assert.ifError(stage6Session.error)
  const stage6LearningRollup = await clientA.from('v_learning_hours')
    .select('skill_id,project_id,duration_minutes,actual_hours').eq('session_id', stage6Session.data.id).single()
  assert.ifError(stage6LearningRollup.error)
  assert.equal(stage6LearningRollup.data.skill_id, skill.data.id, 'learning sessions roll hours up to their linked skill')
  assert.equal(stage6LearningRollup.data.project_id, stage6Project.data.id, 'learning sessions inherit their related project when no session override is set')
  assert.equal(Number(stage6LearningRollup.data.duration_minutes), 90)
  assert.equal(Number(stage6LearningRollup.data.actual_hours), 1.5)
  const stage6ProjectProgress = await clientA.from('v_project_progress').select('*')
    .eq('project_id', stage6Project.data.id).single()
  assert.ifError(stage6ProjectProgress.error)
  assert.equal(stage6ProjectProgress.data.total_tasks, 2)
  assert.equal(stage6ProjectProgress.data.completed_tasks, 1)
  assert.equal(stage6ProjectProgress.data.tasks_in_progress, 1)
  assert.equal(stage6ProjectProgress.data.completed_milestones, 1)
  assert.equal(Number(stage6ProjectProgress.data.estimated_hours), 3)
  assert.equal(Number(stage6ProjectProgress.data.actual_hours), 1.5)
  assert.equal(Number(stage6ProjectProgress.data.progress_pct), 66.7, 'project progress combines completed tasks and milestones')
  const stage6GoalTaskProgress = await clientA.from('v_goal_progress').select('progress_pct')
    .eq('goal_id', stage6TaskGoal.data.id).single()
  assert.ifError(stage6GoalTaskProgress.error)
  assert.equal(Number(stage6GoalTaskProgress.data.progress_pct), 50, 'linked project tasks contribute to completed-task goals')
  const stage6GoalTimeProgress = await clientA.from('v_goal_progress').select('progress_pct')
    .eq('goal_id', stage6TimeGoal.data.id).single()
  assert.ifError(stage6GoalTimeProgress.error)
  assert.equal(Number(stage6GoalTimeProgress.data.progress_pct), 75, 'project-linked learning sessions contribute to time-spent goals')
  const completedStage6Task = await clientA.from('project_tasks').update({ status: 'completed' })
    .eq('id', stage6TaskTwo.data).select('completed_at').single()
  assert.ifError(completedStage6Task.error)
  assert.ok(completedStage6Task.data.completed_at, 'task status changes persist and record completion')
  const completedTaskGoalProgress = await clientA.from('v_goal_progress').select('progress_pct')
    .eq('goal_id', stage6TaskGoal.data.id).single()
  assert.ifError(completedTaskGoalProgress.error)
  assert.equal(Number(completedTaskGoalProgress.data.progress_pct), 100, 'completing linked project tasks updates goal progress')
  const completedProjectProgress = await clientA.from('v_project_progress').select('completed_tasks,progress_pct')
    .eq('project_id', stage6Project.data.id).single()
  assert.ifError(completedProjectProgress.error)
  assert.equal(completedProjectProgress.data.completed_tasks, 2)
  assert.equal(Number(completedProjectProgress.data.progress_pct), 100)

  projectMediaPath = `${userA}/${stage6Project.data.id}/stage6-check.jpg`
  const projectMediaUpload = await clientA.storage.from('project-media').upload(
    projectMediaPath, Buffer.from('private project screenshot'), { contentType: 'image/jpeg', upsert: true },
  )
  assert.ifError(projectMediaUpload.error)
  const stage6Media = await clientA.from('project_media').insert({
    project_id: stage6Project.data.id, media_kind: 'screenshot', object_path: projectMediaPath,
    file_name: 'stage6-check.jpg', content_type: 'image/jpeg', file_size: 26,
  }).select('id').single()
  assert.ifError(stage6Media.error)

  const stage6Ids = {
    projectId: stage6Project.data.id,
    projectTaskId: stage6TaskOne.data,
    projectTaskDependencyId: stage6TaskTwo.data,
    taskDependencyId: unchangedStage6Dependencies.data[0].id,
    projectMilestoneId: stage6Milestone.data.id,
    learningRecordId: stage6LearningRecord.data.id,
    learningSessionId: stage6Session.data.id,
    projectMediaId: stage6Media.data.id,
    projectGoalId: stage6TaskGoal.data.id,
  }
  const stage7Ids = {
    scenarioId: randomUUID(),
    scenarioResultId: randomUUID(),
    conversationId: randomUUID(),
    messageId: randomUUID(),
    reviewId: randomUUID(),
  }

  const completeDate = dateOffset(5)
  const skippedDate = dateOffset(6)
  const completeOccurrence = await admin.from('activity_completions').insert({
    user_id: userA, activity_id: activity.data.id, occurrence_date: completeDate, status: 'completed',
  })
  assert.ifError(completeOccurrence.error)
  const skipOccurrence = await admin.from('recurrence_exceptions').insert({
    user_id: userA, activity_id: activity.data.id, occurrence_date: skippedDate, exception_type: 'skip',
  })
  assert.ifError(skipOccurrence.error)
  const skipCompleted = await admin.from('recurrence_exceptions').insert({
    user_id: userA, activity_id: activity.data.id, occurrence_date: completeDate, exception_type: 'skip',
  })
  assert.ifError(skipCompleted.error)
  const skippedCompletion = await admin.from('activity_completions').select('id').eq('activity_id', activity.data.id).eq('occurrence_date', completeDate)
  assert.ifError(skippedCompletion.error)
  assert.equal(skippedCompletion.data.length, 0, 'skipping a completed occurrence must remove its completion')
  const completeSkipped = await admin.from('activity_completions').insert({
    user_id: userA, activity_id: activity.data.id, occurrence_date: skippedDate, status: 'completed',
  })
  assert.ifError(completeSkipped.error)
  const completedSkip = await admin.from('recurrence_exceptions').select('id').eq('activity_id', activity.data.id).eq('occurrence_date', skippedDate)
  assert.ifError(completedSkip.error)
  assert.equal(completedSkip.data.length, 0, 'completing a skipped occurrence must clear its skip')

  const pause = await admin.from('habit_pauses').insert({
    user_id: userA, habit_id: habit.data.id, starts_on: dateOffset(-2), ends_on: dateOffset(-1),
  })
  assert.ifError(pause.error)
  const pausedStats = await admin.from('v_habit_stats').select('expected_7d').eq('habit_id', habit.data.id).single()
  assert.ifError(pausedStats.error)
  assert.equal(pausedStats.data.expected_7d, 5, 'paused days must be excluded from expected habit days')

  const personalEvent = await admin.from('calendar_events').insert({
    user_id: userA, title: `RLS calendar ${randomUUID()}`, starts_at: `${dateOffset(1)}T09:00:00+03:00`,
  })
  assert.ifError(personalEvent.error)
  const calendarMilestone = await admin.from('goal_milestones').insert({
    user_id: userA, goal_id: rootGoal.data.id, title: 'Calendar milestone', due_date: dateOffset(8),
  })
  assert.ifError(calendarMilestone.error)
  const calendarSources = await admin.from('v_calendar').select('source').eq('user_id', userA)
  assert.ifError(calendarSources.error)
  for (const source of ['goal_deadline', 'goal_milestone', 'activity', 'habit', 'personal_event']) {
    assert.ok(calendarSources.data.some((item) => item.source === source), `calendar should include ${source} records`)
  }

  avatarPath = `${userA}/rls-check.jpg`
  const avatarUpload = await admin.storage.from('avatars').upload(avatarPath, Buffer.from('private avatar test'), { contentType: 'image/jpeg', upsert: true })
  assert.ifError(avatarUpload.error)
  documentId = randomUUID()
  documentPath = `${userA}/${documentId}/rls-document.txt`
  const documentUpload = await admin.storage.from('documents').upload(documentPath, Buffer.from(documentContents), {
    contentType: 'text/plain', upsert: true,
  })
  assert.ifError(documentUpload.error)
  const documentBucket = await admin.storage.getBucket('documents')
  assert.ifError(documentBucket.error)
  assert.equal(documentBucket.data.public, false, 'the documents bucket must be private')

  const rlsTradingAccount = await admin.from('trading_accounts').insert({
    user_id: userA, name: `RLS linked trading account ${randomUUID()}`, broker: 'RLS broker',
    masked_identifier: '****6789', account_type: 'demo', currency: 'USD', initial_balance: 0,
  }).select('id').single()
  assert.ifError(rlsTradingAccount.error)
  const rlsInstrument = await admin.from('trading_instruments').insert({
    user_id: userA, symbol: `RLS${randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase()}`,
    base_currency: 'EUR', quote_currency: 'USD',
  }).select('id').single()
  assert.ifError(rlsInstrument.error)
  const rlsStrategy = await admin.from('trading_strategies').insert({
    user_id: userA, name: `RLS linked strategy ${randomUUID()}`,
  }).select('id').single()
  assert.ifError(rlsStrategy.error)
  const rlsTrade = await admin.from('forex_trades').insert({
    user_id: userA, account_id: rlsTradingAccount.data.id, instrument_id: rlsInstrument.data.id,
    strategy_id: rlsStrategy.data.id, direction: 'buy', entry_price: 1.1, opened_at: new Date().toISOString(),
  }).select('id').single()
  assert.ifError(rlsTrade.error)
  const rlsImportBatch = await admin.from('import_batches').insert({
    user_id: userA, source_name: `RLS linked batch ${randomUUID()}`,
  }).select('id').single()
  assert.ifError(rlsImportBatch.error)
  const rlsConfirmedWithdrawal = await admin.from('forex_withdrawals').insert({
    user_id: userA, account_id: rlsTradingAccount.data.id, withdrawal_type: 'capital_return', status: 'confirmed',
    amount: 1, currency: 'USD', request_date: dateOffset(0), receipt_account_id: stage3Ids.accountId,
    receipt_amount: 130, receipt_currency: 'KES', receipt_fee: 0, exchange_rate: 130,
    confirmed_at: new Date().toISOString(),
  }).select('id').single()
  assert.ifError(rlsConfirmedWithdrawal.error)
  tradeMediaPath = `${userA}/${rlsTrade.data.id}/rls-check.jpg`
  const tradeMediaUpload = await admin.storage.from('trade-media').upload(
    tradeMediaPath, Buffer.from('private trade screenshot'), { contentType: 'image/jpeg', upsert: true },
  )
  assert.ifError(tradeMediaUpload.error)
  const stage4Ids = {
    tradingAccountId: rlsTradingAccount.data.id,
    tradingInstrumentId: rlsInstrument.data.id,
    tradingStrategyId: rlsStrategy.data.id,
    tradingTradeId: rlsTrade.data.id,
    importBatchId: rlsImportBatch.data.id,
    confirmedWithdrawalId: rlsConfirmedWithdrawal.data.id,
  }

  const fixtures = tableFixtures(userA, {
    skillId: skill.data.id, tagId: tag.data.id, profileId: profile.data.id, projectId: stage6Ids.projectId,
    documentId, documentPath,
    ...stage7Ids,
    goalCategoryId: goalCategory.data.id, goalId: rootGoal.data.id, customGoalId: customGoal.data.id,
    activityCategoryId: activityCategory.data.id, activityId: activity.data.id, habitId: habit.data.id,
    ...stage3Ids, ...stage4Ids, ...stage5Ids, ...stage6Ids,
  })

  const stage6FixtureRows = {
    projects: admin.from('projects').select('*').eq('id', stage6Ids.projectId).single(),
    skill_projects: admin.from('skill_projects').select('*').eq('skill_id', skill.data.id).eq('project_id', stage6Ids.projectId).single(),
    project_milestones: admin.from('project_milestones').select('*').eq('id', stage6Ids.projectMilestoneId).single(),
    project_tasks: admin.from('project_tasks').select('*').eq('id', stage6Ids.projectTaskId).single(),
    task_dependencies: admin.from('task_dependencies').select('*').eq('id', stage6Ids.taskDependencyId).single(),
    learning_records: admin.from('learning_records').select('*').eq('id', stage6Ids.learningRecordId).single(),
    learning_sessions: admin.from('learning_sessions').select('*').eq('id', stage6Ids.learningSessionId).single(),
    goal_projects: admin.from('goal_projects').select('*').eq('goal_id', stage6Ids.projectGoalId).eq('project_id', stage6Ids.projectId).single(),
    project_media: admin.from('project_media').select('*').eq('id', stage6Ids.projectMediaId).single(),
  }
  for (const [table, query] of Object.entries(stage6FixtureRows)) {
    const result = await query
    assert.ifError(result.error)
    fixtures[table].row = result.data
  }

  const stage5FixtureRows = {
    investment_providers: admin.from('investment_providers').select('*').eq('id', stage5Ids.investmentProviderId).single(),
    investment_accounts: admin.from('investment_accounts').select('*').eq('id', stage5Ids.investmentAccountId).single(),
    investment_assets: admin.from('investment_assets').select('*').eq('id', stage5Ids.investmentAssetId).single(),
    target_allocations: admin.from('target_allocations').select('*').eq('user_id', userA).eq('asset_class', 'custom').single(),
    investment_transactions: admin.from('investment_transactions').select('*').eq('id', stage5Ids.investmentTransactionId).single(),
    investment_valuations: admin.from('investment_valuations').select('*').eq('investment_account_id', stage5Ids.investmentAccountId).eq('investment_asset_id', stage5Ids.investmentAssetId).limit(1).single(),
    contribution_targets: admin.from('contribution_targets').select('*').eq('user_id', userA).eq('is_active', true).single(),
    contribution_plans: admin.from('contribution_plans').select('*').eq('user_id', userA).eq('name', 'Salary contribution plan').single(),
    investment_contributions: admin.from('investment_contributions').select('*').eq('id', stage5Ids.investmentContributionId).single(),
  }
  for (const [table, query] of Object.entries(stage5FixtureRows)) {
    const result = await query
    assert.ifError(result.error)
    fixtures[table].row = result.data
  }

  for (const [table, definition] of Object.entries(fixtures)) {
    if (definition.row) continue
    const result = await admin.from(table).insert(definition.fixture).select('*').single()
    if (table === 'application_settings' || table === 'profiles' || table === 'dashboard_layouts' || table === 'exchange_rates') {
      if (result.error && result.error.code === '23505') {
        const existing = await admin.from(table).select('*').eq('user_id', userA).single()
        assert.ifError(existing.error)
        definition.row = existing.data
      } else {
        assert.ifError(result.error)
        definition.row = result.data
      }
    } else {
      assert.ifError(result.error)
      definition.row = result.data
    }
  }

  const monthlyTotals = async () => {
    const result = await clientA.from('v_income_monthly').select('earned_base,received_base')
    assert.ifError(result.error)
    return result.data.reduce((totals, row) => ({
      earned: totals.earned + Number(row.earned_base),
      received: totals.received + Number(row.received_base),
    }), { earned: 0, received: 0 })
  }
  const baseIncome = await monthlyTotals()
  const receivedReference = `stage3-received-${randomUUID()}`
  const receivedIncome = await clientA.rpc('rpc_record_income', {
    p_income_source_id: stage3Ids.incomeSourceId,
    p_stage: 'received',
    p_transaction_date: dateOffset(0),
    p_expected_date: null,
    p_amount: 1000,
    p_currency: 'KES',
    p_reference: receivedReference,
    p_notes: 'Stage 3 receipt fixture',
    p_withdrawable: true,
    p_reinvested: false,
  })
  assert.ifError(receivedIncome.error)
  const postedIncome = await clientA.from('ledger_entries').select('*').eq('source_id', receivedIncome.data)
  assert.ifError(postedIncome.error)
  assert.equal(postedIncome.data.length, 2, 'received income must append earned and received ledger entries')
  const earnedEntry = postedIncome.data.find((entry) => entry.entry_type === 'income_earned')
  const receivedEntry = postedIncome.data.find((entry) => entry.entry_type === 'income_received')
  assert.ok(earnedEntry && receivedEntry)
  const afterReceipt = await monthlyTotals()
  assert.equal(afterReceipt.earned - baseIncome.earned, 1000, 'earned income totals must match the posted source amount')
  assert.equal(afterReceipt.received - baseIncome.received, 1000, 'received income totals must match the posted source amount')

  const duplicateReference = await clientA.rpc('rpc_record_income', {
    p_income_source_id: stage3Ids.incomeSourceId,
    p_stage: 'expected',
    p_transaction_date: dateOffset(0),
    p_expected_date: dateOffset(2),
    p_amount: 10,
    p_currency: 'KES',
    p_reference: receivedReference,
    p_notes: null,
    p_withdrawable: false,
    p_reinvested: false,
  })
  assert.equal(duplicateReference.error?.code, '23505', 'duplicate source/reference pairs must be rejected')

  const forbiddenLedgerUpdate = await clientA.from('ledger_entries').update({ notes: 'must not update' }).eq('id', earnedEntry.id)
  assert.ok(forbiddenLedgerUpdate.error, 'authenticated users cannot update posted ledger rows')
  const forbiddenLedgerDelete = await clientA.from('ledger_entries').delete().eq('id', earnedEntry.id)
  assert.ok(forbiddenLedgerDelete.error, 'authenticated users cannot delete posted ledger rows')

  const transferBefore = await monthlyTotals()
  const transfer = await clientA.from('fund_transfers').insert({
    user_id: userA, from_account_id: stage3Ids.accountId, to_account_id: stage3Ids.accountId2,
    amount: 125, currency: 'KES', transferred_on: dateOffset(0), reference: `transfer-${randomUUID()}`,
  })
  assert.ifError(transfer.error)
  const transferAfter = await monthlyTotals()
  assert.deepEqual(transferAfter, transferBefore, 'internal transfers must not affect earned or received income')

  const reverseEarned = await clientA.rpc('rpc_reverse_ledger_entry', {
    p_entry_id: earnedEntry.id, p_reason: 'RLS test reversal', p_adjusted_amount: null,
  })
  assert.ifError(reverseEarned.error)
  const reverseReceived = await clientA.rpc('rpc_reverse_ledger_entry', {
    p_entry_id: receivedEntry.id, p_reason: 'RLS test reversal', p_adjusted_amount: null,
  })
  assert.ifError(reverseReceived.error)
  const afterReversal = await monthlyTotals()
  assert.equal(afterReversal.earned, baseIncome.earned, 'reversal must remove earned income from reports')
  assert.equal(afterReversal.received, baseIncome.received, 'reversal must remove received income from reports')
  const reversalHistory = await clientA.from('ledger_entries').select('id').eq('source_table', 'ledger_entries').in('source_id', [earnedEntry.id, receivedEntry.id])
  assert.ifError(reversalHistory.error)
  assert.equal(reversalHistory.data.length, 2, 'reversal history must remain visible alongside original postings')

  const adjustedReference = `stage3-adjusted-${randomUUID()}`
  const adjustedIncome = await clientA.rpc('rpc_record_income', {
    p_income_source_id: stage3Ids.incomeSourceId,
    p_stage: 'earned',
    p_transaction_date: dateOffset(0),
    p_expected_date: null,
    p_amount: 800,
    p_currency: 'KES',
    p_reference: adjustedReference,
    p_notes: null,
    p_withdrawable: false,
    p_reinvested: false,
  })
  assert.ifError(adjustedIncome.error)
  const adjustedEntry = await clientA.from('ledger_entries').select('id').eq('source_id', adjustedIncome.data).eq('entry_type', 'income_earned').single()
  assert.ifError(adjustedEntry.error)
  const adjustedCorrection = await clientA.rpc('rpc_reverse_ledger_entry', {
    p_entry_id: adjustedEntry.data.id, p_reason: 'Correct to actual amount', p_adjusted_amount: 500,
  })
  assert.ifError(adjustedCorrection.error)
  const afterAdjustment = await monthlyTotals()
  assert.equal(afterAdjustment.earned, baseIncome.earned + 500, 'reversal plus adjustment must report the corrected amount')

  const missingRate = await clientA.rpc('rpc_record_income', {
    p_income_source_id: stage3Ids.incomeSourceId,
    p_stage: 'earned',
    p_transaction_date: dateOffset(0),
    p_expected_date: null,
    p_amount: 10,
    p_currency: 'GBP',
    p_reference: `missing-rate-${randomUUID()}`,
    p_notes: null,
    p_withdrawable: false,
    p_reinvested: false,
  })
  assert.equal(missingRate.error?.code, 'P0001', 'income in another currency must fail when no applicable rate exists')

  const expectedBefore = await clientA.from('v_income_expected_vs_actual').select('expected_base').eq('month', `${dateOffset(5).slice(0, 7)}-01`).maybeSingle()
  assert.ifError(expectedBefore.error)
  const postedBeforeExpected = await monthlyTotals()
  const expectedIncome = await clientA.rpc('rpc_record_income', {
    p_income_source_id: stage3Ids.incomeSourceId,
    p_stage: 'expected',
    p_transaction_date: dateOffset(0),
    p_expected_date: dateOffset(5),
    p_amount: 50,
    p_currency: 'KES',
    p_reference: `expected-${randomUUID()}`,
    p_notes: null,
    p_withdrawable: false,
    p_reinvested: false,
  })
  assert.ifError(expectedIncome.error)
  const expectedMonth = dateOffset(5).slice(0, 7)
  const expectedReport = await clientA.from('v_income_expected_vs_actual').select('expected_base').eq('month', `${expectedMonth}-01`).single()
  assert.ifError(expectedReport.error)
  assert.equal(
    Number(expectedReport.data.expected_base) - Number(expectedBefore.data?.expected_base ?? 0),
    50,
    'expected income must appear in expected reporting',
  )
  assert.deepEqual(await monthlyTotals(), postedBeforeExpected, 'expected income must remain outside posted ledger totals')
  const receiptBeforeEarned = await clientA.rpc('rpc_mark_income_received', { p_income_transaction_id: expectedIncome.data })
  assert.equal(receiptBeforeEarned.error?.code, '22023', 'expected income cannot be marked received before it is earned')
  const earnedExpected = await clientA.rpc('rpc_mark_income_earned', {
    p_income_transaction_id: expectedIncome.data,
    p_earned_date: dateOffset(0),
  })
  assert.ifError(earnedExpected.error)
  const receivedExpected = await clientA.rpc('rpc_mark_income_received', { p_income_transaction_id: expectedIncome.data })
  assert.ifError(receivedExpected.error)
  const transitionedIncome = await clientA.from('income_transactions').select('stage').eq('id', expectedIncome.data).single()
  assert.ifError(transitionedIncome.error)
  assert.equal(transitionedIncome.data.stage, 'received', 'expected income must transition through earned before received')

  const netWorth = await clientA.from('v_net_worth_current').select('total_assets,total_liabilities,net_worth').single()
  assert.ifError(netWorth.error)
  assert.equal(Number(netWorth.data.total_assets), 1500)
  assert.equal(Number(netWorth.data.total_liabilities), 400)
  assert.equal(Number(netWorth.data.net_worth), 1100, 'net worth must equal assets minus liabilities')
  const snapshot = await clientA.rpc('rpc_take_net_worth_snapshot', { p_snapshot_date: dateOffset(0) })
  assert.ifError(snapshot.error)
  assert.equal(Number(snapshot.data.net_worth), 1100, 'snapshot RPC must persist the current net worth totals')

  const clientB = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } })
  const signedIn = await clientB.auth.signInWithPassword({ email: emailB, password: passwordB })
  assert.ifError(signedIn.error)
  assert.ok(signedIn.data.session)

  const fixturesWithRows = tableFixtures(userA, {
    skillId: skill.data.id, tagId: tag.data.id, profileId: profile.data.id, projectId: stage6Ids.projectId,
    documentId, documentPath,
    goalCategoryId: goalCategory.data.id, goalId: rootGoal.data.id, customGoalId: customGoal.data.id,
    activityCategoryId: activityCategory.data.id, activityId: activity.data.id, habitId: habit.data.id,
    ...stage3Ids, ...stage4Ids, ...stage5Ids, ...stage6Ids,
  })
  for (const [table, definition] of Object.entries(fixturesWithRows)) {
    const row = fixtures[table].row
    const queryForRow = (query) => {
      if (table === 'skill_projects') return query.eq('skill_id', row.skill_id).eq('project_id', row.project_id)
      if (table === 'goal_projects') return query.eq('goal_id', row.goal_id).eq('project_id', row.project_id)
      if (table === 'taggables') return query.eq('tag_id', row.tag_id).eq('entity_table', row.entity_table).eq('entity_id', row.entity_id)
      if (table === 'document_tags') return query.eq('document_id', row.document_id).eq('tag_id', row.tag_id)
      if (table === 'scenario_assumptions') return query.eq('scenario_id', row.scenario_id)
      return query.eq('id', row.id)
    }

    const read = await queryForRow(clientB.from(table).select('*'))
    assert.ifError(read.error)
    assert.equal(read.data.length, 0, `${table}: user B must not read user A's row`)

    const update = await queryForRow(clientB.from(table).update(definition.update).select('*'))
    if (['ledger_entries','income_transactions','net_worth_snapshots','import_batches','import_rows','forex_withdrawals','account_cash_movements','contribution_chain_links','investment_transactions','investment_contributions'].includes(table)) {
      assert.ok(update.error || update.data.length === 0, `${table}: user B must not update user A's row`)
    } else {
      assert.ifError(update.error)
      assert.equal(update.data.length, 0, `${table}: user B must not update user A's row`)
    }

    const remove = await queryForRow(clientB.from(table).delete().select('*'))
    if (['ledger_entries','income_transactions','net_worth_snapshots','import_batches','import_rows','forex_withdrawals','account_cash_movements','contribution_chain_links','investment_transactions','investment_contributions'].includes(table)) {
      assert.ok(remove.error || remove.data.length === 0, `${table}: user B must not delete user A's row`)
    } else {
      assert.ifError(remove.error)
      assert.equal(remove.data.length, 0, `${table}: user B must not delete user A's row`)
    }

    const insertPayload = { ...definition.fixture, user_id: userA }
    for (const key of ['name','title','institution','employer','integration']) {
      if (typeof insertPayload[key] === 'string') insertPayload[key] += ` ${randomUUID()}`
    }
    if (table === 'skill_projects') insertPayload.project_id = randomUUID()
    if (table === 'taggables') insertPayload.entity_id = randomUUID()
    if (table === 'exchange_rates') insertPayload.rate_date = '2026-01-02'
    if (table === 'fund_transfers') insertPayload.to_account_id = stage3Ids.accountId2
    if (table === 'asset_valuations') insertPayload.valuation_date = dateOffset(-2)
    if (table === 'liability_valuations') insertPayload.valuation_date = dateOffset(-2)
    if (table === 'net_worth_snapshots') insertPayload.snapshot_date = '2026-12-03'
    const insert = await clientB.from(table).insert(insertPayload).select('*')
    assert.ok(insert.error, `${table}: user B must not insert a row owned by user A`)
    assert.ok(['42501','23503','23505'].includes(insert.error.code), `${table}: expected access, ownership, or uniqueness rejection, got ${insert.error.code}`)
  }

  const ownerDocumentRead = await clientA.storage.from('documents').download(documentPath)
  assert.ifError(ownerDocumentRead.error)
  const foreignDocumentRead = await clientB.storage.from('documents').download(documentPath)
  assert.ok(foreignDocumentRead.error, 'User B must not download a document in user A storage')
  const foreignDocumentUpload = await clientB.storage.from('documents').upload(
    `${userA}/${randomUUID()}/foreign.txt`, Buffer.from('blocked'), { contentType: 'text/plain' },
  )
  assert.ok(foreignDocumentUpload.error, 'User B must not upload to user A storage paths')
  const anonymousDocumentRead = await createClient(url, anonKey).storage.from('documents').download(documentPath)
  assert.ok(anonymousDocumentRead.error, 'Anonymous users must not download private documents')

  const userBProfile = await admin.from('profiles').select('id').eq('user_id', userB).single()
  assert.ifError(userBProfile.error)
  const foreignEntityLink = await clientA.from('document_links').insert({
    user_id: userA, document_id: documentId, entity_table: 'profiles', entity_id: userBProfile.data.id,
  })
  assert.ok(foreignEntityLink.error, 'A document must not link to another user’s record')
  const foreignDocumentLink = await clientB.from('document_links').insert({
    user_id: userB, document_id: documentId, entity_table: 'profiles', entity_id: userBProfile.data.id,
  })
  assert.ok(foreignDocumentLink.error, 'A user must not link another user’s document')

  const exportA = await clientA.rpc('rpc_export_user_data')
  assert.ifError(exportA.error)
  assert.ok(exportA.data.documents.some((row) => row.id === documentId && row.user_id === userA),
    'the account export includes the caller’s document metadata')
  assert.ok(Object.values(exportA.data).flat().every((row) => !row.user_id || row.user_id === userA),
    'the account export includes only the caller’s rows')
  const exportB = await clientB.rpc('rpc_export_user_data')
  assert.ifError(exportB.error)
  assert.equal(exportB.data.documents.length, 0, 'another user’s export must not contain user A documents')

  const documentSignedUrl = await clientA.storage.from('documents').createSignedUrl(documentPath, 60)
  assert.ifError(documentSignedUrl.error)
  const signedDocumentResponse = await fetch(documentSignedUrl.data.signedUrl)
  assert.equal(signedDocumentResponse.status, 200, 'a valid short-lived signed URL allows document download')
  const expiringDocumentUrl = await clientA.storage.from('documents').createSignedUrl(documentPath, 1)
  assert.ifError(expiringDocumentUrl.error)
  await new Promise((resolve) => setTimeout(resolve, 2100))
  const expiredDocumentResponse = await fetch(expiringDocumentUrl.data.signedUrl)
  assert.notEqual(expiredDocumentResponse.status, 200, 'a one-second signed URL expires')

  const postedIncomeLink = await clientA.from('document_links').insert({
    user_id: userA, document_id: documentId, entity_table: 'income_transactions', entity_id: receivedExpected.data,
  })
  assert.ifError(postedIncomeLink.error)
  const hasPostedFinancialLink = await clientA.rpc('fn_document_has_posted_financial_links', { p_document_id: documentId })
  assert.ifError(hasPostedFinancialLink.error)
  assert.equal(hasPostedFinancialLink.data, true, 'posted financial attachments are detected')
  const blockedDocumentDelete = await clientA.from('documents').delete().eq('id', documentId)
  assert.ok(blockedDocumentDelete.error, 'a document linked to posted income cannot be hard-deleted')
  const archivePostedDocument = await clientA.from('documents').update({ archived_at: new Date().toISOString() }).eq('id', documentId)
  assert.ifError(archivePostedDocument.error)

  const unsupportedMime = await clientA.from('documents').insert({
    user_id: userA, name: 'unsupported.bin', category: 'other',
    storage_path: `${userA}/${randomUUID()}/unsupported.bin`, mime_type: 'application/octet-stream',
    size_bytes: 10, checksum: documentChecksum,
  })
  assert.equal(unsupportedMime.error?.code, '23514', 'document MIME types are constrained by the allow-list')
  const oversizedDocument = await clientA.from('documents').insert({
    user_id: userA, name: 'oversized.pdf', category: 'other',
    storage_path: `${userA}/${randomUUID()}/oversized.pdf`, mime_type: 'application/pdf',
    size_bytes: 20 * 1024 * 1024 + 1, checksum: documentChecksum,
  })
  assert.equal(oversizedDocument.error?.code, '23514', 'document sizes are capped at 20 MB')

  const forecastPurchase = await recordInvestmentTransaction({
    type: 'buy', amount: 1000, assetId: investmentAsset.data.id, quantity: 10, unitPrice: 100,
  })
  assert.ok(forecastPurchase)
  const forecastValuation = await clientA.from('investment_valuations').insert({
    user_id: userA, investment_account_id: investmentAccount.data.id,
    investment_asset_id: investmentAsset.data.id, valuation_date: dateOffset(-1), amount: 1100, currency: 'KES',
  })
  assert.ifError(forecastValuation.error)
  const actualContributions = await clientA.from('investment_contributions')
    .select('amount_usd').eq('status', 'confirmed')
  assert.ifError(actualContributions.error)
  const actualContributionTotal = actualContributions.data.reduce((sum, row) => sum + Number(row.amount_usd), 0)
  const actualPortfolio = await clientA.from('v_portfolio_summary').select('market_value').single()
  assert.ifError(actualPortfolio.error)

  const forecastAssumptions = {
    monthly_salary_contribution_usd: 100,
    annual_contribution_increase_pct: 0,
    monthly_forex_withdrawals_usd: 0,
    monthly_software_income_usd: 0,
    monthly_freelance_income_usd: 0,
    monthly_other_income_usd: 0,
    fx_path: [130],
    annual_fees_pct: 0,
    annual_inflation_pct: 0,
  }
  const saveForecastAssumptions = (annualReturn) => clientA.from('scenario_assumptions')
    .update({ ...forecastAssumptions, annual_return_pct: annualReturn })
    .eq('scenario_id', stage7Ids.scenarioId)
  const zeroReturnSave = await saveForecastAssumptions(0)
  assert.ifError(zeroReturnSave.error)
  const zeroReturnRun = await clientA.rpc('rpc_run_scenario', { p_scenario_id: stage7Ids.scenarioId })
  assert.ifError(zeroReturnRun.error)
  const highReturnSave = await saveForecastAssumptions(50)
  assert.ifError(highReturnSave.error)
  const highReturnRun = await clientA.rpc('rpc_run_scenario', { p_scenario_id: stage7Ids.scenarioId })
  assert.ifError(highReturnRun.error)
  assert.equal(Number(zeroReturnRun.data.result.starting_values.current_contributions_usd), actualContributionTotal,
    'scenario contribution starting value is read from confirmed records')
  assert.equal(Number(zeroReturnRun.data.result.starting_values.current_portfolio_value_base), Number(actualPortfolio.data.market_value),
    'scenario portfolio starting value is read from current investment valuations')
  assert.deepEqual(highReturnRun.data.result.contribution_series, zeroReturnRun.data.result.contribution_series,
    'changing only return assumptions does not change contribution projections')
  assert.deepEqual(highReturnRun.data.result.milestones, zeroReturnRun.data.result.milestones,
    'changing only return assumptions does not change contribution milestones')
  assert.notDeepEqual(highReturnRun.data.result.portfolio_series, zeroReturnRun.data.result.portfolio_series,
    'changing return assumptions changes the separate portfolio projection')
  assert.equal(Number(zeroReturnRun.data.result.contribution_series[1].monthly_contribution_usd), 100)

  const foreignScenarioRun = await clientB.rpc('rpc_run_scenario', { p_scenario_id: stage7Ids.scenarioId })
  assert.ok(foreignScenarioRun.error, 'a caller cannot run another user’s scenario')
  const aiViews = [
    'v_ai_income_monthly', 'v_ai_contributions', 'v_ai_portfolio_summary', 'v_ai_net_worth',
    'v_ai_net_worth_history', 'v_ai_forex_monthly', 'v_ai_forex_stats', 'v_ai_learning_hours',
    'v_ai_project_progress', 'v_ai_goal_progress', 'v_ai_activity_monthly', 'v_ai_habit_monthly',
    'v_ai_scenario_results',
  ]
  for (const view of aiViews) {
    const ownerRows = await clientA.from(view).select('user_id').limit(100)
    assert.ifError(ownerRows.error)
    assert.ok(ownerRows.data.every((row) => row.user_id === userA), `${view}: owner reads only their own rows`)
    const foreignRows = await clientB.from(view).select('user_id').limit(100)
    assert.ifError(foreignRows.error)
    assert.ok(foreignRows.data.every((row) => row.user_id === userB), `${view}: user B cannot read user A rows`)
  }

  const rateTableRead = await clientA.from('ai_rate_limits').select('*')
  assert.ok(rateTableRead.error, 'AI rate-limit state is not directly readable by users')
  const anonymousRateLimit = await createClient(url, anonKey).rpc('rpc_consume_ai_rate_limit')
  assert.ok(anonymousRateLimit.error, 'anonymous callers cannot consume authenticated AI rate limits')
  for (let request = 1; request <= 20; request += 1) {
    const allowed = await clientA.rpc('rpc_consume_ai_rate_limit')
    assert.ifError(allowed.error)
    assert.equal(allowed.data, true, `AI request ${request} remains within the hourly limit`)
  }
  const rateLimited = await clientA.rpc('rpc_consume_ai_rate_limit')
  assert.ifError(rateLimited.error)
  assert.equal(rateLimited.data, false, 'the 21st request in one hour is rejected')

  const anon = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } })
  for (const table of tableNames) {
    const result = await anon.from(table).select('*').eq('user_id', userA)
    assert.ok(result.error || result.data.length === 0, `${table}: anonymous access must not reveal user A's rows`)
  }
  const anonymousAvatarRead = await anon.storage.from('avatars').download(avatarPath)
  assert.ok(anonymousAvatarRead.error, 'Anonymous users must not download avatars')
  const anonymousTradeMediaRead = await anon.storage.from('trade-media').download(tradeMediaPath)
  assert.ok(anonymousTradeMediaRead.error, 'Anonymous users must not download private trade media')
  const anonymousProjectMediaRead = await anon.storage.from('project-media').download(projectMediaPath)
  assert.ok(anonymousProjectMediaRead.error, 'Anonymous users must not download private project media')
  const avatarRead = await clientB.storage.from('avatars').download(avatarPath)
  assert.ok(avatarRead.error, 'User B must not download user A avatar')
  const tradeMediaRead = await clientB.storage.from('trade-media').download(tradeMediaPath)
  assert.ok(tradeMediaRead.error, 'User B must not download user A trade media')
  const projectMediaRead = await clientB.storage.from('project-media').download(projectMediaPath)
  assert.ok(projectMediaRead.error, 'User B must not download user A project media')
  const foreignUpload = await clientB.storage.from('avatars').upload(`${userA}/bypass-check.jpg`, Buffer.from('blocked'), { contentType: 'image/jpeg' })
  assert.ok(foreignUpload.error, 'User B must not upload into user A avatar folder')
  const foreignTradeUpload = await clientB.storage.from('trade-media').upload(
    `${userA}/${stage4Ids.tradingTradeId}/bypass-check.jpg`, Buffer.from('blocked'), { contentType: 'image/jpeg' },
  )
  assert.ok(foreignTradeUpload.error, 'User B must not upload into user A trade-media folder')
  const foreignProjectUpload = await clientB.storage.from('project-media').upload(
    `${userA}/${stage6Ids.projectId}/bypass-check.jpg`, Buffer.from('blocked'), { contentType: 'image/jpeg' },
  )
  assert.ok(foreignProjectUpload.error, 'User B must not upload into user A project-media folder')
  const avatarCleanup = await admin.storage.from('avatars').remove([avatarPath])
  assert.ifError(avatarCleanup.error)
} finally {
  if (avatarPath) {
    const cleanup = await admin.storage.from('avatars').remove([avatarPath])
    if (cleanup.error) console.error(`Avatar test cleanup failed: ${cleanup.error.message}`)
  }
  if (tradeMediaPath) {
    const cleanup = await admin.storage.from('trade-media').remove([tradeMediaPath])
    if (cleanup.error) console.error(`Trade media test cleanup failed: ${cleanup.error.message}`)
  }
  if (projectMediaPath) {
    const cleanup = await admin.storage.from('project-media').remove([projectMediaPath])
    if (cleanup.error) console.error(`Project media test cleanup failed: ${cleanup.error.message}`)
  }
  if (documentPath) {
    const cleanup = await admin.storage.from('documents').remove([documentPath])
    if (cleanup.error) console.error(`Document test cleanup failed: ${cleanup.error.message}`)
  }
  if (userA) {
    const linkCleanup = await admin.from('document_links').delete().eq('user_id', userA)
    if (linkCleanup.error) console.error(`Document link test cleanup failed: ${linkCleanup.error.message}`)
    const cleanup = await admin.auth.admin.deleteUser(userA)
    if (cleanup.error) console.error(`Test user A cleanup failed: ${cleanup.error.message}`)
  }
  if (userB) {
    const cleanup = await admin.auth.admin.deleteUser(userB)
    if (cleanup.error) console.error(`Test user B cleanup failed: ${cleanup.error.message}`)
  }
}

console.log(`RLS coverage configured for ${tableNames.length} tables.`)
