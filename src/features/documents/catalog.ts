export const documentCategories = [
  ['personal_id', 'Personal ID'],
  ['academic_certificates', 'Academic certificates'],
  ['cv_professional', 'CV / professional'],
  ['employment_contracts', 'Employment contracts'],
  ['financial_statements', 'Financial statements'],
  ['investment_statements', 'Investment statements'],
  ['forex_reports', 'Forex reports'],
  ['project_documentation', 'Project documentation'],
  ['certificates', 'Certificates'],
  ['other', 'Other'],
] as const

export type DocumentEntityTable =
  | 'profiles' | 'education' | 'employment_history' | 'goals' | 'projects'
  | 'income_transactions' | 'investment_transactions' | 'forex_trades' | 'assets' | 'liabilities'
