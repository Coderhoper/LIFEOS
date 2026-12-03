import { useCallback, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Command } from 'cmdk'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../integrations/supabase/client'
import { useAuth } from '../auth/AuthContext'

export function GlobalSearch() {
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState('')
  const navigate = useNavigate()
  const { session } = useAuth()
  const results = useQuery({
    queryKey: ['global-search', session?.user.id, term],
    enabled: Boolean(supabase && session && term.trim().length >= 2),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const pattern = `%${term.trim().replaceAll('%', '\\%').replaceAll('_', '\\_')}%`
      const [names, headlines, emails, preferred, locations, skills, goals, activities, incomeSources, assets, transactions, forexTrades, forexInstruments, investmentNames, investmentSymbols, projects, documents, documentDescriptions] = await Promise.all([
        supabase.from('profiles').select('id,full_legal_name,headline').ilike('full_legal_name', pattern).limit(5),
        supabase.from('profiles').select('id,full_legal_name,headline').ilike('headline', pattern).limit(5),
        supabase.from('profiles').select('id,full_legal_name,headline').ilike('email', pattern).limit(5),
        supabase.from('profiles').select('id,full_legal_name,headline').ilike('preferred_name', pattern).limit(5),
        supabase.from('profiles').select('id,full_legal_name,headline').ilike('location', pattern).limit(5),
        supabase.from('skills').select('id,name,category').ilike('name', pattern).limit(10),
        supabase.from('goals').select('id,title,status').ilike('title', pattern).limit(10),
        supabase.from('activities').select('id,title,activity_date').ilike('title', pattern).neq('status', 'cancelled').limit(10),
        supabase.from('income_sources').select('id,name,category').ilike('name', pattern).limit(10),
        supabase.from('assets').select('id,name,category').ilike('name', pattern).limit(10),
        supabase.from('income_transactions').select('id,reference,transaction_date,stage').ilike('reference', pattern).limit(10),
        supabase.from('forex_trades').select('id,notes,status,opened_at,instrument_id').ilike('notes', pattern).limit(10),
        supabase.from('trading_instruments').select('id,symbol').ilike('symbol', pattern).limit(10),
        supabase.from('investment_assets').select('id,name,symbol,asset_class').ilike('name', pattern).limit(10),
        supabase.from('investment_assets').select('id,name,symbol,asset_class').ilike('symbol', pattern).limit(10),
        supabase.from('projects').select('id,name,status').ilike('name', pattern).limit(10),
        supabase.from('documents').select('id,name,category,description,archived_at').ilike('name', pattern).limit(10),
        supabase.from('documents').select('id,name,category,description,archived_at').ilike('description', pattern).limit(10),
      ])
      for (const result of [names, headlines, emails, preferred, locations]) {
        if (result.error) throw result.error
      }
      if (skills.error) throw skills.error
      if (goals.error) throw goals.error
      if (activities.error) throw activities.error
      if (incomeSources.error) throw incomeSources.error
      if (assets.error) throw assets.error
      if (transactions.error) throw transactions.error
      if (forexTrades.error) throw forexTrades.error
      if (forexInstruments.error) throw forexInstruments.error
      if (investmentNames.error) throw investmentNames.error
      if (investmentSymbols.error) throw investmentSymbols.error
      if (projects.error) throw projects.error
      if (documents.error) throw documents.error
      if (documentDescriptions.error) throw documentDescriptions.error
      const matchingInstrumentIds = (forexInstruments.data ?? []).map((instrument) => instrument.id)
      const matchingTrades = matchingInstrumentIds.length
        ? await supabase.from('forex_trades').select('id,notes,status,opened_at,instrument_id')
          .in('instrument_id', matchingInstrumentIds).limit(10)
        : { data: [], error: null }
      if (matchingTrades.error) throw matchingTrades.error
      const instrumentsById = new Map((forexInstruments.data ?? []).map((instrument) => [instrument.id, instrument.symbol]))
      const allTrades = [...(forexTrades.data ?? []), ...(matchingTrades.data ?? [])]
      const profileRows = [...(names.data ?? []), ...(headlines.data ?? []), ...(emails.data ?? []), ...(preferred.data ?? []), ...(locations.data ?? [])]
      return {
        profiles: [...new Map(profileRows.map((profile) => [profile.id, profile])).values()] as Array<{ id: string; full_legal_name: string; headline: string | null }>,
        skills: (skills.data ?? []) as Array<{ id: string; name: string; category: string | null }>,
        goals: (goals.data ?? []) as Array<{ id: string; title: string; status: string }>,
        activities: (activities.data ?? []) as Array<{ id: string; title: string; activity_date: string }>,
        incomeSources: (incomeSources.data ?? []) as Array<{ id: string; name: string; category: string }>,
        assets: (assets.data ?? []) as Array<{ id: string; name: string; category: string }>,
        transactions: (transactions.data ?? []) as Array<{ id: string; reference: string | null; transaction_date: string; stage: string }>,
        forexTrades: [...new Map(allTrades.map((trade) => [trade.id, trade])).values()].map((trade) => ({
          ...trade,
          symbol: instrumentsById.get(trade.instrument_id) ?? 'Trade',
        })) as Array<{ id: string; notes: string | null; status: string; opened_at: string; instrument_id: string; symbol: string }>,
        investmentAssets: [...new Map([...(investmentNames.data ?? []), ...(investmentSymbols.data ?? [])].map((asset) => [asset.id, asset])).values()] as Array<{ id: string; name: string; symbol: string | null; asset_class: string }>,
        projects: (projects.data ?? []) as Array<{ id: string; name: string; status: string }>,
        documents: [...new Map([...(documents.data ?? []), ...(documentDescriptions.data ?? [])].map((document) => [document.id, document])).values()] as Array<{ id: string; name: string; category: string | null; description: string | null; archived_at: string | null }>,
      }
    },
  })

  const show = useCallback(() => {
    setOpen(true)
    setTerm('')
  }, [])

  return <>
    <button className="global-search" onClick={show} aria-label="Search LIFEOS"><span className="search-icon">⌕</span><span>Search LIFEOS</span><kbd>Ctrl K</kbd></button>
    <Command.Dialog open={open} onOpenChange={setOpen} label="Global search" className="search-dialog">
      <Command.Input value={term} onValueChange={setTerm} placeholder="Search profile, projects, skills, goals, finance…" autoFocus />
      <Command.List>
        <Command.Empty>{term.trim().length < 2 ? 'Type at least two characters to search.' : results.isError ? `Search failed: ${results.error.message}` : results.isPending ? 'Searching…' : 'No matches found.'}</Command.Empty>
        {results.data?.profiles.length ? <Command.Group heading="Profile">{results.data.profiles.map((profile) => <Command.Item key={profile.id} onSelect={() => { setOpen(false); navigate('/profile') }}>{profile.full_legal_name}<span>{profile.headline}</span></Command.Item>)}</Command.Group> : null}
        {results.data?.skills.length ? <Command.Group heading="Skills">{results.data.skills.map((skill) => <Command.Item key={skill.id} onSelect={() => { setOpen(false); navigate('/profile#skills') }}>{skill.name}<span>{skill.category ?? 'Skill'}</span></Command.Item>)}</Command.Group> : null}
        {results.data?.goals.length ? <Command.Group heading="Goals">{results.data.goals.map((goal) => <Command.Item key={goal.id} onSelect={() => { setOpen(false); navigate('/goals') }}>{goal.title}<span>{goal.status.replaceAll('_', ' ')}</span></Command.Item>)}</Command.Group> : null}
        {results.data?.activities.length ? <Command.Group heading="Activities">{results.data.activities.map((activity) => <Command.Item key={activity.id} onSelect={() => { setOpen(false); navigate('/activities') }}>{activity.title}<span>{activity.activity_date}</span></Command.Item>)}</Command.Group> : null}
        {results.data?.incomeSources.length ? <Command.Group heading="Income sources">{results.data.incomeSources.map((source) => <Command.Item key={source.id} onSelect={() => { setOpen(false); navigate('/income') }}>{source.name}<span>{source.category}</span></Command.Item>)}</Command.Group> : null}
        {results.data?.assets.length ? <Command.Group heading="Assets">{results.data.assets.map((asset) => <Command.Item key={asset.id} onSelect={() => { setOpen(false); navigate('/net-worth') }}>{asset.name}<span>{asset.category.replaceAll('_', ' ')}</span></Command.Item>)}</Command.Group> : null}
        {results.data?.transactions.length ? <Command.Group heading="Income transactions">{results.data.transactions.map((transaction) => <Command.Item key={transaction.id} onSelect={() => { setOpen(false); navigate('/income') }}>{transaction.reference ?? transaction.id}<span>{transaction.stage} · {transaction.transaction_date}</span></Command.Item>)}</Command.Group> : null}
        {results.data?.forexTrades.length ? <Command.Group heading="Forex trades">{results.data.forexTrades.map((trade) => <Command.Item key={trade.id} onSelect={() => { setOpen(false); navigate('/forex') }}>{trade.symbol}<span>{trade.status} · {trade.notes ?? trade.opened_at.slice(0, 10)}</span></Command.Item>)}</Command.Group> : null}
        {results.data?.investmentAssets.length ? <Command.Group heading="Investments">{results.data.investmentAssets.map((asset) => <Command.Item key={asset.id} onSelect={() => { setOpen(false); navigate('/investments') }}>{asset.symbol || asset.name}<span>{asset.name} · {asset.asset_class.replaceAll('_', ' ')}</span></Command.Item>)}</Command.Group> : null}
        {results.data?.projects.length ? <Command.Group heading="Projects">{results.data.projects.map((project) => <Command.Item key={project.id} onSelect={() => { setOpen(false); navigate(`/projects?project=${project.id}`) }}>{project.name}<span>{project.status.replaceAll('_', ' ')}</span></Command.Item>)}</Command.Group> : null}
        {results.data?.documents.length ? <Command.Group heading="Documents">{results.data.documents.map((document) => <Command.Item key={document.id} onSelect={() => { setOpen(false); navigate('/documents') }}>{document.name}<span>{document.category?.replaceAll('_', ' ') ?? 'Document'}{document.archived_at ? ' · Archived' : ''}{document.description ? ` · ${document.description}` : ''}</span></Command.Item>)}</Command.Group> : null}
      </Command.List>
    </Command.Dialog>
    <GlobalSearchShortcut onOpen={show}/>
  </>
}

function GlobalSearchShortcut({ onOpen }: { onOpen: () => void }) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        onOpen()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onOpen])
  return null
}
