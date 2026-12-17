/**
 * Własny wygląd aplikacji (preferencja urządzenia, localStorage – to nie są dane finansowe):
 * tło, wzór, zaokrąglenia, gęstość, skala, czcionka, styl kart i ikon, kolory kwot, kontrast,
 * animacje, szerokość, dolny pasek, menu (nazwy, kolejność, ikony, widoczność), ekran startowy,
 * zapisane motywy oraz eksport/import.
 * Wszystko jest stosowane przez zmienne CSS i atrybuty data-* na <html>, bez przeładowania.
 */
import { useSyncExternalStore } from 'react'
import { NAV_BY_KEY, NAV_ITEMS } from '../lib/navItems'

export type Density = 'compact' | 'normal' | 'comfortable' | 'spacious'
export type FontKey = 'system' | 'rounded' | 'serif' | 'mono' | 'humanist' | 'geometric' | 'condensed' | 'classic'
export type CardStyle = 'border' | 'shadow' | 'flat' | 'outline' | 'glass' | 'elevated'
export type BgPattern = 'none' | 'gradient' | 'glow' | 'dots' | 'grid' | 'diagonal' | 'aurora'
export type IconShape = 'round' | 'squircle' | 'square' | 'sharp'
export type IconStyle = 'filled' | 'soft' | 'outline'
export type AmountColors = 'classic' | 'blueOrange' | 'tealPink' | 'violetGold' | 'mono' | 'custom'
export type ContentWidth = 'narrow' | 'normal' | 'wide' | 'full'
export type NavLabels = 'all' | 'active' | 'none'
export type HeadWeight = 'light' | 'normal' | 'bold'
export type ButtonShape = 'auto' | 'pill' | 'square'

export interface MenuPrefs {
  /** Kolejność kluczy z NAV_ITEMS */
  order: string[]
  /** Nadpisana widoczność (true = pokaż, false = ukryj) */
  vis: Record<string, boolean>
  /** Własne nazwy */
  names: Record<string, string>
  /** Własne ikony (klucz z rejestru ikon albo „emoji:…”) */
  icons: Record<string, string>
}

export interface Appearance {
  bgDark: string
  bgLight: string
  pattern: BgPattern
  patternStrength: number
  radius: number
  density: Density
  scale: number
  baseFont: number
  font: FontKey
  headWeight: HeadWeight
  cards: CardStyle
  buttons: ButtonShape
  amounts: AmountColors
  posColor: string
  negColor: string
  boldAmounts: boolean
  iconShape: IconShape
  iconStyle: IconStyle
  highContrast: boolean
  reduceMotion: boolean
  width: ContentWidth
  sidebarWidth: number
  navLabels: NavLabels
  /** 4 miejsca dolnego paska (klucze NAV_ITEMS albo „more”) */
  bottom: string[]
  startPage: string
  /** Własne nazwy menu także w nagłówkach ekranów */
  titles: boolean
  menu: MenuPrefs
}

/* ---------------- Gotowe wartości ---------------- */

export const BG_DARK: Record<string, { label: string; color: string }> = {
  default: { label: 'Granat (domyślne)', color: '#0b1020' },
  midnight: { label: 'Północ', color: '#05070f' },
  oled: { label: 'Czerń OLED', color: '#000000' },
  graphite: { label: 'Grafit', color: '#141414' },
  slate: { label: 'Łupek', color: '#0f1419' },
  ocean: { label: 'Ocean', color: '#061418' },
  forest: { label: 'Las', color: '#08130f' },
  plum: { label: 'Śliwka', color: '#120c1c' },
  wine: { label: 'Wino', color: '#170a10' },
  coffee: { label: 'Kawa', color: '#16110c' },
}
export const BG_LIGHT: Record<string, { label: string; color: string }> = {
  default: { label: 'Chłodna szarość (domyślne)', color: '#f3f5f9' },
  white: { label: 'Biel', color: '#ffffff' },
  paper: { label: 'Papier', color: '#f6f1e7' },
  sand: { label: 'Piasek', color: '#f3ecdf' },
  stone: { label: 'Kamień', color: '#efeeeb' },
  sky: { label: 'Niebo', color: '#edf3fb' },
  mint: { label: 'Mięta', color: '#ecf6f0' },
  rose: { label: 'Róż', color: '#fbeff2' },
  lavender: { label: 'Lawenda', color: '#f2effa' },
}

export const PATTERNS: Record<BgPattern, string> = {
  none: 'Jednolite', gradient: 'Gradient', glow: 'Poświata', aurora: 'Zorza', dots: 'Kropki', grid: 'Kratka', diagonal: 'Skośne paski',
}
export const DENSITIES: Record<Density, string> = { compact: 'Zwarta', normal: 'Normalna', comfortable: 'Wygodna', spacious: 'Przestronna' }
export const FONTS: Record<FontKey, { label: string; stack: string }> = {
  system: { label: 'Systemowa', stack: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" },
  rounded: { label: 'Zaokrąglona', stack: "ui-rounded, 'SF Pro Rounded', 'Nunito', 'Varela Round', 'Arial Rounded MT Bold', system-ui, sans-serif" },
  serif: { label: 'Szeryfowa', stack: "ui-serif, 'New York', 'Iowan Old Style', Georgia, Cambria, 'Times New Roman', serif" },
  mono: { label: 'Maszynowa (mono)', stack: "ui-monospace, 'SF Mono', 'Cascadia Mono', 'Cascadia Code', Menlo, Consolas, monospace" },
  humanist: { label: 'Humanistyczna', stack: "'Gill Sans', 'Gill Sans MT', 'Trebuchet MS', 'Segoe UI', 'Fira Sans', system-ui, sans-serif" },
  geometric: { label: 'Geometryczna', stack: "'Avenir Next', Avenir, 'Century Gothic', Futura, 'Montserrat', system-ui, sans-serif" },
  condensed: { label: 'Wąska', stack: "'Avenir Next Condensed', 'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue', system-ui, sans-serif" },
  classic: { label: 'Klasyczna (Helvetica/Arial)', stack: "'Helvetica Neue', Helvetica, Arial, sans-serif" },
}
export const CARD_STYLES: Record<CardStyle, string> = {
  border: 'Z obramowaniem', shadow: 'Z cieniem', elevated: 'Uniesione', flat: 'Płaskie', outline: 'Tylko kontur', glass: 'Szkło (rozmycie)',
}
export const ICON_SHAPES: Record<IconShape, string> = { round: 'Koło', squircle: 'Zaokrąglony kwadrat', square: 'Kwadrat', sharp: 'Ostre rogi' }
export const ICON_STYLES: Record<IconStyle, string> = { filled: 'Pełne', soft: 'Pastelowe', outline: 'Kontur' }
export const AMOUNT_COLORS: Record<AmountColors, { label: string; dark?: [string, string]; light?: [string, string] }> = {
  classic: { label: 'Zieleń / czerwień (domyślne)' },
  blueOrange: { label: 'Niebieski / pomarańczowy (dla daltonistów)', dark: ['#6cb2ff', '#ffa45c'], light: ['#1f6fd1', '#c2560c'] },
  tealPink: { label: 'Morski / różowy', dark: ['#4fd1c5', '#ff8fc0'], light: ['#0f7f76', '#c22a72'] },
  violetGold: { label: 'Fiolet / złoto', dark: ['#b49bff', '#f5c04c'], light: ['#6d4ad6', '#a86b00'] },
  mono: { label: 'Bez kolorów (tylko znak ±)', dark: ['#e8ecf4', '#c9d0dc'], light: ['#0f172a', '#3c4a63'] },
  custom: { label: 'Własne kolory' },
}
export const WIDTHS: Record<ContentWidth, { label: string; px: string }> = {
  narrow: { label: 'Wąska', px: '860px' }, normal: { label: 'Normalna', px: '1280px' }, wide: { label: 'Szeroka', px: '1600px' }, full: { label: 'Cały ekran', px: 'none' },
}

export const DEFAULT_APPEARANCE: Appearance = {
  bgDark: 'default',
  bgLight: 'default',
  pattern: 'none',
  patternStrength: 50,
  radius: 14,
  density: 'normal',
  scale: 100,
  baseFont: 15,
  font: 'system',
  headWeight: 'normal',
  cards: 'border',
  buttons: 'auto',
  amounts: 'classic',
  posColor: '#2fa36b',
  negColor: '#d84a5a',
  boldAmounts: false,
  iconShape: 'round',
  iconStyle: 'filled',
  highContrast: false,
  reduceMotion: false,
  width: 'normal',
  sidebarWidth: 248,
  navLabels: 'all',
  bottom: ['dashboard', 'transactions', 'accounts', 'more'],
  startPage: 'dashboard',
  titles: true,
  menu: { order: [], vis: {}, names: {}, icons: {} },
}

/** Pola wyglądu (bez menu, dolnego paska i ekranu startowego) – to zapisują i wczytują motywy. */
export const VISUAL_KEYS = [
  'bgDark', 'bgLight', 'pattern', 'patternStrength', 'radius', 'density', 'scale', 'baseFont', 'font', 'headWeight', 'cards', 'buttons',
  'amounts', 'posColor', 'negColor', 'boldAmounts', 'iconShape', 'iconStyle', 'highContrast', 'reduceMotion', 'width', 'sidebarWidth', 'navLabels',
] as const satisfies readonly (keyof Appearance)[]
export type VisualKey = (typeof VISUAL_KEYS)[number]
export type Visual = Pick<Appearance, VisualKey>

export const THEME_PRESETS: { key: string; label: string; v: Partial<Visual> }[] = [
  { key: 'default', label: 'Domyślny', v: {} },
  { key: 'compact', label: 'Kompaktowy', v: { density: 'compact', radius: 9, scale: 95, iconShape: 'squircle' } },
  { key: 'big', label: 'Duży i wygodny', v: { density: 'comfortable', scale: 115, baseFont: 16, headWeight: 'bold' } },
  { key: 'soft', label: 'Miękki', v: { radius: 24, cards: 'shadow', iconShape: 'squircle', iconStyle: 'soft', buttons: 'pill', font: 'rounded', density: 'comfortable' } },
  { key: 'sharp', label: 'Ostry', v: { radius: 2, cards: 'outline', iconShape: 'sharp', buttons: 'square', headWeight: 'bold' } },
  { key: 'oled', label: 'OLED', v: { bgDark: 'oled', cards: 'outline', highContrast: true, pattern: 'none' } },
  { key: 'paper', label: 'Papier', v: { bgLight: 'paper', bgDark: 'coffee', font: 'serif', cards: 'flat', iconStyle: 'soft', radius: 8 } },
  { key: 'terminal', label: 'Terminal', v: { bgDark: 'graphite', font: 'mono', radius: 3, iconShape: 'square', iconStyle: 'outline', cards: 'outline', buttons: 'square', density: 'compact' } },
  { key: 'glass', label: 'Szkło', v: { pattern: 'aurora', patternStrength: 70, cards: 'glass', radius: 20, iconStyle: 'soft' } },
  { key: 'forest', label: 'Las', v: { bgDark: 'forest', bgLight: 'mint', pattern: 'gradient', iconShape: 'squircle' } },
  { key: 'ocean', label: 'Ocean', v: { bgDark: 'ocean', bgLight: 'sky', pattern: 'glow', cards: 'elevated', radius: 18 } },
  { key: 'plum', label: 'Śliwka', v: { bgDark: 'plum', bgLight: 'lavender', pattern: 'dots', patternStrength: 35, font: 'geometric' } },
  { key: 'colorblind', label: 'Dla daltonistów', v: { amounts: 'blueOrange', highContrast: true, iconStyle: 'filled' } },
]

/* ---------------- Walidacja ---------------- */

const HEX = /^#[0-9a-f]{6}$/
const oneOf = <T extends string>(v: unknown, opts: Record<T, unknown>, d: T): T => (typeof v === 'string' && v in opts ? (v as T) : d)
const num = (v: unknown, min: number, max: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d)
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
const hex = (v: unknown, d: string) => (typeof v === 'string' && HEX.test(v.toLowerCase()) ? v.toLowerCase() : d)
const bg = (v: unknown, presets: Record<string, unknown>, d: string) =>
  typeof v === 'string' && (v in presets || HEX.test(v.toLowerCase())) ? (v in presets ? v : v.toLowerCase()) : d
const navKey = (k: unknown): k is string => typeof k === 'string' && NAV_BY_KEY.has(k)
const cleanText = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max) : '')
const iconKey = (s: unknown) => (typeof s === 'string' && s.length <= 40 && /^(emoji:.{1,16}|[a-z0-9-]{1,40})$/u.test(s) ? s : '')

export function sanitizeMenu(raw: unknown): MenuPrefs {
  const m = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const order = (Array.isArray(m.order) ? m.order : []).filter((k, i, a): k is string => navKey(k) && a.indexOf(k) === i)
  const vis: Record<string, boolean> = {}
  const names: Record<string, string> = {}
  const icons: Record<string, string> = {}
  for (const [k, v] of Object.entries((m.vis && typeof m.vis === 'object' ? m.vis : {}) as Record<string, unknown>)) if (navKey(k) && typeof v === 'boolean') vis[k] = v
  for (const [k, v] of Object.entries((m.names && typeof m.names === 'object' ? m.names : {}) as Record<string, unknown>)) {
    const t = cleanText(v, 40)
    if (navKey(k) && t) names[k] = t
  }
  for (const [k, v] of Object.entries((m.icons && typeof m.icons === 'object' ? m.icons : {}) as Record<string, unknown>)) {
    const t = iconKey(v)
    if (navKey(k) && t) icons[k] = t
  }
  return { order, vis, names, icons }
}

export function sanitizeBottom(raw: unknown): string[] {
  const src = Array.isArray(raw) ? raw.slice(0, 4) : []
  const out: string[] = []
  for (const k of src) if ((k === 'more' || navKey(k)) && !out.includes(k)) out.push(k)
  for (const d of [...DEFAULT_APPEARANCE.bottom, ...NAV_ITEMS.map((n) => n.key)]) {
    if (out.length >= 4) break
    if (!out.includes(d)) out.push(d)
  }
  // „Więcej” musi zostać – inaczej część ekranów byłaby nieosiągalna na telefonie.
  if (!out.includes('more')) out[3] = 'more'
  return out
}

export function sanitizeAppearance(raw: unknown): Appearance {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const D = DEFAULT_APPEARANCE
  return {
    bgDark: bg(v.bgDark, BG_DARK, D.bgDark),
    bgLight: bg(v.bgLight, BG_LIGHT, D.bgLight),
    pattern: oneOf(v.pattern, PATTERNS, D.pattern),
    patternStrength: num(v.patternStrength, 0, 100, D.patternStrength),
    radius: num(v.radius, 0, 28, D.radius),
    density: oneOf(v.density, DENSITIES, D.density),
    scale: num(v.scale, 80, 150, D.scale),
    baseFont: num(v.baseFont, 13, 19, D.baseFont),
    font: oneOf(v.font, FONTS, D.font),
    headWeight: oneOf(v.headWeight, { light: 1, normal: 1, bold: 1 }, D.headWeight),
    cards: oneOf(v.cards, CARD_STYLES, D.cards),
    buttons: oneOf(v.buttons, { auto: 1, pill: 1, square: 1 }, D.buttons),
    amounts: oneOf(v.amounts, AMOUNT_COLORS, D.amounts),
    posColor: hex(v.posColor, D.posColor),
    negColor: hex(v.negColor, D.negColor),
    boldAmounts: bool(v.boldAmounts, D.boldAmounts),
    iconShape: oneOf(v.iconShape, ICON_SHAPES, D.iconShape),
    iconStyle: oneOf(v.iconStyle, ICON_STYLES, D.iconStyle),
    highContrast: bool(v.highContrast, D.highContrast),
    reduceMotion: bool(v.reduceMotion, D.reduceMotion),
    width: oneOf(v.width, WIDTHS, D.width),
    sidebarWidth: num(v.sidebarWidth, 200, 340, D.sidebarWidth),
    navLabels: oneOf(v.navLabels, { all: 1, active: 1, none: 1 }, D.navLabels),
    bottom: sanitizeBottom(v.bottom),
    startPage: navKey(v.startPage) ? v.startPage : D.startPage,
    titles: bool(v.titles, D.titles),
    menu: sanitizeMenu(v.menu),
  }
}

/* ---------------- Kolory ---------------- */

function rgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function toHex([r, g, b]: number[]): string {
  return `#${((1 << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)).toString(16).slice(1)}`
}
/** Mieszanie dwóch kolorów (t = udział koloru b). */
export function mix(a: string, b: string, t: number): string {
  const A = rgb(a)
  const B = rgb(b)
  return toHex(A.map((c, i) => c + (B[i] - c) * t))
}
/** Względna luminancja WCAG (0–1). */
export function luminance(h: string): number {
  const [r, g, b] = rgb(h).map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function bgColor(a: Pick<Appearance, 'bgDark' | 'bgLight'>, theme: 'light' | 'dark'): string {
  const v = theme === 'dark' ? a.bgDark : a.bgLight
  const presets = theme === 'dark' ? BG_DARK : BG_LIGHT
  return v in presets ? presets[v].color : v
}

/**
 * Powierzchnie (tło, karty, pola) wyliczone z koloru tła. Zbyt jasne tło w motywie ciemnym
 * (i zbyt ciemne w jasnym) jest przyciemniane/rozjaśniane, aby tekst pozostał czytelny.
 */
export function surfacesFor(bgHex: string, theme: 'light' | 'dark') {
  let b = bgHex
  if (theme === 'dark') {
    for (let i = 0; i < 20 && luminance(b) > 0.035; i++) b = mix(b, '#000000', 0.15)
    return { bg: b, bg2: mix(b, '#ffffff', 0.02), surface: mix(b, '#ffffff', 0.05), surface2: mix(b, '#ffffff', 0.085), surface3: mix(b, '#ffffff', 0.125) }
  }
  for (let i = 0; i < 20 && luminance(b) < 0.8; i++) b = mix(b, '#ffffff', 0.2)
  return { bg: b, bg2: mix(b, '#000000', 0.025), surface: mix(b, '#ffffff', 0.8), surface2: mix(b, '#000000', 0.015), surface3: mix(b, '#000000', 0.055) }
}

/* ---------------- Magazyn ---------------- */

const KEY = 'finanse.appearance'
const SAVED_KEY = 'finanse.appearance.saved'
const subs = new Set<() => void>()
let cacheRaw: string | null | undefined
let cache: Appearance = DEFAULT_APPEARANCE

function readRaw(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function getAppearance(): Appearance {
  const raw = readRaw()
  if (raw !== cacheRaw) {
    cacheRaw = raw
    try {
      cache = raw ? sanitizeAppearance(JSON.parse(raw)) : DEFAULT_APPEARANCE
    } catch {
      cache = DEFAULT_APPEARANCE
    }
  }
  return cache
}

export function setAppearance(next: Appearance | ((a: Appearance) => Appearance)) {
  const v = sanitizeAppearance(typeof next === 'function' ? next(getAppearance()) : next)
  try {
    localStorage.setItem(KEY, JSON.stringify(v))
  } catch {
    /* ignoruj – np. tryb prywatny */
  }
  applyAppearance()
  for (const s of subs) s()
}

export function patchAppearance(p: Partial<Appearance>) {
  setAppearance((a) => ({ ...a, ...p }))
}

export function resetAppearance(part: 'all' | 'visual' | 'menu' = 'all') {
  if (part === 'all') return setAppearance(DEFAULT_APPEARANCE)
  if (part === 'menu') return patchAppearance({ menu: DEFAULT_APPEARANCE.menu, bottom: DEFAULT_APPEARANCE.bottom, startPage: 'dashboard', titles: true })
  const v: Partial<Appearance> = {}
  for (const k of VISUAL_KEYS) (v as Record<string, unknown>)[k] = DEFAULT_APPEARANCE[k]
  patchAppearance(v)
}

export function useAppearance(): Appearance {
  return useSyncExternalStore((cb) => {
    subs.add(cb)
    return () => subs.delete(cb)
  }, getAppearance)
}

export function visualOf(a: Appearance): Visual {
  const v = {} as Record<string, unknown>
  for (const k of VISUAL_KEYS) v[k] = a[k]
  return v as Visual
}

/* ---------------- Zapisane motywy ---------------- */

export interface SavedTheme {
  name: string
  v: Visual
  accent?: string
}

export function getSavedThemes(): SavedTheme[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]') as unknown
    if (!Array.isArray(raw)) return []
    return raw
      .filter((t): t is { name: unknown; v: unknown; accent?: unknown } => !!t && typeof t === 'object')
      .map((t) => ({ name: cleanText(t.name, 40) || 'Motyw', v: visualOf(sanitizeAppearance(t.v)), accent: typeof t.accent === 'string' ? t.accent : undefined }))
      .slice(0, 50)
  } catch {
    return []
  }
}
const savedSubs = new Set<() => void>()
let savedCacheRaw: string | null | undefined
let savedCache: SavedTheme[] = []
function getSavedCached(): SavedTheme[] {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(SAVED_KEY)
  } catch {
    /* ignoruj */
  }
  if (raw !== savedCacheRaw) {
    savedCacheRaw = raw
    savedCache = getSavedThemes()
  }
  return savedCache
}
export function setSavedThemes(list: SavedTheme[]) {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 50)))
  } catch {
    /* ignoruj */
  }
  for (const s of savedSubs) s()
}
export function useSavedThemes(): SavedTheme[] {
  return useSyncExternalStore((cb) => {
    savedSubs.add(cb)
    return () => savedSubs.delete(cb)
  }, getSavedCached)
}

/* ---------------- Eksport / import ---------------- */

export interface AppearanceFile {
  app: 'finanse'
  kind: 'appearance'
  version: 1
  appearance: Appearance
  accent?: string
  theme?: string
  saved?: SavedTheme[]
}

export function parseAppearanceFile(text: string): AppearanceFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('To nie jest poprawny plik JSON.')
  }
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (o.app !== 'finanse' || o.kind !== 'appearance') throw new Error('To nie jest plik wyglądu aplikacji Finanse.')
  return {
    app: 'finanse',
    kind: 'appearance',
    version: 1,
    appearance: sanitizeAppearance(o.appearance),
    accent: typeof o.accent === 'string' ? o.accent : undefined,
    theme: o.theme === 'light' || o.theme === 'dark' || o.theme === 'system' ? o.theme : undefined,
    saved: Array.isArray(o.saved)
      ? o.saved.filter((t): t is Record<string, unknown> => !!t && typeof t === 'object').map((t) => ({ name: cleanText(t.name, 40) || 'Motyw', v: visualOf(sanitizeAppearance(t.v)), accent: typeof t.accent === 'string' ? t.accent : undefined })).slice(0, 50)
      : undefined,
  }
}

/* ---------------- Menu ---------------- */

export interface ResolvedNavItem {
  key: string
  to: string
  label: string
  defaultLabel: string
  icon: string | null
  Icon: (typeof NAV_ITEMS)[number]['icon']
  end?: boolean
  visible: boolean
}

export function resolveMenu(m: MenuPrefs): ResolvedNavItem[] {
  const keys = [...m.order.filter((k) => NAV_BY_KEY.has(k))]
  // Nowe ekrany (spoza zapisanej kolejności) trafiają w swoje domyślne miejsce.
  NAV_ITEMS.forEach((n, i) => {
    if (keys.includes(n.key)) return
    const prev = NAV_ITEMS.slice(0, i).reverse().find((p) => keys.includes(p.key))
    keys.splice(prev ? keys.indexOf(prev.key) + 1 : 0, 0, n.key)
  })
  return keys.map((k) => {
    const n = NAV_BY_KEY.get(k)!
    return {
      key: k, to: n.to, label: m.names[k] || n.label, defaultLabel: n.label, icon: m.icons[k] || null, Icon: n.icon, end: n.end,
      visible: m.vis[k] ?? !n.hidden,
    }
  })
}

export function useMenu(): ResolvedNavItem[] {
  const a = useAppearance()
  return resolveMenu(a.menu)
}

/* ---------------- Zastosowanie ---------------- */

const ROOT_VARS = ['--bg', '--bg-2', '--surface', '--surface-2', '--surface-3', '--radius', '--radius-sm', '--radius-xs', '--font', '--content-max', '--sidebar-w', '--pattern-a', '--fw-head', '--base-font'] as const

export function applyAppearance(themeArg?: 'light' | 'dark') {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const theme = themeArg ?? (root.dataset.theme === 'light' ? 'light' : 'dark')
  const a = getAppearance()
  const st = root.style
  for (const p of ROOT_VARS) st.removeProperty(p)

  // Tło i powierzchnie (domyślne tło = wartości z arkusza stylów)
  const isDefaultBg = (theme === 'dark' ? a.bgDark : a.bgLight) === 'default'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (!isDefaultBg) {
    const s = surfacesFor(bgColor(a, theme), theme)
    st.setProperty('--bg', s.bg)
    st.setProperty('--bg-2', s.bg2)
    st.setProperty('--surface', s.surface)
    st.setProperty('--surface-2', s.surface2)
    st.setProperty('--surface-3', s.surface3)
    meta?.setAttribute('content', s.bg)
  }
  if (a.radius !== DEFAULT_APPEARANCE.radius) {
    st.setProperty('--radius', `${a.radius}px`)
    st.setProperty('--radius-sm', `${Math.round(a.radius * 0.72)}px`)
    st.setProperty('--radius-xs', `${Math.round(a.radius * 0.5)}px`)
  }
  if (a.font !== 'system') st.setProperty('--font', FONTS[a.font].stack)
  if (a.width !== 'normal') st.setProperty('--content-max', WIDTHS[a.width].px)
  if (a.sidebarWidth !== DEFAULT_APPEARANCE.sidebarWidth) st.setProperty('--sidebar-w', `${a.sidebarWidth}px`)
  st.setProperty('--pattern-a', String(a.patternStrength / 100))
  if (a.headWeight !== 'normal') st.setProperty('--fw-head', a.headWeight === 'bold' ? '760' : '520')
  if (a.baseFont !== DEFAULT_APPEARANCE.baseFont) st.setProperty('--base-font', `${a.baseFont}px`)

  // Kolory kwot
  for (const p of ['--pos', '--pos-soft', '--neg', '--neg-soft']) st.removeProperty(p)
  let pair: [string, string] | undefined
  if (a.amounts === 'custom') pair = theme === 'dark' ? [mix(a.posColor, '#ffffff', 0.18), mix(a.negColor, '#ffffff', 0.18)] : [a.posColor, a.negColor]
  else pair = AMOUNT_COLORS[a.amounts][theme]
  if (pair) {
    const [p, n] = pair
    const soft = (h: string) => {
      const [r, g, b] = rgb(h)
      return `rgba(${r}, ${g}, ${b}, ${theme === 'dark' ? 0.14 : 0.1})`
    }
    st.setProperty('--pos', p)
    st.setProperty('--pos-soft', soft(p))
    st.setProperty('--neg', n)
    st.setProperty('--neg-soft', soft(n))
  }

  const ds = root.dataset
  const setData = (k: string, v: string | null) => {
    if (v === null) delete ds[k]
    else ds[k] = v
  }
  setData('density', a.density === 'normal' ? null : a.density)
  setData('pattern', a.pattern === 'none' ? null : a.pattern)
  setData('cards', a.cards === 'border' ? null : a.cards)
  setData('buttons', a.buttons === 'auto' ? null : a.buttons)
  setData('iconShape', a.iconShape === 'round' ? null : a.iconShape)
  setData('iconStyle', a.iconStyle === 'filled' ? null : a.iconStyle)
  setData('contrast', a.highContrast ? 'high' : null)
  setData('motion', a.reduceMotion ? 'reduce' : null)
  setData('navLabels', a.navLabels === 'all' ? null : a.navLabels)
  setData('boldAmounts', a.boldAmounts ? '1' : null)
  // Skala całego interfejsu (tekst, przyciski, odstępy) – właściwość zoom działa w Safari i Chrome.
  const z = a.scale === 100 ? '' : String(a.scale / 100)
  if (document.body) (document.body.style as CSSStyleDeclaration & { zoom: string }).zoom = z
}

/** Ekran startowy: tylko przy świeżym uruchomieniu (adres bez #/…). */
export function startPagePath(): string | null {
  const a = getAppearance()
  if (a.startPage === 'dashboard') return null
  return NAV_BY_KEY.get(a.startPage)?.to ?? null
}
