/** Długi i pożyczki: spłacono, pozostało, terminy. */
import type { Debt } from '../db/types'
import { diffDays, type ISODate } from './dates'
import { loanSummary, type LoanSummary } from './loan'

export interface DebtStatus {
  debt: Debt
  paid: number
  /** Kwota do spłaty łącznie (z odsetkami i opłatami, gdy jest harmonogram) */
  due: number
  remaining: number
  percent: number
  closed: boolean
  overdue: boolean
  /** Dni do terminu (ujemne = po terminie); przy harmonogramie – do najbliższej raty */
  daysLeft: number | null
  loan: LoanSummary | null
}

export function debtStatus(d: Debt, today: ISODate): DebtStatus {
  const paid = d.payments.reduce((s, p) => s + p.amount, 0)
  const loan = d.plan ? loanSummary(d.amount, d.plan, paid, today) : null
  const due = loan ? loan.totalDue : d.amount
  const remaining = Math.max(0, due - paid)
  const closed = d.settled || remaining === 0
  let daysLeft = d.dueDate ? diffDays(today, d.dueDate) : null
  let overdue = !closed && daysLeft !== null && daysLeft < 0
  if (loan && !closed) {
    const target = loan.rows.find((r) => r.state === 'overdue') ?? loan.next
    daysLeft = target ? diffDays(today, target.date) : daysLeft
    overdue = loan.overdueCount > 0
  }
  return {
    debt: d,
    paid,
    due,
    remaining: d.settled ? 0 : remaining,
    percent: due > 0 ? Math.min(100, (paid / due) * 100) : 0,
    closed,
    overdue,
    daysLeft,
    loan,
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
