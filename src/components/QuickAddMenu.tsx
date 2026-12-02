import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'

const links = [
  ['Education record','/profile#education'], ['Employment record','/profile#employment'],
  ['Skill','/profile#skills'], ['Certification','/profile#certifications'],
  ['Book','/profile#books'], ['Learning resource','/profile#learning-resources'],
] as const

export function QuickAddMenu() {
  const [open, setOpen] = useState(false)
  return <div className="popover-anchor">
    <button className="primary-button quick-add-button" onClick={() => setOpen((value) => !value)}><Plus size={16}/> Quick add</button>
    {open && <section className="popover quick-add-popover"><strong>New profile record</strong>{links.map(([label,href]) => <Link key={href} to={href} onClick={() => setOpen(false)}>{label}</Link>)}</section>}
  </div>
}
