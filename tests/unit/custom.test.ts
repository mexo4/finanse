import { describe, expect, it } from 'vitest'
import { account, tx } from './fixtures'
import { accountFlows } from '../../src/lib/finance'
import { COLORS, ICON_GROUPS, ICON_NAMES, getIcon, isEmojiIcon, searchIcons, toEmojiIcon } from '../../src/lib/icons'
import { layoutBlocks } from '../../src/lib/dashboardLayout'
import { DEFAULT_DASHBOARD_ORDER, isAccentValue, parseDashboardLayout } from '../../src/state/prefs'
import { categorySchema } from '../../src/lib/validation'

describe('przepływy konta w okresie', () => {
  const year2026 = { from: '2026-01-01', to: '2026-12-31' }

  it('konto maklerskie: 6000 zł na 31.12.2025, 8000 zł na 31.12.2026, wpłaty netto 2000 zł', () => {
    const broker = account({ id: 'brk', name: 'Maklerskie', openingBalance: 0 })
    const main = account({ id: 'main' })
    const txs = [
      // 2025: dojście do 6000 zł
      tx({ type: 'transfer', accountId: 'main', toAccountId: 'brk', amount: 600_000, date: '2025-03-10' }),
      // 2026: nieregularne wpłaty i jedna wypłata
      tx({ type: 'transfer', accountId: 'main', toAccountId: 'brk', amount: 50_000, date: '2026-02-03' }),
      tx({ type: 'transfer', accountId: 'main', toAccountId: 'brk', amount: 120_000, date: '2026-06-18' }),
      tx({ type: 'transfer', accountId: 'main', toAccountId: 'brk', amount: 70_000, date: '2026-11-30' }),
      tx({ type: 'transfer', accountId: 'brk', toAccountId: 'main', amount: 40_000, date: '2026-09-01' }),
      // poza okresem – nie liczy się
      tx({ type: 'transfer', accountId: 'main', toAccountId: 'brk', amount: 99_900, date: '2027-01-02' }),
      // operacja na innym koncie – nie liczy się
      tx({ type: 'expense', accountId: 'main', amount: 1234, date: '2026-05-05' }),
    ]
    const f = accountFlows(broker, txs, year2026)
    expect(f.opening).toBe(600_000)
    expect(f.closing).toBe(800_000)
    expect(f.transfersIn).toBe(240_000)
    expect(f.transfersOut).toBe(40_000)
    expect(f.netTransfers).toBe(200_000)
    expect(f.transferCount).toBe(4)
    expect(f.change).toBe(f.netTransfers + f.income - f.expense)
    expect(f.counterparts).toEqual([{ accountId: 'main', in: 240_000, out: 40_000, count: 4 }])
    // Konto źródłowe widzi to samo z przeciwnym znakiem
    const fm = accountFlows(main, txs, year2026)
    expect(fm.netTransfers).toBe(-200_000)
    expect(fm.expense).toBe(1234)
  })

  it('przelew walutowy liczony kwotą w walucie konta docelowego; usunięte pomijane', () => {
    const eur = account({ id: 'eur', currency: 'EUR' })
    const txs = [
      tx({ type: 'transfer', accountId: 'pln', toAccountId: 'eur', amount: 43_000, toAmount: 10_000, date: '2026-04-01' }),
      tx({ type: 'transfer', accountId: 'pln', toAccountId: 'eur', amount: 5_000, toAmount: 1_000, date: '2026-04-02', deleted: 1 }),
      tx({ type: 'income', accountId: 'eur', amount: 250, date: '2026-04-03' }),
    ]
    const f = accountFlows(eur, txs, { from: '2026-04-01', to: '2026-04-30' })
    expect(f.transfersIn).toBe(10_000)
    expect(f.income).toBe(250)
    expect(f.closing - f.opening).toBe(10_250)
  })
})

describe('ikony i kolory', () => {
  it('klucze ikon są unikalne, a dawne klucze nadal działają', () => {
    const all = ICON_GROUPS.flatMap((g) => g.icons.map(([k]) => k))
    expect(new Set(all).size).toBe(all.length)
    expect(ICON_NAMES.length).toBeGreaterThan(200)
    const legacy = [
      'wallet', 'banknote', 'landmark', 'piggy-bank', 'credit-card', 'chart-line', 'chart-candlestick', 'coins', 'hand-coins',
      'bitcoin', 'gem', 'briefcase', 'percent', 'trending-up', 'basket', 'utensils', 'coffee', 'hamburger', 'pizza', 'sandwich',
      'salad', 'apple', 'cup-soda', 'ice-cream', 'beer', 'wine', 'bus', 'train', 'car', 'fuel', 'plane', 'shopping-bag', 'shirt',
      'package', 'tag', 'gift', 'ticket', 'gamepad', 'clapperboard', 'popcorn', 'tv', 'headphones', 'book-open', 'graduation-cap',
      'laptop', 'smartphone', 'wifi', 'heart-pulse', 'pill', 'stethoscope', 'dumbbell', 'sparkles', 'scissors', 'house', 'sofa',
      'bed', 'zap', 'droplets', 'flame', 'plug', 'hammer', 'wrench', 'receipt', 'repeat', 'tree-palm', 'umbrella', 'globe', 'leaf',
      'hand-heart', 'heart', 'star', 'baby', 'paw-print', 'dog', 'cat', 'circle-help',
    ]
    for (const k of legacy) expect(ICON_NAMES, k).toContain(k)
    expect(getIcon('nie-ma-takiej')).toBe(getIcon('circle-help'))
  })

  it('wyszukiwanie po polsku, także bez polskich znaków', () => {
    expect(searchIcons('kawa')).toContain('coffee')
    expect(searchIcons('zolw')).toContain('turtle')
    expect(searchIcons('maklerskie')).toContain('chart-candlestick')
    expect(searchIcons('xyzxyz')).toHaveLength(0)
  })

  it('emoji jako ikona', () => {
    expect(toEmojiIcon('🚌')).toBe('emoji:🚌')
    expect(toEmojiIcon(' 👨‍👩‍👧 rodzina')).toBe('emoji:👨‍👩‍👧')
    expect(toEmojiIcon('abc')).toBeNull()
    expect(toEmojiIcon('')).toBeNull()
    expect(isEmojiIcon('emoji:🎁')).toBe(true)
    expect(isEmojiIcon('gift')).toBe(false)
  })

  it('paleta: unikalne, poprawne kolory akceptowane przez walidację', () => {
    expect(COLORS.length).toBeGreaterThanOrEqual(60)
    expect(new Set(COLORS).size).toBe(COLORS.length)
    for (const c of COLORS) expect(c).toMatch(/^#[0-9a-f]{6}$/)
    const now = Date.now()
    const ok = categorySchema.safeParse({
      id: 'cat_x', createdAt: now, updatedAt: now, deleted: 0, name: 'Bus', kind: 'expense',
      icon: 'emoji:🚌', color: '#123abc', parentId: null, archived: false, sortOrder: 0,
    })
    expect(ok.success).toBe(true)
  })

  it('kolor akcentu: gotowe zestawy i własny kolor', () => {
    expect(isAccentValue('violet')).toBe(true)
    expect(isAccentValue('#12ab34')).toBe(true)
    expect(isAccentValue('#12AB3')).toBe(false)
    expect(isAccentValue('url(x)')).toBe(false)
  })
})

describe('układ pulpitu', () => {
  it('odczyt odporny na stare i uszkodzone zapisy', () => {
    expect(parseDashboardLayout(null).order).toEqual(DEFAULT_DASHBOARD_ORDER)
    expect(parseDashboardLayout('zepsute').order).toEqual(DEFAULT_DASHBOARD_ORDER)
    const l = parseDashboardLayout(JSON.stringify({ order: ['recent', 'nieznana', 'summary', 'recent'], hidden: ['quick', 'x'] }))
    expect(l.order.slice(0, 2)).toEqual(['recent', 'summary'])
    expect(l.order).toHaveLength(DEFAULT_DASHBOARD_ORDER.length)
    expect(l.hidden).toEqual(['quick'])
  })

  it('sekcje układane w wiersze według kolejności', () => {
    expect(layoutBlocks(DEFAULT_DASHBOARD_ORDER)).toEqual([
      { full: true, ids: ['summary'], right: [] },
      { full: true, ids: ['due'], right: [] },
      { full: true, ids: ['quickEntry'], right: [] },
      { full: true, ids: ['quick'], right: [] },
      { full: false, ids: ['timeChart'], right: ['categories'] },
      { full: false, ids: ['recent'], right: ['upcoming', 'budgets', 'goals', 'debts'] },
      { full: true, ids: ['reports'], right: [] },
    ])
    // Ukryta jedna z pary: druga zajmuje cały wiersz
    expect(layoutBlocks(['summary', 'timeChart'])).toEqual([
      { full: true, ids: ['summary'], right: [] },
      { full: false, ids: ['timeChart'], right: [] },
    ])
  })
})
