/**
 * Preferencje urządzenia (nie są danymi finansowymi, więc localStorage wystarcza):
 * motyw, ostatnio użyte konto, wybrany okres.
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { isValidISODate, periodOffset, rangeAt, todayISO, type DateRange, type ISODate, type PeriodKind } from '../lib/dates'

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

/** Zapis okresu: dla okresów kalendarzowych tylko rodzaj i przesunięcie względem dziś. */
type StoredPeriod =
  | { kind: Exclude<PeriodKind, 'custom'>; offset: number }
  | { kind: 'custom'; range: DateRange }

const PERIOD_KINDS = ['day', 'week', 'month', 'year'] as const

export function parseStoredPeriod(raw: string | null): StoredPeriod | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Record<string, unknown>
    if (v.kind === 'custom') {
      const r = v.range as DateRange | undefined
      if (r && isValidISODate(r.from) && isValidISODate(r.to) && r.from <= r.to) return { kind: 'custom', range: r }
      return null
    }
    if ((PERIOD_KINDS as readonly unknown[]).includes(v.kind)) {
      // Stary format ({kind, range}) zapisywał konkretne daty – traktujemy go jako bieżący okres.
      const offset = typeof v.offset === 'number' && Number.isInteger(v.offset) ? v.offset : 0
      return { kind: v.kind as Exclude<PeriodKind, 'custom'>, offset }
    }
  } catch {
    /* ignoruj */
  }
  return null
}

export function resolvePeriod(p: StoredPeriod, today: ISODate): PeriodState {
  if (p.kind === 'custom') return { kind: 'custom', range: p.range }
  return { kind: p.kind, range: rangeAt(p.kind, today, p.offset) }
}

export function toStoredPeriod(s: PeriodState, today: ISODate): StoredPeriod {
  if (s.kind === 'custom') return { kind: 'custom', range: s.range }
  return { kind: s.kind, offset: periodOffset(s.kind, s.range, today) }
}

/**
 * Dzisiejsza data (Europe/Warsaw), odświeżana po północy oraz po powrocie do aplikacji.
 * Aplikacja na iPhonie potrafi „żyć” w tle wiele dni – bez tego pulpit pokazywałby stary tydzień.
 */
export function useToday(): ISODate {
  const [today, setToday] = useState(() => todayISO())
  useEffect(() => {
    const check = () => setToday(todayISO())
    const onVis = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('focus', check)
    const t = setInterval(check, 60_000)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('focus', check)
      clearInterval(t)
    }
  }, [])
  return today
}

/**
 * Okres zapamiętywany w sesji osobno dla każdego ekranu. Domyślnie bieżący tydzień.
 * „Ten tydzień” pozostaje bieżącym tygodniem także następnego dnia – zakres jest
 * wyliczany na nowo z dzisiejszej daty.
 */
export function usePeriod(key: string, defaultKind: Exclude<PeriodKind, 'custom'> = 'week') {
  const storageKey = `finanse.period.${key}`
  const today = useToday()
  const [stored, setStored] = useState<StoredPeriod>(() => {
    let raw: string | null = null
    try {
      raw = sessionStorage.getItem(storageKey)
    } catch {
      /* ignoruj */
    }
    return parseStoredPeriod(raw) ?? { kind: defaultKind, offset: 0 }
  })
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(stored))
    } catch {
      /* ignoruj */
    }
  }, [storageKey, stored])
  const state = useMemo(() => resolvePeriod(stored, today), [stored, today])
  const set = useCallback((s: PeriodState) => setStored(toStoredPeriod(s, todayISO())), [])
  return [state, set] as const
}

/** Hook do prostych preferencji urządzenia w localStorage (współdzielony stan między komponentami). */
const localSubs = new Map<string, Set<() => void>>()

function useLocalPref<T extends string>(key: string, fallback: T): [T, (v: T) => void] {
  const subscribe = useCallback(
    (cb: () => void) => {
      const set = localSubs.get(key) ?? new Set()
      set.add(cb)
      localSubs.set(key, set)
      return () => set.delete(cb)
    },
    [key],
  )
  const read = useCallback(() => {
    try {
      return (localStorage.getItem(key) as T | null) ?? fallback
    } catch {
      return fallback
    }
  }, [key, fallback])
  const value = useSyncExternalStore(subscribe, read)
  const set = useCallback(
    (v: T) => {
      try {
        localStorage.setItem(key, v)
      } catch {
        /* ignoruj */
      }
      for (const cb of localSubs.get(key) ?? []) cb()
    },
    [key],
  )
  return [value, set]
}

/** Co pokazuje pulpit: 'sum' (suma kont wliczanych do salda) albo identyfikator jednego konta. */
export function useDashboardScope(): [string, (v: string) => void] {
  return useLocalPref<string>('finanse.dashboard.scope', 'sum')
}

/** Ukrycie kwoty salda na pulpicie (np. gdy ktoś patrzy na ekran). */
export function useHideBalance(): [boolean, (v: boolean) => void] {
  const [v, set] = useLocalPref<'0' | '1'>('finanse.dashboard.hideBalance', '0')
  return [v === '1', useCallback((b: boolean) => set(b ? '1' : '0'), [set])]
}
