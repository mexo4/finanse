import { describe, expect, it } from 'vitest'
import { dueOccurrences, occurrenceDate, planAutoPosting, upcomingOccurrences, buildRecurringTransaction } from '../../src/lib/recurring'
import { budgetStatuses } from '../../src/lib/budgets'
import { account, budget, category, recurring, tx } from './fixtures'

describe('płatności cykliczne', () => {
  it('miesięcznie od 31. dnia – bez dryfu', () => {
    const r = recurring({ startDate: '2026-01-31' })
    expect([0, 1, 2, 3].map((i) => occurrenceDate(r, i))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'])
  })
  it('częstotliwości dzienna, tygodniowa, roczna i interwał', () => {
    expect(occurrenceDate(recurring({ frequency: 'daily', startDate: '2026-12-30' }), 3)).toBe('2027-01-02')
    expect(occurrenceDate(recurring({ frequency: 'weekly', interval: 2, startDate: '2026-12-01' }), 1)).toBe('2026-12-15')
    expect(occurrenceDate(recurring({ frequency: 'yearly', startDate: '2028-02-29' }), 1)).toBe('2029-02-28')
  })
  it('uzupełnia zaległe wystąpienia po kilku dniach offline', () => {
    const r = recurring({ frequency: 'daily', startDate: '2026-12-01' })
    const due = dueOccurrences(r, '2026-12-05')
    expect(due.map((d) => d.date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'])
  })
  it('respektuje datę zakończenia i wstrzymanie', () => {
    const r = recurring({ frequency: 'daily', startDate: '2026-12-01', endDate: '2026-12-02' })
    expect(dueOccurrences(r, '2026-12-10')).toHaveLength(2)
    expect(dueOccurrences({ ...r, paused: true }, '2026-12-10')).toHaveLength(0)
  })
  it('nie tworzy duplikatów przy wielokrotnym rozliczeniu', () => {
    const r = recurring({ startDate: '2026-10-15' })
    const first = planAutoPosting(r, '2026-12-20', new Set())
    expect(first.create.map((t) => t.date)).toEqual(['2026-10-15', '2026-11-15', '2026-12-15'])
    expect(first.nextIndex).toBe(3)
    // Ponowne uruchomienie z przesuniętym indeksem – nic nowego
    const second = planAutoPosting({ ...r, nextIndex: first.nextIndex }, '2026-12-20', new Set(first.create.map((t) => t.id)))
    expect(second.create).toHaveLength(0)
    // Drugie urządzenie ze starym indeksem, ale z już zsynchronizowanymi transakcjami – też nic
    const other = planAutoPosting(r, '2026-12-20', new Set(first.create.map((t) => t.id)))
    expect(other.create).toHaveLength(0)
    expect(other.nextIndex).toBe(3)
  })
  it('identyfikatory i znaczniki czasu są deterministyczne', () => {
    const r = recurring({ id: 'abc', startDate: '2026-12-01' })
    const a = buildRecurringTransaction(r, { index: 0, date: '2026-12-01' })
    const b = buildRecurringTransaction(r, { index: 0, date: '2026-12-01' })
    expect(a).toEqual(b)
    expect(a.id).toBe('rec_abc_2026-12-01')
  })
  it('tryb z potwierdzeniem nie księguje automatycznie', () => {
    const r = recurring({ mode: 'confirm', startDate: '2026-12-01' })
    expect(planAutoPosting(r, '2026-12-20', new Set()).create).toHaveLength(0)
  })
  it('nadchodzące płatności', () => {
    const r = recurring({ frequency: 'weekly', startDate: '2026-12-01', nextIndex: 2 })
    expect(upcomingOccurrences(r, '2026-12-13', '2026-12-31').map((o) => o.date)).toEqual(['2026-12-15', '2026-12-22', '2026-12-29'])
  })
})

describe('budżety', () => {
  const a1 = account({ id: 'a1' })
  const food = category({ id: 'food' })
  const sub = category({ id: 'sub', parentId: 'food' })
  const fx = { baseCurrency: 'PLN', rates: {} }
  it('liczy tylko wydatki danej kategorii i miesiąca, bez przelewów', () => {
    const txs = [
      tx({ amount: 20000, categoryId: 'food', date: '2026-12-01' }),
      tx({ amount: 25000, categoryId: 'sub', date: '2026-12-20' }),
      tx({ amount: 99999, categoryId: 'food', date: '2026-11-30' }),
      tx({ type: 'transfer', amount: 50000, toAccountId: 'a2', date: '2026-12-05' }),
      tx({ type: 'income', amount: 1000, categoryId: 'food', date: '2026-12-05' }),
    ]
    const [s] = budgetStatuses([budget({ categoryId: 'food', amount: 50000 })], '2026-12', txs, [food, sub], [a1], fx)
    expect(s.spent).toBe(45000)
    expect(s.remaining).toBe(5000)
    expect(s.percent).toBeCloseTo(90)
    expect(s.level).toBe('warn')
  })
  it('budżet miesięczny nadpisuje stały i wykrywa przekroczenie', () => {
    const txs = [tx({ amount: 30000, categoryId: 'food', date: '2026-12-02' })]
    const list = [budget({ categoryId: 'food', amount: 50000 }), budget({ categoryId: 'food', amount: 20000, month: '2026-12' })]
    const st = budgetStatuses(list, '2026-12', txs, [food], [a1], fx)
    expect(st).toHaveLength(1)
    expect(st[0].limit).toBe(20000)
    expect(st[0].level).toBe('over')
    expect(st[0].remaining).toBe(-10000)
  })
})
