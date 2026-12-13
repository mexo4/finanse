import type { Account, Budget, Category, Recurring, Transaction } from '../../src/db/types'

let n = 0
const base = () => ({ createdAt: 1000 + n, updatedAt: 1000 + n++, deleted: 0 as const })

export function account(p: Partial<Account> = {}): Account {
  return {
    ...base(),
    id: p.id ?? `acc${n}`,
    name: 'Konto',
    type: 'bank',
    currency: 'PLN',
    openingBalance: 0,
    description: '',
    color: '#338ced',
    icon: 'wallet',
    archived: false,
    includeInTotal: true,
    sortOrder: 0,
    ...p,
  }
}

export function category(p: Partial<Category> = {}): Category {
  return {
    ...base(),
    id: p.id ?? `cat${n}`,
    name: 'Kategoria',
    kind: 'expense',
    icon: 'tag',
    color: '#e76624',
    parentId: null,
    archived: false,
    sortOrder: 0,
    ...p,
  }
}

export function tx(p: Partial<Transaction> = {}): Transaction {
  return {
    ...base(),
    id: p.id ?? `tx${n}`,
    type: 'expense',
    amount: 100,
    accountId: 'a1',
    toAccountId: null,
    toAmount: null,
    categoryId: null,
    date: '2026-12-10',
    time: null,
    title: '',
    note: '',
    tags: [],
    recurringId: null,
    ...p,
  }
}

export function recurring(p: Partial<Recurring> = {}): Recurring {
  return {
    ...base(),
    id: p.id ?? `r${n}`,
    title: 'Abonament',
    type: 'expense',
    amount: 4999,
    accountId: 'a1',
    toAccountId: null,
    toAmount: null,
    categoryId: null,
    frequency: 'monthly',
    interval: 1,
    startDate: '2026-01-31',
    endDate: null,
    nextIndex: 0,
    paused: false,
    mode: 'auto',
    note: '',
    ...p,
  }
}

export function budget(p: Partial<Budget> = {}): Budget {
  return { ...base(), id: p.id ?? `b${n}`, categoryId: 'food', amount: 50000, month: null, warnAt: 80, ...p }
}
