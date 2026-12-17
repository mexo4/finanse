import { describe, expect, it } from 'vitest'
import { evalFormula, formatIndicator, formulaEnv, formulaError, parseFormula } from '../../src/lib/formula'
import { applyScenarios, noteOccurrences, notePlannedItems, scenarioOccurrences, summarizeScenarios, upcomingNotes } from '../../src/lib/plans'
import { byCategory, filterTransactions, partsInBase } from '../../src/lib/finance'
import { computeReport, DEFAULT_REPORT } from '../../src/lib/reportBuilder'
import { balanceForecast } from '../../src/lib/forecast'
import { noteSchema, scenarioSchema, transactionSchema } from '../../src/lib/validation'
import type { DayNote, Scenario } from '../../src/db/types'
import { account, category, tx } from './fixtures'

const fx = { baseCurrency: 'PLN', rates: {} }
const acc = account({ id: 'a1', currency: 'PLN', openingBalance: 100000 })
const food = category({ id: 'food', name: 'Jedzenie', kind: 'expense' })
const chem = category({ id: 'chem', name: 'Chemia', kind: 'expense' })
const home = category({ id: 'home', name: 'Dom i rachunki', kind: 'expense' })
const bread = category({ id: 'bread', name: 'Pieczywo', kind: 'expense', parentId: 'food' })
const sal = category({ id: 'sal', name: 'Pensja', kind: 'income' })
const cats = [food, chem, home, bread, sal]
const split = tx({ id: 's1', type: 'expense', amount: 10000, accountId: 'a1', date: '2026-03-05', categoryId: 'food', title: 'Biedronka', splits: [{ categoryId: 'food', amount: 7000, note: '' }, { categoryId: 'chem', amount: 3000, note: 'proszek' }] })
const txs = [
  split,
  tx({ id: 't2', type: 'expense', amount: 2000, accountId: 'a1', date: '2026-03-10', categoryId: 'bread' }),
  tx({ id: 't3', type: 'income', amount: 500000, accountId: 'a1', date: '2026-03-01', categoryId: 'sal', tags: ['praca'] }),
  tx({ id: 't4', type: 'expense', amount: 30000, accountId: 'a1', date: '2026-04-02', categoryId: 'home' }),
]
const data = { transactions: txs, accounts: [acc], categories: cats, fx }
const march = { from: '2026-03-01', to: '2026-03-31' }

describe('podział operacji', () => {
  it('rozkłada kwotę na części proporcjonalnie', () => {
    expect(partsInBase(split, new Map([['a1', acc]]), fx)).toEqual([{ categoryId: 'food', value: 7000 }, { categoryId: 'chem', value: 3000 }])
  })
  it('kategorie liczą części podzielonej operacji', () => {
    const rows = byCategory(txs, 'expense', march, { accounts: [acc], categories: cats, fx })
    const get = (id: string) => rows.find((r) => r.categoryId === id)?.amount
    expect(get('chem')).toBe(3000)
    expect(get('food')).toBe(9000)
  })
  it('filtr po kategorii znajduje operację po części', () => {
    expect(filterTransactions(txs, { categoryIds: ['chem'] }, { accounts: [acc], categories: cats, fx }).map((t) => t.id)).toEqual(['s1'])
  })
  it('raport według kategorii sumuje części, suma bez duplikatów', () => {
    const r = computeReport({ ...DEFAULT_REPORT, groupBy: 'rootCategory', period: { preset: 'custom', from: '2026-03-01', to: '2026-03-31' } }, data, '2026-03-31')
    expect(r.rows.find((x) => x.key === 'chem')?.a).toBe(3000)
    expect(r.totalA).toBe(12000)
    expect(r.countA).toBe(2)
  })
  it('walidacja: suma części musi równać się kwocie', () => {
    const bad = transactionSchema.safeParse({ ...split, splits: [{ categoryId: 'food', amount: 7000, note: '' }, { categoryId: 'chem', amount: 2000, note: '' }] })
    expect(bad.success).toBe(false)
    expect(transactionSchema.safeParse(split).success).toBe(true)
  })
})

describe('formuły wskaźników', () => {
  const env = formulaEnv(data, march)
  const calc = (e: string) => evalFormula(parseFormula(e, cats), env)
  it('jedzenie ÷ przychody (z podkategorią i częścią podziału)', () => {
    expect(calc('jedzenie ÷ przychody')).toBeCloseTo(90 / 5000)
    expect(calc('[Dom i rachunki] + chemia')).toBe(30)
    expect(calc('bilans / przychody')).toBeCloseTo((5000 - 120) / 5000)
    expect(calc('wydatki ÷ dni')).toBeCloseTo(120 / 31)
    expect(calc('(2 + 3) * 4 - -1')).toBe(21)
    expect(calc('#praca')).toBe(5000)
    expect(calc('1,5 × 2')).toBe(3)
  })
  it('dzielenie przez zero daje brak wyniku', () => {
    expect(calc('wydatki / (przychody - przychody)')).toBeNull()
    expect(formatIndicator(null, 'percent', 'PLN')).toBe('—')
  })
  it('czytelne błędy po polsku i brak wykonywania kodu', () => {
    expect(formulaError('jedzenie ÷', cats)).toMatch(/urywa/)
    expect(formulaError('alert(1)', cats)).toMatch(/Nie znam/)
    expect(formulaError('wydatki; 1', cats)).toMatch(/Niedozwolony/)
    expect(formulaError('(wydatki', cats)).toMatch(/nawiasu/)
    expect(formulaError('wydatki przychody', cats)).toMatch(/Brakuje działania/)
  })
  it('wskaźniki w raporcie: okres A, B i przebieg', () => {
    const r = computeReport({ ...DEFAULT_REPORT, groupBy: 'month', compare: 'previous', period: { preset: 'custom', from: '2026-04-01', to: '2026-04-30' }, periodB: DEFAULT_REPORT.periodB, indicators: [{ name: 'x', expr: 'wydatki', format: 'money' }, { name: 'zly', expr: 'foo', format: 'number' }] }, data, '2026-04-30')
    expect(r.indicators[0].a).toBe(300)
    expect(r.indicators[0].series?.length).toBe(1)
    expect(r.indicators[1].error).toMatch(/Nie znam/)
  })
})

const note = (p: Partial<DayNote>): DayNote => ({ id: 'n1', createdAt: 1, updatedAt: 1, deleted: 0, date: '2026-01-31', title: 'Urodziny mamy', note: '', amount: 20000, kind: 'expense', repeat: 'none', color: '#e76624', doneDates: [], inForecast: true, ...p })
const scen = (p: Partial<Scenario>): Scenario => ({ id: 'sc1', createdAt: 1, updatedAt: 1, deleted: 0, name: 'Podwyżka', type: 'income', amount: 50000, date: '2026-05-10', repeat: 'monthly', until: null, enabled: true, sortOrder: 0, ...p })

describe('notatki w kalendarzu', () => {
  it('powtarzanie miesięczne i roczne bez dryfu dnia', () => {
    expect(noteOccurrences(note({ repeat: 'monthly' }), '2026-02-01', '2026-04-30')).toEqual(['2026-02-28', '2026-03-31', '2026-04-30'])
    expect(noteOccurrences(note({ repeat: 'yearly', date: '2020-06-15' }), '2026-01-01', '2027-12-31')).toEqual(['2026-06-15', '2027-06-15'])
  })
  it('kwota trafia do prognozy, a zrobione wystąpienia nie', () => {
    const n = note({ repeat: 'monthly', date: '2026-05-15', doneDates: ['2026-06-15'] })
    expect(notePlannedItems([n], '2026-05-01', '2026-07-31').map((x) => x.date)).toEqual(['2026-05-15', '2026-07-15'])
    const f = balanceForecast([acc], [], [], [], fx, { accountIds: ['a1'], from: '2026-05-01', to: '2026-05-31', today: '2026-05-01', includeRecurring: false, includeDebts: false, extra: notePlannedItems([n], '2026-05-02', '2026-05-31') })
    expect(f[f.length - 1].balance).toBe(100000 - 20000)
    expect(upcomingNotes([n], '2026-06-01', 60).map((x) => x.date)).toEqual(['2026-07-15'])
  })
  it('walidacja notatki i scenariusza', () => {
    expect(noteSchema.safeParse(note({})).success).toBe(true)
    expect(noteSchema.safeParse(note({ title: ' ' })).success).toBe(false)
    expect(scenarioSchema.safeParse(scen({ until: '2026-01-01' })).success).toBe(false)
  })
})

describe('scenariusze „co jeśli”', () => {
  it('wystąpienia z limitem do daty końca', () => {
    expect(scenarioOccurrences(scen({ until: '2026-07-10' }), '2026-01-01', '2026-12-31')).toEqual(['2026-05-10', '2026-06-10', '2026-07-10'])
    expect(scenarioOccurrences(scen({ repeat: 'weekly', date: '2026-05-01' }), '2026-05-01', '2026-05-20')).toEqual(['2026-05-01', '2026-05-08', '2026-05-15'])
  })
  it('porównanie salda bez zmian i ze scenariuszami', () => {
    const base = balanceForecast([acc], [], [], [], fx, { accountIds: ['a1'], from: '2026-05-01', to: '2026-07-31', today: '2026-05-01', includeRecurring: false, includeDebts: false })
    const days = applyScenarios(base, [scen({}), scen({ id: 'sc2', name: 'Laptop', type: 'expense', amount: 400000, repeat: 'once', date: '2026-05-20' }), scen({ id: 'off', enabled: false })], '2026-05-01')
    const s = summarizeScenarios(days)!
    expect(s.endBase).toBe(100000)
    expect(s.endScenario).toBe(100000 + 3 * 50000 - 400000)
    expect(s.totalEffect).toBe(-250000)
    expect(s.firstNegative).toBe('2026-05-20')
    expect(s.lowScenario?.value).toBe(100000 + 50000 - 400000)
  })
  it('pomija wystąpienia z przeszłości', () => {
    const base = balanceForecast([acc], [], [], [], fx, { accountIds: ['a1'], from: '2026-05-01', to: '2026-05-31', today: '2026-05-15', includeRecurring: false, includeDebts: false })
    const days = applyScenarios(base, [scen({ repeat: 'once', date: '2026-05-05', type: 'expense' })], '2026-05-15')
    expect(days[days.length - 1].scenario).toBe(100000)
  })
})
