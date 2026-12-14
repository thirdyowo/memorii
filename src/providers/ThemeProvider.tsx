import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { settingsRepo } from '@/db/repositories'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import type { ThemePreference } from '@/types'

type ResolvedTheme = 'light' | 'dark'

interface ThemeContextValue {
  theme: ThemePreference
  resolvedTheme: ResolvedTheme
  setTheme: (theme: ThemePreference) => Promise<void>
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const settings = useLiveQuery(() => settingsRepo.get(), [], undefined)
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  const theme = settings?.theme ?? 'system'
  const resolvedTheme: ResolvedTheme = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme

  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark')
    window.localStorage.setItem('memorii-theme', theme)
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      resolvedTheme === 'dark' ? '#171918' : '#F8F7F4',
    )
  }, [resolvedTheme, theme])

  const setTheme = useCallback(async (next: ThemePreference) => {
    await settingsRepo.update({ theme: next })
  }, [])

  const value = useMemo(() => ({ theme, resolvedTheme, setTheme }), [theme, resolvedTheme, setTheme])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used inside ThemeProvider')
  return context
}
