/**
 * Jeden model danych używany lokalnie (IndexedDB) i zdalnie (Supabase, kolumna jsonb).
 * Kwoty: liczby całkowite w jednostkach minimalnych waluty konta.
 * Daty: "YYYY-MM-DD" w strefie Europe/Warsaw.
 */
import type { DateFormat, ISODate } from '../lib/dates'

export type EntityName =
  | 'accounts' | 'categories' | 'transactions' | 'recurring' | 'budgets' | 'settings' | 'templates' | 'rules'
  | 'goals' | 'debts' | 'reports' | 'history' | 'words' | 'notes' | 'scenarios'

export const ENTITY_NAMES: EntityName[] = [
  'accounts', 'categories', 'transactions', 'recurring', 'budgets', 'settings', 'templates', 'rules', 'goals', 'debts', 'reports', 'history', 'words', 'notes', 'scenarios',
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
  /**
   * Podział jednej operacji na kilka kategorii (np. zakupy: jedzenie + chemia).
   * Co najmniej 2 części, suma = amount; `categoryId` = kategoria pierwszej części.
   */
  splits?: TxSplit[] | null
}

export interface TxSplit {
  categoryId: string
  /** Kwota części w walucie konta */
  amount: number
  note: string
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
  /** Okres limitu (brak = miesięczny – zapis ze starszej wersji) */
  period?: BudgetPeriod
  /** Przenoszenie na kolejny okres: brak, tylko niewydana kwota, także przekroczenia */
  rollover?: BudgetRollover
  /** Od kiedy liczyć przeniesienia (brak = od okresu utworzenia limitu) */
  rolloverStart?: ISODate | null
}

export type BudgetPeriod = 'month' | 'week'
export type BudgetRollover = 'none' | 'surplus' | 'all'

/** Wpłata (+) lub wypłata (−) na cel oszczędnościowy. */
export interface GoalEntry {
  id: string
  date: ISODate
  amount: number
  note: string
}

/** Cel oszczędnościowy, np. „Wakacje 3000 zł do czerwca”. */
export interface Goal extends BaseRecord {
  name: string
  /** Kwota docelowa (w walucie bazowej albo w walucie powiązanego konta) */
  target: number
  deadline: ISODate | null
  /** manual – postęp z wpłat zapisywanych ręcznie; account – postęp = saldo wybranego konta */
  mode: 'manual' | 'account'
  accountId: string | null
  /** Kwota już odłożona na start */
  startAmount: number
  entries: GoalEntry[]
  icon: string
  color: string
  note: string
  archived: boolean
  sortOrder: number
}

export interface DebtPayment {
  id: string
  date: ISODate
  amount: number
  note: string
}

/** Dług lub pożyczka: kto, ile, do kiedy, spłaty częściowe. */
export interface Debt extends BaseRecord {
  /** lent – ktoś jest mi winien; borrowed – ja jestem winien */
  direction: 'lent' | 'borrowed'
  person: string
  title: string
  amount: number
  currency: string
  date: ISODate
  dueDate: ISODate | null
  payments: DebtPayment[]
  /** Harmonogram rat (kredyt / pożyczka z odsetkami); brak = spłata dowolna */
  plan?: DebtPlan | null
  /** Zamknięte ręcznie (np. umorzone) niezależnie od spłat */
  settled: boolean
  note: string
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
  goals: Goal
  debts: Debt
  reports: SavedReport
  history: TxChange
  words: QuickWord
  notes: DayNote
  scenarios: Scenario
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

/* ---------- Harmonogram spłat ---------- */

/** annuity – raty równe; decreasing – raty malejące; custom – raty wpisane ręcznie */
export type DebtPlanKind = 'annuity' | 'decreasing' | 'custom'

export interface DebtPlan {
  kind: DebtPlanKind
  /** Oprocentowanie roczne w setnych procenta (np. 799 = 7,99%) */
  rateBp: number
  /** Liczba rat (dla annuity / decreasing) */
  count: number
  /** Data pierwszej raty */
  firstDate: ISODate
  /** Co ile miesięcy rata (1 = co miesiąc) */
  everyMonths: number
  /** Jednorazowa prowizja / opłata doliczana do kwoty do spłaty */
  fee: number
  /** Raty wpisane ręcznie (tryb custom) */
  custom: { date: ISODate; amount: number }[]
}

/* ---------- Własne raporty ---------- */

export type ReportMetric = 'expense' | 'income' | 'net' | 'count' | 'avgExpense'
export type ReportGroup =
  | 'category' | 'rootCategory' | 'account' | 'tag' | 'title' | 'type'
  | 'day' | 'week' | 'month' | 'quarter' | 'year' | 'weekday' | 'dayOfMonth' | 'none'
export type ReportChart = 'bar' | 'hbar' | 'line' | 'area' | 'pie' | 'table'
export type PeriodPreset =
  | 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth' | 'thisQuarter' | 'lastQuarter' | 'thisYear' | 'lastYear'
  | 'last7' | 'last30' | 'last90' | 'last365' | 'last12m' | 'all' | 'custom'
export type ReportCompare = 'none' | 'previous' | 'lastYear' | 'custom'

export interface ReportPeriod {
  preset: PeriodPreset
  from: ISODate | null
  to: ISODate | null
}

export interface SavedReport extends BaseRecord {
  name: string
  metric: ReportMetric
  groupBy: ReportGroup
  chart: ReportChart
  period: ReportPeriod
  compare: ReportCompare
  periodB: ReportPeriod
  accountIds: string[]
  categoryIds: string[]
  tags: string[]
  text: string
  /** 0 = wszystkie grupy */
  topN: number
  sort: 'value-desc' | 'value-asc' | 'label'
  cumulative: boolean
  showAverage: boolean
  showValues: boolean
  color: string
  /** Pokazuj na pulpicie */
  pinned: boolean
  note: string
  /** Własne wskaźniki (formuły), np. „jedzenie ÷ przychody” */
  indicators?: { name: string; expr: string; format: 'percent' | 'money' | 'number' }[]
  sortOrder: number
}

/* ---------- Historia zmian operacji ---------- */

export type TxChangeAction = 'create' | 'update' | 'delete'
export type TxChangeSource = 'user' | 'auto' | 'bulk' | 'import' | 'undo'

/** Jedna zmiana operacji: stan przed i po (pełne kopie), aby dało się cofnąć dowolną edycję. */
export interface TxChange extends BaseRecord {
  txId: string
  action: TxChangeAction
  source: TxChangeSource
  before: Transaction | null
  after: Transaction | null
  /** Id zmiany, którą ta zmiana cofnęła */
  revertOf: string | null
}

/* ---------- Słownik szybkiego wpisu ---------- */

/**
 * shortcut – skrót rozwijany do opisu, kategorii, konta, kwoty i tagów (np. „b” = Biedronka + Jedzenie);
 * account – dodatkowe słowo oznaczające konto (np. „mb” = mBank);
 * category – dodatkowe słowo oznaczające kategorię (np. „żarcie” = Jedzenie).
 */
export interface QuickWord extends BaseRecord {
  kind: 'shortcut' | 'account' | 'category'
  word: string
  title: string
  type: TransactionType | null
  categoryId: string | null
  accountId: string | null
  toAccountId: string | null
  amount: number | null
  tags: string[]
  enabled: boolean
}

/* ---------- Notatki i plany przypięte do dni kalendarza ---------- */

export type NoteRepeat = 'none' | 'monthly' | 'yearly'

/** Np. „urodziny mamy — prezent 200 zł”. Kwota (opcjonalna) w walucie głównej, w jednostkach minimalnych. */
export interface DayNote extends BaseRecord {
  date: ISODate
  title: string
  note: string
  amount: number | null
  kind: 'expense' | 'income'
  repeat: NoteRepeat
  color: string
  /** Daty wystąpień oznaczonych jako zrobione */
  doneDates: ISODate[]
  /** Wliczaj kwotę do prognozy salda */
  inForecast: boolean
}

/* ---------- Scenariusze „co jeśli” w prognozie ---------- */

export type ScenarioRepeat = 'once' | 'weekly' | 'monthly' | 'yearly'

export interface Scenario extends BaseRecord {
  name: string
  type: 'expense' | 'income'
  /** Kwota w walucie głównej (jednostki minimalne) */
  amount: number
  date: ISODate
  repeat: ScenarioRepeat
  until: ISODate | null
  enabled: boolean
  sortOrder: number
}
