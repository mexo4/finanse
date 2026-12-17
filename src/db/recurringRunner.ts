/** Rozliczanie płatności cyklicznych w bazie lokalnej. */
import { db } from './db'
import { logTransactionChanges, notifyLocalChange, saveRecord, saveTransaction, ValidationError } from './repo'
import type { Transaction } from './types'
import type { Recurring } from './types'
import { buildRecurringTransaction, dueOccurrences, planAutoPosting, type Occurrence } from '../lib/recurring'
import { todayISO } from '../lib/dates'

let running: Promise<number> | null = null

/**
 * Księguje zaległe wystąpienia harmonogramów w trybie automatycznym.
 * Bezpieczne przy wielokrotnym wywołaniu – identyfikatory transakcji są deterministyczne,
 * a nextIndex jest przesuwany w tej samej transakcji bazy danych.
 */
export function processRecurring(today = todayISO()): Promise<number> {
  if (running) return running
  running = (async () => {
    let created = 0
    const createdTxs: Transaction[] = []
    const list = (await db.recurring.toArray()).filter((r) => r.deleted !== 1 && !r.paused && r.mode === 'auto')
    for (const r of list) {
      await db.transaction('rw', [db.recurring, db.transactions, db.accounts], async () => {
        const fresh = await db.recurring.get(r.id)
        if (!fresh || fresh.deleted === 1 || fresh.paused || fresh.mode !== 'auto') return
        const due = dueOccurrences(fresh, today)
        if (!due.length) return
        const acc = await db.accounts.get(fresh.accountId)
        if (!acc || acc.deleted === 1) return
        const ids = due.map((o) => buildRecurringTransaction(fresh, o).id)
        const existing = await db.transactions.bulkGet(ids)
        const existingIds = new Set(existing.filter(Boolean).map((t) => t!.id))
        const plan = planAutoPosting(fresh, today, existingIds)
        if (plan.create.length) await db.transactions.bulkPut(plan.create.map((t) => ({ ...t, dirty: 1 as const })))
        created += plan.create.length
        createdTxs.push(...plan.create)
        await db.recurring.put({
          ...fresh,
          nextIndex: plan.nextIndex,
          updatedAt: Math.max(Date.now(), fresh.updatedAt + 1),
          dirty: 1,
        })
      })
    }
    if (createdTxs.length) await logTransactionChanges(createdTxs.map((t) => ({ before: null, after: t })), { source: 'auto' })
    if (created) notifyLocalChange()
    return created
  })().finally(() => {
    running = null
  })
  return running
}

/** Potwierdza wystąpienie (tryb "z potwierdzeniem") – tworzy transakcję i przesuwa harmonogram. */
export async function confirmOccurrence(r: Recurring, occ: Occurrence, amount?: number): Promise<void> {
  if (occ.index !== r.nextIndex) throw new ValidationError('Najpierw rozlicz wcześniejsze wystąpienie')
  const tx = buildRecurringTransaction(r, occ)
  const existing = await db.transactions.get(tx.id)
  if (!existing || existing.deleted === 1) {
    await saveTransaction({ ...tx, amount: amount ?? tx.amount })
  }
  await saveRecord('recurring', { ...r, nextIndex: occ.index + 1 })
}

/** Pomija wystąpienie bez tworzenia transakcji. */
export async function skipOccurrence(r: Recurring, occ: Occurrence): Promise<void> {
  if (occ.index !== r.nextIndex) throw new ValidationError('Najpierw rozlicz wcześniejsze wystąpienie')
  await saveRecord('recurring', { ...r, nextIndex: occ.index + 1 })
}
