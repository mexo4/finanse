/**
 * Preferencje urządzenia (nie są danymi finansowymi, więc localStorage wystarcza):
 * motyw, ostatnio użyte konto, wybrany okres.
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { applyAppearance } from './appearance'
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
  applyAccent(t)
  const meta = document.querySelector('meta[name="theme-color"]')
  meta?.setAttribute('content', t === 'light' ? '#f3f5f9' : '#0b1020')
  // Własne tło, kształty, czcionka itd. (nadpisuje kolor paska przeglądarki, jeśli tło jest inne)
  applyAppearance(t)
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

export function useLocalPref<T extends string>(key: string, fallback: T): [T, (v: T) => void] {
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

/* ---------------- Personalizacja ---------------- */

/** Kolor akcentu (przyciski, wyróżnienia). Odcienie dobrane osobno dla motywu jasnego i ciemnego. */
export const ACCENTS = {
  blue: { label: 'Niebieski', dark: '#82a5ff', light: '#3459d1' },
  violet: { label: 'Fioletowy', dark: '#b49bff', light: '#6d4ad6' },
  teal: { label: 'Morski', dark: '#4fd1c5', light: '#0f7f76' },
  green: { label: 'Zielony', dark: '#6ad48a', light: '#1f8a45' },
  orange: { label: 'Pomarańczowy', dark: '#ffa45c', light: '#c2560c' },
  pink: { label: 'Różowy', dark: '#ff8fc0', light: '#c22a72' },
  red: { label: 'Czerwony', dark: '#ff8a8a', light: '#c62828' },
  slate: { label: 'Grafitowy', dark: '#b4c0d6', light: '#3c4a63' },
} as const
export type AccentKey = keyof typeof ACCENTS

const ACCENT_KEY = 'finanse.accent'

/** Kolor akcentu: klucz gotowego zestawu albo własny kolor „#rrggbb”. */
export type AccentValue = AccentKey | `#${string}`

export function isAccentValue(v: unknown): v is AccentValue {
  return typeof v === 'string' && (v in ACCENTS || /^#[0-9a-f]{6}$/.test(v))
}

export function getAccent(): AccentValue {
  try {
    const v = localStorage.getItem(ACCENT_KEY)
    return isAccentValue(v) ? v : 'blue'
  } catch {
    return 'blue'
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function shade(hex: string, f: number): string {
  const [r, g, b] = hexToRgb(hex).map((c) => Math.max(0, Math.min(255, Math.round(f < 0 ? c * (1 + f) : c + (255 - c) * f))))
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
}

/** Kolor akcentu dla motywu (własny kolor jest lekko rozjaśniany w motywie ciemnym dla czytelności). */
export function accentColor(v: AccentValue, theme: 'light' | 'dark'): string {
  if (v in ACCENTS) return ACCENTS[v as AccentKey][theme]
  return theme === 'dark' ? shade(v, 0.18) : v
}

/** Nadpisuje zmienne CSS akcentu dla bieżącego motywu (domyślny niebieski = brak nadpisania). */
export function applyAccent(theme: 'light' | 'dark') {
  const root = document.documentElement
  const v = getAccent()
  const props = ['--accent', '--accent-strong', '--accent-soft', '--accent-ink']
  if (v === 'blue') {
    for (const p of props) root.style.removeProperty(p)
    return
  }
  const c = accentColor(v, theme)
  const [r, g, b] = hexToRgb(c)
  root.style.setProperty('--accent', c)
  root.style.setProperty('--accent-strong', shade(c, theme === 'dark' ? -0.18 : -0.15))
  root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, ${theme === 'dark' ? 0.15 : 0.11})`)
  // Tekst na tle akcentu: ciemny na jasnych kolorach, biały na ciemnych (czytelność).
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  root.style.setProperty('--accent-ink', lum > 0.6 ? '#0b1020' : '#ffffff')
}

const accentSubs = new Set<() => void>()
export function setAccent(v: AccentValue) {
  if (!isAccentValue(v)) return
  try {
    localStorage.setItem(ACCENT_KEY, v)
  } catch {
    /* ignoruj */
  }
  applyTheme()
  for (const s of accentSubs) s()
}
export function useAccent(): [AccentValue, (v: AccentValue) => void] {
  const v = useSyncExternalStore((cb) => {
    accentSubs.add(cb)
    return () => accentSubs.delete(cb)
  }, getAccent)
  return [v, setAccent]
}

/** Sekcje pulpitu, które można ukrywać i przestawiać. */
export const DASHBOARD_SECTIONS = {
  summary: 'Saldo i podsumowanie okresu',
  due: 'Płatności do potwierdzenia',
  quickEntry: 'Szybki wpis tekstem („bus 8”)',
  quick: 'Szybkie dodawanie (szablony)',
  timeChart: 'Wydatki w czasie',
  categories: 'Wydatki według kategorii',
  recent: 'Ostatnie operacje',
  upcoming: 'Nadchodzące płatności',
  budgets: 'Budżety (miesięczne i tygodniowe)',
  goals: 'Cele oszczędnościowe',
  debts: 'Długi i pożyczki',
  reports: 'Przypięte własne raporty',
} as const
export type DashboardSection = keyof typeof DASHBOARD_SECTIONS
export const DEFAULT_DASHBOARD_ORDER = Object.keys(DASHBOARD_SECTIONS) as DashboardSection[]

export interface DashboardLayout {
  order: DashboardSection[]
  hidden: DashboardSection[]
}

/** Odczyt układu odporny na stare / uszkodzone zapisy: nieznane sekcje są pomijane, nowe dopisywane na końcu. */
export function parseDashboardLayout(raw: string | null): DashboardLayout {
  const known = new Set<string>(DEFAULT_DASHBOARD_ORDER)
  try {
    const v = raw ? (JSON.parse(raw) as Partial<DashboardLayout>) : {}
    const order = (Array.isArray(v.order) ? v.order : []).filter((s, i, a): s is DashboardSection => known.has(s) && a.indexOf(s) === i)
    for (const s of DEFAULT_DASHBOARD_ORDER) if (!order.includes(s)) order.push(s)
    const hidden = (Array.isArray(v.hidden) ? v.hidden : []).filter((s): s is DashboardSection => known.has(s))
    return { order, hidden: [...new Set(hidden)] }
  } catch {
    return { order: [...DEFAULT_DASHBOARD_ORDER], hidden: [] }
  }
}

export function useDashboardLayout(): [DashboardLayout, (l: DashboardLayout | null) => void] {
  const [raw, setRaw] = useLocalPref<string>('finanse.dashboard.layout', '')
  const layout = useMemo(() => parseDashboardLayout(raw || null), [raw])
  const set = useCallback((l: DashboardLayout | null) => setRaw(l ? JSON.stringify(l) : ''), [setRaw])
  return [layout, set]
}

/** Domyślny okres pulpitu (używany przy otwarciu aplikacji). */
export function useDashboardDefaultPeriod(): [Exclude<PeriodKind, 'custom'>, (k: Exclude<PeriodKind, 'custom'>) => void] {
  return useLocalPref<Exclude<PeriodKind, 'custom'>>('finanse.dashboard.defaultPeriod', 'week')
}
