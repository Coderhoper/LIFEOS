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
      const [names, headlines, emails, preferred, locations, skills] = await Promise.all([
        supabase.from('profiles').select('id,full_legal_name,headline').ilike('full_legal_name', pattern).limit(5),
        supabase.from('profiles').select('id,full_legal_name,headline').ilike('headline', pattern).limit(5),
        supabase.from('profiles').select('id,full_legal_name,headline').ilike('email', pattern).limit(5),
        supabase.from('profiles').select('id,full_legal_name,headline').ilike('preferred_name', pattern).limit(5),
        supabase.from('profiles').select('id,full_legal_name,headline').ilike('location', pattern).limit(5),
        supabase.from('skills').select('id,name,category').ilike('name', pattern).limit(10),
      ])
      for (const result of [names, headlines, emails, preferred, locations]) {
        if (result.error) throw result.error
      }
      if (skills.error) throw skills.error
      const profileRows = [...(names.data ?? []), ...(headlines.data ?? []), ...(emails.data ?? []), ...(preferred.data ?? []), ...(locations.data ?? [])]
      return {
        profiles: [...new Map(profileRows.map((profile) => [profile.id, profile])).values()] as Array<{ id: string; full_legal_name: string; headline: string | null }>,
        skills: (skills.data ?? []) as Array<{ id: string; name: string; category: string | null }>,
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
      <Command.Input value={term} onValueChange={setTerm} placeholder="Search your profile and skills…" autoFocus />
      <Command.List>
        <Command.Empty>{term.trim().length < 2 ? 'Type at least two characters to search.' : results.isError ? `Search failed: ${results.error.message}` : results.isPending ? 'Searching…' : 'No matches found.'}</Command.Empty>
        {results.data?.profiles.length ? <Command.Group heading="Profile">{results.data.profiles.map((profile) => <Command.Item key={profile.id} onSelect={() => { setOpen(false); navigate('/profile') }}>{profile.full_legal_name}<span>{profile.headline}</span></Command.Item>)}</Command.Group> : null}
        {results.data?.skills.length ? <Command.Group heading="Skills">{results.data.skills.map((skill) => <Command.Item key={skill.id} onSelect={() => { setOpen(false); navigate('/profile#skills') }}>{skill.name}<span>{skill.category ?? 'Skill'}</span></Command.Item>)}</Command.Group> : null}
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
