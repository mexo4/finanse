/**
 * Dane demonstracyjne – wyraźnie oznaczone (identyfikatory "demo_", oznaczenie #demo)
 * i możliwe do usunięcia jednym przyciskiem. Nigdy nie są tworzone automatycznie.
 */
import { db } from './db'
import { deleteRecord, notifyLocalChange } from './repo'
import type { Account, Transaction } from './types'
import { addDays, todayISO } from '../lib/dates'

export function hasDemoData(accounts: Account[]): boolean {
  return accounts.some((a) => a.id.startsWith('demo_'))
}

export async function createDemoData(): Promise<number> {
  const now = Date.now()
  const base = { createdAt: now, updatedAt: now, deleted: 0 as const, dirty: 1 as const }
  const accounts: Account[] = [
    { ...base, id: 'demo_acc_bank', name: 'Konto demo', type: 'bank', currency: 'PLN', openingBalance: 600000, description: 'Dane demonstracyjne', color: '#338ced', icon: 'landmark', archived: false, includeInTotal: true, sortOrder: 90 },
    { ...base, id: 'demo_acc_cash', name: 'Gotówka demo', type: 'cash', currency: 'PLN', openingBalance: 50000, description: 'Dane demonstracyjne', color: '#0aac23', icon: 'banknote', archived: false, includeInTotal: true, sortOrder: 91 },
  ]
  // Prosty deterministyczny generator, aby dane były powtarzalne.
  let seed = 42
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
  const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)]
  const today = todayISO()
  const expenses: [string, string, number, number][] = [
    ['cat_exp_groceries', 'Zakupy spożywcze', 2000, 12000],
    ['cat_exp_cafes', 'Kawa', 900, 2500],
    ['cat_exp_fastfood', 'Obiad na mieście', 2500, 5000],
    ['cat_exp_transport', 'Bilet / paliwo', 400, 15000],
    ['cat_exp_entertainment', 'Kino', 2500, 6000],
    ['cat_exp_games', 'Gra', 4000, 25000],
    ['cat_exp_education', 'Książka', 3000, 8000],
    ['cat_exp_supplements', 'Suplementy', 3000, 9000],
  ]
  const txs: Transaction[] = []
  let i = 0
  for (let d = 0; d < 75; d++) {
    const date = addDays(today, -d)
    const n = Math.floor(rnd() * 3)
    for (let k = 0; k < n; k++) {
      const [cat, title, min, max] = pick(expenses)
      txs.push({
        ...base, id: `demo_tx_${i++}`, type: 'expense', amount: Math.round(min + rnd() * (max - min)),
        accountId: rnd() < 0.8 ? 'demo_acc_bank' : 'demo_acc_cash', toAccountId: null, toAmount: null,
        categoryId: cat, date, time: null, title, note: '', tags: ['demo'], recurringId: null,
      })
    }
    if (date.endsWith('-10') || date.endsWith('-25')) {
      txs.push({
        ...base, id: `demo_tx_${i++}`, type: 'income', amount: 30000, accountId: 'demo_acc_bank', toAccountId: null, toAmount: null,
        categoryId: 'cat_inc_pocket', date, time: null, title: 'Kieszonkowe', note: '', tags: ['demo'], recurringId: null,
      })
    }
  }
  txs.push({
    ...base, id: `demo_tx_${i++}`, type: 'transfer', amount: 10000, accountId: 'demo_acc_bank', toAccountId: 'demo_acc_cash', toAmount: null,
    categoryId: null, date: addDays(today, -3), time: null, title: 'Wypłata z bankomatu', note: '', tags: ['demo'], recurringId: null,
  })
  await db.transaction('rw', [db.accounts, db.transactions], async () => {
    await db.accounts.bulkPut(accounts)
    await db.transactions.bulkPut(txs)
  })
  notifyLocalChange()
  return txs.length
}

export async function removeDemoData(): Promise<number> {
  const txs = await db.transactions
    .filter((t) => t.deleted !== 1 && (t.id.startsWith('demo_') || t.accountId.startsWith('demo_') || (t.toAccountId ?? '').startsWith('demo_')))
    .toArray()
  for (const t of txs) await deleteRecord('transactions', t.id)
  const recs = await db.recurring.filter((r) => r.deleted !== 1 && (r.accountId.startsWith('demo_') || (r.toAccountId ?? '').startsWith('demo_'))).toArray()
  for (const r of recs) await deleteRecord('recurring', r.id)
  const accs = await db.accounts.filter((a) => a.deleted !== 1 && a.id.startsWith('demo_')).toArray()
  for (const a of accs) await deleteRecord('accounts', a.id)
  return txs.length
}
