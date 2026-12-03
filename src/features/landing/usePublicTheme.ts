import { useEffect, useState } from 'react'

function readSavedTheme(): 'dark' | 'light' {
  try {
    return localStorage.getItem('lifeos-public-theme') === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

export function usePublicTheme() {
  const [theme, setTheme] = useState<'dark' | 'light'>(readSavedTheme)

  useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light')
    try {
      localStorage.setItem('lifeos-public-theme', theme)
    } catch {
      // Theme selection still works for this visit if browser storage is unavailable.
    }
  }, [theme])

  function toggleTheme() {
    setTheme((current) => current === 'dark' ? 'light' : 'dark')
  }

  return { theme, toggleTheme }
}
