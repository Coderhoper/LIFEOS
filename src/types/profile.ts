export type ProfileRecord = {
  id: string
  user_id: string
  full_legal_name: string
  preferred_name: string | null
  date_of_birth: string | null
  nationality: string | null
  location: string | null
  email: string | null
  phone: string | null
  biography: string | null
  mission_statement: string | null
  vision_statement: string | null
  interests: string[] | null
  avatar_path: string | null
  social_profiles: Record<string, unknown> | null
  professional_profiles: Record<string, unknown> | null
  headline: string | null
  base_currency: string
  timezone: string
}
