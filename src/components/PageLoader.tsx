export function PageLoader({ label }: { label: string }) {
  return <main className="page-loader" role="status"><span className="spinner" />{label}</main>
}
