/**
 * Preferencje urządzenia (nie są danymi finansowymi, więc localStorage wystarcza):
 * motyw, ostatnio użyte konto, wybrany okres.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { rangeFor, todayISO, type DateRange, type PeriodKind } from '../lib/dates'

export type ThemeMode = 'system' | 'light' | 'dark'

const THEME_KEY = 'finanse.theme'
const themeSubs = new Set<() => void>()

export function getThemeMode(): ThemeMode {
  const v = localStorage.getItem(THEME_KEY)
  return v === 'light' || v === 'dark' ? v : 'system'
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode !== 'system') return mode
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

export function applyTheme() {
  const t = resolveTheme(getThemeMode())
  document.documentElement.dataset.theme = t
  const meta = document.querySelector('meta[name="theme-color"]')
  meta?.setAttribute('content', t === 'light' ? '#f3f5f9' : '#0b1020')
}

export function setThemeMode(mode: ThemeMode) {
  localStorage.setItem(THEME_KEY, mode)
  applyTheme()
  for (const s of themeSubs) s()
}

export function useThemeMode(): [ThemeMode, (m: ThemeMode) => void] {
  const mode = useSyncExternalStore(
    (cb) => {
      themeSubs.add(cb)
      return () => themeSubs.delete(cb)
    },
    getThemeMode,
  )
  return [mode, setThemeMode]
}

export function initTheme() {
  applyTheme()
  window.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', applyTheme)
}

export function getLastAccount(): string | null {
  return localStorage.getItem('finanse.lastAccount')
}
export function setLastAccount(id: string) {
  localStorage.setItem('finanse.lastAccount', id)
}

export interface PeriodState {
  kind: PeriodKind
  range: DateRange
}

/** Okres zapamiętywany w sesji osobno dla każdego ekranu. Domyślnie bieżący tydzień. */
export function usePeriod(key: string, defaultKind: Exclude<PeriodKind, 'custom'> = 'week') {
  const storageKey = `finanse.period.${key}`
  const [state, setState] = useState<PeriodState>(() => {
    try {
      const raw = sessionStorage.getItem(storageKey)
      if (raw) return JSON.parse(raw) as PeriodState
    } catch {
      /* ignoruj */
    }
    return { kind: defaultKind, range: rangeFor(defaultKind, todayISO()) }
  })
  useEffect(() => {
    sessionStorage.setItem(storageKey, JSON.stringify(state))
  }, [storageKey, state])
  const set = useCallback((s: PeriodState) => setState(s), [])
  return [state, set] as const
}
