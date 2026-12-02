import { createClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const url = process.env.SUPABASE_URL
const anonKey = process.env.SUPABASE_ANON_KEY
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!url || !anonKey || !serviceRoleKey) {
  throw new Error('Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY for a disposable local Supabase project.')
}

const admin = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
const tableFixtures = (userA, ids) => ({
  application_settings: { fixture: { user_id: userA, theme: 'dark', base_currency: 'KES', timezone: 'Africa/Nairobi' }, filter: (row) => row.user_id === userA, update: { theme: 'light' } },
  profiles: { fixture: { user_id: userA, full_legal_name: 'RLS test profile' }, filter: (row) => row.user_id === userA, update: { preferred_name: 'RLS update probe' } },
  education: { fixture: { user_id: userA, institution: `RLS ${randomUUID()}` }, filter: (row) => row.id === row.id, update: { institution: 'RLS update probe' } },
  employment_history: { fixture: { user_id: userA, employer: `RLS ${randomUUID()}` }, filter: (row) => row.employer.startsWith('RLS '), update: { department: 'RLS update probe' } },
  skills: { fixture: { user_id: userA, name: `RLS ${randomUUID()}`, learning_status: 'unset' }, filter: (row) => row.name.startsWith('RLS '), update: { category: 'RLS update probe' } },
  skill_projects: { fixture: { user_id: userA, skill_id: ids.skillId, project_id: ids.projectId }, filter: (row) => row.skill_id === ids.skillId && row.project_id === ids.projectId, update: { project_id: randomUUID() } },
  certifications: { fixture: { user_id: userA, name: `RLS ${randomUUID()}` }, filter: (row) => row.name.startsWith('RLS '), update: { issuer: 'RLS update probe' } },
  book_records: { fixture: { user_id: userA, title: `RLS ${randomUUID()}` }, filter: (row) => row.title.startsWith('RLS '), update: { author: 'RLS update probe' } },
  learning_resources: { fixture: { user_id: userA, type: 'other', title: `RLS ${randomUUID()}` }, filter: (row) => row.title.startsWith('RLS '), update: { provider: 'RLS update probe' } },
  documents: { fixture: { user_id: userA, name: `RLS ${randomUUID()}` }, filter: (row) => row.name.startsWith('RLS '), update: { description: 'RLS update probe' } },
  tags: { fixture: { user_id: userA, name: `RLS ${randomUUID()}` }, filter: (row) => row.name.startsWith('RLS '), update: { name: `RLS changed ${randomUUID()}` } },
  taggables: { fixture: { user_id: userA, tag_id: ids.tagId, entity_table: 'profiles', entity_id: ids.profileId }, filter: (row) => row.tag_id === ids.tagId && row.entity_id === ids.profileId, update: { entity_id: randomUUID() } },
  exchange_rates: { fixture: { user_id: userA, base: 'KES', quote: 'USD', rate: '1.00000000', rate_date: '2026-01-01', source: 'manual' }, filter: (row) => row.user_id === userA, update: { rate: '2.00000000' } },
  integration_status: { fixture: { user_id: userA, integration: `rls-${randomUUID()}`, status: 'not_configured' }, filter: (row) => row.integration.startsWith('rls-'), update: { status: 'manual' } },
  dashboard_layouts: { fixture: { user_id: userA, layout: [] }, filter: (row) => row.user_id === userA, update: { layout: [{ id: 'rls-probe', visible: true }] } },
  audit_logs: { fixture: { user_id: userA, table_name: 'rls_test', action: 'insert' }, filter: (row) => row.table_name === 'rls_test', update: { action: 'update' } },
  notifications: { fixture: { user_id: userA, title: `RLS ${randomUUID()}` }, filter: (row) => row.title.startsWith('RLS '), update: { read_at: new Date().toISOString() } },
  notification_rules: { fixture: { user_id: userA, name: `RLS ${randomUUID()}` }, filter: (row) => row.name.startsWith('RLS '), update: { enabled: false } },
  goal_categories: { fixture: { user_id: userA, name: `RLS ${randomUUID()}` }, filter: (row) => row.name.startsWith('RLS '), update: { colour: '#000000' } },
  activity_categories: { fixture: { user_id: userA, name: `RLS ${randomUUID()}` }, filter: (row) => row.name.startsWith('RLS '), update: { colour: '#000000' } },
  income_category_lookup: { fixture: { user_id: userA, name: `RLS ${randomUUID()}` }, filter: (row) => row.name.startsWith('RLS '), update: { is_system: false } },
})

const tableNames = Object.keys(tableFixtures('user', {}))
const emailA = `lifeos-rls-a-${randomUUID()}@example.test`
const emailB = `lifeos-rls-b-${randomUUID()}@example.test`
const passwordA = `Rls-${randomUUID()}-aA1!`
const passwordB = `Rls-${randomUUID()}-bB1!`
let userA
let userB
let avatarPath

try {
  const createdA = await admin.auth.admin.createUser({ email: emailA, password: passwordA, email_confirm: true })
  assert.ifError(createdA.error)
  userA = createdA.data.user.id
  const createdB = await admin.auth.admin.createUser({ email: emailB, password: passwordB, email_confirm: true })
  assert.ifError(createdB.error)
  userB = createdB.data.user.id

  const profile = await admin.from('profiles').select('id').eq('user_id', userA).single()
  assert.ifError(profile.error)
  const skill = await admin.from('skills').insert({ user_id: userA, name: `RLS link ${randomUUID()}` }).select('id').single()
  assert.ifError(skill.error)
  const tag = await admin.from('tags').insert({ user_id: userA, name: `RLS link ${randomUUID()}` }).select('id').single()
  assert.ifError(tag.error)
  const fixtures = tableFixtures(userA, { skillId: skill.data.id, tagId: tag.data.id, profileId: profile.data.id, projectId: randomUUID() })

  for (const [table, definition] of Object.entries(fixtures)) {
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

  const clientB = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } })
  const signedIn = await clientB.auth.signInWithPassword({ email: emailB, password: passwordB })
  assert.ifError(signedIn.error)
  assert.ok(signedIn.data.session)

  const fixturesWithRows = tableFixtures(userA, { skillId: skill.data.id, tagId: tag.data.id, profileId: profile.data.id, projectId: randomUUID() })
  for (const [table, definition] of Object.entries(fixturesWithRows)) {
    const row = fixtures[table].row
    const queryForRow = (query) => {
      if (table === 'skill_projects') return query.eq('skill_id', row.skill_id).eq('project_id', row.project_id)
      if (table === 'taggables') return query.eq('tag_id', row.tag_id).eq('entity_table', row.entity_table).eq('entity_id', row.entity_id)
      return query.eq('id', row.id)
    }

    const read = await queryForRow(clientB.from(table).select('*'))
    assert.ifError(read.error)
    assert.equal(read.data.length, 0, `${table}: user B must not read user A's row`)

    const update = await queryForRow(clientB.from(table).update(definition.update).select('*'))
    assert.ifError(update.error)
    assert.equal(update.data.length, 0, `${table}: user B must not update user A's row`)

    const remove = await queryForRow(clientB.from(table).delete().select('*'))
    assert.ifError(remove.error)
    assert.equal(remove.data.length, 0, `${table}: user B must not delete user A's row`)

    const insertPayload = { ...definition.fixture, user_id: userA }
    for (const key of ['name','title','institution','employer','integration']) {
      if (typeof insertPayload[key] === 'string') insertPayload[key] += ` ${randomUUID()}`
    }
    if (table === 'skill_projects') insertPayload.project_id = randomUUID()
    if (table === 'taggables') insertPayload.entity_id = randomUUID()
    if (table === 'exchange_rates') insertPayload.rate_date = '2026-01-02'
    const insert = await clientB.from(table).insert(insertPayload).select('*')
    assert.ok(insert.error, `${table}: user B must not insert a row owned by user A`)
    assert.ok(['42501','23505'].includes(insert.error.code), `${table}: expected RLS or uniqueness rejection, got ${insert.error.code}`)
  }

  const anon = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } })
  for (const table of tableNames) {
    const result = await anon.from(table).select('*').eq('user_id', userA)
    assert.ok(result.error || result.data.length === 0, `${table}: anonymous access must not reveal user A's rows`)
  }
  const anonymousAvatarRead = await anon.storage.from('avatars').download(avatarPath)
  assert.ok(anonymousAvatarRead.error, 'Anonymous users must not download avatars')

  avatarPath = `${userA}/rls-check.jpg`
  const avatarUpload = await admin.storage.from('avatars').upload(avatarPath, Buffer.from('private avatar test'), { contentType: 'image/jpeg', upsert: true })
  assert.ifError(avatarUpload.error)
  const avatarRead = await clientB.storage.from('avatars').download(avatarPath)
  assert.ok(avatarRead.error, 'User B must not download user A avatar')
  const foreignUpload = await clientB.storage.from('avatars').upload(`${userA}/bypass-check.jpg`, Buffer.from('blocked'), { contentType: 'image/jpeg' })
  assert.ok(foreignUpload.error, 'User B must not upload into user A avatar folder')
  const avatarCleanup = await admin.storage.from('avatars').remove([avatarPath])
  assert.ifError(avatarCleanup.error)
} finally {
  if (avatarPath) {
    const cleanup = await admin.storage.from('avatars').remove([avatarPath])
    if (cleanup.error) console.error(`Avatar test cleanup failed: ${cleanup.error.message}`)
  }
  if (userA) {
    const cleanup = await admin.auth.admin.deleteUser(userA)
    if (cleanup.error) console.error(`Test user A cleanup failed: ${cleanup.error.message}`)
  }
  if (userB) {
    const cleanup = await admin.auth.admin.deleteUser(userB)
    if (cleanup.error) console.error(`Test user B cleanup failed: ${cleanup.error.message}`)
  }
}

console.log(`RLS coverage configured for ${tableNames.length} tables.`)
