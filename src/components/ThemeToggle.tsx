import { Moon, Sun } from 'lucide-react'
export function ThemeToggle({ theme, onToggle, disabled = false }: { theme: string; onToggle: () => void; disabled?: boolean }) {
  return <button className="icon-button" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={onToggle} disabled={disabled}>
    {theme === 'dark' ? <Sun size={18}/> : <Moon size={18}/>}
  </button>
}
