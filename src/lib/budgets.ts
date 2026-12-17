/**
 * Budżety (limity wydatków) miesięczne i tygodniowe, z opcjonalnym przenoszeniem
 * niewydanej kwoty (a na życzenie także przekroczeń) na kolejne okresy.
 */
import type { Account, Budget, BudgetPeriod, BudgetRollover, Category, Transaction } from '../db/types'
import {
  addDays, addMonths, inRange, monthKey, monthRange, rangeFor, startOfMonth, startOfWeek, todayISO,
  type DateRange, type ISODate,
} from './dates'
import { txInCategories, valueInCategories, withDescendants, type FxSettings } from './finance'

export interface BudgetStatus {
  budget: Budget
  category: Category | undefined
  period: BudgetPeriod
  range: DateRange
  /** Limit bazowy okresu */
  base: number
  /** Kwota przeniesiona z poprzednich okresów (ujemna = przekroczenia) */
  carry: number
  /** Limit dostępny w tym okresie = base + carry */
  limit: number
  spent: number
  remaining: number
  percent: number
  level: 'ok' | 'warn' | 'over'
  /** Zgodność wsteczna */
  month: string
}

export const budgetPeriod = (b: Budget): BudgetPeriod => b.period ?? 'month'
export const budgetRollover = (b: Budget): BudgetRollover => (b.month ? 'none' : (b.rollover ?? 'none'))

/** Zakres okresu budżetu zawierającego datę. */
export function budgetRange(period: BudgetPeriod, date: ISODate): DateRange {
  return period === 'week' ? rangeFor('week', date) : monthRange(monthKey(date))
}

function nextPeriodStart(period: BudgetPeriod, start: ISODate): ISODate {
  return period === 'week' ? addDays(start, 7) : addMonths(start, 1)
}

/**
 * Budżety obowiązujące w okresie zawierającym `date`: dla miesięcznych budżet konkretnego
 * miesiąca ma pierwszeństwo przed stałym (month = null) tej samej kategorii.
 */
export function effectiveBudgets(budgets: Budget[], period: BudgetPeriod, date: ISODate): Budget[] {
  const key = monthKey(date)
  const specific = new Map<string, Budget>()
  const recurring = new Map<string, Budget>()
  for (const b of budgets) {
    if (b.deleted === 1 || budgetPeriod(b) !== period) continue
    if (period === 'month' && b.month === key) specific.set(b.categoryId, b)
    else if (b.month === null) recurring.set(b.categoryId, b)
  }
  const out = [...specific.values()]
  for (const [cat, b] of recurring) if (!specific.has(cat)) out.push(b)
  return out
}

/** Wydatki kategorii (z podkategoriami) w zakresie, w walucie bazowej. Przelewy pomijane. */
export function categorySpentInRange(
  categoryId: string,
  range: DateRange,
  txs: Transaction[],
  categories: Category[],
  accounts: Account[],
  fx: FxSettings,
): number {
  const ids = withDescendants([categoryId], categories)
  const accs = new Map(accounts.map((a) => [a.id, a]))
  let spent = 0
  for (const t of txs) {
    if (t.deleted === 1 || t.type !== 'expense') continue
    if (!txInCategories(t, ids)) continue
    if (!inRange(t.date, range)) continue
    spent += valueInCategories(t, ids, accs, fx) ?? 0
  }
  return spent
}

/** Zgodność wsteczna: wydatki kategorii w miesiącu „YYYY-MM”. */
export function categorySpent(
  categoryId: string, month: string, txs: Transaction[], categories: Category[], accounts: Account[], fx: FxSettings,
): number {
  return categorySpentInRange(categoryId, monthRange(month), txs, categories, accounts, fx)
}

const MAX_ROLLOVER_PERIODS = { month: 120, week: 260 }

/**
 * Kwota przeniesiona na okres zaczynający się w `periodStart`: suma (limit − wydatki)
 * z poprzednich okresów od początku liczenia. „surplus” nie pozwala zejść poniżej zera
 * (przekroczenie nie obniża kolejnych limitów), „all” przenosi też przekroczenia.
 */
export function rolloverCarry(
  b: Budget,
  periodStart: ISODate,
  txs: Transaction[],
  categories: Category[],
  accounts: Account[],
  fx: FxSettings,
): number {
  const mode = budgetRollover(b)
  if (mode === 'none') return 0
  const period = budgetPeriod(b)
  const startAnchor = b.rolloverStart ?? todayISO(new Date(b.createdAt))
  let p = period === 'week' ? startOfWeek(startAnchor) : startOfMonth(startAnchor)
  if (p >= periodStart) return 0
  // Ograniczenie liczby okresów (najstarsze pomijamy)
  const limit = MAX_ROLLOVER_PERIODS[period]
  let count = 0
  for (let q = p; q < periodStart; q = nextPeriodStart(period, q)) count++
  for (let skip = count - limit; skip > 0; skip--) p = nextPeriodStart(period, p)

  // Wydatki kategorii pogrupowane według okresu – jedno przejście po operacjach
  const ids = withDescendants([b.categoryId], categories)
  const accs = new Map(accounts.map((a) => [a.id, a]))
  const byPeriod = new Map<ISODate, number>()
  for (const t of txs) {
    if (t.deleted === 1 || t.type !== 'expense' || !txInCategories(t, ids)) continue
    if (t.date < p || t.date >= periodStart) continue
    const key = period === 'week' ? startOfWeek(t.date) : startOfMonth(t.date)
    byPeriod.set(key, (byPeriod.get(key) ?? 0) + (valueInCategories(t, ids, accs, fx) ?? 0))
  }
  let carry = 0
  for (let q = p; q < periodStart; q = nextPeriodStart(period, q)) {
    const left = b.amount + carry - (byPeriod.get(q) ?? 0)
    carry = mode === 'surplus' ? Math.max(0, left) : left
  }
  return carry
}

/** Stan budżetów danego rodzaju w okresie zawierającym `date`. */
export function budgetStatusesFor(
  budgets: Budget[],
  period: BudgetPeriod,
  date: ISODate,
  txs: Transaction[],
  categories: Category[],
  accounts: Account[],
  fx: FxSettings,
): BudgetStatus[] {
  const catById = new Map(categories.map((c) => [c.id, c]))
  const range = budgetRange(period, date)
  return effectiveBudgets(budgets, period, date)
    .map((b) => {
      const spent = categorySpentInRange(b.categoryId, range, txs, categories, accounts, fx)
      const carry = rolloverCarry(b, range.from, txs, categories, accounts, fx)
      const limit = b.amount + carry
      const pct = limit > 0 ? (spent / limit) * 100 : spent > 0 ? Infinity : 0
      const level: BudgetStatus['level'] = spent > limit ? 'over' : pct >= b.warnAt ? 'warn' : 'ok'
      return {
        budget: b, category: catById.get(b.categoryId), period, range, base: b.amount, carry, limit, spent,
        remaining: limit - spent, percent: pct, level, month: monthKey(range.from),
      }
    })
    .sort((a, b) => b.percent - a.percent)
}

/** Zgodność wsteczna: budżety miesięczne dla miesiąca „YYYY-MM”. */
export function budgetStatuses(
  budgets: Budget[], month: string, txs: Transaction[], categories: Category[], accounts: Account[], fx: FxSettings,
): BudgetStatus[] {
  return budgetStatusesFor(budgets, 'month', `${month}-01`, txs, categories, accounts, fx)
}
