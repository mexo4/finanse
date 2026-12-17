/** Zamiana raportów na arkusze (Excel / CSV). */
import type { Account, Category, Transaction } from '../db/types'
import type { ReportDef, ReportResult } from './reportBuilder'
import { GROUP_LABELS, METRIC_LABELS, PERIOD_LABELS, reportTransactions, type ReportData } from './reportBuilder'
import { money, pct, type Sheet, type SheetCell } from './sheet'
import { currencyDecimals } from './money'
import { txInBase } from './finance'

const CHART_LABELS: Record<ReportDef['chart'], string> = {
  bar: 'Słupki', hbar: 'Słupki poziome', line: 'Linia', area: 'Obszar', pie: 'Kołowy', table: 'Tabela',
}
const COMPARE_LABELS: Record<ReportDef['compare'], string> = {
  none: 'Bez porównania', previous: 'Poprzedni okres', lastYear: 'Ten sam okres rok wcześniej', custom: 'Własny okres B',
}
const TYPE_LABELS: Record<Transaction['type'], string> = { expense: 'Wydatek', income: 'Przychód', transfer: 'Przelew' }

export function safeFileName(s: string): string {
  return (s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'raport').slice(0, 60)
}

export function categoryPath(id: string | null, byId: Map<string, Category>): string {
  if (!id) return 'Bez kategorii'
  const c = byId.get(id)
  if (!c) return 'Usunięta kategoria'
  const p = c.parentId ? byId.get(c.parentId) : undefined
  return p ? `${p.name} › ${c.name}` : c.name
}

/** Arkusze operacji: data, opis, rodzaj, kategoria, konto, kwota (w walucie konta i w walucie głównej), tagi, notatka. */
export function transactionsSheet(name: string, txs: Transaction[], d: Pick<ReportData, 'accounts' | 'categories' | 'fx'>): Sheet {
  const accById = new Map<string, Account>(d.accounts.map((a) => [a.id, a]))
  const catById = new Map(d.categories.map((c) => [c.id, c]))
  const baseDec = currencyDecimals(d.fx.baseCurrency)
  const rows: SheetCell[][] = [['Data', 'Opis', 'Rodzaj', 'Kategoria', 'Konto', 'Kwota', 'Waluta', `Kwota (${d.fx.baseCurrency})`, 'Tagi', 'Notatka']]
  for (const t of txs) {
    const acc = accById.get(t.accountId)
    const cur = acc?.currency ?? d.fx.baseCurrency
    const sign = t.type === 'expense' ? -1 : 1
    const base = txInBase(t, accById, d.fx)
    rows.push([
      t.date, t.title, TYPE_LABELS[t.type],
      t.type === 'transfer' ? '' : t.splits && t.splits.length > 1 ? t.splits.map((p) => categoryPath(p.categoryId, catById)).join(' + ') : categoryPath(t.categoryId, catById),
      acc?.name ?? '—',
      money(sign * t.amount, currencyDecimals(cur)), cur, base === null ? null : money(sign * base, baseDec), t.tags.join(', '), t.note,
    ])
  }
  return { name, rows, header: 1, widths: [11, 28, 10, 24, 16, 12, 7, 14, 16, 24] }
}

/** Własny raport → arkusze „Raport”, „Operacje”, „Ustawienia”. */
export function customReportSheets(def: ReportDef, res: ReportResult, d: ReportData, opts: { withTransactions: boolean; dateLabel: (iso: string) => string }): Sheet[] {
  const B = d.fx.baseCurrency
  const dec = currencyDecimals(B)
  const val = (v: number | null): SheetCell => (v === null ? null : res.isMoney ? money(v, dec) : v)
  const hasB = res.rangeB !== null
  const withShare = !res.timeBased && def.metric !== 'avgExpense' && def.metric !== 'net'
  const total = Math.abs(res.rows.reduce((s, r) => s + r.a, 0)) || 1
  const rA = `${opts.dateLabel(res.rangeA.from)} – ${opts.dateLabel(res.rangeA.to)}`
  const rB = res.rangeB ? `${opts.dateLabel(res.rangeB.from)} – ${opts.dateLabel(res.rangeB.to)}` : ''
  const head: SheetCell[] = [GROUP_LABELS[def.groupBy], hasB ? `Okres A (${rA})` : `${METRIC_LABELS[def.metric]} (${rA})`]
  if (withShare) head.push('Udział')
  if (hasB) head.push(`Okres B (${rB})`, 'Zmiana', 'Zmiana %')
  head.push(hasB ? 'Operacji A' : 'Operacji')
  if (hasB) head.push('Operacji B')
  const rows: SheetCell[][] = [head]
  for (const r of res.rows) {
    const row: SheetCell[] = [r.labelB && hasB ? `${r.label} / ${r.labelB}` : r.label, val(r.a)]
    if (withShare) row.push(pct(Math.abs(r.a) / total))
    if (hasB) {
      row.push(val(r.b), r.b === null ? null : val(r.a - r.b), r.b ? pct((r.a - r.b) / Math.abs(r.b)) : null)
    }
    row.push(r.countA)
    if (hasB) row.push(r.countB)
    rows.push(row)
  }
  const foot: SheetCell[] = ['Razem', val(res.totalA)]
  if (withShare) foot.push(null)
  if (hasB) foot.push(val(res.totalB), res.totalB === null ? null : val(res.totalA - res.totalB), res.totalB ? pct((res.totalA - res.totalB) / Math.abs(res.totalB)) : null)
  foot.push(res.countA)
  if (hasB) foot.push(res.countB)
  rows.push(foot)

  const sheets: Sheet[] = [{ name: 'Raport', rows, header: 1, widths: [30, 22, 10, 22, 14, 10, 11, 11] }]
  if (res.indicators.length) {
    // Wskaźniki: procenty jako ułamek z formatem %, kwoty i liczby jako liczby
    const iv = (v: number | null, f: string): SheetCell => (v === null || !Number.isFinite(v) ? null : f === 'percent' ? pct(v) : Math.round(v * 10000) / 10000)
    const ih: SheetCell[] = ['Wskaźnik', 'Formuła', hasB ? 'Okres A' : 'Wartość']
    if (hasB) ih.push('Okres B', 'Zmiana')
    const irows: SheetCell[][] = [ih]
    for (const ind of res.indicators) {
      const row: SheetCell[] = [ind.name, ind.expr, ind.error ? `Błąd: ${ind.error}` : iv(ind.a, ind.format)]
      if (hasB) row.push(iv(ind.b, ind.format), ind.a !== null && ind.b !== null ? iv(ind.a - ind.b, ind.format) : null)
      irows.push(row)
    }
    const withSeries = res.indicators.filter((x) => x.series && !x.error)
    if (withSeries.length) {
      irows.push([], ['Okres', ...withSeries.map((x) => x.name)])
      withSeries[0].series!.forEach((p, i) => irows.push([p.label, ...withSeries.map((x) => iv(x.series![i]?.a ?? null, x.format))]))
    }
    sheets.push({ name: 'Wskaźniki', rows: irows, header: 1, widths: [26, 34, 16, 16, 14] })
  }
  if (opts.withTransactions) {
    const txs = reportTransactions(def, d, res.rangeA)
    sheets.push(transactionsSheet(hasB ? 'Operacje A' : 'Operacje', txs, d))
    if (res.rangeB) sheets.push(transactionsSheet('Operacje B', reportTransactions(def, d, res.rangeB), d))
  }
  const accName = new Map(d.accounts.map((a) => [a.id, a.name]))
  const catById = new Map(d.categories.map((c) => [c.id, c]))
  sheets.push({
    name: 'Ustawienia',
    header: 1,
    widths: [22, 60],
    rows: [
      ['Ustawienie', 'Wartość'],
      ['Nazwa', def.name],
      ['Miara', METRIC_LABELS[def.metric]],
      ['Grupowanie', GROUP_LABELS[def.groupBy]],
      ['Wykres', CHART_LABELS[def.chart]],
      ['Okres A', `${PERIOD_LABELS[def.period.preset]} (${rA})`],
      ['Porównanie', hasB ? `${COMPARE_LABELS[def.compare]} (${rB})` : COMPARE_LABELS[def.compare]],
      ['Konta', def.accountIds.map((id) => accName.get(id) ?? '?').join(', ') || 'wszystkie'],
      ['Kategorie', def.categoryIds.map((id) => categoryPath(id, catById)).join(', ') || 'wszystkie'],
      ['Tagi', def.tags.map((t) => `#${t}`).join(', ') || 'wszystkie'],
      ['Tekst', def.text || '—'],
      ['Najwięcej grup', def.topN || 'bez limitu'],
      ['Narastająco', def.cumulative ? 'tak' : 'nie'],
      ['Waluta', B],
      ['Notatka', def.note || '—'],
    ],
  })
  return sheets
}
