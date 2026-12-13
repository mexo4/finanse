/** Budżety i limity miesięczne. */
import type { Account, Budget, Category, Transaction } from '../db/types'
import { monthRange, inRange } from './dates'
import { txInBase, withDescendants, type FxSettings } from './finance'

export interface BudgetStatus {
  budget: Budget
  category: Category | undefined
  month: string
  limit: number
  spent: number
  remaining: number
  percent: number
  level: 'ok' | 'warn' | 'over'
}

/**
 * Budżety obowiązujące w danym miesiącu: budżet konkretnego miesiąca ma
 * pierwszeństwo przed budżetem stałym (month = null) dla tej samej kategorii.
 */
export function effectiveBudgets(budgets: Budget[], month: string): Budget[] {
  const specific = new Map<string, Budget>()
  const recurring = new Map<string, Budget>()
  for (const b of budgets) {
    if (b.deleted === 1) continue
    if (b.month === month) specific.set(b.categoryId, b)
    else if (b.month === null) recurring.set(b.categoryId, b)
  }
  const out = [...specific.values()]
  for (const [cat, b] of recurring) if (!specific.has(cat)) out.push(b)
  return out
}

/** Wydatki kategorii (z podkategoriami) w miesiącu, w walucie bazowej. Przelewy pomijane. */
export function categorySpent(
  categoryId: string,
  month: string,
  txs: Transaction[],
  categories: Category[],
  accounts: Account[],
  fx: FxSettings,
): number {
  const range = monthRange(month)
  const ids = withDescendants([categoryId], categories)
  const accs = new Map(accounts.map((a) => [a.id, a]))
  let spent = 0
  for (const t of txs) {
    if (t.deleted === 1 || t.type !== 'expense') continue
    if (!t.categoryId || !ids.has(t.categoryId)) continue
    if (!inRange(t.date, range)) continue
    spent += txInBase(t, accs, fx) ?? 0
  }
  return spent
}

export function budgetStatuses(
  budgets: Budget[],
  month: string,
  txs: Transaction[],
  categories: Category[],
  accounts: Account[],
  fx: FxSettings,
): BudgetStatus[] {
  const catById = new Map(categories.map((c) => [c.id, c]))
  return effectiveBudgets(budgets, month)
    .map((b) => {
      const spent = categorySpent(b.categoryId, month, txs, categories, accounts, fx)
      const pct = b.amount > 0 ? (spent / b.amount) * 100 : spent > 0 ? Infinity : 0
      const level: BudgetStatus['level'] = spent > b.amount ? 'over' : pct >= b.warnAt ? 'warn' : 'ok'
      return {
        budget: b,
        category: catById.get(b.categoryId),
        month,
        limit: b.amount,
        spent,
        remaining: b.amount - spent,
        percent: pct,
        level,
      }
    })
    .sort((a, b) => b.percent - a.percent)
}
