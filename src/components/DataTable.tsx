import { useMemo, useState } from 'react'

export type DataColumn<T> = { key: keyof T; label: string; render?: (row: T) => string }
type Props<T extends Record<string, unknown>> = { rows: T[]; columns: DataColumn<T>[]; pageSize?: number; filename?: string }

export function DataTable<T extends Record<string, unknown>>({ rows, columns, pageSize = 10, filename = 'lifeos-export.csv' }: Props<T>) {
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(0)
  const [sortKey, setSortKey] = useState<keyof T | null>(null)
  const [ascending, setAscending] = useState(true)
  const filtered = useMemo(() => {
    const term = filter.toLowerCase()
    const matches = rows.filter((row) => columns.some((column) => String(column.render?.(row) ?? row[column.key] ?? '').toLowerCase().includes(term)))
    if (!sortKey) return matches
    return [...matches].sort((a,b) => String(a[sortKey] ?? '').localeCompare(String(b[sortKey] ?? ''), undefined, { numeric: true }) * (ascending ? 1 : -1))
  }, [rows, columns, filter, sortKey, ascending])
  const visible = filtered.slice(page * pageSize, (page + 1) * pageSize)

  function exportCsv() {
    const quote = (value: string) => `"${value.replaceAll('"', '""')}"`
    const csv = [columns.map((column) => quote(column.label)).join(','), ...filtered.map((row) => columns.map((column) => quote(String(column.render?.(row) ?? row[column.key] ?? ''))).join(','))].join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return <div className="data-table-wrap">
    <div className="table-tools"><input aria-label="Filter rows" placeholder="Filter…" value={filter} onChange={(event) => { setFilter(event.target.value); setPage(0) }}/><button className="secondary-button compact" onClick={exportCsv}>Export CSV</button></div>
    <div className="table-scroll"><table><thead><tr>{columns.map((column) => <th key={String(column.key)}><button onClick={() => { setAscending((current) => sortKey === column.key ? !current : true); setSortKey(column.key) }}>{column.label}{sortKey === column.key ? (ascending ? ' ↑' : ' ↓') : ''}</button></th>)}</tr></thead>
      <tbody>{visible.map((row, index) => <tr key={String(row.id ?? index)}>{columns.map((column) => <td key={String(column.key)}>{column.render?.(row) ?? String(row[column.key] ?? '—')}</td>)}</tr>)}
      {!visible.length && <tr><td colSpan={columns.length} className="table-empty">No records yet</td></tr>}</tbody>
    </table></div>
    <div className="table-pagination"><span>{filtered.length ? `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, filtered.length)} of ${filtered.length}` : '0 records'}</span><div><button className="secondary-button compact" disabled={page === 0} onClick={() => setPage((value) => value - 1)}>Previous</button><button className="secondary-button compact" disabled={(page + 1) * pageSize >= filtered.length} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>
  </div>
}
