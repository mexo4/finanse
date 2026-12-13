/**
 * Harmonogramy płatności cyklicznych.
 *
 * Wystąpienie nr n jest liczone zawsze od daty startu (bez kumulowania przesunięć),
 * np. start 31.01 co miesiąc → 28.02, 31.03, 30.04...
 * Transakcja wygenerowana z wystąpienia ma deterministyczny identyfikator
 * `rec_<id>_<data>`, więc nawet dwa urządzenia działające offline nie utworzą duplikatu.
 */
import type { Recurring, Transaction } from '../db/types'
import { addDays, addMonths, toUTCms, type ISODate } from './dates'

export const MAX_CATCH_UP = 400

export function occurrenceDate(r: Pick<Recurring, 'startDate' | 'frequency' | 'interval'>, n: number): ISODate {
  const step = Math.max(1, Math.floor(r.interval || 1))
  switch (r.frequency) {
    case 'daily':
      return addDays(r.startDate, n * step)
    case 'weekly':
      return addDays(r.startDate, n * step * 7)
    case 'monthly':
      return addMonths(r.startDate, n * step)
    case 'yearly':
      return addMonths(r.startDate, n * step * 12)
  }
}

export function nextOccurrence(r: Recurring): ISODate | null {
  const d = occurrenceDate(r, r.nextIndex)
  if (r.endDate && d > r.endDate) return null
  return d
}

export function isFinished(r: Recurring): boolean {
  return nextOccurrence(r) === null
}

export interface Occurrence {
  index: number
  date: ISODate
}

/** Zaległe wystąpienia (do dnia `today` włącznie), zaczynając od nextIndex. */
export function dueOccurrences(r: Recurring, today: ISODate, limit = MAX_CATCH_UP): Occurrence[] {
  const out: Occurrence[] = []
  if (r.deleted === 1 || r.paused) return out
  for (let i = r.nextIndex; out.length < limit; i++) {
    const date = occurrenceDate(r, i)
    if (date > today) break
    if (r.endDate && date > r.endDate) break
    out.push({ index: i, date })
  }
  return out
}

/** Nadchodzące wystąpienia w oknie [from, to]. */
export function upcomingOccurrences(r: Recurring, from: ISODate, to: ISODate, limit = 50): Occurrence[] {
  const out: Occurrence[] = []
  if (r.deleted === 1 || r.paused) return out
  for (let i = r.nextIndex; out.length < limit; i++) {
    const date = occurrenceDate(r, i)
    if (date > to) break
    if (r.endDate && date > r.endDate) break
    if (date >= from) out.push({ index: i, date })
    if (i - r.nextIndex > 5000) break
  }
  return out
}

export function recurringTxId(recurringId: string, date: ISODate): string {
  return `rec_${recurringId}_${date}`
}

/**
 * Buduje transakcję dla wystąpienia. updatedAt/createdAt są deterministyczne
 * (północ UTC dnia wystąpienia), więc każda ręczna edycja (nowszy czas) ma pierwszeństwo,
 * a dwa urządzenia tworzą identyczny rekord.
 */
export function buildRecurringTransaction(r: Recurring, occ: Occurrence): Transaction {
  const stamp = toUTCms(occ.date)
  return {
    id: recurringTxId(r.id, occ.date),
    createdAt: stamp,
    updatedAt: stamp,
    deleted: 0,
    type: r.type,
    amount: r.amount,
    accountId: r.accountId,
    toAccountId: r.type === 'transfer' ? r.toAccountId : null,
    toAmount: r.type === 'transfer' ? r.toAmount : null,
    categoryId: r.type === 'transfer' ? null : r.categoryId,
    date: occ.date,
    time: null,
    title: r.title,
    note: r.note,
    tags: [],
    recurringId: r.id,
  }
}

/**
 * Plan rozliczenia harmonogramu w trybie automatycznym: transakcje do utworzenia
 * (pomijając te, które już istnieją) i nowy nextIndex.
 */
export function planAutoPosting(
  r: Recurring,
  today: ISODate,
  existingIds: Set<string>,
): { create: Transaction[]; nextIndex: number } {
  if (r.mode !== 'auto') return { create: [], nextIndex: r.nextIndex }
  const due = dueOccurrences(r, today)
  const create: Transaction[] = []
  for (const occ of due) {
    const tx = buildRecurringTransaction(r, occ)
    if (!existingIds.has(tx.id)) create.push(tx)
  }
  const nextIndex = due.length ? due[due.length - 1].index + 1 : r.nextIndex
  return { create, nextIndex }
}

/** Indeks pierwszego wystąpienia nie wcześniejszego niż `date` (np. przy zmianie daty startu). */
export function indexOnOrAfter(r: Pick<Recurring, 'startDate' | 'frequency' | 'interval'>, date: ISODate): number {
  let i = 0
  while (occurrenceDate(r, i) < date && i < 100000) i++
  return i
}
