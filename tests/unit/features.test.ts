import { describe, expect, it } from 'vitest'
import { parseQuickEntry, type QuickEntryContext } from '../../src/lib/quickEntry'
import { goalStatus, goalSaved } from '../../src/lib/goals'
import { debtStatus, debtTotals } from '../../src/lib/debts'
import { budgetStatusesFor, rolloverCarry } from '../../src/lib/budgets'
import { parseDashboardLayout } from '../../src/state/prefs'
import { layoutBlocks } from '../../src/lib/dashboardLayout'
import { goalSchema, debtSchema, budgetSchema } from '../../src/lib/validation'
import type { Debt, Goal, Template } from '../../src/db/types'
import { account, budget, category, tx } from './fixtures'

const TODAY = '2026-12-17'
const fx = { baseCurrency: 'PLN', rates: {} }

describe('szybki wpis tekstem', () => {
  const main = account({ id: 'a1', name: 'Główne' })
  const broker = account({ id: 'a2', name: 'Maklerskie' })
  const cash = account({ id: 'a3', name: 'Gotówka' })
  const food = category({ id: 'food', name: 'Jedzenie' })
  const transport = category({ id: 'transport', name: 'Transport' })
  const salary = category({ id: 'salary', name: 'Wynagrodzenie', kind: 'income' })
  const tpl: Template = {
    createdAt: 1, updatedAt: 1, deleted: 0, id: 'tpl1', name: 'Bilet', type: 'expense', amount: 450, accountId: null, toAccountId: null,
    categoryId: 'transport', title: 'Bilet MPK', note: '', tags: [], sortOrder: 0,
  }
  const ctx = (p: Partial<QuickEntryContext> = {}): QuickEntryContext => ({
    accounts: [main, broker, cash],
    categories: [food, transport, salary],
    templates: [],
    rules: [],
    history: [],
    today: TODAY,
    lastAccountId: 'a1',
    ...p,
  })

  it('„bus 8” – wydatek 8 zł, tytuł bus, dzisiaj, ostatnie konto', () => {
    const r = parseQuickEntry('bus 8', ctx())
    expect(r.error).toBeNull()
    expect(r.type).toBe('expense')
    expect(r.amount).toBe(800)
    expect(r.title.toLowerCase()).toBe('bus')
    expect(r.date).toBe(TODAY)
    expect(r.accountId).toBe('a1')
  })

  it('„biedronka 45,20 jedzenie” – rozpoznaje kategorię i kwotę z przecinkiem', () => {
    const r = parseQuickEntry('biedronka 45,20 jedzenie', ctx())
    expect(r.amount).toBe(4520)
    expect(r.categoryId).toBe('food')
    expect(r.title.toLowerCase()).toBe('biedronka')
  })

  it('kategoria z historii, gdy nie podano jej wprost', () => {
    const r = parseQuickEntry('biedronka 12', ctx({ history: [tx({ title: 'Biedronka', categoryId: 'food' }), tx({ title: 'Biedronka', categoryId: 'food' })] }))
    expect(r.categoryId).toBe('food')
  })

  it('„+3000 pensja” – przychód', () => {
    const r = parseQuickEntry('+3000 pensja', ctx())
    expect(r.type).toBe('income')
    expect(r.amount).toBe(300000)
  })

  it('daty słowne i dd.mm', () => {
    expect(parseQuickEntry('wczoraj kawa 12', ctx()).date).toBe('2026-12-16')
    expect(parseQuickEntry('kawa 12 05.12', ctx()).date).toBe('2026-12-05')
  })

  it('konto po „z …” i przelew „na …”', () => {
    expect(parseQuickEntry('lody 9 z gotówka', ctx()).accountId).toBe('a3')
    const t = parseQuickEntry('przelew 200 główne na maklerskie', ctx())
    expect(t.type).toBe('transfer')
    expect(t.accountId).toBe('a1')
    expect(t.toAccountId).toBe('a2')
  })

  it('tagi #… i szablon po nazwie (kwota z szablonu, gdy nie podano)', () => {
    const r = parseQuickEntry('kino 30 #wyjście', ctx())
    expect(r.tags).toEqual(['wyjście'])
    const s = parseQuickEntry('bilet', ctx({ templates: [tpl] }))
    expect(s.templateId).toBe('tpl1')
    expect(s.amount).toBe(450)
    expect(s.categoryId).toBe('transport')
  })

  it('brak kwoty – błąd, ale bez wyjątku', () => {
    const r = parseQuickEntry('kawa', ctx())
    expect(r.amount).toBeNull()
    expect(r.error).toBeTruthy()
  })
})

const goalBase = (p: Partial<Goal> = {}): Goal => ({
  createdAt: Date.UTC(2026, 0, 1), updatedAt: 1, deleted: 0, id: 'g1', name: 'Wakacje', target: 300000, deadline: '2027-06-30',
  mode: 'manual', accountId: null, startAmount: 0, entries: [], icon: 'plane', color: '#10b981', note: '', archived: false, sortOrder: 0, ...p,
})

describe('cele oszczędnościowe', () => {
  it('liczy postęp i sugerowaną kwotę miesięczną', () => {
    const g = goalBase({ startAmount: 20000, entries: [{ id: 'e1', date: '2026-11-01', amount: 40000, note: '' }, { id: 'e2', date: '2026-12-01', amount: -10000, note: '' }] })
    expect(goalSaved(g)).toBe(50000)
    const s = goalStatus(g, new Map(), new Map(), 'PLN', TODAY)
    expect(s.current).toBe(50000)
    expect(s.remaining).toBe(250000)
    expect(s.monthsLeft).toBe(7)
    expect(s.perMonth).toBe(Math.ceil(250000 / 7))
    expect(s.done).toBe(false)
    expect(s.overdue).toBe(false)
  })
  it('tryb konta: postęp = saldo konta, waluta konta; brak konta zgłaszany', () => {
    const acc = account({ id: 'sav', currency: 'EUR' })
    const g = goalBase({ mode: 'account', accountId: 'sav' })
    const s = goalStatus(g, new Map([['sav', acc]]), new Map([['sav', 310000]]), 'PLN', TODAY)
    expect(s.currency).toBe('EUR')
    expect(s.done).toBe(true)
    expect(s.perMonth).toBe(0)
    expect(goalStatus(g, new Map(), new Map(), 'PLN', TODAY).accountMissing).toBe(true)
  })
  it('po terminie i bez terminu', () => {
    expect(goalStatus(goalBase({ deadline: '2026-12-01' }), new Map(), new Map(), 'PLN', TODAY).overdue).toBe(true)
    const s = goalStatus(goalBase({ deadline: null }), new Map(), new Map(), 'PLN', TODAY)
    expect(s.perMonth).toBeNull()
  })
  it('walidacja: tryb konta wymaga konta, wpis nie może być zerem', () => {
    expect(goalSchema.safeParse({ ...goalBase({ mode: 'account', accountId: null }), dirty: 0 }).success).toBe(false)
    expect(goalSchema.safeParse({ ...goalBase({ entries: [{ id: 'e', date: TODAY, amount: 0, note: '' }] }), dirty: 0 }).success).toBe(false)
    expect(goalSchema.safeParse({ ...goalBase(), dirty: 0 }).success).toBe(true)
  })
})

const debtBase = (p: Partial<Debt> = {}): Debt => ({
  createdAt: 1, updatedAt: 1, deleted: 0, id: 'd1', direction: 'lent', person: 'Ania', title: '', amount: 50000, currency: 'PLN',
  date: '2026-11-01', dueDate: '2026-12-10', payments: [], settled: false, note: '', ...p,
})

describe('długi i pożyczki', () => {
  it('spłaty częściowe, pozostało, po terminie', () => {
    const s = debtStatus(debtBase({ payments: [{ id: 'p1', date: '2026-11-20', amount: 20000, note: '' }] }), TODAY)
    expect(s.paid).toBe(20000)
    expect(s.remaining).toBe(30000)
    expect(s.percent).toBeCloseTo(40)
    expect(s.overdue).toBe(true)
    expect(s.daysLeft).toBe(-7)
  })
  it('spłacone w całości lub zamknięte ręcznie nie są po terminie', () => {
    expect(debtStatus(debtBase({ payments: [{ id: 'p', date: TODAY, amount: 50000, note: '' }] }), TODAY).closed).toBe(true)
    const m = debtStatus(debtBase({ settled: true }), TODAY)
    expect(m.closed).toBe(true)
    expect(m.overdue).toBe(false)
    expect(m.remaining).toBe(0)
  })
  it('sumy według kierunku i waluty', () => {
    const t = debtTotals([
      debtBase(),
      debtBase({ id: 'd2', direction: 'borrowed', amount: 10000, currency: 'EUR', dueDate: null }),
      debtBase({ id: 'd3', direction: 'borrowed', amount: 5000, settled: true }),
    ], TODAY)
    expect(t.owedToMe.get('PLN')).toBe(50000)
    expect(t.iOwe.get('EUR')).toBe(10000)
    expect(t.iOwe.has('PLN')).toBe(false)
    expect(t.overdue).toBe(1)
  })
  it('walidacja: termin nie przed datą, spłaty dodatnie', () => {
    expect(debtSchema.safeParse({ ...debtBase({ dueDate: '2026-10-01' }), dirty: 0 }).success).toBe(false)
    expect(debtSchema.safeParse({ ...debtBase({ payments: [{ id: 'p', date: TODAY, amount: -5, note: '' }] }), dirty: 0 }).success).toBe(false)
    expect(debtSchema.safeParse({ ...debtBase(), dirty: 0 }).success).toBe(true)
  })
})

describe('budżety tygodniowe i przenoszenie', () => {
  const food = category({ id: 'food' })
  const a1 = account({ id: 'a1' })
  const created = Date.UTC(2026, 9, 5) // październik 2026
  it('przenosi niewydaną kwotę (surplus) – przekroczenie nie obniża limitu', () => {
    const b = budget({ amount: 50000, rollover: 'surplus', createdAt: created })
    const txs = [
      tx({ amount: 30000, categoryId: 'food', date: '2026-10-10' }), // zostaje 200 zł
      tx({ amount: 80000, categoryId: 'food', date: '2026-11-10' }), // przekroczenie o 100 zł → 0
    ]
    expect(rolloverCarry(b, '2026-11-01', txs, [food], [a1], fx)).toBe(20000)
    expect(rolloverCarry(b, '2026-12-01', txs, [food], [a1], fx)).toBe(0)
  })
  it('tryb „all” przenosi też przekroczenia', () => {
    const b = budget({ amount: 50000, rollover: 'all', createdAt: created })
    const txs = [tx({ amount: 30000, categoryId: 'food', date: '2026-10-10' }), tx({ amount: 80000, categoryId: 'food', date: '2026-11-10' })]
    expect(rolloverCarry(b, '2026-12-01', txs, [food], [a1], fx)).toBe(-10000)
    const [s] = budgetStatusesFor([b], 'month', TODAY, txs, [food], [a1], fx)
    expect(s.carry).toBe(-10000)
    expect(s.limit).toBe(40000)
  })
  it('data początku przenoszenia i brak przenoszenia dla budżetu jednego miesiąca', () => {
    const b = budget({ amount: 50000, rollover: 'surplus', rolloverStart: '2026-11-01', createdAt: created })
    expect(rolloverCarry(b, '2026-12-01', [], [food], [a1], fx)).toBe(50000)
    expect(rolloverCarry(budget({ amount: 50000, rollover: 'surplus', month: '2026-12', createdAt: created }), '2026-12-01', [], [food], [a1], fx)).toBe(0)
  })
  it('budżet tygodniowy liczy wydatki od poniedziałku do niedzieli', () => {
    const b = budget({ amount: 20000, period: 'week' })
    const txs = [
      tx({ amount: 5000, categoryId: 'food', date: '2026-12-14' }), // poniedziałek
      tx({ amount: 7000, categoryId: 'food', date: '2026-12-20' }), // niedziela
      tx({ amount: 9999, categoryId: 'food', date: '2026-12-13' }), // poprzedni tydzień
    ]
    const [s] = budgetStatusesFor([b], 'week', TODAY, txs, [food], [a1], fx)
    expect(s.range).toEqual({ from: '2026-12-14', to: '2026-12-20' })
    expect(s.spent).toBe(12000)
    expect(budgetStatusesFor([b], 'month', TODAY, txs, [food], [a1], fx)).toHaveLength(0)
  })
  it('stare budżety bez nowych pól są poprawne', () => {
    expect(budgetSchema.safeParse({ ...budget(), dirty: 0 }).success).toBe(true)
    expect(budgetSchema.safeParse({ ...budget({ period: 'week', rollover: 'all', rolloverStart: '2026-12-01' }), dirty: 0 }).success).toBe(true)
  })
})

describe('pulpit – nowe sekcje', () => {
  it('stary zapis układu dostaje nowe sekcje na końcu', () => {
    const l = parseDashboardLayout(JSON.stringify({ order: ['recent', 'summary'], hidden: ['due'] }))
    expect(l.order.slice(0, 2)).toEqual(['recent', 'summary'])
    expect(l.order).toContain('quickEntry')
    expect(l.order).toContain('goals')
    expect(l.order).toContain('debts')
  })
  it('szybki wpis zajmuje całą szerokość, cele i długi to małe karty', () => {
    const blocks = layoutBlocks(['quickEntry', 'recent', 'budgets', 'goals', 'debts'])
    expect(blocks[0]).toEqual({ full: true, ids: ['quickEntry'], right: [] })
    expect(blocks[1].right).toEqual(['budgets', 'goals', 'debts'])
  })
})
