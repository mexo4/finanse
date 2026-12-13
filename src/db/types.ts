/**
 * Jeden model danych używany lokalnie (IndexedDB) i zdalnie (Supabase, kolumna jsonb).
 * Kwoty: liczby całkowite w jednostkach minimalnych waluty konta.
 * Daty: "YYYY-MM-DD" w strefie Europe/Warsaw.
 */
import type { DateFormat, ISODate } from '../lib/dates'

export type EntityName =
  | 'accounts' | 'categories' | 'transactions' | 'recurring' | 'budgets' | 'settings' | 'templates' | 'rules'

export const ENTITY_NAMES: EntityName[] = [
  'accounts', 'categories', 'transactions', 'recurring', 'budgets', 'settings', 'templates', 'rules',
]

export interface BaseRecord {
  id: string
  /** ms od epoki – czas utworzenia */
  createdAt: number
  /** ms od epoki – czas ostatniej zmiany (rozstrzyga konflikty: wygrywa nowsza) */
  updatedAt: number
  /** 1 = rekord usunięty (tombstone potrzebny do synchronizacji) */
  deleted: 0 | 1
  /** 1 = zmiana lokalna oczekująca na wysłanie (tylko lokalnie) */
  dirty?: 0 | 1
}

export type AccountType = 'bank' | 'savings' | 'cash' | 'investment' | 'spending' | 'custom'

export interface Account extends BaseRecord {
  name: string
  type: AccountType
  currency: string
  /** Saldo początkowe w jednostkach minimalnych */
  openingBalance: number
  description: string
  color: string
  icon: string
  archived: boolean
  /** Czy saldo konta wliczać do sumy na pulpicie */
  includeInTotal: boolean
  sortOrder: number
}

export type CategoryKind = 'expense' | 'income'

export interface Category extends BaseRecord {
  name: string
  kind: CategoryKind
  icon: string
  color: string
  parentId: string | null
  archived: boolean
  sortOrder: number
}

export type TransactionType = 'income' | 'expense' | 'transfer'

export interface Transaction extends BaseRecord {
  type: TransactionType
  /** Kwota dodatnia w walucie konta `accountId` */
  amount: number
  accountId: string
  /** Tylko dla przelewu: konto docelowe */
  toAccountId: string | null
  /** Tylko dla przelewu: kwota w walucie konta docelowego (gdy waluty się różnią) */
  toAmount: number | null
  /** Kategoria lub podkategoria (null dla przelewu) */
  categoryId: string | null
  date: ISODate
  time: string | null
  title: string
  note: string
  tags: string[]
  /** Identyfikator płatności cyklicznej, z której powstała transakcja */
  recurringId: string | null
}

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly'
export type RecurringMode = 'auto' | 'confirm'

export interface Recurring extends BaseRecord {
  title: string
  type: TransactionType
  amount: number
  accountId: string
  toAccountId: string | null
  toAmount: number | null
  categoryId: string | null
  frequency: Frequency
  /** Co ile jednostek (np. co 2 tygodnie) */
  interval: number
  startDate: ISODate
  endDate: ISODate | null
  /** Indeks następnego nierozliczonego wystąpienia (0 = startDate) */
  nextIndex: number
  paused: boolean
  /** auto – księguj automatycznie; confirm – czekaj na potwierdzenie */
  mode: RecurringMode
  note: string
}

export interface Budget extends BaseRecord {
  categoryId: string
  /** Limit w walucie bazowej */
  amount: number
  /** "YYYY-MM" albo null = każdy miesiąc */
  month: string | null
  /** Próg ostrzeżenia w procentach */
  warnAt: number
}

export interface Settings extends BaseRecord {
  baseCurrency: string
  dateFormat: DateFormat
  /** Kursy: ile jednostek waluty bazowej za 1 jednostkę waluty, * 1 000 000 */
  rates: Record<string, number>
}

/**
 * Szablon operacji: zapisana „klasyczna” operacja (np. „Bus Legnica–Lubin 8 zł”)
 * dodawana jednym dotknięciem, bez stałego terminu. Kwotę można zmienić przy dodawaniu.
 */
export interface Template extends BaseRecord {
  /** Nazwa wyświetlana na kafelku */
  name: string
  type: TransactionType
  /** Domyślna kwota; null = zawsze pytaj o kwotę */
  amount: number | null
  /** Konto; null = ostatnio używane */
  accountId: string | null
  toAccountId: string | null
  categoryId: string | null
  /** Tytuł tworzonej operacji (puste = nazwa szablonu) */
  title: string
  note: string
  tags: string[]
  sortOrder: number
}

export type RuleMatch = 'contains' | 'startsWith' | 'equals'

/** Reguła automatycznej kategoryzacji: tytuł pasujący do wzorca → kategoria (+ oznaczenia). */
export interface Rule extends BaseRecord {
  pattern: string
  match: RuleMatch
  /** Rodzaj operacji, którego dotyczy reguła */
  kind: CategoryKind
  categoryId: string
  /** Oznaczenia dopisywane do operacji */
  tags: string[]
  enabled: boolean
  sortOrder: number
}

export interface EntityMap {
  accounts: Account
  categories: Category
  transactions: Transaction
  recurring: Recurring
  budgets: Budget
  settings: Settings
  templates: Template
  rules: Rule
}

export type AnyRecord = EntityMap[EntityName]

export const SETTINGS_ID = 'settings'

export const DEFAULT_SETTINGS: Omit<Settings, keyof BaseRecord> = {
  baseCurrency: 'PLN',
  dateFormat: 'dd.MM.yyyy',
  rates: {},
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: 'Konto bankowe',
  savings: 'Konto oszczędnościowe',
  cash: 'Gotówka',
  investment: 'Konto inwestycyjne',
  spending: 'Wydatki bieżące',
  custom: 'Inne',
}

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  daily: 'Codziennie',
  weekly: 'Co tydzień',
  monthly: 'Co miesiąc',
  yearly: 'Co rok',
}

export const TYPE_LABELS: Record<TransactionType, string> = {
  expense: 'Wydatek',
  income: 'Przychód',
  transfer: 'Przelew',
}
