import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronLeft, ChevronRight, Flag, HandCoins, Pencil, Plus, Repeat, StickyNote, Trash2 } from 'lucide-react'
import { NoteEditor, NOTE_REPEAT_LABELS, ScenarioEditor, SCENARIO_REPEAT_LABELS } from '../components/Plans'
import { applyScenarios, isNoteDone, noteOccurrences, notePlannedItems, summarizeScenarios, upcomingNotes } from '../lib/plans'
import { deleteRecord, saveRecord } from '../db/repo'
import type { DayNote, Scenario } from '../db/types'
import { PageHeader } from '../components/Layout'
import { CatIcon, Money, ToggleRow } from '../components/ui'
import { ForecastChart } from '../components/Charts'
import { balanceForecast } from '../lib/forecast'
import { TxRow } from '../components/TxList'
import { useTxEditor } from '../components/TxEditor'
import { useData } from '../state/data'
import { useLocalPref, useToday } from '../state/prefs'
import {
  addDays, addMonths, dayHeading, eachDay, endOfMonth, endOfWeek, monthKey, monthName, parseISO, startOfWeek,
} from '../lib/dates'
import { txInBase } from '../lib/finance'
import { upcomingOccurrences } from '../lib/recurring'
import { debtStatus } from '../lib/debts'
import { formatMoney } from '../lib/money'
import type { Recurring, Transaction } from '../db/types'

/** Krótka kwota do komórki kalendarza: pełne złote, tysiące jako „1,2k”. */
function cellAmount(minor: number): string {
  const u = Math.round(minor / 100)
  if (u >= 1000) return `${(u / 1000).toFixed(u >= 10000 ? 0 : 1).replace('.', ',')}k`
  return String(u)
}

function signedCell(minor: number): string {
  return `${minor < 0 ? '−' : ''}${cellAmount(Math.abs(minor))}`
}

const WEEKDAYS = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd']

interface DayInfo {
  expense: number
  income: number
  txs: Transaction[]
  planned: { r: Recurring; date: string }[]
  debts: { id: string; label: string; amount: number; currency: string; lent: boolean }[]
  goals: { id: string; name: string; icon: string; color: string }[]
  notes: DayNote[]
}

const empty = (): DayInfo => ({ expense: 0, income: 0, txs: [], planned: [], debts: [], goals: [], notes: [] })

export default function CalendarPage() {
  const { transactions, accountsById, accounts, fx, recurring, debts, goals, categoriesById, settings, notes, scenarios } = useData()
  const [noteEdit, setNoteEdit] = useState<(Partial<DayNote> & { date: string }) | null>(null)
  const [scenEdit, setScenEdit] = useState<(Partial<Scenario> & { date: string }) | null>(null)
  const [horizon, setHorizon] = useLocalPref<string>('finanse.calendar.fcHorizon', '0')
  const today = useToday()
  const { openNew } = useTxEditor()
  const [month, setMonth] = useState(monthKey(today))
  const [selected, setSelected] = useState<string>(today)
  const [showIncome, setShowIncome] = useLocalPref<'1' | '0'>('finanse.calendar.income', '1')
  const [showPlanned, setShowPlanned] = useLocalPref<'1' | '0'>('finanse.calendar.planned', '1')
  const [showBalance, setShowBalance] = useLocalPref<'1' | '0'>('finanse.calendar.balance', '1')
  const [fcDebts, setFcDebts] = useLocalPref<'1' | '0'>('finanse.calendar.fcDebts', '1')
  const [fcScope, setFcScope] = useLocalPref<string>('finanse.calendar.fcScope', '')
  const monthStart = `${month}-01`
  const gridFrom = startOfWeek(monthStart)
  const gridTo = endOfWeek(endOfMonth(monthStart))
  const days = eachDay({ from: gridFrom, to: gridTo })

  const info = useMemo(() => {
    const map = new Map<string, DayInfo>()
    const get = (d: string) => {
      let v = map.get(d)
      if (!v) map.set(d, (v = empty()))
      return v
    }
    for (const t of transactions) {
      if (t.date < gridFrom || t.date > gridTo) continue
      const v = get(t.date)
      v.txs.push(t)
      if (t.type === 'transfer') continue
      const amt = txInBase(t, accountsById, fx) ?? 0
      if (t.type === 'expense') v.expense += amt
      else v.income += amt
    }
    // Zaplanowane płatności: od dziś (lub od początku siatki, jeśli zaległe czekają na potwierdzenie)
    for (const r of recurring) {
      for (const o of upcomingOccurrences(r, gridFrom, gridTo, 62)) get(o.date).planned.push({ r, date: o.date })
    }
    for (const d of debts) {
      const s = debtStatus(d, today)
      if (s.closed) continue
      if (s.loan) {
        // Raty z harmonogramu – każda niezapłacona rata w swoim dniu
        for (const r of s.loan.rows) {
          if (r.state === 'paid' || r.date < gridFrom || r.date > gridTo) continue
          get(r.date).debts.push({ id: `${d.id}-${r.n}`, label: `${d.person} – rata ${r.n}/${s.loan.rows.length}`, amount: r.total - r.paid, currency: d.currency, lent: d.direction === 'lent' })
        }
        continue
      }
      if (!d.dueDate || d.dueDate < gridFrom || d.dueDate > gridTo) continue
      get(d.dueDate).debts.push({ id: d.id, label: d.person, amount: s.remaining, currency: d.currency, lent: d.direction === 'lent' })
    }
    for (const g of goals) {
      if (g.archived || !g.deadline || g.deadline < gridFrom || g.deadline > gridTo) continue
      get(g.deadline).goals.push({ id: g.id, name: g.name, icon: g.icon, color: g.color })
    }
    for (const n of notes) for (const d of noteOccurrences(n, gridFrom, gridTo, 62)) get(d).notes.push(n)
    for (const v of map.values()) v.txs.sort((a, b) => (b.time ?? '').localeCompare(a.time ?? ''))
    return map
  }, [transactions, recurring, debts, goals, notes, gridFrom, gridTo, accountsById, fx, today])

  const scopeIds = useMemo(
    () => (fcScope && accountsById.has(fcScope) ? [fcScope] : accounts.filter((a) => a.includeInTotal && !a.archived).map((a) => a.id)),
    [fcScope, accounts, accountsById],
  )
  const h = Number(horizon) || 0
  const hEnd = h > 0 ? endOfMonth(addMonths(monthStart, h - 1)) : gridTo
  const fcTo = hEnd > gridTo ? hEnd : gridTo
  const forecast = useMemo(
    () =>
      balanceForecast(accounts, transactions, recurring, debts, fx, {
        accountIds: scopeIds, from: gridFrom, to: fcTo, today, includeRecurring: showPlanned === '1', includeDebts: fcDebts === '1',
        extra: notePlannedItems(notes, addDays(today, 1), fcTo),
      }),
    [accounts, transactions, recurring, debts, fx, scopeIds, gridFrom, fcTo, today, showPlanned, fcDebts, notes],
  )
  const fcByDay = useMemo(() => new Map(forecast.map((f) => [f.date, f])), [forecast])
  const periodEnd = h > 0 ? hEnd : endOfMonth(monthStart)
  const monthForecast = forecast.filter((f) => f.date >= monthStart && f.date <= periodEnd)
  const activeScen = scenarios.filter((x) => x.enabled)
  const scenDays = useMemo(() => (activeScen.length ? applyScenarios(monthForecast, activeScen, today) : []), [monthForecast, activeScen, today]) // eslint-disable-line react-hooks/exhaustive-deps
  const scenSum = summarizeScenarios(scenDays)
  const lowest = monthForecast.filter((f) => f.forecast).reduce<(typeof forecast)[number] | null>((m, f) => (!m || f.balance < m.balance ? f : m), null)
  const endOfMonthBal = monthForecast[monthForecast.length - 1]
  const chartData = monthForecast.map((f, i) => ({
    label: h > 0 ? `${parseISO(f.date).d}.${String(parseISO(f.date).m).padStart(2, '0')}` : String(parseISO(f.date).d),
    actual: !f.forecast ? f.balance : null,
    // Prognoza zaczyna się od dzisiejszego salda, aby linie się łączyły
    forecast: f.forecast || f.date === today ? f.balance : null,
    scenario: scenDays.length && (f.forecast || f.date === today) ? scenDays[i].scenario : null,
  }))
  const upcoming = useMemo(() => upcomingNotes(notes, today, 60, 12), [notes, today])
  async function toggleDone(n: DayNote, date: string) {
    const done = isNoteDone(n, date)
    await saveRecord('notes', { ...n, doneDates: done ? n.doneDates.filter((d) => d !== date) : [...n.doneDates, date].slice(-500) })
  }

  const monthTotals = useMemo(() => {
    let expense = 0
    let income = 0
    let planned = 0
    for (const [d, v] of info) {
      if (monthKey(d) !== month) continue
      expense += v.expense
      income += v.income
      for (const p of v.planned) if (p.r.type === 'expense') planned += p.r.amount
    }
    return { expense, income, planned }
  }, [info, month])

  const maxExpense = Math.max(1, ...[...info.values()].map((v) => v.expense))
  const sel = info.get(selected) ?? empty()
  const { y, m } = parseISO(monthStart)
  const shift = (d: number) => {
    const next = addMonths(monthStart, d)
    setMonth(monthKey(next))
    setSelected(monthKey(today) === monthKey(next) ? today : next)
  }
  const compact = (v: number) => formatMoney(v, fx.baseCurrency, { compact: true })

  return (
    <>
      <PageHeader title="Kalendarz" />
      <div className="period-nav" style={{ marginBottom: 12 }}>
        <button className="icon-btn bordered" type="button" aria-label="Poprzedni miesiąc" onClick={() => shift(-1)}><ChevronLeft size={20} /></button>
        <button type="button" className="label" onClick={() => { setMonth(monthKey(today)); setSelected(today) }} data-testid="calendar-label">{monthName(m)} {y}</button>
        <button className="icon-btn bordered" type="button" aria-label="Następny miesiąc" onClick={() => shift(1)}><ChevronRight size={20} /></button>
      </div>
      <div className="row wrap small" style={{ gap: 14, marginBottom: 10 }}>
        <span>Wydatki: <Money value={-monthTotals.expense} currency={fx.baseCurrency} color="neg" /></span>
        <span>Przychody: <Money value={monthTotals.income} currency={fx.baseCurrency} color="pos" sign="always" /></span>
        <span data-testid="calendar-net">Bilans: <b><Money value={monthTotals.income - monthTotals.expense} currency={fx.baseCurrency} color="auto" sign="always" /></b></span>
        {monthTotals.planned > 0 && <span className="muted">Zaplanowane wydatki: <Money value={monthTotals.planned} currency={fx.baseCurrency} /></span>}
      </div>
      <div className="calendar card flush" role="grid" aria-label={`Kalendarz ${monthName(m)} ${y}`} data-testid="calendar">
        {WEEKDAYS.map((w) => <div key={w} className="cal-wd" role="columnheader">{w}</div>)}
        {days.map((d) => {
          const v = info.get(d)
          const out = monthKey(d) !== month
          const heat = v && v.expense > 0 ? 0.12 + 0.5 * (v.expense / maxExpense) : 0
          return (
            <button
              key={d}
              type="button"
              role="gridcell"
              aria-selected={d === selected}
              aria-label={`${dayHeading(d, today)}${v?.expense ? `, wydatki ${compact(v.expense)}` : ''}`}
              className={`cal-day ${out ? 'out' : ''} ${d === today ? 'today' : ''} ${d === selected ? 'sel' : ''}`}
              onClick={() => setSelected(d)}
              data-date={d}
            >
              <span className="cal-num">{parseISO(d).d}</span>
              {v && v.expense > 0 && (
                <span className="cal-exp" style={{ background: `color-mix(in srgb, var(--neg) ${Math.round(heat * 100)}%, transparent)` }}>−{cellAmount(v.expense)}</span>
              )}
              {v && showIncome === '1' && v.income > 0 && <span className="cal-inc">+{cellAmount(v.income)}</span>}
              {showBalance === '1' && fcByDay.get(d) && (
                <span className={`cal-bal ${fcByDay.get(d)!.forecast ? 'fc' : ''} ${fcByDay.get(d)!.balance < 0 ? 'neg' : ''}`} title="Saldo na koniec dnia">
                  {fcByDay.get(d)!.forecast ? '≈' : ''}{signedCell(fcByDay.get(d)!.balance)}
                </span>
              )}
              {v && ((showPlanned === '1' && v.planned.length > 0) || v.debts.length > 0 || v.goals.length > 0 || v.notes.length > 0) && (
                <span className="cal-marks" aria-hidden>
                  {showPlanned === '1' && v.planned.length > 0 && <i className="mk planned" />}
                  {v.debts.length > 0 && <i className="mk debt" />}
                  {v.goals.length > 0 && <i className="mk goal" />}
                  {v.notes.slice(0, 2).map((n) => <i key={n.id} className="mk note" style={{ background: n.color }} />)}
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div className="row wrap tiny muted" style={{ gap: 14, margin: '8px 2px 14px' }}>
        <span><i className="mk planned" /> płatność zaplanowana</span>
        <span><i className="mk debt" /> termin długu</span>
        <span><i className="mk goal" /> termin celu</span>
        <span><i className="mk note" /> notatka</span>
        <ToggleRow checked={showIncome === '1'} onChange={(v) => setShowIncome(v ? '1' : '0')} label="Przychody" />
        <ToggleRow checked={showPlanned === '1'} onChange={(v) => setShowPlanned(v ? '1' : '0')} label="Zaplanowane" />
        <ToggleRow checked={showBalance === '1'} onChange={(v) => setShowBalance(v ? '1' : '0')} label="Saldo dnia" />
      </div>

      {showBalance === '1' && (
        <div className="card stack-sm" style={{ marginBottom: 14 }} data-testid="forecast-card">
          <div className="card-head">
            <h2>Saldo i prognoza</h2>
            <select className="input" style={{ width: 'auto', maxWidth: '55%' }} value={fcScope} onChange={(e) => setFcScope(e.target.value)} aria-label="Konta prognozy" data-testid="forecast-scope">
              <option value="">Konta wliczane do sumy</option>
              {accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div className="row wrap small" style={{ gap: 14 }}>
            {endOfMonthBal && (
              <span>
                Na koniec {h > 0 ? `okresu (${dayHeading(endOfMonthBal.date, today).toLowerCase()})` : 'miesiąca'}{endOfMonthBal.forecast ? ' (prognoza)' : ''}:{' '}
                <b data-testid="forecast-end"><Money value={endOfMonthBal.balance} currency={fx.baseCurrency} color={endOfMonthBal.balance < 0 ? 'neg' : 'none'} /></b>
              </span>
            )}
            {lowest && (
              <span className={lowest.balance < 0 ? 'neg' : 'muted'}>
                Najniższe przewidywane: <Money value={lowest.balance} currency={fx.baseCurrency} /> ({dayHeading(lowest.date, today).toLowerCase()})
              </span>
            )}
          </div>
          {scenSum && (
            <div className="scen-compare small" data-testid="scenario-summary">
              <div><span className="tiny muted">Bez zmian na koniec</span><b><Money value={scenSum.endBase} currency={fx.baseCurrency} /></b></div>
              <div><span className="tiny muted">Ze scenariuszami</span><b data-testid="scenario-end"><Money value={scenSum.endScenario} currency={fx.baseCurrency} color={scenSum.endScenario < 0 ? 'neg' : 'none'} /></b></div>
              <div><span className="tiny muted">Różnica</span><b><Money value={scenSum.totalEffect} currency={fx.baseCurrency} sign="always" color="auto" /></b></div>
              {scenSum.lowScenario && <div><span className="tiny muted">Najniżej ze scenariuszami</span><b><Money value={scenSum.lowScenario.value} currency={fx.baseCurrency} color={scenSum.lowScenario.value < 0 ? 'neg' : 'none'} /></b><span className="tiny muted">{dayHeading(scenSum.lowScenario.date, today).toLowerCase()}</span></div>}
              {scenSum.firstNegative && <div className="neg tiny" role="alert">Uwaga: ze scenariuszami saldo spadnie poniżej zera {dayHeading(scenSum.firstNegative, today).toLowerCase()}.</div>}
            </div>
          )}
          {chartData.length > 0 && <ForecastChart data={chartData} currency={fx.baseCurrency} ariaLabel="Saldo dzień po dniu z prognozą" />}
          <div className="stack-sm" data-testid="scenarios">
            <div className="row between wrap" style={{ gap: 8 }}>
              <strong className="small">Scenariusze „co jeśli”</strong>
              <div className="row" style={{ gap: 6 }}>
                <select className="input" style={{ width: 'auto', minHeight: 34, padding: '4px 30px 4px 10px' }} value={horizon} onChange={(e) => setHorizon(e.target.value)} aria-label="Zakres prognozy" data-testid="forecast-horizon">
                  <option value="0">Ten miesiąc</option>
                  <option value="3">3 miesiące</option>
                  <option value="6">6 miesięcy</option>
                  <option value="12">12 miesięcy</option>
                </select>
                <button className="btn sm" type="button" onClick={() => setScenEdit({ date: addDays(today, 1) })} data-testid="scen-add"><Plus size={14} /> Scenariusz</button>
              </div>
            </div>
            {scenarios.length === 0 ? (
              <p className="tiny muted" style={{ margin: 0 }}>Dopisz hipotetyczny wydatek (np. nowy laptop 4000 zł) albo podwyżkę (+500 zł co miesiąc) i porównaj przebieg salda. Nic nie zostanie zaksięgowane.</p>
            ) : (
              <div className="list">
                {scenarios.map((x) => (
                  <div key={x.id} className="list-item" data-testid="scenario-row">
                    <input type="checkbox" checked={x.enabled} aria-label={`Włącz scenariusz ${x.name}`} onChange={(e) => void saveRecord('scenarios', { ...x, enabled: e.target.checked })} />
                    <div className="grow">
                      <div className="title small">{x.name}</div>
                      <div className="sub">{SCENARIO_REPEAT_LABELS[x.repeat]} · od {dayHeading(x.date, today).toLowerCase()}{x.until ? ` do ${dayHeading(x.until, today).toLowerCase()}` : ''}</div>
                    </div>
                    <Money value={x.type === 'income' ? x.amount : -x.amount} currency={fx.baseCurrency} sign="always" color={x.type === 'income' ? 'pos' : 'neg'} className="small" />
                    <button className="icon-btn" type="button" aria-label="Edytuj scenariusz" onClick={() => setScenEdit(x)}><Pencil size={15} /></button>
                    <button className="icon-btn" type="button" aria-label="Usuń scenariusz" onClick={() => void deleteRecord('scenarios', x.id)}><Trash2 size={15} /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="row wrap" style={{ gap: 14 }}>
            <ToggleRow checked={showPlanned === '1'} onChange={(v) => setShowPlanned(v ? '1' : '0')} label="Uwzględniaj regularne płatności" />
            <ToggleRow checked={fcDebts === '1'} onChange={(v) => setFcDebts(v ? '1' : '0')} label="Uwzględniaj raty i zwroty długów" />
          </div>
          <p className="tiny faint" style={{ margin: 0 }}>
            Do dziś: saldo z zapisanych operacji. Dalej: prognoza = saldo + operacje z przyszłą datą + zaplanowane płatności{fcDebts === '1' ? ' + raty i terminy długów' : ''}. Kwoty w {fx.baseCurrency}.
          </p>
        </div>
      )}

      <div className="card" data-testid="calendar-day">
        <div className="card-head">
          <h2 style={{ textTransform: 'none' }}>{dayHeading(selected, today)}</h2>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn sm" type="button" onClick={() => setNoteEdit({ date: selected })} data-testid="note-add">
              <StickyNote size={15} /> Notatka
            </button>
            <button className="btn sm primary" type="button" onClick={() => openNew({ date: selected })} data-testid="calendar-add">
              <Plus size={15} /> Dodaj operację
            </button>
          </div>
        </div>
        {showBalance === '1' && fcByDay.get(selected) && (
          <div className="small" style={{ marginBottom: 8 }} data-testid="day-balance">
            Saldo na koniec dnia{fcByDay.get(selected)!.forecast ? ' (prognoza)' : ''}:{' '}
            <b><Money value={fcByDay.get(selected)!.balance} currency={fx.baseCurrency} color={fcByDay.get(selected)!.balance < 0 ? 'neg' : 'none'} /></b>
            {fcByDay.get(selected)!.planned.length > 0 && (
              <ul className="tiny muted" style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                {fcByDay.get(selected)!.planned.map((p, i) => (
                  <li key={i}>{p.label}: <Money value={p.amount} currency={fx.baseCurrency} sign="always" /></li>
                ))}
              </ul>
            )}
          </div>
        )}
        {(sel.expense > 0 || sel.income > 0) && (
          <div className="row small" style={{ gap: 14, marginBottom: 8 }}>
            {sel.expense > 0 && <span>Wydatki: <Money value={-sel.expense} currency={fx.baseCurrency} color="neg" /></span>}
            {sel.income > 0 && <span>Przychody: <Money value={sel.income} currency={fx.baseCurrency} color="pos" sign="always" /></span>}
            <span>Bilans: <b><Money value={sel.income - sel.expense} currency={fx.baseCurrency} color="auto" sign="always" /></b></span>
          </div>
        )}
        {sel.notes.length > 0 && (
          <div className="list" style={{ marginBottom: 8 }} data-testid="day-notes">
            {sel.notes.map((n) => {
              const done = isNoteDone(n, selected)
              return (
                <div key={n.id} className={`list-item note-item ${done ? 'done' : ''}`} data-testid="day-note">
                  <span className="note-bar" style={{ background: n.color }} />
                  <button className="icon-btn" type="button" aria-label={done ? 'Oznacz jako niezrobione' : 'Oznacz jako zrobione'} aria-pressed={done} onClick={() => void toggleDone(n, selected)}>
                    <Check size={16} className={done ? 'pos' : 'faint'} />
                  </button>
                  <div className="grow">
                    <div className="title small">{n.title}</div>
                    <div className="sub">{n.repeat !== 'none' && <><Repeat size={11} /> {NOTE_REPEAT_LABELS[n.repeat].toLowerCase()} · </>}{n.note || (n.amount ? (n.inForecast ? 'wliczone do prognozy' : 'poza prognozą') : 'notatka')}</div>
                  </div>
                  {n.amount != null && <Money value={n.kind === 'income' ? n.amount : -n.amount} currency={fx.baseCurrency} sign="always" color={n.kind === 'income' ? 'pos' : 'neg'} className="small" />}
                  {n.amount != null && !done && (
                    <button className="btn sm ghost" type="button" title="Dodaj operację na podstawie notatki" onClick={() => openNew({ date: selected, title: n.title, amount: n.amount!, type: n.kind })}>
                      <Plus size={14} />
                    </button>
                  )}
                  <button className="icon-btn" type="button" aria-label="Edytuj notatkę" onClick={() => setNoteEdit(n)}><Pencil size={15} /></button>
                </div>
              )
            })}
          </div>
        )}
        {sel.txs.length === 0 && sel.planned.length === 0 && sel.debts.length === 0 && sel.goals.length === 0 && sel.notes.length === 0 && (
          <p className="muted small" style={{ margin: 0 }}>Brak operacji i terminów tego dnia.</p>
        )}
        {sel.txs.length > 0 && <div className="list">{sel.txs.map((t) => <TxRow key={t.id} t={t} />)}</div>}
        {sel.planned.length > 0 && (
          <>
            <div className="tiny muted" style={{ margin: '10px 0 4px' }}>Zaplanowane</div>
            <div className="list">
              {sel.planned.map(({ r, date }) => {
                const cat = r.categoryId ? categoriesById.get(r.categoryId) : undefined
                return (
                  <Link key={`${r.id}-${date}`} to="/cykliczne" className="list-item">
                    <CatIcon icon={cat?.icon ?? 'repeat'} color={cat?.color ?? '#64748b'} size={32} />
                    <div className="grow">
                      <div className="title small">{r.title || cat?.name || 'Płatność cykliczna'}</div>
                      <div className="sub"><Repeat size={11} /> {date < today ? 'zaległa — czeka na potwierdzenie' : r.mode === 'confirm' ? 'wymaga potwierdzenia' : 'zaksięguje się automatycznie'}</div>
                    </div>
                    <Money value={r.type === 'income' ? r.amount : -r.amount} currency={accountsById.get(r.accountId)?.currency} sign={r.type === 'transfer' ? 'auto' : 'always'} color={r.type === 'income' ? 'pos' : r.type === 'expense' ? 'neg' : 'none'} className="small" />
                  </Link>
                )
              })}
            </div>
          </>
        )}
        {sel.debts.length > 0 && (
          <>
            <div className="tiny muted" style={{ margin: '10px 0 4px' }}>Terminy długów</div>
            <div className="list">
              {sel.debts.map((d) => (
                <Link key={d.id} to="/dlugi" className="list-item">
                  <span className="cat-icon" style={{ width: 32, height: 32, background: d.lent ? 'var(--pos)' : 'var(--neg)' }}><HandCoins size={16} /></span>
                  <div className="grow">
                    <div className="title small">{d.label}</div>
                    <div className="sub">{d.lent ? 'Ma oddać' : 'Do oddania'}</div>
                  </div>
                  <Money value={d.amount} currency={d.currency} className="small" />
                </Link>
              ))}
            </div>
          </>
        )}
        {sel.goals.length > 0 && (
          <>
            <div className="tiny muted" style={{ margin: '10px 0 4px' }}>Terminy celów</div>
            <div className="list">
              {sel.goals.map((g) => (
                <Link key={g.id} to="/cele" className="list-item">
                  <CatIcon icon={g.icon} color={g.color} size={32} />
                  <div className="grow title small">{g.name}</div>
                  <Flag size={15} className="muted" />
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
      {upcoming.length > 0 && (
        <div className="card" style={{ marginTop: 14 }} data-testid="upcoming-notes">
          <div className="card-head"><h2>Nadchodzące notatki i plany</h2></div>
          <div className="list">
            {upcoming.map(({ note: n, date }) => (
              <button key={`${n.id}-${date}`} type="button" className="list-item" onClick={() => { setMonth(monthKey(date)); setSelected(date) }}>
                <span className="note-bar" style={{ background: n.color }} />
                <div className="grow">
                  <div className="title small">{n.title}</div>
                  <div className="sub">{dayHeading(date, today)}</div>
                </div>
                {n.amount != null && <Money value={n.kind === 'income' ? n.amount : -n.amount} currency={fx.baseCurrency} sign="always" color={n.kind === 'income' ? 'pos' : 'neg'} className="small" />}
              </button>
            ))}
          </div>
        </div>
      )}
      {noteEdit && <NoteEditor initial={noteEdit} onClose={() => setNoteEdit(null)} />}
      {scenEdit && <ScenarioEditor initial={scenEdit} onClose={() => setScenEdit(null)} />}
      <p className="tiny faint" style={{ marginTop: 10 }}>
        Kwoty dzienne w {settings.baseCurrency}, bez przelewów między własnymi kontami. Zaplanowane płatności pochodzą z „Regularnych płatności”.
      </p>
    </>
  )
}

