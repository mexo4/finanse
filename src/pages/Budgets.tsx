import { useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ChevronLeft, ChevronRight, CircleAlert, Plus, Repeat2, Target } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { CatIcon, Empty, errorMessage, Field, Modal, Money, Segmented, useConfirm, useToast } from '../components/ui'
import { useData } from '../state/data'
import type { Budget, BudgetPeriod, BudgetRollover } from '../db/types'
import { deleteRecord, saveRecord } from '../db/repo'
import { budgetPeriod, budgetRollover, budgetStatusesFor, type BudgetStatus } from '../lib/budgets'
import { addDays, addMonths, formatDate, isValidISODate, monthKey, monthName, rangeLabel, startOfMonth, startOfWeek, todayISO } from '../lib/dates'
import { useLocalPref, useToday } from '../state/prefs'
import { formatPercent, minorToInput, parseAmount, currencyDecimals } from '../lib/money'
import { categoryLabel } from '../components/CategoryPicker'
import { txLink } from '../lib/links'

export default function Budgets() {
  const { budgets, transactions, categories, accounts, fx } = useData()
  const today = useToday()
  const [period, setPeriod] = useLocalPref<BudgetPeriod>('finanse.budgets.period', 'month')
  const [anchor, setAnchor] = useState<string | null>(null)
  const date = anchor ?? today
  const [form, setForm] = useState<{ b?: Budget } | null>(null)
  const nav = useNavigate()
  const statuses = useMemo(
    () => budgetStatusesFor(budgets, period, date, transactions, categories, accounts, fx),
    [budgets, period, date, transactions, categories, accounts, fx],
  )
  const range = statuses[0]?.range ?? (period === 'week' ? { from: startOfWeek(date), to: addDays(startOfWeek(date), 6) } : { from: startOfMonth(date), to: date })
  const totalLimit = statuses.reduce((s, x) => s + x.limit, 0)
  const totalSpent = statuses.reduce((s, x) => s + x.spent, 0)
  const shift = (d: number) => setAnchor(period === 'week' ? addDays(startOfWeek(date), 7 * d) : addMonths(startOfMonth(date), d))
  const label = period === 'week' ? rangeLabel('week', { from: startOfWeek(date), to: addDays(startOfWeek(date), 6) }, today) : rangeLabel('month', { from: startOfMonth(date), to: startOfMonth(date) }, today)
  const otherCount = budgets.filter((b) => budgetPeriod(b) !== period).length

  return (
    <>
      <PageHeader
        title="Budżety"
        actions={<button className="btn primary sm" type="button" onClick={() => setForm({})} data-testid="add-budget"><Plus size={17} /> Limit</button>}
      />
      <Segmented
        className="mb"
        value={period}
        onChange={(p) => {
          setPeriod(p)
          setAnchor(null)
        }}
        ariaLabel="Rodzaj budżetów"
        options={[
          { value: 'month', label: 'Miesięczne' },
          { value: 'week', label: 'Tygodniowe' },
        ]}
      />
      <div className="period-nav" style={{ margin: '12px 0 14px' }}>
        <button className="icon-btn bordered" type="button" aria-label={period === 'week' ? 'Poprzedni tydzień' : 'Poprzedni miesiąc'} onClick={() => shift(-1)}><ChevronLeft size={20} /></button>
        <button type="button" className="label" onClick={() => setAnchor(null)} data-testid="budget-period-label">{label}</button>
        <button className="icon-btn bordered" type="button" aria-label={period === 'week' ? 'Następny tydzień' : 'Następny miesiąc'} onClick={() => shift(1)}><ChevronRight size={20} /></button>
      </div>

      {statuses.length === 0 ? (
        <div className="card">
          <Empty icon={<Target size={28} />} title={period === 'week' ? 'Brak limitów tygodniowych' : 'Brak limitów w tym miesiącu'}>
            <span className="small">
              Ustaw {period === 'week' ? 'tygodniowy' : 'miesięczny'} limit wydatków dla wybranej kategorii. Niewydaną kwotę możesz przenosić na kolejne okresy.
              {otherCount > 0 && <> Masz też {otherCount} {period === 'week' ? 'miesięcznych' : 'tygodniowych'} — przełącz widok powyżej.</>}
            </span>
            <button className="btn sm primary" type="button" onClick={() => setForm({})}>Dodaj limit</button>
          </Empty>
        </div>
      ) : (
        <div className="stack">
          <div className="card hero">
            <div className="label">Łącznie wydano z limitów</div>
            <div className="big"><Money value={totalSpent} currency={fx.baseCurrency} /> <span className="muted" style={{ fontSize: 18 }}>/ <Money value={totalLimit} currency={fx.baseCurrency} /></span></div>
            <div className={`progress ${totalSpent > totalLimit ? 'over' : ''}`}><div style={{ width: `${Math.min(100, totalLimit ? (totalSpent / totalLimit) * 100 : 0)}%` }} /></div>
          </div>
          <div className="grid-2">
            {statuses.map((s) => (
              <BudgetCard key={s.budget.id} s={s} onEdit={() => setForm({ b: s.budget })} onOpen={() => nav(txLink({ range, type: 'expense', cat: s.budget.categoryId }))} />
            ))}
          </div>
        </div>
      )}
      {form && <BudgetForm b={form.b} period={period} date={date} onClose={() => setForm(null)} />}
    </>
  )
}

const ROLLOVER_LABELS: Record<BudgetRollover, string> = {
  none: 'Bez przenoszenia',
  surplus: 'Przenoś niewydaną kwotę',
  all: 'Przenoś nadwyżki i przekroczenia',
}

function BudgetCard({ s, onEdit, onOpen }: { s: BudgetStatus; onEdit: () => void; onOpen: () => void }) {
  const { fx } = useData()
  const c = s.category
  return (
    <div className="card stack-sm" data-testid="budget-card">
      <div className="row">
        <CatIcon icon={c?.icon ?? 'tag'} color={c?.color ?? '#64748b'} size={36} />
        <button type="button" className="grow" style={{ background: 'none', border: 0, textAlign: 'left', cursor: 'pointer', padding: 0, color: 'inherit' }} onClick={onOpen}>
          <div style={{ fontWeight: 600 }} className="ellipsis">{c?.name ?? 'Usunięta kategoria'}</div>
          <div className="tiny faint">
            {s.budget.month ? 'Tylko ten miesiąc' : s.period === 'week' ? 'Co tydzień' : 'Co miesiąc'} · ostrzeżenie od {s.budget.warnAt}%
            {budgetRollover(s.budget) !== 'none' && <> · <Repeat2 size={11} /> przenoszenie</>}
          </div>
        </button>
        <button className="btn sm ghost" type="button" onClick={onEdit}>Edytuj</button>
      </div>
      <div className={`progress ${s.level === 'ok' ? '' : s.level}`} role="progressbar" aria-valuenow={Math.round(s.percent)} aria-valuemin={0} aria-valuemax={100}>
        <div style={{ width: `${Math.min(100, s.percent)}%` }} />
      </div>
      <div className="row between small">
        <span><Money value={s.spent} currency={fx.baseCurrency} /> z <Money value={s.limit} currency={fx.baseCurrency} /></span>
        <span className="muted">{Number.isFinite(s.percent) ? formatPercent(s.percent, 0) : '—'}</span>
      </div>
      {s.carry !== 0 && (
        <div className="tiny muted" data-testid="budget-carry">
          Limit <Money value={s.base} currency={fx.baseCurrency} /> {s.carry > 0 ? '+' : '−'} przeniesiono <Money value={Math.abs(s.carry)} currency={fx.baseCurrency} className={s.carry > 0 ? 'pos' : 'neg'} />
        </div>
      )}
      <div className="row small">
        {s.level === 'over' ? (
          <span className="badge neg"><CircleAlert size={13} /> Przekroczono o <Money value={-s.remaining} currency={fx.baseCurrency} /></span>
        ) : s.level === 'warn' ? (
          <span className="badge warn"><AlertTriangle size={13} /> Zostało <Money value={s.remaining} currency={fx.baseCurrency} /></span>
        ) : (
          <span className="badge pos">Zostało <Money value={s.remaining} currency={fx.baseCurrency} /></span>
        )}
      </div>
    </div>
  )
}

function BudgetForm({ b, period: viewPeriod, date, onClose }: { b?: Budget; period: BudgetPeriod; date: string; onClose: () => void }) {
  const { categories, categoriesById, fx, settings } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const dec = currencyDecimals(fx.baseCurrency)
  const options = categories
    .filter((c) => c.kind === 'expense' && (!c.archived || c.id === b?.categoryId))
    .sort((a, z) => categoryLabel(a.id, categoriesById).localeCompare(categoryLabel(z.id, categoriesById), 'pl'))
  const month = monthKey(date)
  const [categoryId, setCategoryId] = useState(b?.categoryId ?? options[0]?.id ?? '')
  const [period, setPeriod] = useState<BudgetPeriod>(b ? budgetPeriod(b) : viewPeriod)
  const [amount, setAmount] = useState(b ? minorToInput(b.amount, dec) : '')
  const [scope, setScope] = useState<'every' | 'month'>(b?.month ? 'month' : 'every')
  const [rollover, setRollover] = useState<BudgetRollover>(b?.rollover ?? 'none')
  const [rolloverStart, setRolloverStart] = useState(b?.rolloverStart ?? '')
  const [warnAt, setWarnAt] = useState(String(b?.warnAt ?? 80))
  const [error, setError] = useState<string | null>(null)
  const [y, m] = month.split('-').map(Number)
  const specific = period === 'month' && scope === 'month'

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const amt = parseAmount(amount, dec)
    if (amt == null || amt <= 0) return setError('Podaj prawidłową kwotę limitu.')
    if (rolloverStart && !isValidISODate(rolloverStart)) return setError('Nieprawidłowa data początku przenoszenia.')
    try {
      await saveRecord('budgets', {
        id: b?.id,
        categoryId,
        amount: amt,
        month: specific ? (b?.month ?? month) : null,
        warnAt: Math.max(1, Math.min(100, parseInt(warnAt, 10) || 80)),
        period,
        rollover: specific ? 'none' : rollover,
        rolloverStart: specific || rollover === 'none' ? null : rolloverStart || null,
      })
      toast('Zapisano limit')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  async function remove() {
    if (!(await confirm({ title: 'Usunąć limit?', confirmLabel: 'Usuń', danger: true }))) return
    await deleteRecord('budgets', b!.id)
    toast('Usunięto limit')
    onClose()
  }
  const createdStart = b ? formatDate(todayISO(new Date(b.createdAt)), settings.dateFormat) : 'dziś'

  return (
    <Modal
      title={b ? 'Edytuj limit' : 'Nowy limit wydatków'}
      onClose={onClose}
      footer={
        <>
          {b && <button className="btn danger" type="button" onClick={remove}>Usuń</button>}
          <button className="btn primary" type="submit" form="budget-form" data-testid="budget-save">Zapisz</button>
        </>
      }
    >
      <form id="budget-form" className="stack" onSubmit={submit} noValidate>
        <Field label="Kategoria (wraz z podkategoriami)">
          <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} data-testid="budget-category">
            {options.map((c) => <option key={c.id} value={c.id}>{categoryLabel(c.id, categoriesById)}</option>)}
          </select>
        </Field>
        <Field label="Okres limitu">
          <Segmented
            value={period}
            onChange={setPeriod}
            options={[
              { value: 'month', label: 'Miesięczny' },
              { value: 'week', label: 'Tygodniowy (pon.–niedz.)' },
            ]}
          />
        </Field>
        <Field label={`Limit ${period === 'week' ? 'tygodniowy' : 'miesięczny'} (${fx.baseCurrency})`}>
          <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" data-autofocus data-testid="budget-amount" />
        </Field>
        {period === 'month' && (
          <Field label="Obowiązuje">
            <select className="input" value={scope} onChange={(e) => setScope(e.target.value as 'every' | 'month')} data-testid="budget-scope">
              <option value="every">Co miesiąc</option>
              <option value="month">Tylko {b?.month ? b.month : `${monthName(m)} ${y}`}</option>
            </select>
          </Field>
        )}
        {!specific && (
          <>
            <Field label="Niewykorzystana kwota" hint={rollover === 'surplus' ? 'To, czego nie wydasz, powiększa limit kolejnego okresu. Przekroczenie nie zmniejsza następnego limitu.' : rollover === 'all' ? 'Nadwyżka powiększa, a przekroczenie zmniejsza limit kolejnego okresu.' : 'Każdy okres zaczyna się od pełnego limitu.'}>
              <select className="input" value={rollover} onChange={(e) => setRollover(e.target.value as BudgetRollover)} data-testid="budget-rollover">
                {(Object.keys(ROLLOVER_LABELS) as BudgetRollover[]).map((k) => <option key={k} value={k}>{ROLLOVER_LABELS[k]}</option>)}
              </select>
            </Field>
            {rollover !== 'none' && (
              <Field label="Licz przenoszenie od (opcjonalnie)" hint={`Puste = od ${period === 'week' ? 'tygodnia' : 'miesiąca'} utworzenia limitu (${createdStart}). Ustaw datę, aby zacząć od zera.`}>
                <input className="input" type="date" value={rolloverStart} onChange={(e) => setRolloverStart(e.target.value)} data-testid="budget-rollover-start" />
              </Field>
            )}
          </>
        )}
        <Field label="Ostrzegaj po wykorzystaniu (%)">
          <input className="input" type="number" min={1} max={100} inputMode="numeric" value={warnAt} onChange={(e) => setWarnAt(e.target.value)} />
        </Field>
        <p className="small muted" style={{ margin: 0 }}>Limit uwzględnia tylko wydatki z tej kategorii w danym okresie. Przelewy między własnymi kontami nie są liczone.</p>
        {error && <div className="error-box" role="alert">{error}</div>}
      </form>
    </Modal>
  )
}
