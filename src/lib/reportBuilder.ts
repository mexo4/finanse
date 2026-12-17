/** Własne raporty: dowolne grupowanie, miara, filtry i porównanie dwóch okresów. */
import type { Account, Category, ReportGroup, ReportPeriod, SavedReport, Transaction } from '../db/types'
import {
  addDays, addMonths, addYears, diffDays, endOfMonth, monthName, monthShort, parseISO, rangeFor, startOfMonth, startOfWeek,
  startOfYear, endOfYear, weekdayMon0, type DateRange, type ISODate,
} from './dates'
import { evalFormula, formulaEnv, FormulaError, parseFormula, type ReportIndicator } from './formula'
import { normalizeText, partsInBase, rootCategoryId, txInCategories, withDescendants, type FxSettings } from './finance'

export type ReportDef = Omit<SavedReport, 'id' | 'createdAt' | 'updatedAt' | 'deleted' | 'dirty' | 'sortOrder'>

export const DEFAULT_REPORT: ReportDef = {
  name: 'Nowy raport',
  metric: 'expense',
  groupBy: 'rootCategory',
  chart: 'bar',
  period: { preset: 'thisMonth', from: null, to: null },
  compare: 'none',
  periodB: { preset: 'lastMonth', from: null, to: null },
  accountIds: [],
  categoryIds: [],
  tags: [],
  text: '',
  topN: 0,
  sort: 'value-desc',
  cumulative: false,
  showAverage: false,
  showValues: true,
  color: '#5f86f5',
  pinned: false,
  note: '',
  indicators: [],
}

export const PERIOD_LABELS: Record<ReportPeriod['preset'], string> = {
  thisWeek: 'Ten tydzień', lastWeek: 'Poprzedni tydzień', thisMonth: 'Ten miesiąc', lastMonth: 'Poprzedni miesiąc',
  thisQuarter: 'Ten kwartał', lastQuarter: 'Poprzedni kwartał', thisYear: 'Ten rok', lastYear: 'Poprzedni rok',
  last7: 'Ostatnie 7 dni', last30: 'Ostatnie 30 dni', last90: 'Ostatnie 90 dni', last365: 'Ostatnie 365 dni',
  last12m: 'Ostatnie 12 miesięcy', all: 'Cała historia', custom: 'Własny zakres',
}

export const GROUP_LABELS: Record<ReportGroup, string> = {
  rootCategory: 'Kategoria główna', category: 'Kategoria (z podkategoriami osobno)', account: 'Konto', tag: 'Tag', title: 'Opis (odbiorca / sklep)',
  type: 'Rodzaj (przychód / wydatek)', day: 'Dzień', week: 'Tydzień', month: 'Miesiąc', quarter: 'Kwartał', year: 'Rok',
  weekday: 'Dzień tygodnia', dayOfMonth: 'Dzień miesiąca', none: 'Bez grupowania (suma)',
}

export const METRIC_LABELS: Record<SavedReport['metric'], string> = {
  expense: 'Wydatki', income: 'Przychody', net: 'Bilans (przychody − wydatki)', count: 'Liczba operacji', avgExpense: 'Średni wydatek',
}

export const TIME_GROUPS: ReportGroup[] = ['day', 'week', 'month', 'quarter', 'year']
export const isTimeGroup = (g: ReportGroup) => TIME_GROUPS.includes(g)

function quarterStart(d: ISODate): ISODate {
  const { y, m } = parseISO(d)
  return `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`
}

/** Zakres dat dla okresu (preset albo własne daty). */
export function resolvePeriod(p: ReportPeriod, today: ISODate, txs: Transaction[] = []): DateRange {
  switch (p.preset) {
    case 'thisWeek': return rangeFor('week', today)
    case 'lastWeek': return rangeFor('week', addDays(today, -7))
    case 'thisMonth': return rangeFor('month', today)
    case 'lastMonth': return rangeFor('month', addMonths(startOfMonth(today), -1))
    case 'thisQuarter': {
      const s = quarterStart(today)
      return { from: s, to: addDays(addMonths(s, 3), -1) }
    }
    case 'lastQuarter': {
      const s = addMonths(quarterStart(today), -3)
      return { from: s, to: addDays(addMonths(s, 3), -1) }
    }
    case 'thisYear': return { from: startOfYear(today), to: endOfYear(today) }
    case 'lastYear': {
      const d = addYears(today, -1)
      return { from: startOfYear(d), to: endOfYear(d) }
    }
    case 'last7': return { from: addDays(today, -6), to: today }
    case 'last30': return { from: addDays(today, -29), to: today }
    case 'last90': return { from: addDays(today, -89), to: today }
    case 'last365': return { from: addDays(today, -364), to: today }
    case 'last12m': return { from: addMonths(startOfMonth(today), -11), to: endOfMonth(today) }
    case 'all': {
      let min = today
      let max = today
      for (const t of txs) {
        if (t.deleted === 1) continue
        if (t.date < min) min = t.date
        if (t.date > max) max = t.date
      }
      return { from: min, to: max }
    }
    case 'custom':
      return { from: p.from ?? today, to: p.to && p.to >= (p.from ?? today) ? p.to : (p.from ?? today) }
  }
}

/** Okres porównawczy. */
export function compareRange(def: Pick<ReportDef, 'compare' | 'period' | 'periodB'>, a: DateRange, today: ISODate, txs: Transaction[] = []): DateRange | null {
  switch (def.compare) {
    case 'none': return null
    case 'lastYear': return { from: addYears(a.from, -1), to: addYears(a.to, -1) }
    case 'custom': return resolvePeriod(def.periodB, today, txs)
    case 'previous': {
      const p = def.period.preset
      if (p === 'thisMonth' || p === 'lastMonth') return rangeFor('month', addMonths(a.from, -1))
      if (p === 'thisQuarter' || p === 'lastQuarter' || p === 'last12m') {
        const months = p === 'last12m' ? 12 : 3
        const from = addMonths(a.from, -months)
        return { from, to: addDays(a.from, -1) }
      }
      if (p === 'thisYear' || p === 'lastYear') return { from: addYears(a.from, -1), to: addYears(a.to, -1) }
      const len = diffDays(a.from, a.to) + 1
      return { from: addDays(a.from, -len), to: addDays(a.from, -1) }
    }
  }
}

export interface ReportRow {
  key: string
  label: string
  /** Etykieta odpowiadającego okresu B (grupowanie po czasie) */
  labelB?: string
  color: string
  a: number
  b: number | null
  countA: number
  countB: number
}

export interface ReportResult {
  rangeA: DateRange
  rangeB: DateRange | null
  rows: ReportRow[]
  totalA: number
  totalB: number | null
  countA: number
  countB: number
  /** Średnia na grupę */
  avgA: number
  isMoney: boolean
  timeBased: boolean
  indicators: IndicatorResult[]
}

export interface IndicatorResult extends ReportIndicator {
  a: number | null
  b: number | null
  error: string | null
  /** Przebieg w czasie (przy grupowaniu po czasie) */
  series: { key: string; label: string; a: number | null; b: number | null }[] | null
}

/** Zakres dat jednego „kubełka” czasu, przycięty do zakresu raportu. */
export function bucketRange(group: ReportGroup, key: string, r: DateRange): DateRange {
  let from: ISODate
  let to: ISODate
  if (group === 'day') from = to = key
  else if (group === 'week') { from = key; to = addDays(key, 6) }
  else if (group === 'month') { from = `${key}-01`; to = endOfMonth(from) }
  else if (group === 'quarter') { from = `${key}-01`; to = addDays(addMonths(from, 3), -1) }
  else if (group === 'year') { from = `${key}-01-01`; to = `${key}-12-31` }
  else return r
  return { from: from < r.from ? r.from : from, to: to > r.to ? r.to : to }
}

/** Oblicza własne wskaźniki raportu (formuły). Uwzględnia tylko filtr kont – reszta filtrów dotyczy wykresu. */
export function computeIndicators(def: ReportDef, d: ReportData, rangeA: DateRange, rangeB: DateRange | null): IndicatorResult[] {
  const list = def.indicators ?? []
  if (!list.length) return []
  const envA = formulaEnv(d, rangeA, def.accountIds)
  const envB = rangeB ? formulaEnv(d, rangeB, def.accountIds) : null
  const time = isTimeGroup(def.groupBy)
  const bA = time ? timeBuckets(def.groupBy, rangeA).slice(0, 60) : []
  const bB = time && rangeB ? timeBuckets(def.groupBy, rangeB).slice(0, 60) : []
  const envsA = bA.map((b) => formulaEnv(d, bucketRange(def.groupBy, b.key, rangeA), def.accountIds))
  const envsB = bB.map((b) => formulaEnv(d, bucketRange(def.groupBy, b.key, rangeB!), def.accountIds))
  return list.map((ind) => {
    try {
      const ast = parseFormula(ind.expr, d.categories)
      return {
        ...ind,
        a: evalFormula(ast, envA),
        b: envB ? evalFormula(ast, envB) : null,
        error: null,
        series: time ? bA.map((b, i) => ({ key: b.key, label: b.label, a: evalFormula(ast, envsA[i]), b: envsB[i] ? evalFormula(ast, envsB[i]) : null })) : null,
      }
    } catch (e) {
      return { ...ind, a: null, b: null, error: e instanceof FormulaError ? e.message : 'Nieprawidłowa formuła', series: null }
    }
  })
}

export interface ReportData {
  transactions: Transaction[]
  accounts: Account[]
  categories: Category[]
  fx: FxSettings
}

const WEEKDAYS = ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota', 'Niedziela']

/** Kolejne „kubełki” czasu w zakresie (aby puste okresy też były widoczne). */
export function timeBuckets(group: ReportGroup, r: DateRange): { key: string; label: string }[] {
  const out: { key: string; label: string }[] = []
  const limit = 1000
  const yShort = (d: ISODate) => String(parseISO(d).y).slice(2)
  if (group === 'day') {
    for (let d = r.from; d <= r.to && out.length < limit; d = addDays(d, 1)) {
      const p = parseISO(d)
      out.push({ key: d, label: `${p.d}.${String(p.m).padStart(2, '0')}` })
    }
  } else if (group === 'week') {
    for (let d = startOfWeek(r.from); d <= r.to && out.length < limit; d = addDays(d, 7)) {
      const p = parseISO(d)
      out.push({ key: d, label: `${p.d}.${String(p.m).padStart(2, '0')}` })
    }
  } else if (group === 'month') {
    const multiYear = parseISO(r.from).y !== parseISO(r.to).y
    for (let d = startOfMonth(r.from); d <= r.to && out.length < limit; d = addMonths(d, 1)) {
      const p = parseISO(d)
      out.push({ key: d.slice(0, 7), label: multiYear ? `${monthShort(p.m)} ${yShort(d)}` : monthName(p.m) })
    }
  } else if (group === 'quarter') {
    for (let d = quarterStart(r.from); d <= r.to && out.length < limit; d = addMonths(d, 3)) {
      const p = parseISO(d)
      out.push({ key: d.slice(0, 7), label: `Q${Math.floor((p.m - 1) / 3) + 1} ${p.y}` })
    }
  } else if (group === 'year') {
    for (let d = startOfYear(r.from); d <= r.to && out.length < limit; d = addYears(d, 1)) out.push({ key: d.slice(0, 4), label: d.slice(0, 4) })
  }
  return out
}

function timeKey(group: ReportGroup, date: ISODate): string {
  switch (group) {
    case 'day': return date
    case 'week': return startOfWeek(date)
    case 'month': return date.slice(0, 7)
    case 'quarter': return quarterStart(date).slice(0, 7)
    case 'year': return date.slice(0, 4)
    default: return date
  }
}

interface Acc { sum: number; count: number; label: string; color: string }

/** Filtr operacji raportu (okres, konta, kategorie z podkategoriami, tagi, tekst, rodzaj wynikający z miary). Bez przelewów. */
export function reportFilter(def: Pick<ReportDef, 'accountIds' | 'categoryIds' | 'tags' | 'text' | 'metric'>, d: Pick<ReportData, 'categories'>, range: DateRange) {
  const accSet = def.accountIds.length ? new Set(def.accountIds) : null
  const catSet = def.categoryIds.length ? withDescendants(def.categoryIds, d.categories) : null
  const tagSet = def.tags.length ? new Set(def.tags.map((t) => t.toLowerCase())) : null
  const words = normalizeText(def.text.trim()).split(/\s+/).filter(Boolean)
  return (t: Transaction): boolean => {
    if (t.deleted === 1 || t.type === 'transfer') return false
    if (t.date < range.from || t.date > range.to) return false
    if (accSet && !accSet.has(t.accountId)) return false
    if (catSet && !txInCategories(t, catSet)) return false
    if (tagSet && !t.tags.some((x) => tagSet.has(x.toLowerCase()))) return false
    if (words.length) {
      const hay = normalizeText(`${t.title} ${t.note} ${t.tags.join(' ')}`)
      if (!words.every((w) => hay.includes(w))) return false
    }
    if ((def.metric === 'expense' || def.metric === 'avgExpense') && t.type !== 'expense') return false
    if (def.metric === 'income' && t.type !== 'income') return false
    return true
  }
}

/** Operacje, z których powstał raport (do eksportu), od najnowszej. */
export function reportTransactions(def: ReportDef, d: ReportData, range: DateRange): Transaction[] {
  const f = reportFilter(def, d, range)
  return d.transactions.filter(f).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
}

function aggregate(def: ReportDef, d: ReportData, range: DateRange): Map<string, Acc> {
  const byId = new Map(d.categories.map((c) => [c.id, c]))
  const accById = new Map(d.accounts.map((a) => [a.id, a]))
  const match = reportFilter(def, d, range)
  const catSet = def.categoryIds.length ? withDescendants(def.categoryIds, d.categories) : null
  const out = new Map<string, Acc>()
  const catPath = (id: string) => {
    const c = byId.get(id)
    if (!c) return 'Usunięta kategoria'
    const parent = c.parentId ? byId.get(c.parentId) : undefined
    return parent ? `${parent.name} › ${c.name}` : c.name
  }
  const add = (key: string, label: string, color: string, value: number) => {
    const a = out.get(key) ?? { sum: 0, count: 0, label, color }
    a.sum += value
    a.count++
    out.set(key, a)
  }
  for (const t of d.transactions) {
    if (!match(t)) continue
    // Części operacji (podział na kategorie); przy filtrze kategorii liczą się tylko pasujące części.
    const allParts = partsInBase(t, accById, d.fx)
    if (allParts === null) continue
    const parts = catSet ? allParts.filter((p) => p.categoryId && catSet.has(p.categoryId)) : allParts
    if (!parts.length) continue
    const signed = (v: number) => (def.metric === 'count' ? 1 : def.metric === 'net' ? (t.type === 'income' ? v : -v) : v)
    const g = def.groupBy
    if (g === 'category' || g === 'rootCategory') {
      for (const part of parts) {
        if (g === 'category') {
          add(part.categoryId ?? '__none', part.categoryId ? catPath(part.categoryId) : 'Bez kategorii', byId.get(part.categoryId ?? '')?.color ?? '#8a94a6', signed(part.value))
        } else {
          const id = part.categoryId ? rootCategoryId(part.categoryId, byId) : '__none'
          add(id, part.categoryId ? (byId.get(id)?.name ?? 'Usunięta kategoria') : 'Bez kategorii', byId.get(id)?.color ?? '#8a94a6', signed(part.value))
        }
      }
      continue
    }
    const value = signed(parts.reduce((s, p) => s + p.value, 0))
    if (isTimeGroup(g)) add(timeKey(g, t.date), '', '', value)
    else if (g === 'account') {
      const a = accById.get(t.accountId)
      add(t.accountId, a?.name ?? 'Usunięte konto', a?.color ?? '#8a94a6', value)
    } else if (g === 'tag') {
      if (!t.tags.length) add('__none', 'Bez tagu', '#8a94a6', value)
      for (const tg of t.tags) add(tg.toLowerCase(), `#${tg}`, '', value)
    } else if (g === 'title') {
      const k = normalizeText(t.title.trim()) || '__none'
      add(k, t.title.trim() || '(bez opisu)', '', value)
    } else if (g === 'type') add(t.type, t.type === 'income' ? 'Przychody' : 'Wydatki', t.type === 'income' ? 'var(--pos)' : 'var(--neg)', value)
    else if (g === 'weekday') {
      const w = weekdayMon0(t.date)
      add(String(w), WEEKDAYS[w], '', value)
    } else if (g === 'dayOfMonth') {
      const day = parseISO(t.date).d
      add(String(day).padStart(2, '0'), String(day), '', value)
    } else add('all', 'Razem', '', value)
  }
  return out
}

const finalValue = (def: ReportDef, a: Acc | undefined) =>
  !a ? 0 : def.metric === 'avgExpense' ? (a.count ? Math.round(a.sum / a.count) : 0) : a.sum

export function computeReport(def: ReportDef, d: ReportData, today: ISODate): ReportResult {
  const rangeA = resolvePeriod(def.period, today, d.transactions)
  const rangeB = compareRange(def, rangeA, today, d.transactions)
  const aggA = aggregate(def, d, rangeA)
  const aggB = rangeB ? aggregate(def, d, rangeB) : null
  const timeBased = isTimeGroup(def.groupBy)
  let rows: ReportRow[] = []

  if (timeBased) {
    const bucketsA = timeBuckets(def.groupBy, rangeA)
    const bucketsB = rangeB ? timeBuckets(def.groupBy, rangeB) : []
    rows = bucketsA.map((bk, i) => {
      const a = aggA.get(bk.key)
      const bKey = bucketsB[i]?.key
      const b = aggB && bKey ? aggB.get(bKey) : undefined
      return {
        key: bk.key, label: bk.label, labelB: bucketsB[i]?.label, color: def.color,
        a: finalValue(def, a), b: aggB ? (bKey ? finalValue(def, b) : null) : null, countA: a?.count ?? 0, countB: b?.count ?? 0,
      }
    })
    if (def.cumulative) {
      let ca = 0
      let cb = 0
      rows = rows.map((r) => {
        ca += r.a
        if (r.b !== null) cb += r.b
        return { ...r, a: ca, b: r.b === null ? null : cb }
      })
    }
  } else {
    const keys = new Set([...aggA.keys(), ...(aggB ? aggB.keys() : [])])
    const fixedOrder = def.groupBy === 'weekday' || def.groupBy === 'dayOfMonth'
    rows = [...keys].map((k) => {
      const a = aggA.get(k)
      const b = aggB?.get(k)
      const any = a ?? b!
      return { key: k, label: any.label, color: any.color || def.color, a: finalValue(def, a), b: aggB ? finalValue(def, b) : null, countA: a?.count ?? 0, countB: b?.count ?? 0 }
    })
    // „Według nazwy” dla dni tygodnia / miesiąca = naturalna kolejność
    if (def.sort === 'label') rows.sort((x, y) => (fixedOrder ? x.key.localeCompare(y.key) : x.label.localeCompare(y.label, 'pl')))
    else if (def.sort === 'value-asc') rows.sort((x, y) => x.a - y.a)
    else rows.sort((x, y) => Math.abs(y.a) - Math.abs(x.a) || (y.b ?? 0) - (x.b ?? 0))
    if (def.topN > 0 && rows.length > def.topN) {
      const rest = rows.slice(def.topN)
      rows = rows.slice(0, def.topN)
      const sum = (f: (r: ReportRow) => number) => rest.reduce((s, r) => s + f(r), 0)
      rows.push({
        key: '__rest', label: `Pozostałe (${rest.length})`, color: '#8a94a6',
        a: def.metric === 'avgExpense' ? 0 : sum((r) => r.a),
        b: aggB ? (def.metric === 'avgExpense' ? 0 : sum((r) => r.b ?? 0)) : null,
        countA: sum((r) => r.countA), countB: sum((r) => r.countB),
      })
    }
  }

  // Przy grupowaniu po tagach operacja może trafić do kilku grup – suma liczona bez duplikatów.
  const totalOf = (agg: Map<string, Acc>) => {
    let sum = 0
    let count = 0
    for (const v of agg.values()) {
      sum += v.sum
      count += v.count
    }
    return { sum, count }
  }
  // (podobnie operacja podzielona na kategorie liczy się raz w liczbie operacji)
  const multi = def.groupBy === 'tag' || def.groupBy === 'category' || def.groupBy === 'rootCategory'
  const tA = multi ? totalOf(aggregate({ ...def, groupBy: 'none' }, d, rangeA)) : totalOf(aggA)
  const tB = aggB ? (multi ? totalOf(aggregate({ ...def, groupBy: 'none' }, d, rangeB!)) : totalOf(aggB)) : null
  const fin = (t: { sum: number; count: number }) => (def.metric === 'avgExpense' ? (t.count ? Math.round(t.sum / t.count) : 0) : t.sum)
  const nonEmpty = rows.filter((r) => r.key !== '__rest').length || 1
  return {
    rangeA, rangeB, rows,
    totalA: fin(tA), totalB: tB ? fin(tB) : null,
    countA: tA.count, countB: tB?.count ?? 0,
    avgA: Math.round(fin(tA) / (timeBased ? Math.max(1, rows.length) : nonEmpty)),
    isMoney: def.metric !== 'count',
    timeBased,
    indicators: computeIndicators(def, d, rangeA, rangeB),
  }
}
