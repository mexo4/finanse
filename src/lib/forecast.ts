/**
 * Saldo dzień po dniu dla wybranych kont: rzeczywiste do dziś (z zapisanych operacji),
 * dalej prognoza z uwzględnieniem płatności cyklicznych i (opcjonalnie) rat / terminów długów.
 * Kwoty w walucie bazowej.
 */
import type { Account, Debt, Recurring, Transaction } from '../db/types'
import { addDays, eachDay, type ISODate } from './dates'
import { convertMinor } from './money'
import { dueOccurrences, upcomingOccurrences } from './recurring'
import { debtStatus } from './debts'
import type { FxSettings } from './finance'

export interface ForecastDay {
  date: ISODate
  balance: number
  /** true = dzień przyszły (wartość prognozowana) */
  forecast: boolean
  /** Zmiana z zapisanych operacji */
  actualDelta: number
  /** Zmiana z pozycji zaplanowanych (płatności cykliczne, raty) */
  plannedDelta: number
  planned: { label: string; amount: number }[]
}

export interface ForecastOptions {
  accountIds: string[]
  from: ISODate
  to: ISODate
  today: ISODate
  includeRecurring: boolean
  includeDebts: boolean
  /** Dodatkowe pozycje (np. notatki z kwotą); uwzględniane tylko w dniach przyszłych */
  extra?: { date: ISODate; label: string; amount: number }[]
}

type Move = Pick<Transaction, 'type' | 'amount' | 'accountId' | 'toAccountId' | 'toAmount'>

/** Wpływ jednej operacji na łączne saldo zbioru kont (w walucie bazowej). */
export function moveDelta(m: Move, set: Set<string>, accountsById: Map<string, Account>, fx: FxSettings): number {
  const conv = (amount: number, accId: string) => {
    const cur = accountsById.get(accId)?.currency ?? fx.baseCurrency
    return convertMinor(amount, cur, fx.baseCurrency, fx.rates, fx.baseCurrency) ?? 0
  }
  let d = 0
  if (set.has(m.accountId)) d += m.type === 'income' ? conv(m.amount, m.accountId) : -conv(m.amount, m.accountId)
  if (m.type === 'transfer' && m.toAccountId && set.has(m.toAccountId)) d += conv(m.toAmount ?? m.amount, m.toAccountId)
  return d
}

export function balanceForecast(
  accounts: Account[],
  txs: Transaction[],
  recurring: Recurring[],
  debts: Debt[],
  fx: FxSettings,
  o: ForecastOptions,
): ForecastDay[] {
  const set = new Set(o.accountIds)
  const accountsById = new Map(accounts.map((a) => [a.id, a]))
  const conv = (amount: number, cur: string) => convertMinor(amount, cur, fx.baseCurrency, fx.rates, fx.baseCurrency) ?? 0

  // Saldo na koniec dnia poprzedzającego zakres
  let balance = 0
  for (const a of accounts) if (set.has(a.id)) balance += conv(a.openingBalance, a.currency)
  const actual = new Map<ISODate, number>()
  for (const t of txs) {
    if (t.deleted === 1) continue
    const d = moveDelta(t, set, accountsById, fx)
    if (!d) continue
    if (t.date < o.from) balance += d
    else if (t.date <= o.to) actual.set(t.date, (actual.get(t.date) ?? 0) + d)
  }

  // Pozycje zaplanowane – tylko po dniu dzisiejszym
  const planned = new Map<ISODate, { label: string; amount: number }[]>()
  const add = (date: ISODate, label: string, amount: number) => {
    if (!amount) return
    const l = planned.get(date) ?? []
    l.push({ label, amount })
    planned.set(date, l)
  }
  const firstFuture = addDays(o.today, 1)
  if (o.to >= firstFuture) {
    if (o.includeRecurring) {
      for (const r of recurring) {
        if (r.deleted === 1 || r.paused) continue
        // Zaległe, niepotwierdzone wystąpienia – zakładamy, że zostaną zaksięgowane jutro
        for (const _occ of dueOccurrences(r, o.today, 24)) add(firstFuture, `${r.title} (zaległa)`, moveDelta(r, set, accountsById, fx))
        for (const occ of upcomingOccurrences(r, firstFuture, o.to, 400)) add(occ.date, r.title, moveDelta(r, set, accountsById, fx))
      }
    }
    if (o.includeDebts) {
      for (const d of debts) {
        const s = debtStatus(d, o.today)
        if (s.closed) continue
        const sign = d.direction === 'borrowed' ? -1 : 1
        if (s.loan) {
          for (const row of s.loan.rows) {
            if (row.state === 'paid') continue
            const date = row.date < firstFuture ? firstFuture : row.date
            if (date > o.to) continue
            add(date, `Rata: ${d.person}`, sign * conv(row.total - row.paid, d.currency))
          }
        } else if (d.dueDate) {
          const date = d.dueDate < firstFuture ? firstFuture : d.dueDate
          if (date <= o.to) add(date, `${d.direction === 'borrowed' ? 'Zwrot dla' : 'Zwrot od'}: ${d.person}`, sign * conv(s.remaining, d.currency))
        }
      }
    }
  }

  for (const x of o.extra ?? []) {
    if (x.date >= firstFuture && x.date <= o.to) add(x.date, x.label, x.amount)
  }

  const out: ForecastDay[] = []
  for (const date of eachDay({ from: o.from, to: o.to })) {
    const a = actual.get(date) ?? 0
    const forecast = date > o.today
    const items = forecast ? planned.get(date) ?? [] : []
    const p = items.reduce((s, x) => s + x.amount, 0)
    balance += a + p
    out.push({ date, balance, forecast, actualDelta: a, plannedDelta: p, planned: items })
  }
  return out
}
