import type { FieldConfig } from '../../components/CrudSection'

export const educationFields: FieldConfig[] = [
  { key: 'institution', label: 'Institution', required: true }, { key: 'qualification', label: 'Qualification' },
  { key: 'field', label: 'Field of study' }, { key: 'start_date', label: 'Start date', type: 'date' },
  { key: 'end_date', label: 'End date', type: 'date' }, { key: 'graduation_date', label: 'Graduation date', type: 'date' },
  { key: 'grade', label: 'Grade' }, { key: 'status', label: 'Status' }, { key: 'description', label: 'Description', type: 'textarea' },
]
export const employmentFields: FieldConfig[] = [
  { key: 'employer', label: 'Employer', required: true }, { key: 'job_title', label: 'Job title' },
  { key: 'department', label: 'Department' }, { key: 'employment_type', label: 'Employment type' },
  { key: 'location', label: 'Location' }, { key: 'start_date', label: 'Start date', type: 'date' },
  { key: 'end_date', label: 'End date', type: 'date' }, { key: 'is_current', label: 'Current position', type: 'checkbox' },
  { key: 'responsibilities', label: 'Responsibilities (comma separated)', type: 'array' },
  { key: 'achievements', label: 'Achievements (comma separated)', type: 'array' },
  { key: 'skills_gained', label: 'Skills gained (comma separated)', type: 'array' },
]
export const skillFields: FieldConfig[] = [
  { key: 'name', label: 'Skill name', required: true }, { key: 'category', label: 'Category' },
  { key: 'proficiency', label: 'Proficiency (0–5)', type: 'number' },
  { key: 'learning_status', label: 'Learning status', type: 'select', options: ['unset', 'planned', 'learning', 'practising', 'proficient'] },
  { key: 'last_reviewed_at', label: 'Last reviewed', type: 'date' },
  { key: 'evidence', label: 'Evidence', type: 'textarea' }, { key: 'learning_objectives', label: 'Learning objectives', type: 'textarea' },
]
export const certificationFields: FieldConfig[] = [
  { key: 'name', label: 'Certification', required: true }, { key: 'issuer', label: 'Issuer' },
  { key: 'issue_date', label: 'Issue date', type: 'date' }, { key: 'expiry_date', label: 'Expiry date', type: 'date' },
  { key: 'credential_id', label: 'Credential ID' }, { key: 'credential_url', label: 'Credential URL' }, { key: 'status', label: 'Status' },
]
export const bookFields: FieldConfig[] = [
  { key: 'title', label: 'Title', required: true }, { key: 'author', label: 'Author' },
  { key: 'status', label: 'Status' }, { key: 'pages_total', label: 'Total pages', type: 'number' },
  { key: 'pages_read', label: 'Pages read', type: 'number' }, { key: 'started_on', label: 'Started on', type: 'date' },
  { key: 'finished_on', label: 'Finished on', type: 'date' }, { key: 'rating', label: 'Rating', type: 'number' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
]
export const resourceFields: FieldConfig[] = [
  { key: 'type', label: 'Type', required: true, type: 'select', options: ['book', 'course', 'cert', 'video', 'other'] },
  { key: 'title', label: 'Title', required: true }, { key: 'provider', label: 'Provider' }, { key: 'url', label: 'URL' },
  { key: 'status', label: 'Status' }, { key: 'progress_pct', label: 'Progress (%)', type: 'number' },
  { key: 'started_on', label: 'Started on', type: 'date' }, { key: 'completed_on', label: 'Completed on', type: 'date' },
  { key: 'hours_planned', label: 'Planned hours', type: 'number' }, { key: 'hours_actual', label: 'Actual hours', type: 'number' },
]
