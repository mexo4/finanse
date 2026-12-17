import Dexie, { type Table } from 'dexie'
import type { Account, Budget, Category, Debt, EntityName, Goal, Recurring, Rule, Settings, Template, Transaction, SavedReport, TxChange, QuickWord, DayNote, Scenario } from './types'

export interface MetaRow {
  key: string
  value: unknown
}

export interface BackupRow {
  id?: number
  createdAt: number
  reason: string
  /** Zserializowany pełny eksport (JSON) */
  json: string
  size: number
}

export class FinanceDB extends Dexie {
  accounts!: Table<Account, string>
  categories!: Table<Category, string>
  transactions!: Table<Transaction, string>
  recurring!: Table<Recurring, string>
  budgets!: Table<Budget, string>
  settings!: Table<Settings, string>
  templates!: Table<Template, string>
  rules!: Table<Rule, string>
  goals!: Table<Goal, string>
  debts!: Table<Debt, string>
  reports!: Table<SavedReport, string>
  history!: Table<TxChange, string>
  words!: Table<QuickWord, string>
  notes!: Table<DayNote, string>
  scenarios!: Table<Scenario, string>
  /** Dane techniczne – tylko lokalnie (kursor synchronizacji, właściciel danych itp.) */
  meta!: Table<MetaRow, string>
  /** Lokalne migawki kopii zapasowych */
  backups!: Table<BackupRow, number>

  constructor(name = 'finanse') {
    super(name)
    this.version(1).stores({
      accounts: 'id, dirty',
      categories: 'id, kind, parentId, dirty',
      transactions: 'id, date, accountId, toAccountId, categoryId, type, recurringId, dirty',
      recurring: 'id, dirty',
      budgets: 'id, month, categoryId, dirty',
      settings: 'id, dirty',
      meta: 'key',
      backups: '++id, createdAt',
    })
    // v2: szablony operacji i reguły kategoryzacji
    this.version(2).stores({
      templates: 'id, dirty',
      rules: 'id, dirty',
    })
    // v3: cele oszczędnościowe oraz długi i pożyczki
    this.version(3).stores({
      goals: 'id, dirty',
      debts: 'id, dirty',
    })
    // v4: własne raporty, historia zmian operacji, słownik szybkiego wpisu
    this.version(4).stores({
      reports: 'id, dirty',
      history: 'id, txId, createdAt, dirty',
      words: 'id, dirty',
    })
    // v5: notatki przypięte do dni kalendarza, scenariusze „co jeśli”
    this.version(5).stores({
      notes: 'id, date, dirty',
      scenarios: 'id, dirty',
    })
  }

  table_(name: EntityName): Table<Transaction | Account | Category | Recurring | Budget | Settings | Template | Rule | Goal | Debt | SavedReport | TxChange | QuickWord | DayNote | Scenario, string> {
    return this.table(name)
  }
}

export const db = new FinanceDB()

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const row = await db.meta.get(key)
  return row ? (row.value as T) : fallback
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value })
}
