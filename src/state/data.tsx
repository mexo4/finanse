/**
 * Dostawca danych: jedno reaktywne zapytanie do IndexedDB (Dexie liveQuery)
 * + pochodne (salda, mapy). Każda zmiana w bazie (lokalna lub z synchronizacji)
 * automatycznie odświeża interfejs.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { defaultSettings } from '../db/seed'
import type { Account, Budget, Category, Debt, Goal, Recurring, Rule, Settings, Template, Transaction, SavedReport, QuickWord, DayNote, Scenario } from '../db/types'
import { SETTINGS_ID } from '../db/types'
import { balancesMap, type FxSettings } from '../lib/finance'

export interface AppData {
  loaded: boolean
  /** Wszystkie konta (również archiwalne), bez usuniętych */
  accounts: Account[]
  categories: Category[]
  transactions: Transaction[]
  recurring: Recurring[]
  budgets: Budget[]
  templates: Template[]
  rules: Rule[]
  goals: Goal[]
  debts: Debt[]
  reports: SavedReport[]
  words: QuickWord[]
  notes: DayNote[]
  scenarios: Scenario[]
  settings: Settings
  fx: FxSettings
  balances: Map<string, number>
  accountsById: Map<string, Account>
  categoriesById: Map<string, Category>
}

const alive = <T extends { deleted: 0 | 1 }>(r: T) => r.deleted !== 1
const bySort = <T extends { sortOrder: number; name: string }>(a: T, b: T) =>
  a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pl')

const Ctx = createContext<AppData | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const raw = useLiveQuery(async () => {
    const [accounts, categories, transactions, recurring, budgets, settings, templates, rules, goals, debts, reports, words, notes, scenarios] = await Promise.all([
      db.accounts.toArray(),
      db.categories.toArray(),
      db.transactions.toArray(),
      db.recurring.toArray(),
      db.budgets.toArray(),
      db.settings.get(SETTINGS_ID),
      db.templates.toArray(),
      db.rules.toArray(),
      db.goals.toArray(),
      db.debts.toArray(),
      db.reports.toArray(),
      db.words.toArray(),
      db.notes.toArray(),
      db.scenarios.toArray(),
    ])
    return {
      accounts: accounts.filter(alive).sort(bySort),
      categories: categories.filter(alive).sort(bySort),
      transactions: transactions.filter(alive),
      recurring: recurring.filter(alive),
      budgets: budgets.filter(alive),
      templates: templates.filter(alive).sort(bySort),
      rules: rules.filter(alive).sort((a, b) => a.sortOrder - b.sortOrder),
      goals: goals.filter(alive).sort(bySort),
      debts: debts.filter(alive).sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.person.localeCompare(b.person, 'pl')),
      reports: reports.filter(alive).sort(bySort),
      words: words.filter(alive).sort((a, b) => a.word.localeCompare(b.word, 'pl')),
      notes: notes.filter(alive).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt),
      scenarios: scenarios.filter(alive).sort(bySort),
      settings: settings && settings.deleted !== 1 ? settings : defaultSettings(),
    }
  }, [])

  const value = useMemo<AppData>(() => {
    const d = raw ?? {
      accounts: [],
      categories: [],
      transactions: [],
      recurring: [],
      budgets: [],
      templates: [],
      rules: [],
      goals: [],
      debts: [],
      reports: [],
      words: [],
      notes: [],
      scenarios: [],
      settings: defaultSettings(),
    }
    return {
      loaded: !!raw,
      ...d,
      fx: { baseCurrency: d.settings.baseCurrency, rates: d.settings.rates },
      balances: balancesMap(d.accounts, d.transactions),
      accountsById: new Map(d.accounts.map((a) => [a.id, a])),
      categoriesById: new Map(d.categories.map((c) => [c.id, c])),
    }
  }, [raw])

  // Ekrany renderujemy dopiero po pierwszym odczycie bazy – inaczej formularze
  // (np. import wyciągu) zapamiętałyby stan początkowy z pustej listy kont.
  return <Ctx.Provider value={value}>{value.loaded ? children : null}</Ctx.Provider>
}

export function useData(): AppData {
  const v = useContext(Ctx)
  if (!v) throw new Error('useData poza DataProvider')
  return v
}
