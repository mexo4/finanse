import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Printer } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { errorMessage, Money, Segmented, useToast } from '../components/ui'
import { useData } from '../state/data'
import { useLocalPref, useToday } from '../state/prefs'
import { balancesMap, byCategory, compare, periodSummary, topTransactions, txInBase, type PeriodSummary } from '../lib/finance'
import {
  addDays, addMonths, addYears, formatDate, monthName, monthRange, parseISO, startOfMonth, startOfYear, endOfYear, type DateRange,
} from '../lib/dates'
import { currencyDecimals, formatMoney, formatPercent } from '../lib/money'
import { downloadSheets, money, pct, type Sheet, type SheetCell } from '../lib/sheet'
import { transactionsSheet } from '../lib/reportExport'
import { goalStatus } from '../lib/goals'
import { debtTotals } from '../lib/debts'
import { categoryLabel } from '../components/CategoryPicker'

type Kind = 'month' | 'year'
const SECTIONS = {
  summary: 'Podsumowanie',
  months: 'Miesiąc po miesiącu (raport roczny)',
  expenseCats: 'Wydatki według kategorii',
  incomeCats: 'Przychody według kategorii',
  top: 'Największe wydatki',
  accounts: 'Salda kont',
  goals: 'Cele i długi',
} as const
type Section = keyof typeof SECTIONS

function rangeOf(kind: Kind, anchor: string): DateRange {
  return kind === 'year' ? { from: startOfYear(anchor), to: endOfYear(anchor) } : monthRange(anchor.slice(0, 7))
}
function labelOf(kind: Kind, r: DateRange) {
  const { y, m } = parseISO(r.from)
  return kind === 'year' ? `${y}` : `${monthName(m)} ${y}`
}
const savingsRate = (s: PeriodSummary) => (s.income > 0 ? (s.net / s.income) * 100 : null)

export default function ReportPage() {
  const { transactions, accounts, categories, categoriesById, fx, settings, goals, debts, accountsById, balances } = useData()
  const today = useToday()
  const [kind, setKind] = useLocalPref<Kind>('finanse.report.kind', 'month')
  const [anchor, setAnchor] = useState<string | null>(null)
  const [hiddenRaw, setHiddenRaw] = useLocalPref<string>('finanse.report.hidden', '')
  const hidden = new Set(hiddenRaw.split(',').filter(Boolean))
  const show = (s: Section) => !hidden.has(s) && (s !== 'months' || kind === 'year')
  const toggle = (s: Section) => {
    const n = new Set(hidden)
    if (n.has(s)) n.delete(s)
    else n.add(s)
    setHiddenRaw([...n].join(','))
  }
  // Domyślnie: poprzedni pełny miesiąc / bieżący rok
  const base = anchor ?? (kind === 'month' ? addMonths(startOfMonth(today), -1) : today)
  const range = rangeOf(kind, base)
  const prevRange = rangeOf(kind, kind === 'year' ? addYears(range.from, -1) : addMonths(range.from, -1))
  const lyRange = rangeOf(kind, addYears(range.from, -1))
  const shift = (d: number) => setAnchor(kind === 'year' ? addYears(range.from, d) : addMonths(range.from, d))
  const ctx = useMemo(() => ({ accounts, categories, fx }), [accounts, categories, fx])

  const cur = useMemo(() => periodSummary(transactions, range, ctx), [transactions, range.from, range.to, ctx]) // eslint-disable-line react-hooks/exhaustive-deps
  const prev = useMemo(() => periodSummary(transactions, prevRange, ctx), [transactions, prevRange.from, ctx]) // eslint-disable-line react-hooks/exhaustive-deps
  const ly = useMemo(() => periodSummary(transactions, lyRange, ctx), [transactions, lyRange.from, ctx]) // eslint-disable-line react-hooks/exhaustive-deps

  const catRows = (k: 'expense' | 'income') => {
    const now = byCategory(transactions, k, range, ctx)
    const before = new Map(byCategory(transactions, k, lyRange, ctx).map((s) => [s.categoryId, s.amount]))
    const ids = new Set([...now.map((s) => s.categoryId), ...before.keys()])
    const nowMap = new Map(now.map((s) => [s.categoryId, s]))
    return [...ids]
      .map((id) => ({ id, name: nowMap.get(id)?.name ?? (id === '__none' ? 'Bez kategorii' : categoryLabel(id, categoriesById)), color: nowMap.get(id)?.color ?? categoriesById.get(id)?.color ?? '#8a94a6', cur: nowMap.get(id)?.amount ?? 0, ly: before.get(id) ?? 0, pct: nowMap.get(id)?.percent ?? 0 }))
      .sort((a, b) => b.cur - a.cur || b.ly - a.ly)
  }
  const expenseCats = useMemo(() => catRows('expense'), [transactions, range.from, range.to, ctx]) // eslint-disable-line react-hooks/exhaustive-deps
  const incomeCats = useMemo(() => catRows('income'), [transactions, range.from, range.to, ctx]) // eslint-disable-line react-hooks/exhaustive-deps

  const months = useMemo(() => {
    if (kind !== 'year') return []
    return Array.from({ length: 12 }, (_, i) => {
      const r = monthRange(`${range.from.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`)
      const s = periodSummary(transactions, r, ctx)
      const p = periodSummary(transactions, { from: addYears(r.from, -1), to: endOfMonthOf(addYears(r.from, -1)) }, ctx)
      return { m: i + 1, s, lyExpense: p.expense, lyIncome: p.income }
    })
  }, [kind, range.from, transactions, ctx])

  const top = useMemo(() => topTransactions(transactions, 'expense', range, ctx, 10), [transactions, range.from, range.to, ctx]) // eslint-disable-line react-hooks/exhaustive-deps
  const balEnd = useMemo(() => balancesMap(accounts, transactions, range.to), [accounts, transactions, range.to])
  const balStart = useMemo(() => balancesMap(accounts, transactions, addDays(range.from, -1)), [accounts, transactions, range.from])
  const goalRows = useMemo(
    () => goals.filter((g) => !g.archived).map((g) => goalStatus(g, accountsById, balances, settings.baseCurrency, today)),
    [goals, accountsById, balances, settings.baseCurrency, today],
  )
  const dt = useMemo(() => debtTotals(debts, today), [debts, today])

  const B = fx.baseCurrency
  const maxMonth = Math.max(1, ...months.map((x) => Math.max(x.s.expense, x.s.income)))
  const maxCat = Math.max(1, ...expenseCats.map((c) => c.cur))
  const prevLabel = kind === 'year' ? `${parseISO(prevRange.from).y}` : labelOf('month', prevRange)
  const toast = useToast()

  /** Ten sam raport jako skoroszyt: każda sekcja w osobnym arkuszu + pełna lista operacji. */
  function exportSheets(format: 'xlsx' | 'csv') {
    try {
      const dec = currencyDecimals(B)
      const m = (v: number) => money(v, dec)
      const ch = (c: number, p: number): SheetCell => (p ? pct((c - p) / Math.abs(p)) : null)
      const lyLabel = kind === 'year' ? prevLabel : labelOf('month', lyRange)
      const sheets: Sheet[] = []
      const sum: SheetCell[][] = [['', labelOf(kind, range), prevLabel, ...(kind === 'month' ? [labelOf('month', lyRange)] : []), 'Zmiana r/r']]
      for (const [l, k] of [['Przychody', 'income'], ['Wydatki', 'expense'], ['Bilans', 'net']] as const) {
        sum.push([l, m(cur[k]), m(prev[k]), ...(kind === 'month' ? [m(ly[k])] : []), ch(cur[k], ly[k])])
      }
      const rate = (x: PeriodSummary): SheetCell => { const r = savingsRate(x); return r === null ? null : pct(r / 100) }
      sum.push(['Stopa oszczędności', rate(cur), rate(prev), ...(kind === 'month' ? [rate(ly)] : []), null])
      sum.push(['Liczba operacji', cur.count, prev.count, ...(kind === 'month' ? [ly.count] : []), null])
      sheets.push({ name: 'Podsumowanie', rows: sum, header: 1, widths: [22, 18, 18, 18, 12] })
      if (kind === 'year') {
        sheets.push({
          name: 'Miesiące', header: 1, widths: [14, 14, 14, 14, 18, 12],
          rows: [['Miesiąc', 'Przychody', 'Wydatki', 'Bilans', 'Wydatki rok wcześniej', 'Zmiana'], ...months.map((x) => [monthName(x.m), m(x.s.income), m(x.s.expense), m(x.s.net), m(x.lyExpense), ch(x.s.expense, x.lyExpense)])],
        })
      }
      const catSheet = (name: string, rows: typeof expenseCats): Sheet => ({
        name, header: 1, widths: [30, 14, 10, 16, 10],
        rows: [['Kategoria', 'Kwota', 'Udział', lyLabel, 'Zmiana'], ...rows.map((r) => [r.name, m(r.cur), r.cur ? pct(r.pct / 100) : null, m(r.ly), ch(r.cur, r.ly)])],
      })
      sheets.push(catSheet('Wydatki wg kategorii', expenseCats), catSheet('Przychody wg kategorii', incomeCats))
      sheets.push({
        name: 'Salda kont', header: 1, widths: [24, 8, 16, 16, 16],
        rows: [['Konto', 'Waluta', 'Na początku', 'Na koniec', 'Zmiana'], ...accounts.filter((a) => !a.archived).map((a) => {
          const d = currencyDecimals(a.currency)
          const st = balStart.get(a.id) ?? 0
          const en = balEnd.get(a.id) ?? 0
          return [a.name, a.currency, money(st, d), money(en, d), money(en - st, d)]
        })],
      })
      const txs = transactions.filter((t) => t.date >= range.from && t.date <= range.to).sort((a, b) => b.date.localeCompare(a.date))
      sheets.push(transactionsSheet('Operacje', txs, { accounts, categories, fx }))
      downloadSheets(`raport-${range.from}-${range.to}`, sheets, format)
      toast(format === 'xlsx' ? 'Pobrano plik Excela' : 'Pobrano plik CSV')
    } catch (e) {
      toast(errorMessage(e), { kind: 'error' })
    }
  }

  return (
    <>
      <div className="no-print">
        <PageHeader
          title="Raport"
          actions={
            <span className="row" style={{ gap: 6 }}>
              <button className="btn sm" type="button" onClick={() => exportSheets('xlsx')} data-testid="report-xlsx" title="Pobierz jako Excel (.xlsx)">
                <FileSpreadsheet size={16} /> <span className="hide-xs">Excel</span>
              </button>
              <button className="btn sm ghost" type="button" onClick={() => exportSheets('csv')} data-testid="report-csv" title="Pobierz jako CSV">
                <FileText size={16} /> <span className="hide-xs">CSV</span>
              </button>
              <button className="btn primary sm" type="button" onClick={() => window.print()} data-testid="report-print">
                <Printer size={16} /> Drukuj / PDF
              </button>
            </span>
          }
        />
        <div className="row wrap" style={{ gap: 10, marginBottom: 12 }}>
          <Segmented value={kind} onChange={(k) => { setKind(k); setAnchor(null) }} options={[{ value: 'month', label: 'Miesięczny' }, { value: 'year', label: 'Roczny' }]} ariaLabel="Rodzaj raportu" />
          <div className="period-nav" style={{ margin: 0 }}>
            <button className="icon-btn bordered" type="button" aria-label="Poprzedni okres" onClick={() => shift(-1)}><ChevronLeft size={20} /></button>
            <span className="label" data-testid="report-label">{labelOf(kind, range)}</span>
            <button className="icon-btn bordered" type="button" aria-label="Następny okres" onClick={() => shift(1)}><ChevronRight size={20} /></button>
          </div>
        </div>
        <details className="card" style={{ marginBottom: 14 }}>
          <summary className="small" style={{ cursor: 'pointer' }}>Sekcje raportu</summary>
          <div className="chips" style={{ marginTop: 10 }}>
            {(Object.keys(SECTIONS) as Section[]).map((s) => (
              <button key={s} type="button" className={`chip ${!hidden.has(s) ? 'on' : ''}`} onClick={() => toggle(s)}>{SECTIONS[s]}</button>
            ))}
          </div>
          <p className="tiny faint" style={{ marginBottom: 0 }}>
            Aby zapisać PDF, kliknij „Drukuj / PDF” i wybierz „Zapisz jako PDF” (na iPhonie: Udostępnij → Drukuj → rozsuń podgląd dwoma palcami → Udostępnij/Zapisz).
          </p>
        </details>
      </div>

      <article className="report" data-testid="report">
        <header className="report-head">
          <h1>Raport finansowy — {labelOf(kind, range)}</h1>
          <div className="small muted">
            {formatDate(range.from, settings.dateFormat)} – {formatDate(range.to, settings.dateFormat)} · porównanie z: {prevLabel}
            {kind === 'month' && <> oraz {labelOf('month', lyRange)}</>} · kwoty w {B} · wygenerowano {formatDate(today, settings.dateFormat)}
          </div>
        </header>

        {show('summary') && (
          <section>
            <h2>Podsumowanie</h2>
            <table className="rtable">
              <thead>
                <tr>
                  <th />
                  <th>{labelOf(kind, range)}</th>
                  <th>{prevLabel}</th>
                  {kind === 'month' && <th>{labelOf('month', lyRange)}</th>}
                  <th>Zmiana r/r</th>
                </tr>
              </thead>
              <tbody>
                {([
                  ['Przychody', 'income', true],
                  ['Wydatki', 'expense', false],
                  ['Bilans', 'net', true],
                ] as const).map(([l, k, upGood]) => (
                  <tr key={k}>
                    <th>{l}</th>
                    <td><Money value={cur[k]} currency={B} /></td>
                    <td><Money value={prev[k]} currency={B} /></td>
                    {kind === 'month' && <td><Money value={ly[k]} currency={B} /></td>}
                    <td><Change cur={cur[k]} prev={ly[k]} upGood={upGood} /></td>
                  </tr>
                ))}
                <tr>
                  <th>Stopa oszczędności</th>
                  <td>{fmtRate(savingsRate(cur))}</td>
                  <td>{fmtRate(savingsRate(prev))}</td>
                  {kind === 'month' && <td>{fmtRate(savingsRate(ly))}</td>}
                  <td />
                </tr>
                <tr>
                  <th>Liczba operacji</th>
                  <td>{cur.count}</td>
                  <td>{prev.count}</td>
                  {kind === 'month' && <td>{ly.count}</td>}
                  <td />
                </tr>
              </tbody>
            </table>
            {cur.missingRates && <p className="tiny neg">Część operacji w obcych walutach pominięto — brak kursu (Ustawienia → Waluty).</p>}
          </section>
        )}

        {show('months') && (
          <section>
            <h2>Miesiąc po miesiącu</h2>
            <table className="rtable">
              <thead>
                <tr><th>Miesiąc</th><th>Przychody</th><th>Wydatki</th><th className="bar-col" /><th>Bilans</th><th>Wydatki rok wcześniej</th></tr>
              </thead>
              <tbody>
                {months.map((x) => (
                  <tr key={x.m}>
                    <th>{monthName(x.m)}</th>
                    <td><Money value={x.s.income} currency={B} /></td>
                    <td><Money value={x.s.expense} currency={B} /></td>
                    <td className="bar-col">
                      <span className="rbar" style={{ width: `${(x.s.expense / maxMonth) * 100}%` }} title={formatMoney(x.s.expense, B)} />
                    </td>
                    <td><Money value={x.s.net} currency={B} color="auto" /></td>
                    <td className="muted"><Money value={x.lyExpense} currency={B} /> <Change cur={x.s.expense} prev={x.lyExpense} upGood={false} /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th>Razem</th>
                  <td><Money value={cur.income} currency={B} /></td>
                  <td><Money value={cur.expense} currency={B} /></td>
                  <td className="bar-col" />
                  <td><Money value={cur.net} currency={B} color="auto" /></td>
                  <td className="muted"><Money value={ly.expense} currency={B} /></td>
                </tr>
              </tfoot>
            </table>
          </section>
        )}

        {show('expenseCats') && (
          <CatTable title="Wydatki według kategorii" rows={expenseCats} B={B} lyLabel={kind === 'year' ? prevLabel : labelOf('month', lyRange)} max={maxCat} upGood={false} />
        )}
        {show('incomeCats') && (
          <CatTable title="Przychody według kategorii" rows={incomeCats} B={B} lyLabel={kind === 'year' ? prevLabel : labelOf('month', lyRange)} upGood />
        )}

        {show('top') && top.length > 0 && (
          <section>
            <h2>Największe wydatki</h2>
            <table className="rtable">
              <thead><tr><th>Data</th><th>Opis</th><th>Kategoria</th><th>Konto</th><th>Kwota</th></tr></thead>
              <tbody>
                {top.map((t) => (
                  <tr key={t.id}>
                    <td>{formatDate(t.date, settings.dateFormat)}</td>
                    <td>{t.title || '—'}</td>
                    <td>{t.categoryId ? categoryLabel(t.categoryId, categoriesById) : 'Bez kategorii'}</td>
                    <td>{accountsById.get(t.accountId)?.name ?? '—'}</td>
                    <td><Money value={txInBase(t, accountsById, fx) ?? t.amount} currency={B} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {show('accounts') && (
          <section>
            <h2>Salda kont</h2>
            <table className="rtable">
              <thead><tr><th>Konto</th><th>Na początku</th><th>Na koniec</th><th>Zmiana</th></tr></thead>
              <tbody>
                {accounts.filter((a) => !a.archived).map((a) => {
                  const s = balStart.get(a.id) ?? 0
                  const e = balEnd.get(a.id) ?? 0
                  return (
                    <tr key={a.id}>
                      <th>{a.name}</th>
                      <td><Money value={s} currency={a.currency} /></td>
                      <td><Money value={e} currency={a.currency} /></td>
                      <td><Money value={e - s} currency={a.currency} sign="always" color="auto" /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>
        )}

        {show('goals') && (goalRows.length > 0 || dt.owedToMe.size > 0 || dt.iOwe.size > 0) && (
          <section>
            <h2>Cele i długi (stan na dziś)</h2>
            {goalRows.length > 0 && (
              <table className="rtable">
                <thead><tr><th>Cel</th><th>Odłożono</th><th>Cel</th><th>Postęp</th><th>Termin</th></tr></thead>
                <tbody>
                  {goalRows.map((g) => (
                    <tr key={g.goal.id}>
                      <th>{g.goal.name}</th>
                      <td><Money value={g.current} currency={g.currency} /></td>
                      <td><Money value={g.target} currency={g.currency} /></td>
                      <td>{formatPercent(g.percent, 0)}</td>
                      <td>{g.goal.deadline ? formatDate(g.goal.deadline, settings.dateFormat) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {(dt.owedToMe.size > 0 || dt.iOwe.size > 0) && (
              <p className="small">
                Inni są mi winni: {[...dt.owedToMe].map(([c, v]) => formatMoney(v, c)).join(', ') || '—'} · Ja jestem winien: {[...dt.iOwe].map(([c, v]) => formatMoney(v, c)).join(', ') || '—'}
              </p>
            )}
          </section>
        )}
      </article>
    </>
  )
}

function endOfMonthOf(d: string) {
  return monthRange(d.slice(0, 7)).to
}

function fmtRate(v: number | null) {
  return v === null ? '—' : formatPercent(v, 1)
}

function Change({ cur, prev, upGood }: { cur: number; prev: number; upGood: boolean }) {
  const c = compare(cur, prev)
  if (c.changePct === null) return <span className="muted">{cur === 0 ? '—' : 'nowe'}</span>
  const good = upGood ? c.diff >= 0 : c.diff <= 0
  return (
    <span className={`chg ${c.diff === 0 ? '' : good ? 'pos' : 'neg'}`}>
      {c.diff > 0 ? '▲' : c.diff < 0 ? '▼' : ''} {formatPercent(Math.abs(c.changePct), 0)}
    </span>
  )
}

function CatTable({
  title, rows, B, lyLabel, max, upGood,
}: {
  title: string
  rows: { id: string; name: string; color: string; cur: number; ly: number; pct: number }[]
  B: string
  lyLabel: string
  max?: number
  upGood: boolean
}) {
  if (rows.length === 0) return null
  return (
    <section>
      <h2>{title}</h2>
      <table className="rtable">
        <thead>
          <tr><th>Kategoria</th><th>Kwota</th>{max && <th className="bar-col" />}<th>Udział</th><th>{lyLabel}</th><th>Zmiana</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th><span className="dot" style={{ background: r.color }} /> {r.name}</th>
              <td><Money value={r.cur} currency={B} /></td>
              {max && <td className="bar-col"><span className="rbar" style={{ width: `${(r.cur / max) * 100}%` }} /></td>}
              <td>{r.cur ? formatPercent(r.pct, 1) : '—'}</td>
              <td className="muted"><Money value={r.ly} currency={B} /></td>
              <td><Change cur={r.cur} prev={r.ly} upGood={upGood} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
