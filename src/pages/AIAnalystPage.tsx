import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../integrations/supabase/client'

type AnalystStatus = { enabled: boolean; configured: boolean; state: 'ready' | 'disabled' | 'not_configured' }
type Conversation = { id: string; title: string; created_at: string; updated_at: string }
type Message = { id: string; role: 'user' | 'assistant'; content: string; data_sources: string[]; created_at: string }
type Review = { id: string; period_type: 'weekly' | 'monthly'; period_start: string; period_end: string; content: string; source_views: string[]; created_at: string }

const suggestedQuestions = [
  { area: 'Financial', question: 'Summarize my recorded income and confirmed investment contributions for the latest available month.' },
  { area: 'Forex', question: 'What do my recorded Forex results show, and which period is covered by the available data?' },
  { area: 'Software', question: 'How many learning hours have I recorded, grouped by project?' },
  { area: 'Goals', question: 'Which of my active goals has the highest recorded progress, and what is missing for the others?' },
  { area: 'Productivity', question: 'Summarize my completed activities and habit consistency from the available monthly records.' },
]

function getErrorMessage(error: { message: string; context?: unknown }) {
  const context = error.context
  if (context instanceof Response) {
    return context.clone().json()
      .then((body: unknown) => body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
        ? body.error
        : error.message)
      .catch(() => error.message)
  }
  return Promise.resolve(error.message)
}

function dateString(date: Date) {
  return date.toISOString().slice(0, 10)
}

export function AIAnalystPage() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const [selectedConversationId, setSelectedConversationId] = useState('')
  const [messageDraft, setMessageDraft] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [reviewMessage, setReviewMessage] = useState('')

  const statusQuery = useQuery({
    queryKey: ['ai-analyst-status', session?.user.id],
    enabled: Boolean(supabase && session?.user.id),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.functions.invoke('ai-analyst', { body: { action: 'status' } })
      if (error) throw new Error(await getErrorMessage(error))
      if (!data || typeof data !== 'object') throw new Error('AI analyst returned an invalid status response.')
      return data as AnalystStatus
    },
  })

  const conversationsQuery = useQuery({
    queryKey: ['ai-conversations', session?.user.id],
    enabled: Boolean(supabase && session?.user.id),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('ai_conversations')
        .select('id,title,created_at,updated_at')
        .order('updated_at', { ascending: false })
        .limit(30)
      if (error) throw error
      return (data ?? []) as Conversation[]
    },
  })
  const conversations = conversationsQuery.data ?? []
  const activeConversationId = selectedConversationId === '__new__'
    ? ''
    : conversations.some((item) => item.id === selectedConversationId)
      ? selectedConversationId
      : conversations[0]?.id ?? ''

  const messagesQuery = useQuery({
    queryKey: ['ai-messages', session?.user.id, activeConversationId],
    enabled: Boolean(supabase && session?.user.id && activeConversationId),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('ai_messages')
        .select('id,role,content,data_sources,created_at')
        .eq('conversation_id', activeConversationId)
        .order('created_at')
      if (error) throw error
      return (data ?? []) as Message[]
    },
  })

  const reviewsQuery = useQuery({
    queryKey: ['ai-reviews', session?.user.id],
    enabled: Boolean(supabase && session?.user.id),
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.from('ai_reviews')
        .select('id,period_type,period_start,period_end,content,source_views,created_at')
        .order('created_at', { ascending: false })
        .limit(20)
      if (error) throw error
      return (data ?? []) as Review[]
    },
  })

  const sendMessage = useMutation({
    mutationFn: async (prompt: string) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.functions.invoke('ai-analyst', {
        body: { action: 'chat', conversation_id: activeConversationId || null, message: prompt },
      })
      if (error) throw new Error(await getErrorMessage(error))
      if (!data || typeof data !== 'object' || !('answer' in data) || typeof data.answer !== 'string'
        || !('conversation_id' in data) || typeof data.conversation_id !== 'string') {
        throw new Error('AI analyst returned an invalid response.')
      }
      return data as { answer: string; conversation_id: string; data_sources: string[] }
    },
    onSuccess: async (data) => {
      setSelectedConversationId(data.conversation_id)
      setMessageDraft('')
      setErrorMessage('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ai-conversations', session?.user.id] }),
        queryClient.invalidateQueries({ queryKey: ['ai-messages', session?.user.id, data.conversation_id] }),
      ])
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'AI request failed.'),
  })

  const generateReview = useMutation({
    mutationFn: async (periodType: 'weekly' | 'monthly') => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const end = new Date()
      const start = new Date(end)
      if (periodType === 'weekly') start.setUTCDate(start.getUTCDate() - 6)
      else start.setUTCDate(1)
      const { data, error } = await supabase.functions.invoke('ai-analyst', {
        body: {
          action: 'review',
          period_type: periodType,
          period_start: dateString(start),
          period_end: dateString(end),
        },
      })
      if (error) throw new Error(await getErrorMessage(error))
      if (!data || typeof data !== 'object' || !('review' in data)) throw new Error('AI analyst returned an invalid review.')
      return data
    },
    onSuccess: async () => {
      setReviewMessage('Review generated and saved with its data snapshot.')
      setErrorMessage('')
      await queryClient.invalidateQueries({ queryKey: ['ai-reviews', session?.user.id] })
    },
    onError: (error) => {
      setReviewMessage('')
      setErrorMessage(error instanceof Error ? error.message : 'Review could not be generated.')
    },
  })

  const status = statusQuery.data
  const statusText = useMemo(() => {
    if (status?.state === 'not_configured') return 'AI not configured'
    if (status?.state === 'disabled') return 'AI analyst is turned off in Settings'
    if (status?.state === 'ready') return 'AI analyst is ready'
    return ''
  }, [status])

  function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const prompt = messageDraft.trim()
    if (!prompt) return
    setErrorMessage('')
    sendMessage.mutate(prompt)
  }

  const ready = status?.state === 'ready'
  return <div className="stage7-page ai-analyst-page">
    <div className="page-heading"><div><p className="eyebrow">Assistant</p><h1>AI Personal Analyst</h1><p className="page-subtitle">Answers use only your account-scoped, read-only LIFEOS views.</p></div></div>
    <section className={`panel stage7-ai-status ${status?.state === 'ready' ? 'is-ready' : ''}`} role="status">
      <div><strong>{statusQuery.isPending ? 'Checking AI configuration…' : statusText || 'AI analyst status unavailable'}</strong>
        <p className="field-hint">Figures are labelled as recorded facts or estimates. The analyst cannot perform trades, investments, or transfers.</p>
        {status?.state === 'not_configured' && <p className="field-hint">Add your provider key as the Supabase Edge Function secret <code>GEMINI_API_KEY</code>, then deploy <code>ai-analyst</code>. Do not add a key to the app or chat.</p>}
        {status?.state === 'disabled' && <p className="field-hint">Enable the independent AI analyst switch in <Link to="/settings">Settings</Link> when ready.</p>}
      </div>
      {status?.state === 'disabled' && <Link className="secondary-button compact" to="/settings">Open Settings</Link>}
    </section>
    {statusQuery.isError && <p className="inline-error" role="alert">{statusQuery.error.message}</p>}
    {conversationsQuery.isError && <p className="inline-error" role="alert">{conversationsQuery.error.message}</p>}
    {messagesQuery.isError && <p className="inline-error" role="alert">{messagesQuery.error.message}</p>}
    {reviewsQuery.isError && <p className="inline-error" role="alert">{reviewsQuery.error.message}</p>}
    {errorMessage && <p className="inline-error" role="alert">{errorMessage}</p>}
    {reviewMessage && <p className="inline-success" role="status">{reviewMessage}</p>}

    <div className="stage7-ai-layout">
      <aside className="panel stage7-ai-sidebar">
        <div className="panel-heading"><h2>Conversations</h2><button className="text-button" type="button" onClick={() => setSelectedConversationId('__new__')}>New</button></div>
        {conversations.length
          ? <div className="stage7-conversation-list">{conversations.map((conversation) => <button
            type="button"
            key={conversation.id}
            className={`stage7-conversation ${activeConversationId === conversation.id ? 'active' : ''}`}
            onClick={() => setSelectedConversationId(conversation.id)}
          >{conversation.title}<small>{new Date(conversation.updated_at).toLocaleDateString()}</small></button>)}</div>
          : <p className="field-hint">No saved conversations.</p>}
      </aside>

      <section className="panel stage7-ai-chat">
        <div className="panel-heading"><h2>{conversations.find((item) => item.id === activeConversationId)?.title ?? 'New analysis'}</h2></div>
        {!activeConversationId && ready && <div className="stage7-suggestions">
          <strong>Suggested questions</strong>
          {suggestedQuestions.map(({ area, question }) => <button key={area} type="button" className="stage7-suggestion" onClick={() => setMessageDraft(question)}>
            <span>{area}</span>{question}
          </button>)}
        </div>}
        <div className="stage7-message-list" aria-live="polite">
          {(messagesQuery.data ?? []).map((message) => <article key={message.id} className={`stage7-message ${message.role}`}>
            <div className="stage7-message-heading"><strong>{message.role === 'assistant' ? 'LIFEOS Analyst' : 'You'}</strong><time>{new Date(message.created_at).toLocaleString()}</time></div>
            <p>{message.content}</p>
            {message.role === 'assistant' && message.data_sources.length > 0 && <details className="stage7-sources">
              <summary>Data sources ({message.data_sources.length})</summary>
              <ul>{message.data_sources.map((source) => <li key={source}><code>{source}</code></li>)}</ul>
            </details>}
          </article>)}
          {messagesQuery.isPending && activeConversationId && <p className="field-hint">Loading conversation…</p>}
          {sendMessage.isPending && <p className="field-hint">Analysing your account data…</p>}
          {activeConversationId && !messagesQuery.data?.length && !messagesQuery.isPending && <p className="field-hint">This conversation has no messages yet.</p>}
        </div>
        <form className="stage7-chat-form" onSubmit={submitMessage}>
          <label className="sr-only" htmlFor="analyst-message">Ask the analyst</label>
          <textarea id="analyst-message" value={messageDraft} onChange={(event) => setMessageDraft(event.target.value)} maxLength={4000} placeholder={ready ? 'Ask about your recorded data…' : 'AI is not available until configured and enabled.'} disabled={!ready || sendMessage.isPending} />
          <button className="primary-button" type="submit" disabled={!ready || sendMessage.isPending || !messageDraft.trim()}>{sendMessage.isPending ? 'Sending…' : 'Ask analyst'}</button>
        </form>
      </section>
    </div>

    <section className="panel stage7-panel">
      <div className="panel-heading"><h2>Weekly and monthly reviews</h2><span className="field-hint">Each review stores the exact read-only data snapshot used.</span></div>
      <div className="stage7-review-actions">
        <button className="secondary-button" type="button" disabled={!ready || generateReview.isPending} onClick={() => generateReview.mutate('weekly')}>Generate weekly review</button>
        <button className="secondary-button" type="button" disabled={!ready || generateReview.isPending} onClick={() => generateReview.mutate('monthly')}>Generate monthly review</button>
      </div>
      {(reviewsQuery.data ?? []).map((review) => <details className="stage7-review" key={review.id}>
        <summary>{review.period_type[0].toUpperCase() + review.period_type.slice(1)} review · {review.period_start} to {review.period_end}</summary>
        <p>{review.content}</p>
        <div className="stage7-source-tags">{review.source_views.map((source) => <code key={source}>{source}</code>)}</div>
        <small className="field-hint">Snapshot saved {new Date(review.created_at).toLocaleString()}</small>
      </details>)}
      {!reviewsQuery.data?.length && !reviewsQuery.isPending && <p className="field-hint">No reviews have been generated.</p>}
    </section>
  </div>
}
