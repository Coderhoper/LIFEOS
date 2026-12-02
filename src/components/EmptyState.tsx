export function EmptyState({title,action}:{title:string;action?:string}) {
  return <div className="empty-state"><span className="empty-mark"/><strong>{title}</strong>{action&&<button>{action}</button>}</div>
}
