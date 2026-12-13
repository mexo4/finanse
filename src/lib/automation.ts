/**
 * Automatyzacja: reguły kategoryzacji, podpowiedzi z historii, sugestie szablonów
 * i płatności cyklicznych, wykrywanie duplikatów, prognoza salda.
 * Wszystkie funkcje są czyste (bez dostępu do bazy) – łatwe do testowania.
 */
import type {
  Account, CategoryKind, Frequency, Recurring, Rule, Template, Transaction, TransactionType,
} from '../db/types'
import { addDays, addMonths, diffDays, endOfMonth, type ISODate } from './dates'
import { convertMinor } from './money'
import { normalizeText, type FxSettings } from './finance'
import { upcomingOccurrences } from './recurring'

/* ---------------- Reguły kategoryzacji ---------------- */

export function ruleMatches(rule: Pick<Rule, 'pattern' | 'match'>, title: string): boolean {
  const t = normalizeText(title).trim()
  const p = normalizeText(rule.pattern).trim()
  if (!t || p.length < 2) return false
  switch (rule.match) {
    case 'equals':
      return t === p
    case 'startsWith':
      return t.startsWith(p)
    default:
      return t.includes(p)
  }
}

/** Pierwsza włączona reguła pasująca do tytułu i rodzaju operacji (kolejność = priorytet). */
export function findRule(rules: Rule[], title: string, kind: CategoryKind): Rule | null {
  for (const r of rules) {
    if (r.deleted === 1 || !r.enabled || r.kind !== kind) continue
    if (ruleMatches(r, title)) return r
  }
  return null
}

/* ---------------- Podpowiedzi z historii ---------------- */

export interface TitleSuggestion {
  title: string
  type: TransactionType
  categoryId: string | null
  accountId: string
  toAccountId: string | null
  /** Ostatnio użyta kwota */
  amount: number
  count: number
  lastDate: ISODate
}

/** Grupuje operacje po (rodzaj, znormalizowany tytuł); najnowsza operacja wyznacza wartości. */
function groupByTitle(txs: Transaction[]): Map<string, { items: Transaction[] }> {
  const groups = new Map<string, { items: Transaction[] }>()
  for (const t of txs) {
    if (t.deleted === 1) continue
    const key = normalizeText(t.title).trim()
    if (key.length < 2) continue
    const k = `${t.type}|${key}`
    const g = groups.get(k) ?? { items: [] }
    g.items.push(t)
    groups.set(k, g)
  }
  return groups
}

const newestFirst = (a: Transaction, b: Transaction) =>
  b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? '') || b.createdAt - a.createdAt

/** Podpowiedzi tytułów podczas pisania (najpierw zaczynające się od frazy, potem najczęstsze). */
export function titleSuggestions(
  txs: Transaction[],
  query: string,
  opts: { type?: TransactionType; limit?: number } = {},
): TitleSuggestion[] {
  const q = normalizeText(query).trim()
  if (q.length < 2) return []
  const out: (TitleSuggestion & { starts: boolean })[] = []
  for (const { items } of groupByTitle(txs).values()) {
    const last = [...items].sort(newestFirst)[0]
    if (opts.type && last.type !== opts.type) continue
    const n = normalizeText(last.title).trim()
    if (!n.includes(q) || n === q) continue
    out.push({
      title: last.title.trim(),
      type: last.type,
      categoryId: last.categoryId,
      accountId: last.accountId,
      toAccountId: last.toAccountId,
      amount: last.amount,
      count: items.length,
      lastDate: last.date,
      starts: n.startsWith(q),
    })
  }
  out.sort((a, b) => Number(b.starts) - Number(a.starts) || b.count - a.count || b.lastDate.localeCompare(a.lastDate))
  return out.slice(0, opts.limit ?? 5).map(({ starts: _s, ...rest }) => rest)
}

/** Kategoria „wyuczona” z historii: ta sama kategoria, którą miała ostatnia operacja o identycznym tytule. */
export function learnedCategory(txs: Transaction[], title: string, type: TransactionType): string | null {
  const key = normalizeText(title).trim()
  if (key.length < 2 || type === 'transfer') return null
  let best: Transaction | null = null
  for (const t of txs) {
    if (t.deleted === 1 || t.type !== type || !t.categoryId) continue
    if (normalizeText(t.title).trim() !== key) continue
    if (!best || newestFirst(t, best) < 0) best = t
  }
  return best?.categoryId ?? null
}

export interface AutoCategory {
  categoryId: string
  tags: string[]
  source: 'rule' | 'history'
  label: string
}

/** Automatyczny dobór kategorii: najpierw reguły użytkownika, potem historia. */
export function autoCategory(
  rules: Rule[],
  txs: Transaction[],
  title: string,
  type: TransactionType,
): AutoCategory | null {
  if (type === 'transfer') return null
  const rule = findRule(rules, title, type)
  if (rule) return { categoryId: rule.categoryId, tags: rule.tags, source: 'rule', label: `reguła „${rule.pattern}”` }
  const learned = learnedCategory(txs, title, type)
  if (learned) return { categoryId: learned, tags: [], source: 'history', label: 'na podstawie wcześniejszych operacji' }
  return null
}

/* ---------------- Szablony ---------------- */

export function templateTitle(t: Pick<Template, 'title' | 'name'>): string {
  return (t.title || t.name).trim()
}

/** Czy operacja „pochodzi” z szablonu (ten sam rodzaj, tytuł i kategoria). */
export function matchesTemplate(t: Transaction, tpl: Template): boolean {
  return (
    t.type === tpl.type &&
    normalizeText(t.title).trim() === normalizeText(templateTitle(tpl)).trim() &&
    (tpl.type === 'transfer' || t.categoryId === tpl.categoryId)
  )
}

/** Liczba użyć szablonów w ostatnich `days` dniach – do sortowania „najczęściej używane”. */
export function templateUsage(templates: Template[], txs: Transaction[], today: ISODate, days = 90): Map<string, number> {
  const from = addDays(today, -days)
  const usage = new Map<string, number>(templates.map((t) => [t.id, 0]))
  const recent = txs.filter((t) => t.deleted !== 1 && t.date >= from && t.date <= today)
  for (const tpl of templates) {
    let n = 0
    for (const t of recent) if (matchesTemplate(t, tpl)) n++
    usage.set(tpl.id, n)
  }
  return usage
}

/** Szablony posortowane: najczęściej używane, potem ręczna kolejność. */
export function sortTemplatesByUsage(templates: Template[], usage: Map<string, number>): Template[] {
  return [...templates].sort(
    (a, b) => (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pl'),
  )
}

function mostFrequent<T>(values: T[]): T {
  const counts = new Map<T, number>()
  let best = values[0]
  let bestN = 0
  for (const v of values) {
    const n = (counts.get(v) ?? 0) + 1
    counts.set(v, n)
    if (n > bestN) {
      best = v
      bestN = n
    }
  }
  return best
}

export interface TemplateSuggestion {
  title: string
  type: TransactionType
  categoryId: string | null
  accountId: string
  toAccountId: string | null
  /** Najczęstsza kwota */
  amount: number
  count: number
}

/**
 * Sugestie szablonów: operacje wpisywane ręcznie co najmniej `minCount` razy
 * w ostatnich `days` dniach, dla których nie ma jeszcze szablonu.
 */
export function suggestTemplates(
  txs: Transaction[],
  templates: Template[],
  today: ISODate,
  opts: { days?: number; minCount?: number } = {},
): TemplateSuggestion[] {
  const from = addDays(today, -(opts.days ?? 120))
  const recent = txs.filter((t) => t.deleted !== 1 && !t.recurringId && t.date >= from && t.date <= today)
  const covered = new Set(templates.filter((t) => t.deleted !== 1).map((t) => `${t.type}|${normalizeText(templateTitle(t)).trim()}`))
  const out: TemplateSuggestion[] = []
  for (const [key, { items }] of groupByTitle(recent)) {
    if (items.length < (opts.minCount ?? 3) || covered.has(key)) continue
    const last = [...items].sort(newestFirst)[0]
    out.push({
      title: last.title.trim(),
      type: last.type,
      categoryId: mostFrequent(items.map((t) => t.categoryId)),
      accountId: mostFrequent(items.map((t) => t.accountId)),
      toAccountId: last.toAccountId,
      amount: mostFrequent(items.map((t) => t.amount)),
      count: items.length,
    })
  }
  return out.sort((a, b) => b.count - a.count).slice(0, 10)
}

/* ---------------- Wykrywanie płatności cyklicznych ---------------- */

export interface RecurringSuggestion {
  title: string
  type: TransactionType
  categoryId: string | null
  accountId: string
  toAccountId: string | null
  amount: number
  frequency: Frequency
  interval: number
  count: number
  lastDate: ISODate
  /** Przewidywany następny termin */
  nextDate: ISODate
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/**
 * Wykrywa operacje powtarzające się regularnie (co tydzień / co miesiąc / co rok),
 * które nie są jeszcze płatnościami cyklicznymi.
 */
export function suggestRecurring(txs: Transaction[], recurring: Recurring[], today: ISODate): RecurringSuggestion[] {
  const existing = new Set(
    recurring.filter((r) => r.deleted !== 1).map((r) => `${r.type}|${normalizeText(r.title).trim()}`),
  )
  const manual = txs.filter((t) => t.deleted !== 1 && !t.recurringId && t.date <= today)
  const out: RecurringSuggestion[] = []
  for (const [key, { items }] of groupByTitle(manual)) {
    if (existing.has(key) || items.length < 3) continue
    // Jedna operacja na dzień (kilka zakupów tego samego dnia to nie cykl).
    const dates = [...new Set(items.map((t) => t.date))].sort()
    if (dates.length < 3) continue
    const gaps = dates.slice(1).map((d, i) => diffDays(dates[i], d))
    const med = median(gaps)
    let frequency: Frequency | null = null
    let interval = 1
    let tol = 0
    if (med >= 6 && med <= 8) [frequency, interval, tol] = ['weekly', 1, 2]
    else if (med >= 13 && med <= 15) [frequency, interval, tol] = ['weekly', 2, 2]
    else if (med >= 27 && med <= 32) [frequency, interval, tol] = ['monthly', 1, 4]
    else if (med >= 355 && med <= 375) [frequency, interval, tol] = ['yearly', 1, 10]
    if (!frequency) continue
    // Większość odstępów musi być zbliżona do mediany.
    const regular = gaps.filter((g) => Math.abs(g - med) <= tol).length
    if (regular / gaps.length < 0.75) continue
    const last = [...items].sort(newestFirst)[0]
    const lastDate = dates[dates.length - 1]
    // Seria musi być „żywa”: od ostatniego wystąpienia minęło najwyżej ~1,6 okresu.
    if (diffDays(lastDate, today) > med * 1.6 + tol) continue
    const nextDate =
      frequency === 'monthly'
        ? addMonths(lastDate, interval)
        : frequency === 'yearly'
          ? addMonths(lastDate, 12)
          : addDays(lastDate, 7 * interval)
    out.push({
      title: last.title.trim(),
      type: last.type,
      categoryId: last.categoryId,
      accountId: last.accountId,
      toAccountId: last.toAccountId,
      amount: last.amount,
      frequency,
      interval,
      count: dates.length,
      lastDate,
      nextDate,
    })
  }
  return out.sort((a, b) => b.count - a.count).slice(0, 10)
}

/* ---------------- Duplikaty ---------------- */

export interface DuplicateGroup {
  key: string
  items: Transaction[]
}

/**
 * Możliwe duplikaty: ten sam rodzaj, konto(a) i kwota, daty różniące się najwyżej o 1 dzień,
 * a tytuły identyczne (albo jeden pusty).
 */
export function findDuplicates(txs: Transaction[], ignored: Set<string> = new Set()): DuplicateGroup[] {
  const buckets = new Map<string, Transaction[]>()
  for (const t of txs) {
    if (t.deleted === 1) continue
    const k = `${t.type}|${t.accountId}|${t.toAccountId ?? ''}|${t.amount}`
    const list = buckets.get(k) ?? []
    list.push(t)
    buckets.set(k, list)
  }
  const groups: DuplicateGroup[] = []
  for (const list of buckets.values()) {
    if (list.length < 2) continue
    list.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    let current: Transaction[] = [list[0]]
    const flush = () => {
      if (current.length > 1) {
        const key = current.map((t) => t.id).sort().join('+')
        if (!ignored.has(key)) groups.push({ key, items: current })
      }
    }
    for (let i = 1; i < list.length; i++) {
      const prev = current[current.length - 1]
      const t = list[i]
      const ta = normalizeText(t.title).trim()
      const pa = normalizeText(prev.title).trim()
      const sameTitle = ta === pa || !ta || !pa
      // Operacje z dwóch różnych płatności cyklicznych nie są duplikatami.
      const bothRecurring = t.recurringId && prev.recurringId && t.recurringId !== prev.recurringId
      if (diffDays(prev.date, t.date) <= 1 && sameTitle && !bothRecurring) current.push(t)
      else {
        flush()
        current = [t]
      }
    }
    flush()
  }
  return groups.sort((a, b) => b.items[0].date.localeCompare(a.items[0].date))
}

/* ---------------- Prognoza salda ---------------- */

export interface ForecastPoint {
  date: ISODate
  balance: number
}

export interface Forecast {
  start: number
  end: number
  endDate: ISODate
  /** Suma zaplanowanych płatności cyklicznych do końca okresu (wpływ na saldo) */
  recurringNet: number
  recurringCount: number
  /** Średni dzienny wpływ operacji nieregularnych (z ostatnich `lookbackDays` dni) */
  dailyVariable: number
  dailyIncome: number
  dailyExpense: number
  points: ForecastPoint[]
  missingRates: boolean
}

/** Wpływ operacji na sumę wybranych kont (w walucie bazowej). */
function effect(
  type: TransactionType,
  amount: number,
  accountId: string,
  toAccountId: string | null,
  toAmount: number | null,
  included: Set<string>,
  accountsById: Map<string, Account>,
  fx: FxSettings,
): number | null {
  const conv = (minor: number, accId: string) => {
    const cur = accountsById.get(accId)?.currency ?? fx.baseCurrency
    return convertMinor(minor, cur, fx.baseCurrency, fx.rates, fx.baseCurrency)
  }
  let v = 0
  if (type === 'income' && included.has(accountId)) {
    const c = conv(amount, accountId)
    if (c == null) return null
    v += c
  } else if (type === 'expense' && included.has(accountId)) {
    const c = conv(amount, accountId)
    if (c == null) return null
    v -= c
  } else if (type === 'transfer') {
    if (included.has(accountId)) {
      const c = conv(amount, accountId)
      if (c == null) return null
      v -= c
    }
    if (toAccountId && included.has(toAccountId)) {
      const c = conv(toAmount ?? amount, toAccountId)
      if (c == null) return null
      v += c
    }
  }
  return v
}

/**
 * Prognoza salda kont wliczanych do sumy: saldo dziś + zaplanowane płatności cykliczne
 * + średni dzienny wynik operacji nieregularnych (np. zakupy) z ostatnich dni.
 */
export function forecastBalance(opts: {
  accounts: Account[]
  balances: Map<string, number>
  transactions: Transaction[]
  recurring: Recurring[]
  fx: FxSettings
  today: ISODate
  endDate?: ISODate
  lookbackDays?: number
}): Forecast {
  const { accounts, balances, transactions, recurring, fx, today } = opts
  const endDate = opts.endDate ?? endOfMonth(today)
  const lookback = opts.lookbackDays ?? 90
  const accountsById = new Map(accounts.map((a) => [a.id, a]))
  const included = new Set(accounts.filter((a) => a.includeInTotal && !a.archived && a.deleted !== 1).map((a) => a.id))
  let missingRates = false

  let start = 0
  for (const id of included) {
    const acc = accountsById.get(id)!
    const c = convertMinor(balances.get(id) ?? 0, acc.currency, fx.baseCurrency, fx.rates, fx.baseCurrency)
    if (c == null) missingRates = true
    else start += c
  }

  // Średnie z operacji nieregularnych (bez płatności cyklicznych – te liczymy z harmonogramu).
  const from = addDays(today, -lookback)
  let inc = 0
  let exp = 0
  for (const t of transactions) {
    if (t.deleted === 1 || t.recurringId || t.date < from || t.date > today || t.type === 'transfer') continue
    const e = effect(t.type, t.amount, t.accountId, null, null, included, accountsById, fx)
    if (e == null) {
      missingRates = true
      continue
    }
    if (e > 0) inc += e
    else exp -= e
  }
  const days = lookback + 1
  const dailyIncome = Math.round(inc / days)
  const dailyExpense = Math.round(exp / days)
  const dailyVariable = dailyIncome - dailyExpense

  // Zaplanowane płatności cykliczne od jutra (dzisiejsze są już zaksięgowane lub czekają na potwierdzenie).
  const byDay = new Map<ISODate, number>()
  let recurringNet = 0
  let recurringCount = 0
  for (const r of recurring) {
    if (r.deleted === 1 || r.paused) continue
    for (const occ of upcomingOccurrences(r, addDays(today, 1), endDate, 400)) {
      const e = effect(r.type, r.amount, r.accountId, r.toAccountId, r.toAmount, included, accountsById, fx)
      if (e == null) {
        missingRates = true
        continue
      }
      if (e === 0) continue
      byDay.set(occ.date, (byDay.get(occ.date) ?? 0) + e)
      recurringNet += e
      recurringCount++
    }
  }

  const points: ForecastPoint[] = [{ date: today, balance: start }]
  let bal = start
  const total = Math.max(0, diffDays(today, endDate))
  for (let i = 1; i <= total; i++) {
    const d = addDays(today, i)
    bal += dailyVariable + (byDay.get(d) ?? 0)
    points.push({ date: d, balance: bal })
  }
  return {
    start,
    end: bal,
    endDate,
    recurringNet,
    recurringCount,
    dailyVariable,
    dailyIncome,
    dailyExpense,
    points,
    missingRates,
  }
}
