/** Historia zmian operacji: porównanie wersji, cofanie i przywracanie dowolnego stanu. */
import { db } from '../db/db'
import { deleteRecord, saveTransaction, ValidationError, type Draft } from '../db/repo'
import type { Transaction, TxChange } from '../db/types'

export const HISTORY_DAYS_KEY = 'finanse.history.days'

export interface FieldDiff {
  field: keyof Transaction
  label: string
  before: unknown
  after: unknown
}

export const FIELD_LABELS: Partial<Record<keyof Transaction, string>> = {
  type: 'Rodzaj',
  amount: 'Kwota',
  toAmount: 'Kwota docelowa',
  accountId: 'Konto',
  toAccountId: 'Konto docelowe',
  categoryId: 'Kategoria',
  date: 'Data',
  time: 'Godzina',
  title: 'Opis',
  note: 'Notatka',
  tags: 'Tagi',
  splits: 'Podział',
}

/** Lista zmienionych pól między dwiema wersjami operacji. */
export function diffTransactions(before: Transaction | null, after: Transaction | null): FieldDiff[] {
  const out: FieldDiff[] = []
  for (const [field, label] of Object.entries(FIELD_LABELS) as [keyof Transaction, string][]) {
    const a = before ? before[field] ?? null : null
    const b = after ? after[field] ?? null : null
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ field, label, before: a, after: b })
  }
  return out
}

function toDraft(t: Transaction): Draft<Transaction> {
  const { createdAt: _c, updatedAt: _u, deleted: _d, dirty: _y, ...rest } = t as Transaction & { dirty?: 0 | 1 }
  return rest
}

/**
 * Ustawia operację w stanie `state` (null = usunięta). Zapis trafia do historii jako „undo”,
 * więc samo cofnięcie też da się cofnąć.
 */
export async function applyState(txId: string, state: Transaction | null, revertOf: string | null): Promise<void> {
  const current = await db.transactions.get(txId)
  const alive = current && current.deleted !== 1
  if (!state) {
    if (alive) await deleteRecord('transactions', txId, { source: 'undo', revertOf })
    return
  }
  const acc = await db.accounts.get(state.accountId)
  if (!acc || acc.deleted === 1) throw new ValidationError('Konto tej wersji operacji zostało usunięte – nie można jej przywrócić.')
  await saveTransaction(toDraft(state), { source: 'undo', revertOf })
}

/** Cofa zmianę: przywraca stan sprzed niej. */
export function revertChange(c: TxChange): Promise<void> {
  return applyState(c.txId, c.before, c.id)
}

/** Przywraca stan operacji zaraz po tej zmianie. */
export function restoreAfter(c: TxChange): Promise<void> {
  return applyState(c.txId, c.after, c.id)
}

/** Usuwa (tombstone) wpisy historii starsze niż `days` dni. 0 = bez limitu. */
export async function pruneHistory(days: number, now = Date.now()): Promise<number> {
  if (!days || days <= 0) return 0
  const limit = now - days * 86_400_000
  const old = await db.history.where('createdAt').below(limit).filter((h) => h.deleted !== 1).toArray()
  for (const h of old) await deleteRecord('history', h.id)
  return old.length
}

export function historyDays(): number {
  try {
    const v = parseInt(localStorage.getItem(HISTORY_DAYS_KEY) ?? '365', 10)
    return Number.isFinite(v) && v >= 0 ? v : 365
  } catch {
    return 365
  }
}

export async function clearHistory(txId?: string): Promise<number> {
  const list = (txId ? await db.history.where('txId').equals(txId).toArray() : await db.history.toArray()).filter((h) => h.deleted !== 1)
  for (const h of list) await deleteRecord('history', h.id)
  return list.length
}
