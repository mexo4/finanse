/**
 * Harmonogram spłat kredytu / pożyczki: raty równe (annuitetowe), malejące albo wpisane ręcznie.
 * Wszystkie kwoty w groszach; zaokrąglenia korygowane w ostatniej racie, aby suma kapitału była dokładna.
 */
import type { DebtPlan } from '../db/types'
import { addMonths, type ISODate } from './dates'

export interface Installment {
  n: number
  date: ISODate
  principal: number
  interest: number
  /** Opłata/prowizja (doliczana do pierwszej raty) */
  fee: number
  total: number
  /** Kapitał pozostały po tej racie */
  remaining: number
}

export type InstallmentState = 'paid' | 'partial' | 'overdue' | 'next' | 'future'

export interface InstallmentRow extends Installment {
  state: InstallmentState
  /** Ile z tej raty już zapłacono */
  paid: number
}

export interface LoanSummary {
  rows: InstallmentRow[]
  totalPrincipal: number
  totalInterest: number
  totalFee: number
  totalDue: number
  paid: number
  remaining: number
  next: InstallmentRow | null
  overdueCount: number
  overdueAmount: number
}

/** Oprocentowanie okresowe (np. miesięczne) z rocznego w punktach bazowych. */
export function periodRate(plan: Pick<DebtPlan, 'rateBp' | 'everyMonths'>): number {
  return (plan.rateBp / 10000 / 12) * plan.everyMonths
}

export function annuityPayment(amount: number, n: number, r: number): number {
  if (n <= 0) return amount
  if (r === 0) return Math.ceil(amount / n)
  return Math.round((amount * r) / (1 - Math.pow(1 + r, -n)))
}

export function loanSchedule(amount: number, plan: DebtPlan): Installment[] {
  const out: Installment[] = []
  if (plan.kind === 'custom') {
    const list = [...plan.custom].sort((a, b) => a.date.localeCompare(b.date))
    const total = list.reduce((s, x) => s + x.amount, 0)
    let cum = 0
    list.forEach((x, i) => {
      cum += x.amount
      out.push({
        n: i + 1, date: x.date, principal: x.amount, interest: 0, fee: i === 0 ? plan.fee : 0,
        total: x.amount + (i === 0 ? plan.fee : 0), remaining: Math.max(0, total - cum),
      })
    })
    return out
  }
  const n = Math.max(1, plan.count)
  const r = periodRate(plan)
  let remaining = amount
  const pay = annuityPayment(amount, n, r)
  const equalPrincipal = Math.floor(amount / n)
  for (let i = 0; i < n; i++) {
    const last = i === n - 1
    const interest = Math.round(remaining * r)
    let principal: number
    if (plan.kind === 'annuity') principal = last ? remaining : Math.min(remaining, pay - interest)
    else principal = last ? remaining : Math.min(remaining, equalPrincipal)
    principal = Math.max(0, principal)
    remaining -= principal
    const fee = i === 0 ? plan.fee : 0
    out.push({
      n: i + 1,
      date: addMonths(plan.firstDate, i * plan.everyMonths),
      principal,
      interest,
      fee,
      total: principal + interest + fee,
      remaining,
    })
  }
  return out
}

/** Stan harmonogramu po uwzględnieniu wpłat (wpłaty pokrywają raty po kolei). */
export function loanSummary(amount: number, plan: DebtPlan, paidTotal: number, today: ISODate): LoanSummary {
  const sched = loanSchedule(amount, plan)
  let cum = 0
  let next: InstallmentRow | null = null
  let overdueCount = 0
  let overdueAmount = 0
  const rows: InstallmentRow[] = sched.map((it) => {
    const before = cum
    cum += it.total
    const paid = Math.max(0, Math.min(it.total, paidTotal - before))
    let state: InstallmentState
    if (paid >= it.total) state = 'paid'
    else if (it.date < today) state = 'overdue'
    else if (paid > 0) state = 'partial'
    else state = 'future'
    if (state === 'overdue') {
      overdueCount++
      overdueAmount += it.total - paid
    }
    const row: InstallmentRow = { ...it, paid, state }
    if (!next && state !== 'paid' && state !== 'overdue') {
      row.state = paid > 0 ? 'partial' : 'next'
      next = row
    }
    return row
  })
  const totalPrincipal = sched.reduce((s, x) => s + x.principal, 0)
  const totalInterest = sched.reduce((s, x) => s + x.interest, 0)
  const totalFee = sched.reduce((s, x) => s + x.fee, 0)
  const totalDue = totalPrincipal + totalInterest + totalFee
  return {
    rows, totalPrincipal, totalInterest, totalFee, totalDue,
    paid: paidTotal, remaining: Math.max(0, totalDue - paidTotal), next, overdueCount, overdueAmount,
  }
}
