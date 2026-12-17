import { beforeEach, describe, expect, it } from 'vitest'
import { annuityPayment, loanSchedule, loanSummary } from '../../src/lib/loan'
import { balanceForecast } from '../../src/lib/forecast'
import { parseQuickEntry, type QuickEntryContext } from '../../src/lib/quickEntry'
import { computeReport, compareRange, DEFAULT_REPORT, resolvePeriod, reportTransactions, timeBuckets, type ReportDef } from '../../src/lib/reportBuilder'
import { crc32, sheetsToCsv, sheetsToXlsx, sheetsToXlsxFiles, zipStore } from '../../src/lib/sheet'
import { customReportSheets, safeFileName } from '../../src/lib/reportExport'
import {
  DEFAULT_APPEARANCE, parseAppearanceFile, resolveMenu, sanitizeAppearance, sanitizeBottom, surfacesFor, luminance,
} from '../../src/state/appearance'
import { NAV_ITEMS, navItemForPath } from '../../src/lib/navItems'
import { reportSchema, wordSchema, debtSchema } from '../../src/lib/validation'
import { db } from '../../src/db/db'
import { deleteRecord, saveRecord, saveTransaction } from '../../src/db/repo'
import { clearLocalDevice } from '../../src/db/backup'
import { ensureSeed } from '../../src/db/seed'
import { diffTransactions, pruneHistory, restoreAfter, revertChange } from '../../src/lib/history'
import type { DebtPlan, QuickWord, Transaction } from '../../src/db/types'
import { account, category, recurring, tx } from './fixtures'

const TODAY = '2026-12-17'
const REC = { id: 'rec_test', createdAt: 1, updatedAt: 1, deleted: 0 as const }
const fx = { baseCurrency: 'PLN', rates: {} }

/* ---------------- Harmonogram spłat ---------------- */

describe('harmonogram spłat (raty z odsetkami)', () => {
  const plan = (p: Partial<DebtPlan> = {}): DebtPlan => ({ kind: 'annuity', rateBp: 1200, count: 12, firstDate: '2027-01-10', everyMonths: 1, fee: 0, custom: [], ...p })

  it('raty równe: suma kapitału = kwota, rata zgodna ze wzorem, ostatnia wyrównuje grosze', () => {
    const s = loanSchedule(1_000_000, plan())
    expect(s).toHaveLength(12)
    expect(s.reduce((a, r) => a + r.principal, 0)).toBe(1_000_000)
    const pmt = annuityPayment(1_000_000, 12, 0.01)
    expect(Math.abs(s[0].total - pmt)).toBeLessThanOrEqual(1)
    // 10 000 zł na 12% rocznie przez 12 mies. ≈ 888,49 zł raty, ok. 661,85 zł odsetek
    expect(s[0].total).toBe(88849)
    const interest = s.reduce((a, r) => a + r.interest, 0)
    expect(interest).toBeGreaterThan(66000)
    expect(interest).toBeLessThan(66400)
    expect(s[11].remaining).toBe(0)
    expect(s.map((r) => r.date).slice(0, 3)).toEqual(['2027-01-10', '2027-02-10', '2027-03-10'])
  })

  it('bez odsetek – raty równe po groszu, suma = kwota', () => {
    const s = loanSchedule(100_000, plan({ rateBp: 0, count: 3 }))
    expect(s.map((r) => r.total).reduce((a, b) => a + b, 0)).toBe(100_000)
    expect(s.every((r) => r.interest === 0)).toBe(true)
  })

  it('raty malejące: stały kapitał, malejąca rata', () => {
    const s = loanSchedule(1_200_000, plan({ kind: 'decreasing' }))
    expect(s[0].principal).toBe(100_000)
    expect(s[0].total).toBeGreaterThan(s[11].total)
    expect(s.reduce((a, r) => a + r.principal, 0)).toBe(1_200_000)
  })

  it('prowizja doliczana do pierwszej raty; co 3 miesiące', () => {
    const s = loanSchedule(300_000, plan({ fee: 5000, count: 4, everyMonths: 3 }))
    expect(s[0].fee).toBe(5000)
    expect(s.slice(1).every((r) => r.fee === 0)).toBe(true)
    expect(s[1].date).toBe('2027-04-10')
  })

  it('własne raty: daty i kwoty użytkownika', () => {
    const s = loanSchedule(50_000, plan({ kind: 'custom', rateBp: 0, custom: [{ date: '2027-02-01', amount: 20_000 }, { date: '2027-01-01', amount: 30_000 }] }))
    expect(s.map((r) => r.date)).toEqual(['2027-01-01', '2027-02-01'])
    expect(s.reduce((a, r) => a + r.total, 0)).toBe(50_000)
  })

  it('stan rat: zapłacone, częściowa, zaległa, następna', () => {
    const p = plan({ rateBp: 0, count: 4, firstDate: '2026-10-10' }) // 10.10, 10.11, 10.12, 10.01
    const sum = loanSummary(400_000, p, 150_000, TODAY)
    // Rata 2 jest zapłacona w połowie i po terminie – liczy się jako zaległa (z kwotą pozostałą)
    expect(sum.rows.map((r) => r.state)).toEqual(['paid', 'overdue', 'overdue', 'next'])
    expect(sum.rows[1].paid).toBe(50_000)
    expect(sum.overdueCount).toBe(2)
    expect(sum.overdueAmount).toBe(50_000 + 100_000)
    expect(sum.remaining).toBe(250_000)
    expect(sum.next?.date).toBe('2027-01-10')
  })

  it('walidacja planu w długu', () => {
    const base = {
      ...REC, direction: 'borrowed', person: 'Bank', title: 'Kredyt', amount: 100000, currency: 'PLN', date: '2026-12-01', dueDate: null, note: '', settled: false, payments: [],
    }
    expect(debtSchema.safeParse({ ...base, plan: plan() }).success).toBe(true)
    expect(debtSchema.safeParse({ ...base, plan: plan({ count: 0 }) }).success).toBe(false)
    expect(debtSchema.safeParse({ ...base, plan: null }).success).toBe(true)
  })
})

/* ---------------- Prognoza salda ---------------- */

describe('prognoza salda na kalendarzu', () => {
  const a1 = account({ id: 'a1', openingBalance: 100_000 })
  it('saldo dzień po dniu: zapisane operacje + zaplanowane płatności w przyszłości', () => {
    const txs = [tx({ id: 't1', amount: 10_000, date: '2026-12-15' }), tx({ id: 't2', type: 'income', amount: 5_000, date: '2026-12-16' })]
    const rec = [recurring({ id: 'r1', amount: 20_000, startDate: '2026-12-20', frequency: 'monthly', mode: 'confirm' })]
    const days = balanceForecast([a1], txs, rec, [], fx, {
      accountIds: ['a1'], from: '2026-12-14', to: '2026-12-31', today: TODAY, includeRecurring: true, includeDebts: false,
    })
    const by = new Map(days.map((d) => [d.date, d]))
    expect(by.get('2026-12-14')!.balance).toBe(100_000)
    expect(by.get('2026-12-15')!.balance).toBe(90_000)
    expect(by.get('2026-12-16')!.balance).toBe(95_000)
    expect(by.get('2026-12-17')!.forecast).toBe(false)
    expect(by.get('2026-12-18')!.forecast).toBe(true)
    expect(by.get('2026-12-20')!.plannedDelta).toBe(-20_000)
    expect(by.get('2026-12-20')!.balance).toBe(75_000)
    expect(by.get('2026-12-31')!.balance).toBe(75_000)
  })

  it('bez płatności cyklicznych prognoza jest płaska', () => {
    const rec = [recurring({ id: 'r1', amount: 20_000, startDate: '2026-12-20' })]
    const days = balanceForecast([a1], [], rec, [], fx, {
      accountIds: ['a1'], from: '2026-12-18', to: '2026-12-31', today: TODAY, includeRecurring: false, includeDebts: false,
    })
    expect(days.every((d) => d.balance === 100_000)).toBe(true)
  })
})

/* ---------------- Słownik szybkiego wpisu ---------------- */

describe('słownik szybkiego wpisu', () => {
  const main = account({ id: 'a1', name: 'Główne' })
  const cash = account({ id: 'a3', name: 'Gotówka' })
  const food = category({ id: 'food', name: 'Jedzenie' })
  const fuel = category({ id: 'fuel', name: 'Paliwo' })
  const word = (p: Partial<QuickWord>): QuickWord => ({
    id: `w-${p.word}`, createdAt: 1, updatedAt: 1, deleted: 0, kind: 'shortcut', word: 'x', title: '', type: null, categoryId: null, accountId: null,
    toAccountId: null, amount: null, tags: [], enabled: true, ...p,
  } as QuickWord)
  const ctx = (words: QuickWord[]): QuickEntryContext => ({
    accounts: [main, cash], categories: [food, fuel], templates: [], rules: [], history: [], today: TODAY, lastAccountId: 'a1', words,
  })

  it('„b 45” → Biedronka + Jedzenie', () => {
    const r = parseQuickEntry('b 45', ctx([word({ word: 'b', title: 'Biedronka', categoryId: 'food' })]))
    expect(r.error).toBeNull()
    expect(r.title).toBe('Biedronka')
    expect(r.categoryId).toBe('food')
    expect(r.amount).toBe(4500)
  })

  it('skrót z kontem i kwotą domyślną', () => {
    const r = parseQuickEntry('kawa', ctx([word({ word: 'kawa', title: 'Kawa', amount: 1200, accountId: 'a3', categoryId: 'food' })]))
    expect(r.amount).toBe(1200)
    expect(r.accountId).toBe('a3')
  })

  it('wyłączony skrót nie działa', () => {
    const r = parseQuickEntry('b 45', ctx([word({ word: 'b', title: 'Biedronka', categoryId: 'food', enabled: false })]))
    expect(r.categoryId).toBeNull()
    expect(r.title).toBe('b')
  })

  it('własne słowo dla konta („portfel” = Gotówka) i kategorii („tank” = Paliwo)', () => {
    const r = parseQuickEntry('orlen 200 tank portfel', ctx([
      word({ kind: 'account', word: 'portfel', accountId: 'a3' }),
      word({ kind: 'category', word: 'tank', categoryId: 'fuel' }),
    ]))
    expect(r.accountId).toBe('a3')
    expect(r.categoryId).toBe('fuel')
    expect(r.title.toLowerCase()).toBe('orlen')
  })

  it('walidacja słowa', () => {
    const w = { ...REC, kind: 'shortcut', word: 'b', title: 'Biedronka', type: null, categoryId: 'food', accountId: null, toAccountId: null, amount: null, tags: [], enabled: true }
    expect(wordSchema.safeParse(w).success).toBe(true)
    expect(wordSchema.safeParse({ ...w, word: 'dwa słowa' }).success).toBe(false)
    expect(wordSchema.safeParse({ ...w, kind: 'account', accountId: null }).success).toBe(false)
  })
})

/* ---------------- Własne raporty ---------------- */

describe('własne raporty', () => {
  const a1 = account({ id: 'a1' })
  const a2 = account({ id: 'a2', name: 'Karta' })
  const food = category({ id: 'food', name: 'Jedzenie', color: '#00a888' })
  const bread = category({ id: 'bread', name: 'Pieczywo', parentId: 'food' })
  const fun = category({ id: 'fun', name: 'Rozrywka' })
  const txs: Transaction[] = [
    tx({ id: '1', amount: 1000, date: '2026-12-02', categoryId: 'food', title: 'Biedronka' }),
    tx({ id: '2', amount: 500, date: '2026-12-03', categoryId: 'bread', title: 'Piekarnia', tags: ['dom'] }),
    tx({ id: '3', amount: 3000, date: '2026-12-05', categoryId: 'fun', title: 'Kino', accountId: 'a2', tags: ['dom', 'weekend'] }),
    tx({ id: '4', amount: 2000, date: '2026-11-10', categoryId: 'food', title: 'Biedronka' }),
    tx({ id: '5', type: 'income', amount: 50000, date: '2026-12-10', title: 'Pensja' }),
    tx({ id: '6', type: 'transfer', amount: 999, date: '2026-12-10', toAccountId: 'a2' }),
    tx({ id: '7', amount: 700, date: '2025-12-05', categoryId: 'food', title: 'Biedronka' }),
  ]
  const data = { transactions: txs, accounts: [a1, a2], categories: [food, bread, fun], fx }
  const def = (p: Partial<ReportDef>): ReportDef => ({ ...DEFAULT_REPORT, ...p })

  it('okresy i okres porównawczy', () => {
    expect(resolvePeriod({ preset: 'thisMonth', from: null, to: null }, TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(resolvePeriod({ preset: 'lastQuarter', from: null, to: null }, TODAY)).toEqual({ from: '2026-07-01', to: '2026-09-30' })
    expect(resolvePeriod({ preset: 'last7', from: null, to: null }, TODAY)).toEqual({ from: '2026-12-11', to: TODAY })
    expect(resolvePeriod({ preset: 'custom', from: '2026-01-05', to: '2026-01-01' }, TODAY)).toEqual({ from: '2026-01-05', to: '2026-01-05' })
    const a = { from: '2026-12-01', to: '2026-12-31' }
    expect(compareRange({ compare: 'previous', period: { preset: 'thisMonth', from: null, to: null }, periodB: DEFAULT_REPORT.periodB }, a, TODAY)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(compareRange({ compare: 'lastYear', period: { preset: 'thisMonth', from: null, to: null }, periodB: DEFAULT_REPORT.periodB }, a, TODAY)).toEqual({ from: '2025-12-01', to: '2025-12-31' })
    expect(compareRange({ compare: 'previous', period: { preset: 'last7', from: null, to: null }, periodB: DEFAULT_REPORT.periodB }, { from: '2026-12-11', to: TODAY }, TODAY)).toEqual({ from: '2026-12-04', to: '2026-12-10' })
  })

  it('wydatki wg kategorii głównej z porównaniem z poprzednim miesiącem; przelewy pominięte', () => {
    const r = computeReport(def({ groupBy: 'rootCategory', compare: 'previous' }), data, TODAY)
    expect(r.totalA).toBe(4500)
    expect(r.totalB).toBe(2000)
    const food = r.rows.find((x) => x.key === 'food')!
    expect(food.a).toBe(1500)
    expect(food.b).toBe(2000)
    expect(food.color).toBe('#00a888')
    expect(r.rows[0].key).toBe('fun')
  })

  it('filtr kategorii obejmuje podkategorie; filtr tekstu i konta', () => {
    expect(computeReport(def({ categoryIds: ['food'] }), data, TODAY).totalA).toBe(1500)
    expect(computeReport(def({ text: 'biedr' }), data, TODAY).totalA).toBe(1000)
    expect(computeReport(def({ accountIds: ['a2'] }), data, TODAY).totalA).toBe(3000)
    expect(reportTransactions(def({ categoryIds: ['food'] }), data, { from: '2026-12-01', to: '2026-12-31' }).map((t) => t.id)).toEqual(['2', '1'])
  })

  it('tagi: suma bez podwójnego liczenia', () => {
    const r = computeReport(def({ groupBy: 'tag' }), data, TODAY)
    expect(r.rows.find((x) => x.key === 'dom')!.a).toBe(3500)
    expect(r.rows.find((x) => x.key === 'weekend')!.a).toBe(3000)
    expect(r.totalA).toBe(4500)
  })

  it('miesiące, narastająco, rok do roku', () => {
    const r = computeReport(def({ groupBy: 'month', period: { preset: 'last12m', from: null, to: null }, compare: 'lastYear', cumulative: true }), data, TODAY)
    expect(r.rows).toHaveLength(12)
    expect(r.rows[11].a).toBe(6500)
    expect(r.rows[11].b).toBe(700)
    expect(r.timeBased).toBe(true)
    expect(timeBuckets('week', { from: '2026-12-01', to: '2026-12-14' }).map((b) => b.key)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14'])
  })

  it('bilans, liczba operacji, top N z „Pozostałe”', () => {
    expect(computeReport(def({ metric: 'net', groupBy: 'none' }), data, TODAY).totalA).toBe(50000 - 4500)
    // Liczba operacji: wydatki i przychody (bez przelewów)
    expect(computeReport(def({ metric: 'count', groupBy: 'none' }), data, TODAY).totalA).toBe(4)
    const r = computeReport(def({ groupBy: 'title', topN: 1 }), data, TODAY)
    expect(r.rows).toHaveLength(2)
    expect(r.rows[1].key).toBe('__rest')
    expect(r.rows[1].a).toBe(1500)
  })

  it('walidacja definicji raportu', () => {
    const { pinned: _p, ...rest } = DEFAULT_REPORT
    expect(reportSchema.safeParse({ ...REC, ...DEFAULT_REPORT, sortOrder: 0 }).success).toBe(true)
    expect(reportSchema.safeParse({ ...REC, ...rest, sortOrder: 0 }).success).toBe(false)
    expect(reportSchema.safeParse({ ...REC, ...DEFAULT_REPORT, sortOrder: 0, period: { preset: 'custom', from: '2026-02-01', to: '2026-01-01' } }).success).toBe(false)
  })

  it('eksport: arkusze Raport / Operacje / Ustawienia', () => {
    const d = def({ groupBy: 'rootCategory', compare: 'previous' })
    const res = computeReport(d, data, TODAY)
    const sheets = customReportSheets(d, res, data, { withTransactions: true, dateLabel: (x) => x })
    expect(sheets.map((s) => s.name)).toEqual(['Raport', 'Operacje A', 'Operacje B', 'Ustawienia'])
    expect(sheets[0].rows[0][0]).toBe('Kategoria główna')
    const last = sheets[0].rows[sheets[0].rows.length - 1]
    expect(last[0]).toBe('Razem')
    expect(last[1]).toEqual({ money: 45 })
    expect(sheets[1].rows).toHaveLength(4)
    expect(safeFileName('Wydatki: żółć / 2026')).toBe('Wydatki-zolc-2026')
  })
})

/* ---------------- Arkusze Excel / CSV ---------------- */

describe('eksport do Excela i CSV', () => {
  const sheets = [{ name: 'Dane', header: 1, rows: [['Opis', 'Kwota', 'Udział'], ['=HYPERLINK("x")', { money: 12.5 }, { pct: 0.25 }], ['Kino; "premiera"', -3, null]] }]

  it('CSV: BOM, średnik, przecinek dziesiętny, ochrona przed formułami', () => {
    const csv = sheetsToCsv(sheets as never)
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv).toContain("'=HYPERLINK")
    expect(csv).toContain('12,50')
    expect(csv).toContain('25,0%')
    expect(csv).toContain('"Kino; ""premiera"""')
  })

  it('CRC32 zgodne ze standardem', () => {
    expect(crc32(new TextEncoder().encode('123456789')) >>> 0).toBe(0xcbf43926)
  })

  it('XLSX: poprawne archiwum ZIP z wymaganymi plikami', () => {
    const files = sheetsToXlsxFiles(sheets as never)
    const names = files.map((f) => f.name)
    for (const n of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']) expect(names).toContain(n)
    const sheet1 = files.find((f) => f.name === 'xl/worksheets/sheet1.xml')!.data
    expect(sheet1).toContain('&quot;')
    expect(sheet1).toContain('<v>12.5</v>')
    const zip = sheetsToXlsx(sheets as never)
    expect([zip[0], zip[1], zip[2], zip[3]]).toEqual([0x50, 0x4b, 0x03, 0x04])
    // Koniec archiwum: rekord End of Central Directory z liczbą plików
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
    const eocd = zip.length - 22
    expect(view.getUint32(eocd, true)).toBe(0x06054b50)
    expect(view.getUint16(eocd + 10, true)).toBe(files.length)
    const z = zipStore([{ name: 'a.txt', data: 'abc' }])
    expect(new DataView(z.buffer).getUint32(14, true) >>> 0).toBe(crc32(new TextEncoder().encode('abc')) >>> 0)
  })
})

/* ---------------- Wygląd ---------------- */

describe('własny wygląd', () => {
  it('nieprawidłowe wartości zastępowane domyślnymi, zakresy przycinane', () => {
    const a = sanitizeAppearance({ radius: 999, scale: 10, font: 'comic', density: 'compact', bgDark: '#ABCDEF', bgLight: 'javascript:', menu: { names: { dashboard: '  Start<script>  ', nieznany: 'x' }, order: ['accounts', 'accounts', 'zzz'] } })
    expect(a.radius).toBe(28)
    expect(a.scale).toBe(80)
    expect(a.font).toBe('system')
    expect(a.density).toBe('compact')
    expect(a.bgDark).toBe('#abcdef')
    expect(a.bgLight).toBe('default')
    expect(a.menu.names).toEqual({ dashboard: 'Startscript' })
    expect(a.menu.order).toEqual(['accounts'])
    expect(sanitizeAppearance(null)).toEqual(DEFAULT_APPEARANCE)
  })

  it('dolny pasek: 4 różne miejsca, „Więcej” zawsze obecne', () => {
    expect(sanitizeBottom(['goals', 'goals', 'calendar', 'budgets'])).toEqual(['goals', 'calendar', 'budgets', 'more'])
    expect(sanitizeBottom(['more', 'x'])).toEqual(['more', 'dashboard', 'transactions', 'accounts'])
    expect(sanitizeBottom(undefined)).toEqual(['dashboard', 'transactions', 'accounts', 'more'])
  })

  it('menu: własna kolejność, nowe ekrany w domyślnym miejscu, nazwy i widoczność', () => {
    const m = resolveMenu({ order: ['goals', 'dashboard'], vis: { words: true, calendar: false }, names: { goals: 'Skarbonki' }, icons: { goals: 'gem' } })
    expect(m).toHaveLength(NAV_ITEMS.length)
    expect(m[0].key).toBe('goals')
    expect(m[0].label).toBe('Skarbonki')
    expect(m[0].icon).toBe('gem')
    expect(m.find((x) => x.key === 'words')!.visible).toBe(true)
    expect(m.find((x) => x.key === 'calendar')!.visible).toBe(false)
    expect(m.find((x) => x.key === 'rules')!.visible).toBe(false)
    expect(navItemForPath('/konta/abc')?.key).toBe('accounts')
    expect(navItemForPath('/moje-raporty/nowy')?.key).toBe('myReports')
    expect(navItemForPath('/')?.key).toBe('dashboard')
  })

  it('powierzchnie z koloru tła: czytelne w obu motywach', () => {
    const dark = surfacesFor('#ffffff', 'dark')
    expect(luminance(dark.bg)).toBeLessThanOrEqual(0.035)
    const light = surfacesFor('#000000', 'light')
    expect(luminance(light.bg)).toBeGreaterThanOrEqual(0.8)
    const d = surfacesFor('#000000', 'dark')
    expect(d.bg).toBe('#000000')
    expect(luminance(d.surface)).toBeGreaterThan(luminance(d.bg))
  })

  it('import pliku wyglądu: tylko pliki Finanse, wartości oczyszczone', () => {
    expect(() => parseAppearanceFile('nie json')).toThrow()
    expect(() => parseAppearanceFile('{"app":"inna"}')).toThrow()
    const f = parseAppearanceFile(JSON.stringify({ app: 'finanse', kind: 'appearance', version: 1, appearance: { radius: 4 }, theme: 'zly', saved: [{ name: 'A', v: { font: 'mono' } }] }))
    expect(f.appearance.radius).toBe(4)
    expect(f.theme).toBeUndefined()
    expect(f.saved?.[0].v.font).toBe('mono')
  })
})

/* ---------------- Historia zmian (IndexedDB) ---------------- */

describe('historia zmian operacji', () => {
  beforeEach(async () => {
    localStorage.removeItem('finanse.history.enabled')
    await clearLocalDevice()
    await ensureSeed()
  })

  async function acc() {
    return saveRecord('accounts', {
      name: 'Test', type: 'bank', currency: 'PLN', openingBalance: 0, description: '', color: '#338ced', icon: 'wallet', archived: false, includeInTotal: true, sortOrder: 1,
    })
  }
  const base = { toAccountId: null, toAmount: null, categoryId: null, date: '2026-12-10', time: null, note: '', tags: [], recurringId: null }

  it('dodanie, edycja i usunięcie są zapisywane; cofnięcie dowolnej edycji', async () => {
    const a = await acc()
    const t = await saveTransaction({ ...base, type: 'expense', amount: 1000, accountId: a.id, title: 'Kawa' })
    await saveTransaction({ ...t, amount: 1500 })
    await saveTransaction({ ...t, amount: 1500, title: 'Kawa duża' })
    let log = await db.history.where('txId').equals(t.id).sortBy('createdAt')
    expect(log.map((c) => c.action)).toEqual(['create', 'update', 'update'])
    expect(diffTransactions(log[1].before, log[1].after).map((d) => d.field)).toEqual(['amount'])

    // Cofnięcie pierwszej edycji (kwota) – przywraca stan sprzed niej
    await revertChange(log[1])
    expect((await db.transactions.get(t.id))!.amount).toBe(1000)
    log = await db.history.where('txId').equals(t.id).sortBy('createdAt')
    expect(log[log.length - 1].source).toBe('undo')
    expect(log[log.length - 1].revertOf).toBe(log[1].id)

    // Ponowne zastosowanie stanu po zmianie
    await restoreAfter(log[2])
    expect((await db.transactions.get(t.id))!.title).toBe('Kawa duża')

    // Usunięcie i przywrócenie
    await deleteRecord('transactions', t.id)
    const del = (await db.history.where('txId').equals(t.id).sortBy('createdAt')).pop()!
    expect(del.action).toBe('delete')
    await revertChange(del)
    expect((await db.transactions.get(t.id))!.deleted).toBe(0)
  })

  it('zapis bez zmian nie tworzy wpisu; wyłączenie historii', async () => {
    const a = await acc()
    const t = await saveTransaction({ ...base, type: 'expense', amount: 1000, accountId: a.id, title: 'X' })
    await saveTransaction({ ...t })
    expect(await db.history.where('txId').equals(t.id).count()).toBe(1)
    localStorage.setItem('finanse.history.enabled', '0')
    await saveTransaction({ ...t, amount: 5 })
    expect(await db.history.where('txId').equals(t.id).count()).toBe(1)
  })

  it('czyszczenie starych wpisów', async () => {
    const a = await acc()
    await saveTransaction({ ...base, type: 'expense', amount: 1000, accountId: a.id, title: 'X' })
    expect(await pruneHistory(30, Date.now() + 40 * 86_400_000)).toBe(1)
    // Zostają tylko „nagrobki” (potrzebne synchronizacji, by usunąć wpis także na innych urządzeniach)
    expect(await db.history.filter((h) => h.deleted !== 1).count()).toBe(0)
  })
})
