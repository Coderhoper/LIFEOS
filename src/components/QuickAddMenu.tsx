import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'

const links = [
  ['Goal','/goals?create=1'], ['Activity','/activities?create=1'], ['Habit','/habits?create=1'],
  ['Income transaction','/income?create=1'], ['Forex trade','/forex?create=trade'],
  ['Investment transaction','/investments?create=transaction'],
  ['Project','/projects?create=project'], ['Task','/projects?create=task'],
  ['Learning topic','/software?create=topic'], ['Learning session','/software?create=session'],
  ['Asset','/net-worth?create=asset'], ['Liability','/net-worth?create=liability'],
  ['Education record','/profile#education'], ['Employment record','/profile#employment'],
  ['Skill','/profile#skills'], ['Certification','/profile#certifications'],
  ['Book','/profile#books'], ['Learning resource','/profile#learning-resources'],
  ['Document','/documents?create=1'],
] as const

export function QuickAddMenu() {
  const [open, setOpen] = useState(false)
  return <div className="popover-anchor quick-add-anchor">
    <button className="primary-button quick-add-button" aria-label="Quick add" aria-expanded={open} onClick={() => setOpen((value) => !value)}><Plus size={19}/><span>Quick add</span></button>
    {open && <section className="popover quick-add-popover"><strong>Quick add</strong>{links.map(([label,href]) => <Link key={href} to={href} onClick={() => setOpen(false)}>{label}</Link>)}</section>}
  </div>
}
