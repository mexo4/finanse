/** Cele oszczędnościowe: postęp, pozostała kwota i sugerowana wpłata miesięczna / tygodniowa. */
import type { Account, Goal } from '../db/types'
import { diffDays, todayISO, type ISODate } from './dates'

export interface GoalStatus {
  goal: Goal
  currency: string
  current: number
  target: number
  remaining: number
  /** 0–100+ */
  percent: number
  done: boolean
  daysLeft: number | null
  /** Liczba miesięcznych wpłat do terminu (min. 1) */
  monthsLeft: number | null
  perMonth: number | null
  perWeek: number | null
  overdue: boolean
  /** Ile powinno być odłożone dziś przy równym tempie od utworzenia celu */
  expectedNow: number | null
  onTrack: boolean | null
  /** Powiązane konto zostało usunięte lub zarchiwizowane */
  accountMissing: boolean
}

export function goalSaved(goal: Pick<Goal, 'startAmount' | 'entries'>): number {
  return goal.entries.reduce((s, e) => s + e.amount, goal.startAmount)
}

export function goalStatus(
  goal: Goal,
  accountsById: Map<string, Account>,
  balances: Map<string, number>,
  baseCurrency: string,
  today: ISODate,
): GoalStatus {
  const acc = goal.mode === 'account' && goal.accountId ? accountsById.get(goal.accountId) : undefined
  const accountMissing = goal.mode === 'account' && !acc
  const current = acc ? (balances.get(acc.id) ?? 0) : goalSaved(goal)
  const currency = acc ? acc.currency : baseCurrency
  const remaining = Math.max(0, goal.target - current)
  const percent = goal.target > 0 ? (current / goal.target) * 100 : 0
  const done = current >= goal.target
  let daysLeft: number | null = null
  let monthsLeft: number | null = null
  let perMonth: number | null = null
  let perWeek: number | null = null
  let expectedNow: number | null = null
  let onTrack: boolean | null = null
  if (goal.deadline) {
    daysLeft = diffDays(today, goal.deadline)
    const days = Math.max(1, daysLeft + 1)
    monthsLeft = Math.max(1, Math.ceil(days / 30.44))
    const weeks = Math.max(1, Math.ceil(days / 7))
    perMonth = done ? 0 : Math.ceil(remaining / monthsLeft)
    perWeek = done ? 0 : Math.ceil(remaining / weeks)
    const start = todayISO(new Date(goal.createdAt))
    const total = diffDays(start, goal.deadline)
    if (total > 0) {
      const elapsed = Math.min(total, Math.max(0, diffDays(start, today)))
      const startValue = goal.mode === 'manual' ? goal.startAmount : 0
      expectedNow = Math.round(startValue + ((goal.target - startValue) * elapsed) / total)
      onTrack = current >= expectedNow
    }
  }
  return {
    goal, currency, current, target: goal.target, remaining, percent, done, daysLeft, monthsLeft, perMonth, perWeek,
    overdue: !!goal.deadline && !done && (daysLeft ?? 0) < 0, expectedNow, onTrack, accountMissing,
  }
}
