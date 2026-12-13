import { describe, expect, it } from 'vitest'
import {
  autoCategory, findDuplicates, findRule, forecastBalance, learnedCategory, ruleMatches, sortTemplatesByUsage,
  suggestRecurring, suggestTemplates, templateUsage, titleSuggestions,
} from '../../src/lib/automation'
import { templateToDraft, templateToInitial, transactionToTemplate } from '../../src/lib/templates'
import { buildImportRows, detectDelimiter, guessMapping, parseBankAmount, parseBankDate, parseDelimited } from '../../src/lib/bankCsv'
import { validateRecord } from '../../src/lib/validation'
import { addDays, addMonths } from '../../src/lib/dates'
import type { Rule, Template } from '../../src/db/types'
import { account, recurring, tx } from './fixtures'

let k = 0
function rule(p: Partial<Rule> = {}): Rule {
  return {
    id: `rule${k++}`, createdAt: 1, updatedAt: 1, deleted: 0,
    pattern: 'bus', match: 'contains', kind: 'expense', categoryId: 'transport', tags: [], enabled: true, sortOrder: k,
    ...p,
  }
}
function tpl(p: Partial<Template> = {}): Template {
  return {
    id: `tpl${k++}`, createdAt: 1, updatedAt: 1, deleted: 0,
    name: 'Bus Legnica–Lubin', type: 'expense', amount: 800, accountId: null, toAccountId: null,
    categoryId: 'transport', title: '', note: '', tags: [], sortOrder: k,
    ...p,
  }
}

describe('reguły kategoryzacji', () => {
  it('dopasowanie bez względu na wielkość liter i polskie znaki', () => {
    expect(ruleMatches({ pattern: 'Łódź', match: 'contains' }, 'Bilet LODZ Kaliska')).toBe(true)
    expect(ruleMatches({ pattern: 'bus', match: 'startsWith' }, 'Bus Legnica')).toBe(true)
    expect(ruleMatches({ pattern: 'bus', match: 'startsWith' }, 'Autobus')).toBe(false)
    expect(ruleMatches({ pattern: 'kawa', match: 'equals' }, ' Kawa ')).toBe(true)
    expect(ruleMatches({ pattern: 'k', match: 'contains' }, 'kawa')).toBe(false) // za krótki wzorzec
  })

  it('kolejność reguł = priorytet; reguły wyłączone i innego rodzaju są pomijane', () => {
    const rules = [
      rule({ pattern: 'bus', enabled: false, categoryId: 'x' }),
      rule({ pattern: 'bus', kind: 'income', categoryId: 'y' }),
      rule({ pattern: 'bus', categoryId: 'transport' }),
      rule({ pattern: 'legnica', categoryId: 'z' }),
    ]
    expect(findRule(rules, 'Bus Legnica', 'expense')?.categoryId).toBe('transport')
  })

  it('autoCategory: reguła ma pierwszeństwo przed historią, historia gdy brak reguły', () => {
    const history = [
      tx({ title: 'Biedronka', categoryId: 'old', date: '2026-01-01' }),
      tx({ title: 'biedronka', categoryId: 'groceries', date: '2026-02-01' }),
    ]
    expect(learnedCategory(history, 'BIEDRONKA', 'expense')).toBe('groceries')
    expect(autoCategory([], history, 'Biedronka', 'expense')?.source).toBe('history')
    const r = autoCategory([rule({ pattern: 'biedr', categoryId: 'food', tags: ['zakupy'] })], history, 'Biedronka', 'expense')
    expect(r).toMatchObject({ categoryId: 'food', source: 'rule', tags: ['zakupy'] })
    expect(autoCategory([], history, 'Biedronka', 'transfer')).toBeNull()
  })
})

describe('podpowiedzi tytułów', () => {
  const history = [
    tx({ title: 'Bus Legnica–Lubin', amount: 800, categoryId: 'transport', date: '2026-12-01' }),
    tx({ title: 'Bus Legnica–Lubin', amount: 850, categoryId: 'transport', date: '2026-12-05' }),
    tx({ title: 'Autobus nocny', amount: 400, categoryId: 'transport', date: '2026-11-05' }),
    tx({ title: 'Kieszonkowe', type: 'income', amount: 5000, date: '2026-12-01' }),
  ]
  it('zwraca unikalne tytuły z ostatnią kwotą; najpierw zaczynające się od frazy', () => {
    const s = titleSuggestions(history, 'bus', { type: 'expense' })
    expect(s.map((x) => x.title)).toEqual(['Bus Legnica–Lubin', 'Autobus nocny'])
    expect(s[0]).toMatchObject({ amount: 850, count: 2, categoryId: 'transport' })
  })
  it('filtruje po rodzaju i pomija identyczny tytuł oraz krótkie frazy', () => {
    expect(titleSuggestions(history, 'kie', { type: 'expense' })).toEqual([])
    expect(titleSuggestions(history, 'b')).toEqual([])
    expect(titleSuggestions(history, 'autobus nocny')).toEqual([])
  })
})

describe('szablony', () => {
  const accounts = [account({ id: 'a1' }), account({ id: 'a2', includeInTotal: false }), account({ id: 'old', archived: true })]

  it('konto: z szablonu → ostatnio używane → pierwsze wliczane', () => {
    expect(templateToInitial(tpl({ accountId: 'a2' }), accounts, 'a1').accountId).toBe('a2')
    expect(templateToInitial(tpl({ accountId: 'old' }), accounts, 'a2').accountId).toBe('a2')
    expect(templateToInitial(tpl({ accountId: null }), accounts, null).accountId).toBe('a1')
  })

  it('szkic operacji z szablonu przechodzi walidację; bez kwoty zwraca null', () => {
    const d = templateToDraft(tpl({ title: '' }), accounts, null, '2026-12-13', '08:15')!
    expect(d).toMatchObject({ amount: 800, accountId: 'a1', title: 'Bus Legnica–Lubin', categoryId: 'transport', date: '2026-12-13' })
    const res = validateRecord('transactions', { ...d, id: 'x', createdAt: 1, updatedAt: 1, deleted: 0 })
    expect(res.ok).toBe(true)
    expect(templateToDraft(tpl({ amount: null }), accounts, null, '2026-12-13', null)).toBeNull()
  })

  it('przelew z szablonu: konto docelowe inne niż źródłowe', () => {
    const t = tpl({ type: 'transfer', categoryId: null, accountId: 'a1', toAccountId: 'a1' })
    const init = templateToInitial(t, accounts, null)
    expect(init.toAccountId).toBe('a2')
    expect(init.categoryId).toBeNull()
  })

  it('szablon z operacji jest poprawnym rekordem', () => {
    const d = transactionToTemplate(tx({ title: 'Kawa', categoryId: 'cafes', amount: 1299 }), 'Kawa', 3)
    expect(validateRecord('templates', { ...d, id: 't', createdAt: 1, updatedAt: 1, deleted: 0 }).ok).toBe(true)
  })

  it('najczęściej używane szablony są pierwsze', () => {
    const a = tpl({ name: 'A', title: 'Kawa', categoryId: 'cafes', sortOrder: 0 })
    const b = tpl({ name: 'B', title: 'Bus', categoryId: 'transport', sortOrder: 1 })
    const txs = [
      tx({ title: 'bus', categoryId: 'transport', date: '2026-12-10' }),
      tx({ title: 'Bus', categoryId: 'transport', date: '2026-12-11' }),
      tx({ title: 'Kawa', categoryId: 'cafes', date: '2026-12-11' }),
      tx({ title: 'Kawa', categoryId: 'cafes', date: '2025-01-01' }), // poza oknem 90 dni
    ]
    const usage = templateUsage([a, b], txs, '2026-12-13')
    expect(usage.get(b.id)).toBe(2)
    expect(usage.get(a.id)).toBe(1)
    expect(sortTemplatesByUsage([a, b], usage).map((t) => t.name)).toEqual(['B', 'A'])
  })

  it('sugeruje szablony dla operacji wpisywanych ręcznie ≥3 razy, bez istniejących', () => {
    const txs = [1, 2, 3, 4].map((d) => tx({ title: 'Bus Legnica', categoryId: 'transport', amount: d === 4 ? 900 : 800, date: `2026-12-0${d}` }))
    txs.push(tx({ title: 'Kino', date: '2026-12-01' }), tx({ title: 'Kino', date: '2026-12-02' }))
    const s = suggestTemplates(txs, [], '2026-12-13')
    expect(s).toHaveLength(1)
    expect(s[0]).toMatchObject({ title: 'Bus Legnica', amount: 800, count: 4 })
    expect(suggestTemplates(txs, [tpl({ name: 'x', title: 'bus legnica' })], '2026-12-13')).toEqual([])
  })
})

describe('wykrywanie płatności cyklicznych', () => {
  it('rozpoznaje miesięczną serię i pomija już istniejące', () => {
    const txs = [0, 1, 2, 3].map((i) => tx({ title: 'Netflix', amount: 4300, date: addMonths('2026-09-05', i) }))
    const s = suggestRecurring(txs, [], '2026-12-13')
    expect(s).toHaveLength(1)
    expect(s[0]).toMatchObject({ frequency: 'monthly', interval: 1, nextDate: '2027-01-05', count: 4 })
    expect(suggestRecurring(txs, [recurring({ title: 'NETFLIX' })], '2026-12-13')).toEqual([])
  })
  it('rozpoznaje serię tygodniową, odrzuca nieregularne i wygasłe', () => {
    const weekly = [0, 1, 2, 3].map((i) => tx({ title: 'Basen', date: addDays('2026-11-16', 7 * i) }))
    expect(suggestRecurring(weekly, [], '2026-12-13')[0]).toMatchObject({ frequency: 'weekly', interval: 1 })
    const irregular = ['2026-11-01', '2026-11-03', '2026-11-20', '2026-12-10'].map((date) => tx({ title: 'Bus', date }))
    expect(suggestRecurring(irregular, [], '2026-12-13')).toEqual([])
    const stale = [0, 1, 2].map((i) => tx({ title: 'Siłownia', date: addMonths('2025-01-10', i) }))
    expect(suggestRecurring(stale, [], '2026-12-13')).toEqual([])
  })
})

describe('duplikaty', () => {
  it('ta sama kwota i konto w odstępie ≤1 dnia; różne kwoty lub daty nie', () => {
    const a = tx({ id: 'd1', title: 'Biedronka', amount: 2599, date: '2026-12-10' })
    const b = tx({ id: 'd2', title: 'BIEDRONKA', amount: 2599, date: '2026-12-11' })
    const c = tx({ id: 'd3', title: 'Biedronka', amount: 2599, date: '2026-12-20' })
    const d = tx({ id: 'd4', title: 'Biedronka', amount: 1000, date: '2026-12-10' })
    const groups = findDuplicates([a, b, c, d])
    expect(groups).toHaveLength(1)
    expect(groups[0].items.map((t) => t.id)).toEqual(['d1', 'd2'])
    expect(findDuplicates([a, b, c, d], new Set([groups[0].key]))).toEqual([])
  })
})

describe('prognoza salda', () => {
  it('saldo + zaplanowane płatności + średnia operacji nieregularnych', () => {
    const accounts = [account({ id: 'a1' }), account({ id: 'sav', includeInTotal: false })]
    const balances = new Map([['a1', 100000], ['sav', 500000]])
    // 91 dni po 10 zł wydatków nieregularnych = 10 zł/dzień
    const txs = Array.from({ length: 91 }, (_, i) => tx({ amount: 1000, date: addDays('2026-12-13', -i) }))
    const recs = [
      recurring({ amount: 5000, type: 'expense', startDate: '2026-12-20', frequency: 'monthly' }),
      recurring({ amount: 20000, type: 'transfer', accountId: 'a1', toAccountId: 'sav', startDate: '2026-12-28' }),
      recurring({ amount: 99999, type: 'expense', startDate: '2026-12-20', paused: true }),
    ]
    const f = forecastBalance({
      accounts, balances, transactions: txs, recurring: recs, fx: { baseCurrency: 'PLN', rates: {} }, today: '2026-12-13',
    })
    expect(f.start).toBe(100000)
    expect(f.dailyExpense).toBe(1000)
    expect(f.recurringNet).toBe(-25000) // 50 zł wydatku + 200 zł przelewu na konto niewliczane
    expect(f.endDate).toBe('2026-12-31')
    expect(f.end).toBe(100000 - 18 * 1000 - 25000)
    expect(f.points).toHaveLength(19)
  })
})

describe('import wyciągu CSV', () => {
  it('parsuje CSV z cudzysłowami, średnikami i BOM', () => {
    const csv = '﻿Data;Opis;Kwota\n"10.12.2026";"Bus ""Legnica""; bilet";"-8,00"\n11.12.2026;Wpływ;1 234,56\n'
    expect(detectDelimiter(csv)).toBe(';')
    const rows = parseDelimited(csv)
    expect(rows).toEqual([
      ['Data', 'Opis', 'Kwota'],
      ['10.12.2026', 'Bus "Legnica"; bilet', '-8,00'],
      ['11.12.2026', 'Wpływ', '1 234,56'],
    ])
    expect(detectDelimiter('a,b,c\n1,2,3')).toBe(',')
  })

  it('kwoty w formatach banków (bez błędów zaokrągleń)', () => {
    expect(parseBankAmount('-1 234,56')).toBe(-123456)
    expect(parseBankAmount('1.234,56')).toBe(123456)
    expect(parseBankAmount('1,234.56')).toBe(123456)
    expect(parseBankAmount('-12.5 PLN')).toBe(-1250)
    expect(parseBankAmount('(8,00)')).toBe(-800)
    expect(parseBankAmount('0,1')).toBe(10)
    expect(parseBankAmount('19,99')).toBe(1999)
    expect(parseBankAmount('1.234.567')).toBe(123456700)
    expect(parseBankAmount('abc')).toBeNull()
    expect(parseBankAmount('1,234')).toBeNull() // 3 cyfry po przecinku – niejednoznaczne
  })

  it('daty w formatach banków', () => {
    expect(parseBankDate('10.12.2026')).toBe('2026-12-10')
    expect(parseBankDate('2026-12-10 14:33')).toBe('2026-12-10')
    expect(parseBankDate('1/2/2026')).toBe('2026-02-01')
    expect(parseBankDate('31.02.2026')).toBeNull()
  })

  it('zgaduje kolumny, dobiera kategorie z reguł i wykrywa duplikaty; ID są stabilne', () => {
    const rows = parseDelimited(
      'Data operacji;Kwota;Opis transakcji;Nazwa kontrahenta\n10.12.2026;-8,00;Bilet;BUS Legnica\n10.12.2026;-8,00;Bilet;BUS Legnica\n11.12.2026;50,00;Zwrot;Jan\nzła;1;x;y',
    )
    const mapping = guessMapping(rows[0])
    expect(mapping).toMatchObject({ date: 0, amount: 1, title: [2, 3] })
    const existing = [tx({ accountId: 'a1', date: '2026-12-11', type: 'income', amount: 5000 })]
    const opts = { accountId: 'a1', hasHeader: true, invert: false, rules: [rule({ pattern: 'bus' })], history: [], existing }
    const out = buildImportRows(rows, mapping, opts)
    expect(out).toHaveLength(4)
    expect(out[0]).toMatchObject({ type: 'expense', amount: 800, title: 'Bilet · BUS Legnica', categoryId: 'transport', duplicate: false })
    expect(out[0].id).not.toBe(out[1].id) // dwa identyczne wiersze = dwie operacje
    expect(out[2].duplicate).toBe(true)
    expect(out[3].error).toBe('Nieprawidłowa data')
    // Ponowny import: te same identyfikatory → oznaczone jako duplikaty
    const again = buildImportRows(rows, mapping, {
      ...opts,
      existing: out.slice(0, 2).map((r) => tx({ id: r.id, accountId: 'a1', date: '2026-01-01', amount: 1 })),
    })
    expect(again[0].duplicate && again[1].duplicate).toBe(true)
  })

  it('osobne kolumny obciążeń i uznań oraz odwracanie znaku', () => {
    const rows = parseDelimited('Data;Opis;Obciążenia;Uznania\n2026-12-01;Sklep;12,00;\n2026-12-02;Pensja;;3000,00')
    const m = guessMapping(rows[0])
    expect(m.amount).toBe(-1)
    const out = buildImportRows(rows, m, { accountId: 'a1', hasHeader: true, invert: false, rules: [], history: [], existing: [] })
    expect(out.map((r) => r.signed)).toEqual([-1200, 300000])
    const inv = buildImportRows(rows, m, { accountId: 'a1', hasHeader: true, invert: true, rules: [], history: [], existing: [] })
    expect(inv[0].type).toBe('income')
  })
})

describe('walidacja nowych encji', () => {
  it('reguła wymaga wzorca ≥2 znaków i kategorii', () => {
    expect(validateRecord('rules', { ...rule({ pattern: 'a' }) }).ok).toBe(false)
    expect(validateRecord('rules', { ...rule() }).ok).toBe(true)
  })
  it('szablon: kwota opcjonalna, ale dodatnia; przelew na to samo konto odrzucony', () => {
    expect(validateRecord('templates', tpl({ amount: null })).ok).toBe(true)
    expect(validateRecord('templates', tpl({ amount: -5 })).ok).toBe(false)
    expect(validateRecord('templates', tpl({ type: 'transfer', accountId: 'a', toAccountId: 'a' })).ok).toBe(false)
  })
})
