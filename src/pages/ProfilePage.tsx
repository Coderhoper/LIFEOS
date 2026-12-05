import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { useAuth } from '../auth/AuthContext'
import { CrudSection } from '../components/CrudSection'
import { AttachmentPanel } from '../components/AttachmentPanel'
import { supabase } from '../integrations/supabase/client'
import { bookFields, certificationFields, educationFields, employmentFields, resourceFields, skillFields } from '../features/profile/recordFields'
import type { ProfileRecord } from '../types/profile'
import { parseJsonObject } from '../lib/validation'

const profileSchema = z.object({
  full_legal_name: z.string().trim().min(1, 'Full legal name is required'),
  preferred_name: z.string(),
  date_of_birth: z.string(),
  nationality: z.string(),
  location: z.string(),
  email: z.string().email('Enter a valid email address').or(z.literal('')),
  phone: z.string(),
  biography: z.string(),
  mission_statement: z.string(),
  vision_statement: z.string(),
  interests: z.string(),
  social_profiles: z.string(),
  professional_profiles: z.string(),
  headline: z.string(),
  base_currency: z.enum(['KES', 'USD', 'EUR', 'GBP']),
  timezone: z.string().trim().min(1, 'Timezone is required'),
})

type ProfileValues = z.infer<typeof profileSchema>
export function ProfilePage() {
  const { session } = useAuth()
  const profile = useQuery({
    queryKey: ['profile', session?.user.id],
    enabled: Boolean(supabase && session?.user.id),
    queryFn: async () => {
      if (!supabase || !session) throw new Error('You must be signed in.')
      const { data, error } = await supabase.from('profiles').select('*').eq('user_id', session.user.id).single()
      if (error) throw error
      return data as unknown as ProfileRecord
    },
  })

  return (
    <div className="profile-page">
      <div className="page-heading"><div><p className="eyebrow">Identity</p><h1>My Profile</h1><p className="page-subtitle">Your personal records, kept private to your account.</p></div></div>
      {profile.isError && <p className="inline-error" role="alert">{profile.error.message}</p>}
      {profile.isPending && <div className="panel skeleton-list"><span /><span /></div>}
      {profile.data && <>
        <ProfileEditor key={profile.data.id} profile={profile.data} userId={session?.user.id ?? ''}/>
        <AttachmentPanel entityTable="profiles" entityId={profile.data.id} compact />
      </>}
      <div className="profile-grid">
        <div id="education"><CrudSection title="Education" table="education" fields={educationFields} requiredFields={['institution']} attachmentEntityTable="education" /></div>
        <div id="employment"><CrudSection title="Employment" table="employment_history" fields={employmentFields} requiredFields={['employer']} attachmentEntityTable="employment_history" /></div>
        <div id="skills"><CrudSection title="Skills" table="skills" fields={skillFields} requiredFields={['name']} /></div>
        <div id="certifications"><CrudSection title="Certifications" table="certifications" fields={certificationFields} requiredFields={['name']} /></div>
        <div id="books"><CrudSection title="Books" table="book_records" fields={bookFields} requiredFields={['title']} /></div>
        <div id="learning-resources"><CrudSection title="Courses & learning resources" table="learning_resources" fields={resourceFields} requiredFields={['title']} /></div>
      </div>
      <p className="field-hint profile-note">Skill-to-project links will be available when project records are added in Stage 6. The supplied specification does not include the names of the 17 seed skills or the seven employment responsibilities; those values are intentionally not invented.</p>
    </div>
  )
}

function profileToValues(profile: ProfileRecord): ProfileValues {
  return {
    full_legal_name: profile.full_legal_name ?? '',
    preferred_name: profile.preferred_name ?? '',
    date_of_birth: profile.date_of_birth ?? '',
    nationality: profile.nationality ?? '',
    location: profile.location ?? '',
    email: profile.email ?? '',
    phone: profile.phone ?? '',
    biography: profile.biography ?? '',
    mission_statement: profile.mission_statement ?? '',
    vision_statement: profile.vision_statement ?? '',
    interests: profile.interests?.join(', ') ?? '',
    social_profiles: JSON.stringify(profile.social_profiles ?? {}, null, 2),
    professional_profiles: JSON.stringify(profile.professional_profiles ?? {}, null, 2),
    headline: profile.headline ?? '',
    base_currency: profile.base_currency as ProfileValues['base_currency'],
    timezone: profile.timezone,
  }
}

function ProfileEditor({ profile, userId }: { profile: ProfileRecord; userId: string }) {
  const queryClient = useQueryClient()
  const [values, setValues] = useState(() => profileToValues(profile))
  const [signedAvatar, setSignedAvatar] = useState('')
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  useEffect(() => {
    let active = true
    let refreshTimer: number | undefined
    async function signAvatar() {
      if (!supabase || !profile.avatar_path) return
      const { data, error } = await supabase.storage.from('avatars').createSignedUrl(profile.avatar_path, 60)
      if (error) {
        if (active) setErrorMessage(`Avatar could not be loaded: ${error.message}`)
        return
      }
      if (active) {
        setSignedAvatar(data.signedUrl)
        refreshTimer = window.setTimeout(() => void signAvatar(), 50_000)
      }
    }
    void signAvatar()
    return () => {
      active = false
      if (refreshTimer) window.clearTimeout(refreshTimer)
    }
  }, [profile.avatar_path])

  const saveProfile = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      if (!supabase || !userId) throw new Error('You must be signed in.')
      const { error } = await supabase.from('profiles').upsert({ user_id: userId, ...payload }, { onConflict: 'user_id' })
      if (error) throw error
    },
    onSuccess: async () => {
      setSuccessMessage('Profile saved.')
      setErrorMessage('')
      await queryClient.invalidateQueries({ queryKey: ['profile', userId] })
    },
    onError: (error) => setErrorMessage(error instanceof Error ? error.message : 'Profile could not be saved.'),
  })

  async function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')
    const parsed = profileSchema.safeParse(values)
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Check the profile fields.')
      return
    }
    try {
      const data = parsed.data
      const social = parseJsonObject(data.social_profiles, 'Social profiles')
      const professional = parseJsonObject(data.professional_profiles, 'Professional profiles')
      const { full_legal_name, base_currency, timezone, interests, ...optional } = data
      const payload = {
        full_legal_name, base_currency, timezone,
        ...Object.fromEntries(Object.entries(optional).filter(([key]) => !['social_profiles', 'professional_profiles'].includes(key)).map(([key, value]) => [key, value || null])),
        interests: interests ? interests.split(',').map((item) => item.trim()).filter(Boolean) : null,
        social_profiles: social,
        professional_profiles: professional,
      }
      await saveProfile.mutateAsync(payload)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Profile fields are invalid.')
    }
  }

  async function persistAvatarPath(path: string | null) {
    if (!supabase || !userId) throw new Error('You must be signed in.')
    // Do not upsert here: an avatar-only upsert attempts an INSERT first and
    // violates profiles.full_legal_name NOT NULL before ON CONFLICT can update.
    const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('user_id', userId)
    if (error) throw error
    await queryClient.invalidateQueries({ queryKey: ['profile', userId] })
  }

  async function uploadAvatar(file: File) {
    if (!supabase || !userId || avatarBusy) return
    setAvatarBusy(true)
    setErrorMessage('')
    setSuccessMessage('')
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Choose a JPG, PNG, or WebP image up to 5 MB.')
      const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg'
      const path = userId + '/' + crypto.randomUUID() + '.' + extension
      const previousPath = profile.avatar_path
      const { error: uploadError } = await supabase.storage.from('avatars').upload(path, file, { contentType: file.type, upsert: false })
      if (uploadError) throw new Error('Avatar upload failed: ' + uploadError.message)

      try {
        await persistAvatarPath(path)
      } catch (error) {
        const { error: cleanupError } = await supabase.storage.from('avatars').remove([path])
        throw new Error((error instanceof Error ? error.message : 'Avatar profile could not be saved.') + (cleanupError ? ' Avatar cleanup failed: ' + cleanupError.message : ''))
      }

      const { data, error } = await supabase.storage.from('avatars').createSignedUrl(path, 3600)
      if (error) {
        setErrorMessage('Avatar was uploaded and saved, but its preview link could not be created: ' + error.message)
      } else {
        setSignedAvatar(data.signedUrl)
        setSuccessMessage('Profile photo uploaded.')
      }
      if (previousPath) {
        const { error: removeError } = await supabase.storage.from('avatars').remove([previousPath])
        if (removeError) setErrorMessage('Avatar updated, but the previous file could not be removed: ' + removeError.message)
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Avatar upload failed.')
    } finally {
      setAvatarBusy(false)
    }
  }
  async function removeAvatar() {
    if (!supabase || !profile.avatar_path || avatarBusy) return
    setAvatarBusy(true)
    setErrorMessage('')
    const path = profile.avatar_path
    try {
      await persistAvatarPath(null)
      const { error } = await supabase.storage.from('avatars').remove([path])
      if (error) throw error
      setSignedAvatar('')
      setSuccessMessage('Profile photo removed.')
    } catch (error) {
      setErrorMessage('Avatar removal failed: ' + (error instanceof Error ? error.message : 'Unknown error'))
    } finally {
      setAvatarBusy(false)
    }
  }
  function changeValue(key: keyof ProfileValues, value: string) {
    setValues((current) => ({ ...current, [key]: value }))
    setSuccessMessage('')
  }

  return <section className="panel profile-form-panel">
        <div className="panel-heading"><h2>Personal information</h2></div>
        <div className="avatar-editor">
          {signedAvatar ? <img className="avatar-image" src={signedAvatar} alt="Your profile avatar" /> : <div className="avatar large">{profile.full_legal_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</div>}
          <label className="secondary-button upload-button">{avatarBusy ? "Uploading…" : "Choose avatar"}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={avatarBusy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadAvatar(file); event.currentTarget.value = '' }} /></label>
          <label className="secondary-button upload-button">Take photo<input type="file" accept="image/*" capture="user" disabled={avatarBusy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadAvatar(file); event.currentTarget.value = '' }} /></label>
          {profile.avatar_path && <button className="danger-link" disabled={avatarBusy} onClick={() => void removeAvatar()}>Remove avatar</button>}
          <span className="field-hint">Private image, signed access expires after 60 seconds.</span>
        </div>
        <form className="form-grid profile-fields" onSubmit={(event) => void submitProfile(event)}>
          <label>Full legal name<input value={values.full_legal_name} onChange={(e) => changeValue('full_legal_name', e.target.value)} required /></label>
          <label>Preferred name<input value={values.preferred_name} onChange={(e) => changeValue('preferred_name', e.target.value)} /></label>
          <label>Date of birth<input type="date" value={values.date_of_birth} onChange={(e) => changeValue('date_of_birth', e.target.value)} /></label>
          <label>Nationality<input value={values.nationality} onChange={(e) => changeValue('nationality', e.target.value)} /></label>
          <label>Location<input value={values.location} onChange={(e) => changeValue('location', e.target.value)} /></label>
          <label>Email<input type="email" value={values.email} onChange={(e) => changeValue('email', e.target.value)} /></label>
          <label>Phone<input value={values.phone} onChange={(e) => changeValue('phone', e.target.value)} /></label>
          <label>Headline<input value={values.headline} onChange={(e) => changeValue('headline', e.target.value)} /></label>
          <label>Base currency<select value={values.base_currency} onChange={(e) => changeValue('base_currency', e.target.value)}>{['KES','USD','EUR','GBP'].map((value) => <option key={value}>{value}</option>)}</select></label>
          <label>Timezone<input value={values.timezone} onChange={(e) => changeValue('timezone', e.target.value)} required /></label>
          <label className="span-two">Interests (comma separated)<input value={values.interests} onChange={(e) => changeValue('interests', e.target.value)} /></label>
          <label className="span-two">Biography<textarea value={values.biography} onChange={(e) => changeValue('biography', e.target.value)} /></label>
          <label className="span-two">Mission statement<textarea value={values.mission_statement} onChange={(e) => changeValue('mission_statement', e.target.value)} /></label>
          <label className="span-two">Vision statement<textarea value={values.vision_statement} onChange={(e) => changeValue('vision_statement', e.target.value)} /></label>
          <label className="span-two">Social profiles (JSON object)<textarea value={values.social_profiles} onChange={(e) => changeValue('social_profiles', e.target.value)} /></label>
          <label className="span-two">Professional profiles (JSON object)<textarea value={values.professional_profiles} onChange={(e) => changeValue('professional_profiles', e.target.value)} /></label>
          {errorMessage && <p className="inline-error span-two" role="alert">{errorMessage}</p>}
          {successMessage && <p className="inline-success span-two" role="status">{successMessage}</p>}
          <div className="form-actions span-two"><button className="primary-button" disabled={saveProfile.isPending}>{saveProfile.isPending ? 'Saving…' : 'Save profile'}</button></div>
        </form>
      </section>
}
