/** Walidacja rekordów (import, dane z synchronizacji, zapis z formularzy). */
import { z } from 'zod'
import { isValidISODate, isValidTime } from './dates'
import type { EntityMap, EntityName } from '../db/types'

const MAX_AMOUNT = 1_000_000_000_000_00 // 1 bln w jednostkach minimalnych – rozsądny limit
const id = z.string().min(1).max(200)
const minor = z.number().int().refine((v) => Math.abs(v) <= MAX_AMOUNT, 'Kwota poza zakresem')
const positiveMinor = minor.refine((v) => v > 0, 'Kwota musi być większa od zera')
const isoDate = z.string().refine(isValidISODate, 'Nieprawidłowa data')
const currency = z.string().regex(/^[A-Z]{3}$/, 'Nieprawidłowy kod waluty')
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Nieprawidłowy kolor')
const text = (max: number) => z.string().max(max)

const base = {
  id,
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  deleted: z.union([z.literal(0), z.literal(1)]),
}

export const tombstoneSchema = z.object({
  id,
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  deleted: z.literal(1),
})

export const accountSchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'Podaj nazwę').max(60),
  type: z.enum(['bank', 'savings', 'cash', 'investment', 'spending', 'custom']),
  currency,
  openingBalance: minor,
  description: text(500),
  color,
  icon: text(40),
  archived: z.boolean(),
  includeInTotal: z.boolean(),
  sortOrder: z.number().int(),
})

export const categorySchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'Podaj nazwę').max(60),
  kind: z.enum(['expense', 'income']),
  icon: text(40),
  color,
  parentId: id.nullable(),
  archived: z.boolean(),
  sortOrder: z.number().int(),
})

export const transactionSchema = z
  .object({
    ...base,
    type: z.enum(['income', 'expense', 'transfer']),
    amount: positiveMinor,
    accountId: id,
    toAccountId: id.nullable(),
    toAmount: positiveMinor.nullable(),
    categoryId: id.nullable(),
    date: isoDate,
    time: z.string().refine(isValidTime, 'Nieprawidłowa godzina').nullable(),
    title: text(120),
    note: text(2000),
    tags: z.array(z.string().max(40)).max(20),
    recurringId: id.nullable(),
    splits: z.array(z.object({ categoryId: id, amount: positiveMinor, note: text(120) })).max(30).nullable().optional(),
  })
  .superRefine((t, ctx) => {
    if (t.type === 'transfer') {
      if (!t.toAccountId) ctx.addIssue({ code: 'custom', message: 'Wybierz konto docelowe', path: ['toAccountId'] })
      if (t.toAccountId === t.accountId)
        ctx.addIssue({ code: 'custom', message: 'Konta przelewu muszą być różne', path: ['toAccountId'] })
    }
    if (t.splits && t.splits.length > 0) {
      if (t.type === 'transfer') ctx.addIssue({ code: 'custom', message: 'Przelewu nie można podzielić na kategorie', path: ['splits'] })
      if (t.splits.length < 2) ctx.addIssue({ code: 'custom', message: 'Podział wymaga co najmniej dwóch części', path: ['splits'] })
      const sum = t.splits.reduce((s, p) => s + p.amount, 0)
      if (sum !== t.amount) ctx.addIssue({ code: 'custom', message: 'Suma części podziału musi być równa kwocie operacji', path: ['splits'] })
      if (t.categoryId !== t.splits[0].categoryId) ctx.addIssue({ code: 'custom', message: 'Kategoria operacji musi być kategorią pierwszej części', path: ['categoryId'] })
    }
  })

export const recurringSchema = z
  .object({
    ...base,
    title: z.string().trim().min(1, 'Podaj nazwę').max(120),
    type: z.enum(['income', 'expense', 'transfer']),
    amount: positiveMinor,
    accountId: id,
    toAccountId: id.nullable(),
    toAmount: positiveMinor.nullable(),
    categoryId: id.nullable(),
    frequency: z.enum(['daily', 'weekly', 'monthly', 'yearly']),
    interval: z.number().int().min(1).max(365),
    startDate: isoDate,
    endDate: isoDate.nullable(),
    nextIndex: z.number().int().min(0),
    paused: z.boolean(),
    mode: z.enum(['auto', 'confirm']),
    note: text(2000),
  })
  .superRefine((r, ctx) => {
    if (r.endDate && r.endDate < r.startDate)
      ctx.addIssue({ code: 'custom', message: 'Data zakończenia przed datą rozpoczęcia', path: ['endDate'] })
    if (r.type === 'transfer' && (!r.toAccountId || r.toAccountId === r.accountId))
      ctx.addIssue({ code: 'custom', message: 'Wybierz inne konto docelowe', path: ['toAccountId'] })
  })

export const budgetSchema = z.object({
  ...base,
  categoryId: id,
  amount: positiveMinor,
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .nullable(),
  warnAt: z.number().int().min(1).max(100),
  period: z.enum(['month', 'week']).optional(),
  rollover: z.enum(['none', 'surplus', 'all']).optional(),
  rolloverStart: isoDate.nullable().optional(),
})

const entrySchema = z.object({
  id,
  date: isoDate,
  amount: minor.refine((v) => v !== 0, 'Kwota nie może być zerem'),
  note: text(200),
})

export const goalSchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'Podaj nazwę celu').max(60),
  target: positiveMinor,
  deadline: isoDate.nullable(),
  mode: z.enum(['manual', 'account']),
  accountId: id.nullable(),
  startAmount: minor,
  entries: z.array(entrySchema).max(2000),
  icon: text(40),
  color,
  note: text(1000),
  archived: z.boolean(),
  sortOrder: z.number().int(),
}).superRefine((g, ctx) => {
  if (g.mode === 'account' && !g.accountId) ctx.addIssue({ code: 'custom', message: 'Wybierz konto celu', path: ['accountId'] })
})

export const debtSchema = z.object({
  ...base,
  direction: z.enum(['lent', 'borrowed']),
  person: z.string().trim().min(1, 'Podaj osobę lub instytucję').max(80),
  title: text(120),
  amount: positiveMinor,
  currency,
  date: isoDate,
  dueDate: isoDate.nullable(),
  payments: z.array(entrySchema.extend({ amount: positiveMinor })).max(2000),
  settled: z.boolean(),
  note: text(1000),
  plan: z
    .object({
      kind: z.enum(['annuity', 'decreasing', 'custom']),
      rateBp: z.number().int().min(0).max(100000),
      count: z.number().int().min(1).max(600),
      firstDate: isoDate,
      everyMonths: z.number().int().min(1).max(12),
      fee: minor.refine((v) => v >= 0, 'Opłata nie może być ujemna'),
      custom: z.array(z.object({ date: isoDate, amount: positiveMinor })).max(600),
    })
    .nullable()
    .optional(),
}).superRefine((d, ctx) => {
  if (d.dueDate && d.dueDate < d.date) ctx.addIssue({ code: 'custom', message: 'Termin zwrotu nie może być przed datą udzielenia', path: ['dueDate'] })
})

const periodSchema = z.object({
  preset: z.enum([
    'thisWeek', 'lastWeek', 'thisMonth', 'lastMonth', 'thisQuarter', 'lastQuarter', 'thisYear', 'lastYear',
    'last7', 'last30', 'last90', 'last365', 'last12m', 'all', 'custom',
  ]),
  from: isoDate.nullable(),
  to: isoDate.nullable(),
}).superRefine((p, ctx) => {
  if (p.preset === 'custom' && (!p.from || !p.to)) ctx.addIssue({ code: 'custom', message: 'Podaj daty okresu', path: ['from'] })
  if (p.from && p.to && p.to < p.from) ctx.addIssue({ code: 'custom', message: 'Koniec okresu przed początkiem', path: ['to'] })
})

export const reportSchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'Podaj nazwę raportu').max(80),
  metric: z.enum(['expense', 'income', 'net', 'count', 'avgExpense']),
  groupBy: z.enum(['category', 'rootCategory', 'account', 'tag', 'title', 'type', 'day', 'week', 'month', 'quarter', 'year', 'weekday', 'dayOfMonth', 'none']),
  chart: z.enum(['bar', 'hbar', 'line', 'area', 'pie', 'table']),
  period: periodSchema,
  compare: z.enum(['none', 'previous', 'lastYear', 'custom']),
  periodB: periodSchema,
  accountIds: z.array(id).max(200),
  categoryIds: z.array(id).max(500),
  tags: z.array(z.string().max(40)).max(50),
  text: text(100),
  topN: z.number().int().min(0).max(500),
  sort: z.enum(['value-desc', 'value-asc', 'label']),
  cumulative: z.boolean(),
  showAverage: z.boolean(),
  showValues: z.boolean(),
  color,
  pinned: z.boolean(),
  note: text(1000),
  indicators: z
    .array(z.object({ name: z.string().trim().min(1, 'Podaj nazwę wskaźnika').max(60), expr: z.string().trim().min(1, 'Wpisz formułę').max(300), format: z.enum(['percent', 'money', 'number']) }))
    .max(12)
    .optional(),
  sortOrder: z.number().int(),
})

export const noteSchema = z.object({
  ...base,
  date: isoDate,
  title: z.string().trim().min(1, 'Wpisz treść notatki').max(120),
  note: text(1000),
  amount: positiveMinor.nullable(),
  kind: z.enum(['expense', 'income']),
  repeat: z.enum(['none', 'monthly', 'yearly']),
  color,
  doneDates: z.array(isoDate).max(500),
  inForecast: z.boolean(),
})

export const scenarioSchema = z
  .object({
    ...base,
    name: z.string().trim().min(1, 'Podaj nazwę scenariusza').max(80),
    type: z.enum(['expense', 'income']),
    amount: positiveMinor,
    date: isoDate,
    repeat: z.enum(['once', 'weekly', 'monthly', 'yearly']),
    until: isoDate.nullable(),
    enabled: z.boolean(),
    sortOrder: z.number().int(),
  })
  .superRefine((s, ctx) => {
    if (s.until && s.until < s.date) ctx.addIssue({ code: 'custom', path: ['until'], message: 'Data końca nie może być przed datą początku' })
  })

// Kopie operacji w historii sprawdzamy luźno: muszą mieć identyfikator i rozsądny rozmiar.
const txSnapshot = z.object({ id, type: z.string(), amount: z.number(), accountId: z.string(), date: z.string() }).passthrough()

export const historySchema = z.object({
  ...base,
  txId: id,
  action: z.enum(['create', 'update', 'delete']),
  source: z.enum(['user', 'auto', 'bulk', 'import', 'undo']),
  before: txSnapshot.nullable(),
  after: txSnapshot.nullable(),
  revertOf: id.nullable(),
})

export const wordSchema = z.object({
  ...base,
  kind: z.enum(['shortcut', 'account', 'category']),
  word: z.string().trim().min(1, 'Podaj słowo').max(40).refine((w) => !/\s/.test(w.trim()), 'Słowo nie może zawierać spacji'),
  title: text(120),
  type: z.enum(['income', 'expense', 'transfer']).nullable(),
  categoryId: id.nullable(),
  accountId: id.nullable(),
  toAccountId: id.nullable(),
  amount: positiveMinor.nullable(),
  tags: z.array(z.string().max(40)).max(20),
  enabled: z.boolean(),
}).superRefine((w, ctx) => {
  if (w.kind === 'account' && !w.accountId) ctx.addIssue({ code: 'custom', message: 'Wybierz konto', path: ['accountId'] })
  if (w.kind === 'category' && !w.categoryId) ctx.addIssue({ code: 'custom', message: 'Wybierz kategorię', path: ['categoryId'] })
})

export const settingsSchema = z.object({
  ...base,
  baseCurrency: currency,
  dateFormat: z.enum(['dd.MM.yyyy', 'yyyy-MM-dd', 'd MMM yyyy']),
  rates: z.record(z.string(), z.number().int().positive()),
})

export const templateSchema = z
  .object({
    ...base,
    name: z.string().trim().min(1, 'Podaj nazwę').max(60),
    type: z.enum(['income', 'expense', 'transfer']),
    amount: positiveMinor.nullable(),
    accountId: id.nullable(),
    toAccountId: id.nullable(),
    categoryId: id.nullable(),
    title: text(120),
    note: text(2000),
    tags: z.array(z.string().max(40)).max(20),
    sortOrder: z.number().int(),
  })
  .superRefine((t, ctx) => {
    if (t.type === 'transfer' && t.accountId && t.toAccountId === t.accountId)
      ctx.addIssue({ code: 'custom', message: 'Konta przelewu muszą być różne', path: ['toAccountId'] })
  })

export const ruleSchema = z.object({
  ...base,
  pattern: z.string().trim().min(2, 'Wzorzec musi mieć co najmniej 2 znaki').max(80),
  match: z.enum(['contains', 'startsWith', 'equals']),
  kind: z.enum(['expense', 'income']),
  categoryId: id,
  tags: z.array(z.string().max(40)).max(10),
  enabled: z.boolean(),
  sortOrder: z.number().int(),
})

export const SCHEMAS: Record<EntityName, z.ZodType> = {
  accounts: accountSchema,
  categories: categorySchema,
  transactions: transactionSchema,
  recurring: recurringSchema,
  budgets: budgetSchema,
  settings: settingsSchema,
  templates: templateSchema,
  rules: ruleSchema,
  goals: goalSchema,
  debts: debtSchema,
  reports: reportSchema,
  history: historySchema,
  words: wordSchema,
  notes: noteSchema,
  scenarios: scenarioSchema,
}

/** Usuwa pola lokalne i waliduje rekord encji. */
export function validateRecord<E extends EntityName>(
  entity: E,
  value: unknown,
): { ok: true; value: EntityMap[E] } | { ok: false; error: string } {
  const obj = value && typeof value === 'object' ? { ...(value as Record<string, unknown>) } : value
  if (obj && typeof obj === 'object') delete (obj as Record<string, unknown>).dirty
  // Tombstone (rekord usunięty) zawiera tylko pola bazowe.
  if (obj && typeof obj === 'object' && (obj as Record<string, unknown>).deleted === 1) {
    const t = tombstoneSchema.safeParse(obj)
    if (t.success) return { ok: true, value: t.data as unknown as EntityMap[E] }
    return { ok: false, error: 'Nieprawidłowy rekord usunięty' }
  }
  const res = SCHEMAS[entity].safeParse(obj)
  if (res.success) return { ok: true, value: res.data as EntityMap[E] }
  const issue = res.error.issues[0]
  return { ok: false, error: `${issue.path.join('.') || 'rekord'}: ${issue.message}` }
}

/** Pierwszy komunikat błędu (do formularzy). */
export function firstError<E extends EntityName>(entity: E, value: unknown): string | null {
  const r = validateRecord(entity, value)
  return r.ok ? null : r.error
}
