import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ConfirmDialog } from './ConfirmDialog'
import { EmptyState } from './EmptyState'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../integrations/supabase/client'
import { documentCategories, type DocumentEntityTable } from '../features/documents/catalog'

export function AttachmentButton({ entityTable, entityId }: { entityTable: DocumentEntityTable; entityId: string }) {
  const [open, setOpen] = useState(false)
  return <>
    <button className="secondary-button compact" onClick={() => setOpen(true)}>Attachments</button>
    {open && <AttachmentPanel compact entityTable={entityTable} entityId={entityId} onClose={() => setOpen(false)} />}
  </>
}

type DocumentRow = {
  id: string
  user_id: string
  name: string
  category: string | null
  description: string | null
  storage_path: string | null
  mime_type: string | null
  size_bytes: number | null
  checksum: string | null
  uploaded_at: string | null
  archived_at: string | null
}
type DocumentLink = { document_id: string; entity_table: string; entity_id: string }
type DocumentTag = { document_id: string; tag_id: string }
type TagRow = { id: string; name: string }

const mimeByExtension: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  txt: 'text/plain',
  csv: 'text/csv',
}
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const categoryLabel = (category: string | null) =>
  documentCategories.find(([value]) => value === category)?.[1] ?? 'Other'

function useDocuments(userId?: string) {
  return useQuery({
    queryKey: ['documents', userId],
    enabled: Boolean(supabase && userId),
    queryFn: async () => {
      if (!supabase || !userId) throw new Error('You must be signed in.')
      const { data, error } = await supabase.from('documents')
        .select('id,user_id,name,category,description,storage_path,mime_type,size_bytes,checksum,uploaded_at,archived_at')
        .eq('user_id', userId)
        .order('uploaded_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as DocumentRow[]
    },
  })
}

export function AttachmentPanel({
  entityTable,
  entityId,
  compact = false,
  onClose,
}: {
  entityTable?: DocumentEntityTable
  entityId?: string
  compact?: boolean
  onClose?: () => void
}) {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const userId = session?.user.id
  const documentsQuery = useDocuments(userId)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [name, setName] = useState('')
  const [category, setCategory] = useState<string>('other')
  const [description, setDescription] = useState('')
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const [uploadedFrom, setUploadedFrom] = useState('')
  const [uploadedTo, setUploadedTo] = useState('')
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'name'>('newest')
  const [showArchived, setShowArchived] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<DocumentRow | null>(null)
  const [preview, setPreview] = useState<{ document: DocumentRow; url: string } | null>(null)
  const [existingId, setExistingId] = useState('')
  const [tagDraft, setTagDraft] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const linkedDocuments = useQuery({
    queryKey: ['document-links', userId, entityTable, entityId],
    enabled: Boolean(supabase && userId && entityTable && entityId),
    queryFn: async () => {
      if (!supabase || !userId || !entityTable || !entityId) return [] as DocumentLink[]
      const { data, error } = await supabase.from('document_links')
        .select('document_id,entity_table,entity_id')
        .eq('user_id', userId).eq('entity_table', entityTable).eq('entity_id', entityId)
      if (error) throw error
      return (data ?? []) as DocumentLink[]
    },
  })
  const allTags = useQuery({
    queryKey: ['document-tags', userId],
    enabled: Boolean(supabase && userId),
    queryFn: async () => {
      if (!supabase || !userId) throw new Error('You must be signed in.')
      const [{ data: tags, error: tagError }, { data: joins, error: joinError }] = await Promise.all([
        supabase.from('tags').select('id,name').eq('user_id', userId).order('name'),
        supabase.from('document_tags').select('document_id,tag_id').eq('user_id', userId),
      ])
      if (tagError) throw tagError
      if (joinError) throw joinError
      return { tags: (tags ?? []) as TagRow[], joins: (joins ?? []) as DocumentTag[] }
    },
  })

  const linkedIds = useMemo(() => new Set((linkedDocuments.data ?? []).map((link) => link.document_id)), [linkedDocuments.data])
  const visibleDocuments = useMemo(() => {
    let rows = (documentsQuery.data ?? []).filter((document) =>
      (!entityTable || !entityId || linkedIds.has(document.id))
      && (showArchived || Boolean(entityTable && entityId) || !document.archived_at)
      && (!categoryFilter || document.category === categoryFilter)
      && (!uploadedFrom || (document.uploaded_at ?? '').slice(0, 10) >= uploadedFrom)
      && (!uploadedTo || (document.uploaded_at ?? '').slice(0, 10) <= uploadedTo)
      && (!tagFilter || allTags.data?.joins.some((join) => join.document_id === document.id && join.tag_id === tagFilter))
      && (!search.trim() || `${document.name} ${document.description ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()))
    )
    if (sortOrder === 'name') rows = [...rows].sort((a, b) => a.name.localeCompare(b.name))
    else rows = [...rows].sort((a, b) => {
      const delta = Date.parse(a.uploaded_at ?? '') - Date.parse(b.uploaded_at ?? '')
      return sortOrder === 'newest' ? -delta : delta
    })
    return rows
  }, [documentsQuery.data, entityTable, entityId, linkedIds, showArchived, categoryFilter, tagFilter, uploadedFrom, uploadedTo, search, sortOrder, allTags.data])

  const refresh = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['documents', userId] }),
    queryClient.invalidateQueries({ queryKey: ['document-links', userId] }),
    queryClient.invalidateQueries({ queryKey: ['document-tags', userId] }),
  ])
  const upload = useMutation({
    mutationFn: async () => {
      if (!supabase || !userId || !selectedFile) throw new Error('Choose a file before uploading.')
      const extension = selectedFile.name.split('.').pop()?.toLowerCase() ?? ''
      const mimeType = mimeByExtension[extension]
      if (!mimeType || (selectedFile.type && selectedFile.type !== mimeType)) {
        throw new Error('Choose a supported PDF, DOCX, XLSX, image, TXT, or CSV file.')
      }
      if (selectedFile.size <= 0 || selectedFile.size > 20 * 1024 * 1024) {
        throw new Error('Files must be no larger than 20 MB.')
      }
      const documentId = crypto.randomUUID()
      const path = `${userId}/${documentId}/${encodeURIComponent(selectedFile.name)}`
      const checksumBytes = await crypto.subtle.digest('SHA-256', await selectedFile.arrayBuffer())
      const checksum = Array.from(new Uint8Array(checksumBytes), (byte) => byte.toString(16).padStart(2, '0')).join('')
      const { error: storageError } = await supabase.storage.from('documents').upload(path, selectedFile, {
        contentType: mimeType,
        upsert: false,
      })
      if (storageError) throw storageError

      try {
        const { error: documentError } = await supabase.from('documents').insert({
          id: documentId,
          user_id: userId,
          name: name.trim() || selectedFile.name,
          category,
          description: description.trim() || null,
          storage_path: path,
          mime_type: mimeType,
          size_bytes: selectedFile.size,
          checksum,
          uploaded_at: new Date().toISOString(),
        })
        if (documentError) throw documentError
        if (entityTable && entityId) {
          const { error: linkError } = await supabase.from('document_links').insert({
            user_id: userId, document_id: documentId, entity_table: entityTable, entity_id: entityId,
          })
          if (linkError) throw linkError
        }
      } catch (error) {
        const { error: cleanupError } = await supabase.storage.from('documents').remove([path])
        if (cleanupError) {
          throw new Error(`${error instanceof Error ? error.message : 'Document metadata could not be saved.'} Storage cleanup failed: ${cleanupError.message}`)
        }
        throw error
      }
    },
    onSuccess: async () => {
      setSelectedFile(null)
      setDragActive(false)
      setName('')
      setDescription('')
      setErrorMessage('')
      setSuccessMessage('Document uploaded securely.')
      await refresh()
    },
    onError: (error) => {
      setErrorMessage(error instanceof Error ? error.message : 'Document upload failed.')
      setSuccessMessage('')
    },
  })
  const linkExisting = useMutation({
    mutationFn: async () => {
      if (!supabase || !userId || !entityTable || !entityId || !existingId) throw new Error('Choose a document to link.')
      const { error } = await supabase.from('document_links').insert({
        user_id: userId, document_id: existingId, entity_table: entityTable, entity_id: entityId,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setExistingId('')
      setSuccessMessage('Document linked to this record.')
      setErrorMessage('')
      await refresh()
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Document could not be linked.'),
  })
  const unlinkDocument = useMutation({
    mutationFn: async (documentId: string) => {
      if (!supabase || !userId || !entityTable || !entityId) throw new Error('Select a linked record first.')
      const { error } = await supabase.from('document_links').delete()
        .eq('user_id', userId).eq('document_id', documentId)
        .eq('entity_table', entityTable).eq('entity_id', entityId)
      if (error) throw error
    },
    onSuccess: async () => {
      setSuccessMessage('Document unlinked from this record.')
      setErrorMessage('')
      await refresh()
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Document could not be unlinked.'),
  })
  const removeDocument = useMutation({
    mutationFn: async (document: DocumentRow) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data: linkedPosted, error: checkError } = await supabase.rpc('fn_document_has_posted_financial_links', {
        p_document_id: document.id,
      })
      if (checkError) throw checkError
      if (linkedPosted) {
        const { error } = await supabase.from('documents').update({ archived_at: new Date().toISOString() }).eq('id', document.id)
        if (error) throw error
        return 'Archived because this file is linked to a posted financial record.'
      }
      if (!document.storage_path) throw new Error('The stored file path is missing; the document cannot be safely deleted.')
      const { error: storageError } = await supabase.storage.from('documents').remove([document.storage_path])
      if (storageError) throw storageError
      const { error: rowError } = await supabase.from('documents').delete().eq('id', document.id)
      if (rowError) throw rowError
      return 'Document and stored file deleted.'
    },
    onSuccess: async (message) => {
      setPendingDelete(null)
      setSuccessMessage(message)
      setErrorMessage('')
      await refresh()
    },
    onError: (error) => {
      setErrorMessage(error instanceof Error ? error.message : 'Document could not be removed.')
      setSuccessMessage('')
    },
  })
  const addTag = useMutation({
    mutationFn: async (documentId: string) => {
      if (!supabase || !userId || !tagDraft.trim()) throw new Error('Enter a tag name.')
      const { data: tag, error: tagError } = await supabase.from('tags')
        .upsert({ user_id: userId, name: tagDraft.trim() }, { onConflict: 'user_id,name' })
        .select('id').single()
      if (tagError) throw tagError
      const { error } = await supabase.from('document_tags').upsert({
        user_id: userId, document_id: documentId, tag_id: tag.id,
      }, { onConflict: 'document_id,tag_id', ignoreDuplicates: true })
      if (error) throw error
    },
    onSuccess: async () => {
      setTagDraft('')
      setSuccessMessage('Tag saved.')
      await queryClient.invalidateQueries({ queryKey: ['document-tags', userId] })
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Tag could not be saved.'),
  })
  const removeTag = useMutation({
    mutationFn: async ({ documentId, tagId }: { documentId: string; tagId: string }) => {
      if (!supabase || !userId) throw new Error('You must be signed in.')
      const { error } = await supabase.from('document_tags').delete()
        .eq('user_id', userId).eq('document_id', documentId).eq('tag_id', tagId)
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['document-tags', userId] })
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Tag could not be removed.'),
  })

  async function openPreview(document: DocumentRow, download = false) {
    if (!supabase || !document.storage_path) {
      setErrorMessage('This document has no stored file path.')
      return
    }
    setErrorMessage('')
    const { data, error } = await supabase.storage.from('documents').createSignedUrl(
      document.storage_path,
      60,
      download ? { download: document.name } : undefined,
    )
    if (error) {
      setErrorMessage(`Secure document link failed: ${error.message}`)
      return
    }
    if (download) window.location.assign(data.signedUrl)
    else setPreview({ document, url: data.signedUrl })
  }

  const linkedIdsForEntity = linkedIds
  const linkOptions = (documentsQuery.data ?? []).filter((document) =>
    !document.archived_at && !linkedIdsForEntity.has(document.id)
  )
  const content = <section className={`panel attachment-panel ${compact ? 'attachment-panel-compact' : ''}`}>
    <div className="panel-heading">
      <div><h2>{entityTable && entityId ? 'Attachments' : 'Document vault'}</h2><p className="field-hint">Private files · signed links expire after 60 seconds · 20 MB maximum</p></div>
      {onClose && <button className="icon-button" onClick={onClose} aria-label="Close attachments">×</button>}
    </div>
    {errorMessage && <p className="inline-error" role="alert">{errorMessage}</p>}
    {successMessage && <p className="inline-success" role="status">{successMessage}</p>}
    {linkedDocuments.isError && <p className="inline-error" role="alert">{linkedDocuments.error.message}</p>}
    {allTags.isError && <p className="inline-error" role="alert">{allTags.error.message}</p>}
    <form className="form-grid attachment-upload-form" onSubmit={(event) => { event.preventDefault(); upload.mutate() }}>
      <div
        className={"vault-dropzone span-two " + (dragActive ? "is-dragging" : "") + (upload.isPending ? " is-uploading" : "")}
        onDragOver={(event) => { event.preventDefault(); if (!upload.isPending) setDragActive(true) }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false) }}
        onDrop={(event) => { event.preventDefault(); setDragActive(false); if (!upload.isPending) setSelectedFile(event.dataTransfer.files?.[0] ?? null) }}
      >
        <span className="vault-dropzone-icon" aria-hidden="true">↑</span>
        <label>Choose a file or drag it here
          <input type="file" accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png,.webp,.gif,.txt,.csv" disabled={upload.isPending} onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)} />
        </label>
        <small className="field-hint">PDF, DOCX, XLSX, JPEG, PNG, WebP, GIF, TXT, or CSV · up to 20 MB</small>
        {selectedFile && <div className="vault-selected-file"><strong>{selectedFile.name}</strong><span>{(selectedFile.size / 1048576).toFixed(2)} MB</span><button type="button" className="text-button" disabled={upload.isPending} onClick={() => setSelectedFile(null)}>Remove</button></div>}
      </div>
      <label>Display name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={240} placeholder={selectedFile?.name ?? 'Document name'} /></label>
      <label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}>{documentCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="span-two">Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} /></label>
      <div className="form-actions"><button className="primary-button" disabled={!selectedFile || upload.isPending}>{upload.isPending ? 'Uploading…' : 'Upload securely'}</button></div>
    </form>

    {entityTable && entityId && !linkedDocuments.isPending && !linkedDocuments.isError && linkOptions.length > 0 && <form className="attachment-link-form" onSubmit={(event) => { event.preventDefault(); linkExisting.mutate() }}>
      <label>Attach an existing document<select value={existingId} onChange={(event) => setExistingId(event.target.value)}><option value="">Choose a document</option>{linkOptions.map((document) => <option key={document.id} value={document.id}>{document.name}</option>)}</select></label>
      <button className="secondary-button compact" disabled={!existingId || linkExisting.isPending}>Link document</button>
    </form>}

    <div className="attachment-filters">
      <label>Search<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or description" /></label>
      <label>Category<select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="">All categories</option>{documentCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Sort<select value={sortOrder} onChange={(event) => setSortOrder(event.target.value as typeof sortOrder)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name</option></select></label>
      <label>Tag<select value={tagFilter} onChange={(event) => setTagFilter(event.target.value)}><option value="">All tags</option>{(allTags.data?.tags ?? []).map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}</select></label>
      <label>Uploaded from<input type="date" value={uploadedFrom} max={uploadedTo || undefined} onChange={(event) => setUploadedFrom(event.target.value)} /></label>
      <label>Uploaded to<input type="date" value={uploadedTo} min={uploadedFrom || undefined} onChange={(event) => setUploadedTo(event.target.value)} /></label>
      {!entityTable && <label className="attachment-archive-toggle"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />Show archived</label>}
    </div>
    {documentsQuery.isPending && <p className="field-hint">Loading your documents…</p>}
    {documentsQuery.isError && <p className="inline-error" role="alert">{documentsQuery.error.message}</p>}
    {!documentsQuery.isPending && !visibleDocuments.length && <EmptyState title={entityTable && entityId ? 'No attachments for this record' : 'No documents found'} />}
    <div className="attachment-list">{visibleDocuments.map((document) => {
      const tags = allTags.data?.joins.filter((join) => join.document_id === document.id)
        .map((join) => allTags.data?.tags.find((tag) => tag.id === join.tag_id))
        .filter((tag): tag is TagRow => Boolean(tag)) ?? []
      return <article className={`attachment-card ${document.archived_at ? 'is-archived' : ''}`} key={document.id}>
        <div className="attachment-card-main">
          <strong>{document.name}</strong>
          <div className="record-meta"><span>{categoryLabel(document.category)}</span><span>{document.uploaded_at ? new Date(document.uploaded_at).toLocaleDateString() : 'Date unavailable'}</span><span>{document.size_bytes ? `${(document.size_bytes / 1048576).toFixed(2)} MB` : 'Size unavailable'}</span>{document.archived_at && <span>Archived</span>}</div>
          {document.description && <p>{document.description}</p>}
          {document.checksum && <small className="field-hint">SHA-256 · {document.checksum}</small>}
          <div className="document-tag-list">{tags.map((tag) => <span className="document-tag" key={tag.id}>{tag.name}<button aria-label={`Remove ${tag.name} tag`} onClick={() => removeTag.mutate({ documentId: document.id, tagId: tag.id })}>×</button></span>)}</div>
          {!document.archived_at && <form className="document-tag-form" onSubmit={(event) => { event.preventDefault(); addTag.mutate(document.id) }}>
            <input aria-label={`Add tag to ${document.name}`} value={tagDraft} maxLength={60} onChange={(event) => setTagDraft(event.target.value)} placeholder="Add tag" />
            <button className="text-button" disabled={!tagDraft.trim() || addTag.isPending}>Add tag</button>
          </form>}
        </div>
        <div className="attachment-actions">
          <button className="secondary-button compact" onClick={() => void openPreview(document)}>Preview</button>
          <button className="secondary-button compact" onClick={() => void openPreview(document, true)}>Download</button>
          {entityTable && entityId && linkedIdsForEntity.has(document.id) && <button className="secondary-button compact" onClick={() => unlinkDocument.mutate(document.id)} disabled={unlinkDocument.isPending}>Unlink</button>}
          {!document.archived_at && <button className="danger-link" onClick={() => setPendingDelete(document)}>Delete</button>}
        </div>
      </article>
    })}</div>
    {preview && <div className="attachment-preview-backdrop" role="presentation" onClick={() => setPreview(null)}>
      <section className="attachment-preview panel" role="dialog" aria-modal="true" aria-label={`Preview ${preview.document.name}`} onClick={(event) => event.stopPropagation()}>
        <div className="panel-heading"><h3>{preview.document.name}</h3><button className="icon-button" onClick={() => setPreview(null)} aria-label="Close preview">×</button></div>
        {preview.document.mime_type && imageTypes.has(preview.document.mime_type)
          ? <img src={preview.url} alt={preview.document.name} />
          : preview.document.mime_type === 'application/pdf'
            ? <iframe title={`Preview ${preview.document.name}`} src={preview.url} />
            : <p className="field-hint">Preview is available for PDF and image files. Use secure download for this file type.</p>}
        <button className="secondary-button" onClick={() => void openPreview(preview.document, true)}>Download</button>
      </section>
    </div>}
    <ConfirmDialog
      open={Boolean(pendingDelete)}
      title="Remove this document?"
      description="It will be permanently deleted unless it is linked to a posted financial record; in that case, it will be archived instead."
      confirmLabel={removeDocument.isPending ? 'Working…' : 'Continue'}
      busy={removeDocument.isPending}
      onCancel={() => setPendingDelete(null)}
      onConfirm={() => pendingDelete && removeDocument.mutate(pendingDelete)}
    />
  </section>
  return onClose ? <div className="attachment-modal-backdrop" onClick={onClose}><div role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>{content}</div></div> : content
}
