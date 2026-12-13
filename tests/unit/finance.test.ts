import { describe, expect, it } from 'vitest'
import {
  accountBalance, balancesMap, byCategory, compare, dailyAverage, filterTransactions, groupByDay, periodSummary,
  sortTransactions, timeSeries, topTransactions, totalBalance,
} from '../../src/lib/finance'
import { RATE_SCALE } from '../../src/lib/money'
import { account, category, tx } from './fixtures'

const fx = { baseCurrency: 'PLN', rates: { EUR: 4.3 * RATE_SCALE } }

describe('salda kont', () => {
  const a1 = account({ id: 'a1', openingBalance: 10000 })
  const a2 = account({ id: 'a2', openingBalance: 0 })

  it('konto z saldem początkowym', () => {
    expect(accountBalance(a1, [])).toBe(10000)
  })
  it('przychód zwiększa, wydatek zmniejsza saldo', () => {
    const txs = [tx({ type: 'income', amount: 2550, accountId: 'a1' }), tx({ type: 'expense', amount: 1999, accountId: 'a1' })]
    expect(accountBalance(a1, txs)).toBe(10000 + 2550 - 1999)
  })
  it('przelew zmniejsza źródło i zwiększa cel, suma bez zmian', () => {
    const txs = [tx({ type: 'transfer', amount: 3000, accountId: 'a1', toAccountId: 'a2' })]
    const map = balancesMap([a1, a2], txs)
    expect(map.get('a1')).toBe(7000)
    expect(map.get('a2')).toBe(3000)
    expect(totalBalance([a1, a2], map, fx).total).toBe(10000)
  })
  it('przelew nie zawyża przychodów ani wydatków', () => {
    const txs = [
      tx({ type: 'transfer', amount: 3000, accountId: 'a1', toAccountId: 'a2' }),
      tx({ type: 'expense', amount: 500, accountId: 'a2' }),
    ]
    const s = periodSummary(txs, { from: '2026-12-01', to: '2026-12-31' }, { accounts: [a1, a2], categories: [], fx })
    expect(s.income).toBe(0)
    expect(s.expense).toBe(500)
    expect(s.net).toBe(-500)
  })
  it('edycja i usunięcie transakcji przelicza saldo', () => {
    const t = tx({ type: 'expense', amount: 1000, accountId: 'a1' })
    expect(accountBalance(a1, [t])).toBe(9000)
    const edited = { ...t, amount: 2500 }
    expect(accountBalance(a1, [edited])).toBe(7500)
    const deleted = { ...edited, deleted: 1 as const }
    expect(accountBalance(a1, [deleted])).toBe(10000)
  })
  it('saldo na dzień', () => {
    const txs = [tx({ type: 'income', amount: 100, accountId: 'a1', date: '2026-12-20' })]
    expect(accountBalance(a1, txs, '2026-12-19')).toBe(10000)
    expect(accountBalance(a1, txs, '2026-12-20')).toBe(10100)
  })
  it('przelew między walutami używa kwoty docelowej', () => {
    const eur = account({ id: 'e1', currency: 'EUR' })
    const txs = [tx({ type: 'transfer', amount: 43000, accountId: 'a1', toAccountId: 'e1', toAmount: 10000 })]
    const map = balancesMap([a1, eur], txs)
    expect(map.get('a1')).toBe(10000 - 43000)
    expect(map.get('e1')).toBe(10000)
    // 100 EUR * 4.3 = 430 PLN; łącznie -330 + 430 = 100 PLN
    expect(totalBalance([a1, eur], map, fx).total).toBe(10000)
  })
  it('suma pomija konta wyłączone z salda i archiwalne', () => {
    const hidden = account({ id: 'h', openingBalance: 99900, includeInTotal: false })
    const arch = account({ id: 'x', openingBalance: 500, archived: true })
    const map = balancesMap([a1, hidden, arch], [])
    expect(totalBalance([a1, hidden, arch], map, fx, { onlyIncluded: true }).total).toBe(10000)
    expect(totalBalance([a1, hidden, arch], map, fx).total).toBe(109900)
  })
  it('zgłasza brak kursu', () => {
    const usd = account({ id: 'u', currency: 'USD', openingBalance: 100 })
    const r = totalBalance([usd], balancesMap([usd], []), fx)
    expect(r.missingRates).toEqual(['USD'])
  })
})

describe('raporty', () => {
  const a1 = account({ id: 'a1' })
  const food = category({ id: 'food', name: 'Jedzenie' })
  const groceries = category({ id: 'groc', name: 'Spożywcze', parentId: 'food' })
  const transport = category({ id: 'tr', name: 'Transport' })
  const salary = category({ id: 'sal', kind: 'income', name: 'Pensja' })
  const ctx = { accounts: [a1], categories: [food, groceries, transport, salary], fx }
  const txs = [
    tx({ amount: 1000, categoryId: 'groc', date: '2026-12-01' }),
    tx({ amount: 3000, categoryId: 'food', date: '2026-12-02' }),
    tx({ amount: 4000, categoryId: 'tr', date: '2026-12-02' }),
    tx({ amount: 500, categoryId: 'tr', date: '2026-11-15' }),
    tx({ type: 'income', amount: 100000, categoryId: 'sal', date: '2026-12-10' }),
    tx({ type: 'transfer', amount: 7777, accountId: 'a1', toAccountId: 'a2', date: '2026-12-05' }),
  ]
  const dec = { from: '2026-12-01', to: '2026-12-31' }

  it('wydatki według kategorii z podkategoriami', () => {
    const slices = byCategory(txs, 'expense', dec, ctx)
    expect(slices.map((s) => [s.categoryId, s.amount])).toEqual([
      ['food', 4000],
      ['tr', 4000],
    ])
    expect(slices[0].percent).toBeCloseTo(50)
  })
  it('rozbicie kategorii na podkategorie', () => {
    const slices = byCategory(txs, 'expense', dec, ctx, { parentId: 'food' })
    const m = Object.fromEntries(slices.map((s) => [s.categoryId, s.amount]))
    expect(m).toEqual({ food: 3000, groc: 1000 })
  })
  it('różne zakresy dat', () => {
    expect(periodSummary(txs, dec, ctx).expense).toBe(8000)
    expect(periodSummary(txs, { from: '2026-11-01', to: '2026-11-30' }, ctx).expense).toBe(500)
    expect(periodSummary(txs, { from: '2026-12-02', to: '2026-12-02' }, ctx).expense).toBe(7000)
    expect(periodSummary(txs, { from: '2026-11-01', to: '2026-12-31' }, ctx)).toMatchObject({ income: 100000, expense: 8500, net: 91500 })
  })
  it('szereg czasowy dzienny i miesięczny', () => {
    const daily = timeSeries(txs, dec, ctx)
    expect(daily).toHaveLength(31)
    expect(daily[1].expense).toBe(7000)
    expect(daily[30].cumulative).toBe(100000 - 8000)
    const monthly = timeSeries(txs, { from: '2026-01-01', to: '2026-12-31' }, ctx)
    expect(monthly).toHaveLength(12)
    expect(monthly[10].expense).toBe(500)
    expect(monthly[11].expense).toBe(8000)
  })
  it('porównanie okresów i średnia dzienna', () => {
    expect(compare(8000, 500).changePct).toBeCloseTo(1500)
    expect(compare(100, 0).changePct).toBeNull()
    expect(dailyAverage(8000, dec)).toBe(258)
    expect(dailyAverage(8000, dec, '2026-12-10')).toBe(800)
  })
  it('największe transakcje', () => {
    expect(topTransactions(txs, 'expense', dec, ctx, 2).map((t) => t.amount)).toEqual([4000, 3000])
  })
  it('filtrowanie i wyszukiwanie', () => {
    const named = [...txs, tx({ title: 'Żabka zakupy', amount: 1234, categoryId: 'groc' })]
    expect(filterTransactions(named, { search: 'zabka' }, ctx)).toHaveLength(1)
    expect(filterTransactions(named, { categoryIds: ['food'] }, ctx)).toHaveLength(3)
    expect(filterTransactions(named, { types: ['transfer'] }, ctx)).toHaveLength(1)
    expect(filterTransactions(named, { accountIds: ['a2'] }, ctx)).toHaveLength(1) // przelew przychodzący
  })
  it('sortowanie i grupowanie po dniach', () => {
    const sorted = sortTransactions(txs)
    expect(sorted[0].date).toBe('2026-12-10')
    const groups = groupByDay(sorted)
    expect(groups.find((g) => g.date === '2026-12-02')!.items).toHaveLength(2)
  })
})
