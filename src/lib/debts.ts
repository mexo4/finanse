/** Długi i pożyczki: spłacono, pozostało, terminy. */
import type { Debt } from '../db/types'
import { diffDays, type ISODate } from './dates'

export interface DebtStatus {
  debt: Debt
  paid: number
  remaining: number
  percent: number
  closed: boolean
  overdue: boolean
  /** Dni do terminu (ujemne = po terminie) */
  daysLeft: number | null
}

export function debtStatus(d: Debt, today: ISODate): DebtStatus {
  const paid = d.payments.reduce((s, p) => s + p.amount, 0)
  const remaining = Math.max(0, d.amount - paid)
  const closed = d.settled || remaining === 0
  const daysLeft = d.dueDate ? diffDays(today, d.dueDate) : null
  return {
    debt: d,
    paid,
    remaining: d.settled ? 0 : remaining,
    percent: d.amount > 0 ? Math.min(100, (paid / d.amount) * 100) : 0,
    closed,
    overdue: !closed && daysLeft !== null && daysLeft < 0,
    daysLeft,
  }
}

export interface DebtTotals {
  /** Ile inni są mi winni (otwarte), według waluty */
  owedToMe: Map<string, number>
  /** Ile ja jestem winien (otwarte), według waluty */
  iOwe: Map<string, number>
  overdue: number
}

export function debtTotals(debts: Debt[], today: ISODate): DebtTotals {
  const owedToMe = new Map<string, number>()
  const iOwe = new Map<string, number>()
  let overdue = 0
  for (const d of debts) {
    if (d.deleted === 1) continue
    const s = debtStatus(d, today)
    if (s.closed) continue
    const m = d.direction === 'lent' ? owedToMe : iOwe
    m.set(d.currency, (m.get(d.currency) ?? 0) + s.remaining)
    if (s.overdue) overdue++
  }
  return { owedToMe, iOwe, overdue }
}
