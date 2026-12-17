/**
 * Czysta logika finansowa – salda, podsumowania, raporty.
 * Wszystkie funkcje operują na tablicach rekordów (bez dostępu do bazy),
 * dzięki czemu są w pełni testowalne i używane identycznie w całej aplikacji.
 */
import type { Account, Category, Settings, Transaction, TransactionType } from '../db/types'
import { convertMinor } from './money'
import {
  addDays,
  diffDays,
  eachDay,
  endOfMonth,
  inRange,
  monthKey,
  monthShort,
  parseISO,
  rangeLength,
  shortDay,
  startOfMonth,
  startOfWeek,
  type DateRange,
  type ISODate,
} from './dates'

export type FxSettings = Pick<Settings, 'baseCurrency' | 'rates'>

const alive = <T extends { deleted: 0 | 1 }>(r: T) => r.deleted !== 1

/** Saldo konta = saldo początkowe + przychody − wydatki − przelewy wychodzące + przelewy przychodzące. */
export function accountBalance(account: Account, txs: Transaction[], asOf?: ISODate): number {
  let balance = account.openingBalance
  for (const t of txs) {
    if (t.deleted === 1) continue
    if (asOf && t.date > asOf) continue
    if (t.accountId === account.id) {
      if (t.type === 'income') balance += t.amount
      else balance -= t.amount // expense i transfer wychodzący
    }
    if (t.type === 'transfer' && t.toAccountId === account.id) {
      balance += t.toAmount ?? t.amount
    }
  }
  if (!Number.isSafeInteger(balance)) throw new Error('Przekroczono zakres kwot')
  return balance
}

export function balancesMap(accounts: Account[], txs: Transaction[], asOf?: ISODate): Map<string, number> {
  const map = new Map<string, number>()
  for (const a of accounts) map.set(a.id, a.openingBalance)
  for (const t of txs) {
    if (t.deleted === 1) continue
    if (asOf && t.date > asOf) continue
    if (map.has(t.accountId)) {
      const cur = map.get(t.accountId)!
      map.set(t.accountId, t.type === 'income' ? cur + t.amount : cur - t.amount)
    }
    if (t.type === 'transfer' && t.toAccountId && map.has(t.toAccountId)) {
      map.set(t.toAccountId, map.get(t.toAccountId)! + (t.toAmount ?? t.amount))
    }
  }
  return map
}

export interface TotalResult {
  /** Suma w walucie bazowej */
  total: number
  /** Konta, których nie dało się przeliczyć (brak kursu) */
  missingRates: string[]
}

/** Suma sald kont w walucie bazowej. */
export function totalBalance(
  accounts: Account[],
  balances: Map<string, number>,
  fx: FxSettings,
  opts: { onlyIncluded?: boolean; includeArchived?: boolean } = {},
): TotalResult {
  let total = 0
  const missing = new Set<string>()
  for (const a of accounts) {
    if (a.deleted === 1) continue
    if (!opts.includeArchived && a.archived) continue
    if (opts.onlyIncluded && !a.includeInTotal) continue
    const bal = balances.get(a.id) ?? 0
    const conv = convertMinor(bal, a.currency, fx.baseCurrency, fx.rates, fx.baseCurrency)
    if (conv === null) missing.add(a.currency)
    else total += conv
  }
  return { total, missingRates: [...missing] }
}

export interface TxFilter {
  range?: DateRange
  accountIds?: string[]
  /** Kategorie – automatycznie z podkategoriami */
  categoryIds?: string[]
  types?: TransactionType[]
  search?: string
  tag?: string
  minAmount?: number
  maxAmount?: number
}

/** Zwraca zbiór identyfikatorów: kategorie + wszystkie ich podkategorie. */
export function withDescendants(ids: string[], categories: Category[]): Set<string> {
  const set = new Set(ids)
  let added = true
  while (added) {
    added = false
    for (const c of categories) {
      if (c.parentId && set.has(c.parentId) && !set.has(c.id)) {
        set.add(c.id)
        added = true
      }
    }
  }
  return set
}

export function normalizeText(s: string): string {
  return s
    .toLocaleLowerCase('pl')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
}

/** Część operacji przypisana do jednej kategorii (kwota w walucie konta). */
export interface TxPart {
  categoryId: string | null
  amount: number
}

/** Operacja podzielona na kategorie (co najmniej 2 części). */
export function isSplit(t: Pick<Transaction, 'type' | 'splits'>): boolean {
  return t.type !== 'transfer' && !!t.splits && t.splits.length > 1
}

/** Części operacji: podział albo cała kwota w jednej kategorii. */
export function txParts(t: Pick<Transaction, 'type' | 'splits' | 'categoryId' | 'amount'>): TxPart[] {
  if (isSplit(t)) return t.splits!.map((p) => ({ categoryId: p.categoryId, amount: p.amount }))
  return [{ categoryId: t.categoryId, amount: t.amount }]
}

/** Części w walucie bazowej – proporcjonalnie, ostatnia część wyrównuje zaokrąglenie. null = brak kursu. */
export function partsInBase(t: Transaction, accounts: Map<string, Account>, fx: FxSettings): { categoryId: string | null; value: number }[] | null {
  const base = txInBase(t, accounts, fx)
  if (base === null) return null
  const parts = txParts(t)
  if (parts.length === 1) return [{ categoryId: parts[0].categoryId, value: base }]
  let used = 0
  return parts.map((p, i) => {
    const v = i === parts.length - 1 ? base - used : Math.round((base * p.amount) / (t.amount || 1))
    used += v
    return { categoryId: p.categoryId, value: v }
  })
}

/** Czy któraś część operacji należy do zbioru kategorii. */
export function txInCategories(t: Transaction, set: Set<string>): boolean {
  if (isSplit(t)) return t.splits!.some((p) => set.has(p.categoryId))
  return !!t.categoryId && set.has(t.categoryId)
}

/** Kwota operacji przypadająca na zbiór kategorii (w walucie bazowej). */
export function valueInCategories(t: Transaction, set: Set<string>, accounts: Map<string, Account>, fx: FxSettings): number | null {
  const parts = partsInBase(t, accounts, fx)
  if (parts === null) return null
  return parts.reduce((s, p) => s + (p.categoryId && set.has(p.categoryId) ? p.value : 0), 0)
}

export function filterTransactions(
  txs: Transaction[],
  filter: TxFilter,
  ctx: { categories: Category[]; accounts: Account[] },
): Transaction[] {
  const cats = filter.categoryIds?.length ? withDescendants(filter.categoryIds, ctx.categories) : null
  const accs = filter.accountIds?.length ? new Set(filter.accountIds) : null
  const types = filter.types?.length ? new Set(filter.types) : null
  const q = filter.search?.trim() ? normalizeText(filter.search.trim()) : null
  const catName = new Map(ctx.categories.map((c) => [c.id, c.name]))
  const accName = new Map(ctx.accounts.map((a) => [a.id, a.name]))
  return txs.filter((t) => {
    if (t.deleted === 1) return false
    if (filter.range && !inRange(t.date, filter.range)) return false
    if (accs && !accs.has(t.accountId) && !(t.toAccountId && accs.has(t.toAccountId))) return false
    if (cats && !txInCategories(t, cats)) return false
    if (types && !types.has(t.type)) return false
    if (filter.tag && !t.tags.includes(filter.tag)) return false
    if (filter.minAmount != null && t.amount < filter.minAmount) return false
    if (filter.maxAmount != null && t.amount > filter.maxAmount) return false
    if (q) {
      const hay = normalizeText(
        [t.title, t.note, t.tags.join(' '), catName.get(t.categoryId ?? '') ?? '', ...(t.splits ?? []).map((p) => `${catName.get(p.categoryId) ?? ''} ${p.note}`), accName.get(t.accountId) ?? ''].join(' '),
      )
      const amountText = (t.amount / 100).toFixed(2)
      if (!hay.includes(q) && !amountText.includes(q.replace(',', '.'))) return false
    }
    return true
  })
}

export type SortKey = 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc'

export function sortTransactions(txs: Transaction[], key: SortKey = 'date-desc'): Transaction[] {
  const arr = [...txs]
  const dateCmp = (a: Transaction, b: Transaction) =>
    a.date !== b.date
      ? a.date < b.date
        ? -1
        : 1
      : (a.time ?? '') !== (b.time ?? '')
        ? (a.time ?? '') < (b.time ?? '')
          ? -1
          : 1
        : a.createdAt - b.createdAt
  switch (key) {
    case 'date-asc':
      return arr.sort(dateCmp)
    case 'amount-desc':
      return arr.sort((a, b) => b.amount - a.amount || -dateCmp(a, b))
    case 'amount-asc':
      return arr.sort((a, b) => a.amount - b.amount || -dateCmp(a, b))
    default:
      return arr.sort((a, b) => -dateCmp(a, b))
  }
}

export interface DayGroup {
  date: ISODate
  items: Transaction[]
}

export function groupByDay(txs: Transaction[]): DayGroup[] {
  const groups: DayGroup[] = []
  let current: DayGroup | null = null
  for (const t of txs) {
    if (!current || current.date !== t.date) {
      current = { date: t.date, items: [] }
      groups.push(current)
    }
    current.items.push(t)
  }
  return groups
}

/** Kwota transakcji w walucie bazowej (null, gdy brak kursu). */
export function txInBase(t: Transaction, accountsById: Map<string, Account>, fx: FxSettings): number | null {
  const acc = accountsById.get(t.accountId)
  const cur = acc?.currency ?? fx.baseCurrency
  return convertMinor(t.amount, cur, fx.baseCurrency, fx.rates, fx.baseCurrency)
}

export interface ReportContext {
  accounts: Account[]
  categories: Category[]
  fx: FxSettings
}

function accMap(accounts: Account[]) {
  return new Map(accounts.map((a) => [a.id, a]))
}

export interface PeriodSummary {
  income: number
  expense: number
  net: number
  count: number
  missingRates: boolean
}

/**
 * Suma przychodów i wydatków w okresie. Przelewy wewnętrzne NIE są wliczane.
 */
export function periodSummary(txs: Transaction[], range: DateRange, ctx: ReportContext, accountIds?: string[]): PeriodSummary {
  const accounts = accMap(ctx.accounts)
  const accSet = accountIds?.length ? new Set(accountIds) : null
  let income = 0
  let expense = 0
  let count = 0
  let missing = false
  for (const t of txs) {
    if (t.deleted === 1 || t.type === 'transfer') continue
    if (!inRange(t.date, range)) continue
    if (accSet && !accSet.has(t.accountId)) continue
    const v = txInBase(t, accounts, ctx.fx)
    if (v === null) {
      missing = true
      continue
    }
    if (t.type === 'income') income += v
    else expense += v
    count++
  }
  return { income, expense, net: income - expense, count, missingRates: missing }
}

export interface CategorySlice {
  categoryId: string
  name: string
  color: string
  icon: string
  amount: number
  percent: number
  count: number
}

/** Kategoria główna (dla podkategorii zwraca rodzica). */
export function rootCategoryId(id: string, byId: Map<string, Category>): string {
  let cur = byId.get(id)
  let guard = 0
  while (cur?.parentId && byId.has(cur.parentId) && guard++ < 10) cur = byId.get(cur.parentId)
  return cur?.id ?? id
}

/**
 * Podział według kategorii. rollUp = true sumuje podkategorie do kategorii głównej.
 * parentId – gdy podany, pokazuje rozbicie tej kategorii na podkategorie.
 */
export function byCategory(
  txs: Transaction[],
  kind: 'income' | 'expense',
  range: DateRange,
  ctx: ReportContext,
  opts: { accountIds?: string[]; rollUp?: boolean; parentId?: string } = {},
): CategorySlice[] {
  const byId = new Map(ctx.categories.map((c) => [c.id, c]))
  const accounts = accMap(ctx.accounts)
  const accSet = opts.accountIds?.length ? new Set(opts.accountIds) : null
  const scope = opts.parentId ? withDescendants([opts.parentId], ctx.categories) : null
  const sums = new Map<string, { amount: number; count: number }>()
  let total = 0
  for (const t of txs) {
    if (t.deleted === 1 || t.type !== kind) continue
    if (!inRange(t.date, range)) continue
    if (accSet && !accSet.has(t.accountId)) continue
    const parts = partsInBase(t, accounts, ctx.fx)
    if (parts === null) continue
    // Operacja podzielona trafia do kilku kategorii; w jednej kategorii liczona raz.
    const seen = new Set<string>()
    for (const part of parts) {
      const raw = part.categoryId ?? '__none'
      if (scope && !scope.has(raw)) continue
      let key = raw
      if (opts.parentId) {
        // bezpośrednie dzieci rodzica; transakcje przypisane wprost do rodzica osobno
        if (raw !== opts.parentId) {
          let cur = byId.get(raw)
          while (cur && cur.parentId && cur.parentId !== opts.parentId) cur = byId.get(cur.parentId)
          key = cur?.id ?? raw
        }
      } else if (opts.rollUp !== false && raw !== '__none') {
        key = rootCategoryId(raw, byId)
      }
      const s = sums.get(key) ?? { amount: 0, count: 0 }
      s.amount += part.value
      if (!seen.has(key)) s.count++
      seen.add(key)
      sums.set(key, s)
      total += part.value
    }
  }
  const slices: CategorySlice[] = []
  for (const [id, s] of sums) {
    const c = byId.get(id)
    slices.push({
      categoryId: id,
      name: c ? (opts.parentId === id ? `${c.name} (bez podkategorii)` : c.name) : 'Bez kategorii',
      color: c?.color ?? '#8a94a6',
      icon: c?.icon ?? 'circle-help',
      amount: s.amount,
      count: s.count,
      percent: total ? (s.amount / total) * 100 : 0,
    })
  }
  return slices.sort((a, b) => b.amount - a.amount)
}

export type Bucket = 'day' | 'week' | 'month'

export function pickBucket(range: DateRange): Bucket {
  const len = rangeLength(range)
  if (len <= 31) return 'day'
  if (len <= 120) return 'week'
  return 'month'
}

export function bucketKey(date: ISODate, bucket: Bucket): string {
  if (bucket === 'day') return date
  if (bucket === 'week') return startOfWeek(date)
  return monthKey(date)
}

export interface SeriesPoint {
  key: string
  label: string
  from: ISODate
  to: ISODate
  income: number
  expense: number
  net: number
  /** Saldo narastające netto od początku okresu */
  cumulative: number
}

/** Szereg czasowy przychodów/wydatków w podanym zakresie (bez przelewów). */
export function timeSeries(
  txs: Transaction[],
  range: DateRange,
  ctx: ReportContext,
  opts: { bucket?: Bucket; accountIds?: string[]; categoryIds?: string[] } = {},
): SeriesPoint[] {
  const bucket = opts.bucket ?? pickBucket(range)
  const accounts = accMap(ctx.accounts)
  const accSet = opts.accountIds?.length ? new Set(opts.accountIds) : null
  const catSet = opts.categoryIds?.length ? withDescendants(opts.categoryIds, ctx.categories) : null
  const points = new Map<string, SeriesPoint>()
  // Generujemy wszystkie kubełki, aby na wykresie były też okresy bez operacji.
  let d = range.from
  let guard = 0
  while (d <= range.to && guard++ < 4000) {
    const key = bucketKey(d, bucket)
    if (!points.has(key)) {
      let from: ISODate, to: ISODate, label: string
      if (bucket === 'day') {
        from = to = d
        label = shortDay(d)
      } else if (bucket === 'week') {
        from = startOfWeek(d)
        to = addDays(from, 6)
        label = shortDay(from < range.from ? range.from : from)
      } else {
        from = startOfMonth(d)
        to = endOfMonth(d)
        const p = parseISO(d)
        label = `${monthShort(p.m)} ${String(p.y).slice(2)}`
      }
      points.set(key, { key, label, from, to, income: 0, expense: 0, net: 0, cumulative: 0 })
    }
    d = bucket === 'day' ? addDays(d, 1) : bucket === 'week' ? addDays(startOfWeek(d), 7) : addDays(endOfMonth(d), 1)
  }
  for (const t of txs) {
    if (t.deleted === 1 || t.type === 'transfer') continue
    if (!inRange(t.date, range)) continue
    if (accSet && !accSet.has(t.accountId)) continue
    if (catSet && !txInCategories(t, catSet)) continue
    const p = points.get(bucketKey(t.date, bucket))
    if (!p) continue
    const v = catSet ? valueInCategories(t, catSet, accounts, ctx.fx) : txInBase(t, accounts, ctx.fx)
    if (v === null) continue
    if (t.type === 'income') p.income += v
    else p.expense += v
  }
  let cumulative = 0
  const out = [...points.values()]
  for (const p of out) {
    p.net = p.income - p.expense
    cumulative += p.net
    p.cumulative = cumulative
    // Obcinamy zakres kubełka do zakresu raportu
    if (p.from < range.from) p.from = range.from
    if (p.to > range.to) p.to = range.to
  }
  return out
}

export interface Comparison {
  current: number
  previous: number
  diff: number
  /** null, gdy poprzedni okres = 0 */
  changePct: number | null
}

export function compare(current: number, previous: number): Comparison {
  return {
    current,
    previous,
    diff: current - previous,
    changePct: previous === 0 ? null : ((current - previous) / Math.abs(previous)) * 100,
  }
}

/** Średni dzienny wydatek. Dla okresu obejmującego przyszłość liczymy tylko dni do dziś. */
export function dailyAverage(total: number, range: DateRange, today?: ISODate): number {
  let to = range.to
  if (today && to > today && range.from <= today) to = today
  const days = Math.max(1, diffDays(range.from, to) + 1)
  return Math.round(total / days)
}

export function topTransactions(
  txs: Transaction[],
  kind: 'income' | 'expense',
  range: DateRange,
  ctx: ReportContext,
  n = 10,
  accountIds?: string[],
): Transaction[] {
  const accounts = accMap(ctx.accounts)
  const accSet = accountIds?.length ? new Set(accountIds) : null
  return txs
    .filter((t) => t.deleted !== 1 && t.type === kind && inRange(t.date, range) && (!accSet || accSet.has(t.accountId)))
    .map((t) => ({ t, v: txInBase(t, accounts, ctx.fx) ?? 0 }))
    .sort((a, b) => b.v - a.v)
    .slice(0, n)
    .map((x) => x.t)
}

/** Dzienne saldo wybranych kont w zakresie (do wykresu salda w czasie). */
export function balanceHistory(
  accounts: Account[],
  txs: Transaction[],
  range: DateRange,
  fx: FxSettings,
): { date: ISODate; label: string; balance: number }[] {
  const days = eachDay(range)
  const step = Math.max(1, Math.ceil(days.length / 120))
  const out: { date: ISODate; label: string; balance: number }[] = []
  const ids = new Set(accounts.map((a) => a.id))
  const sorted = txs.filter((t) => t.deleted !== 1 && (ids.has(t.accountId) || (t.toAccountId && ids.has(t.toAccountId))))
  for (let i = 0; i < days.length; i += step) {
    const day = i + step >= days.length ? days[days.length - 1] : days[i]
    const bal = balancesMap(accounts, sorted, day)
    out.push({ date: day, label: shortDay(day), balance: totalBalance(accounts, bal, fx, { includeArchived: true }).total })
    if (day === days[days.length - 1]) break
  }
  return out
}

export const activeOnly = alive

/* ---------------- Przepływy konta w okresie ---------------- */

export interface CounterpartFlow {
  /** Drugie konto przelewu */
  accountId: string
  /** Wpłynęło na konto z tamtego konta (w walucie konta) */
  in: number
  /** Wypłynęło z konta na tamto konto (w walucie konta) */
  out: number
  count: number
}

export interface AccountFlows {
  /** Saldo na koniec dnia poprzedzającego okres */
  opening: number
  /** Saldo na koniec ostatniego dnia okresu */
  closing: number
  /** closing − opening */
  change: number
  transfersIn: number
  transfersOut: number
  /** Wpłaty przelewami − wypłaty przelewami */
  netTransfers: number
  income: number
  expense: number
  transferCount: number
  counterparts: CounterpartFlow[]
  /** Suma kontrolna: change = netTransfers + income − expense */
}

/**
 * Ile pieniędzy wpłynęło na konto i z niego wypłynęło w okresie – z podziałem na przelewy
 * (np. „ile wpłaciłem na konto maklerskie w 2026 roku”) oraz przychody i wydatki.
 * Kwoty w walucie konta (przelew przychodzący liczony kwotą docelową).
 */
export function accountFlows(account: Account, txs: Transaction[], range: DateRange): AccountFlows {
  const opening = accountBalance(account, txs, addDays(range.from, -1))
  let transfersIn = 0
  let transfersOut = 0
  let income = 0
  let expense = 0
  let transferCount = 0
  const parts = new Map<string, CounterpartFlow>()
  const part = (id: string) => {
    let p = parts.get(id)
    if (!p) parts.set(id, (p = { accountId: id, in: 0, out: 0, count: 0 }))
    return p
  }
  for (const t of txs) {
    if (t.deleted === 1 || !inRange(t.date, range)) continue
    if (t.type === 'transfer') {
      if (t.accountId === account.id && t.toAccountId === account.id) continue
      if (t.toAccountId === account.id) {
        const v = t.toAmount ?? t.amount
        transfersIn += v
        transferCount++
        const p = part(t.accountId)
        p.in += v
        p.count++
      } else if (t.accountId === account.id) {
        transfersOut += t.amount
        transferCount++
        const p = part(t.toAccountId ?? '?')
        p.out += t.amount
        p.count++
      }
    } else if (t.accountId === account.id) {
      if (t.type === 'income') income += t.amount
      else expense += t.amount
    }
  }
  const closing = accountBalance(account, txs, range.to)
  return {
    opening,
    closing,
    change: closing - opening,
    transfersIn,
    transfersOut,
    netTransfers: transfersIn - transfersOut,
    income,
    expense,
    transferCount,
    counterparts: [...parts.values()].sort((a, b) => b.in - b.out - (a.in - a.out) || b.count - a.count),
  }
}
