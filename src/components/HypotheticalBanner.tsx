export function HypotheticalBanner({ children = 'Hypothetical illustration only. This is not a guaranteed outcome.' }: { children?: string }) {
  return <aside className="hypothetical-banner">{children}</aside>
}
