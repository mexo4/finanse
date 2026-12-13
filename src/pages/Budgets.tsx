import { useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ChevronLeft, ChevronRight, CircleAlert, Plus, Target } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { CatIcon, Empty, errorMessage, Field, Modal, Money, useConfirm, useToast } from '../components/ui'
import { useData } from '../state/data'
import type { Budget } from '../db/types'
import { deleteRecord, saveRecord } from '../db/repo'
import { budgetStatuses, type BudgetStatus } from '../lib/budgets'
import { addMonths, monthKey, monthName, monthRange, todayISO } from '../lib/dates'
import { formatPercent, minorToInput, parseAmount, currencyDecimals } from '../lib/money'
import { categoryLabel } from '../components/CategoryPicker'
import { txLink } from '../lib/links'

export default function Budgets() {
  const { budgets, transactions, categories, accounts, fx } = useData()
  const [month, setMonth] = useState(monthKey(todayISO()))
  const [form, setForm] = useState<{ b?: Budget } | null>(null)
  const nav = useNavigate()
  const statuses = useMemo(
    () => budgetStatuses(budgets, month, transactions, categories, accounts, fx),
    [budgets, month, transactions, categories, accounts, fx],
  )
  const totalLimit = statuses.reduce((s, x) => s + x.limit, 0)
  const totalSpent = statuses.reduce((s, x) => s + x.spent, 0)
  const [y, m] = month.split('-').map(Number)
  const shift = (d: number) => setMonth(monthKey(addMonths(`${month}-01`, d)))

  return (
    <>
      <PageHeader
        title="Budżety"
        actions={<button className="btn primary sm" type="button" onClick={() => setForm({})} data-testid="add-budget"><Plus size={17} /> Limit</button>}
      />
      <div className="period-nav" style={{ marginBottom: 14 }}>
        <button className="icon-btn bordered" type="button" aria-label="Poprzedni miesiąc" onClick={() => shift(-1)}><ChevronLeft size={20} /></button>
        <button type="button" className="label" onClick={() => setMonth(monthKey(todayISO()))}>{monthName(m)} {y}</button>
        <button className="icon-btn bordered" type="button" aria-label="Następny miesiąc" onClick={() => shift(1)}><ChevronRight size={20} /></button>
      </div>

      {statuses.length === 0 ? (
        <div className="card">
          <Empty icon={<Target size={28} />} title="Brak limitów w tym miesiącu">
            <span className="small">Ustaw miesięczny limit wydatków dla wybranej kategorii.</span>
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
              <BudgetCard key={s.budget.id} s={s} onEdit={() => setForm({ b: s.budget })} onOpen={() => nav(txLink({ range: monthRange(month), type: 'expense', cat: s.budget.categoryId }))} />
            ))}
          </div>
        </div>
      )}
      {form && <BudgetForm b={form.b} month={month} onClose={() => setForm(null)} />}
    </>
  )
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
          <div className="tiny faint">{s.budget.month ? 'Tylko ten miesiąc' : 'Co miesiąc'} · ostrzeżenie od {s.budget.warnAt}%</div>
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

function BudgetForm({ b, month, onClose }: { b?: Budget; month: string; onClose: () => void }) {
  const { categories, categoriesById, fx } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const dec = currencyDecimals(fx.baseCurrency)
  const options = categories
    .filter((c) => c.kind === 'expense' && (!c.archived || c.id === b?.categoryId))
    .sort((a, z) => categoryLabel(a.id, categoriesById).localeCompare(categoryLabel(z.id, categoriesById), 'pl'))
  const [categoryId, setCategoryId] = useState(b?.categoryId ?? options[0]?.id ?? '')
  const [amount, setAmount] = useState(b ? minorToInput(b.amount, dec) : '')
  const [scope, setScope] = useState<'every' | 'month'>(b?.month ? 'month' : 'every')
  const [warnAt, setWarnAt] = useState(String(b?.warnAt ?? 80))
  const [error, setError] = useState<string | null>(null)
  const [y, m] = month.split('-').map(Number)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const amt = parseAmount(amount, dec)
    if (amt == null || amt <= 0) return setError('Podaj prawidłową kwotę limitu.')
    try {
      await saveRecord('budgets', {
        id: b?.id,
        categoryId,
        amount: amt,
        month: scope === 'month' ? (b?.month ?? month) : null,
        warnAt: Math.max(1, Math.min(100, parseInt(warnAt, 10) || 80)),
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
        <Field label={`Limit miesięczny (${fx.baseCurrency})`}>
          <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" data-autofocus data-testid="budget-amount" />
        </Field>
        <Field label="Obowiązuje">
          <select className="input" value={scope} onChange={(e) => setScope(e.target.value as 'every' | 'month')}>
            <option value="every">Co miesiąc</option>
            <option value="month">Tylko {b?.month ? b.month : `${monthName(m)} ${y}`}</option>
          </select>
        </Field>
        <Field label="Ostrzegaj po wykorzystaniu (%)">
          <input className="input" type="number" min={1} max={100} inputMode="numeric" value={warnAt} onChange={(e) => setWarnAt(e.target.value)} />
        </Field>
        <p className="small muted" style={{ margin: 0 }}>Limit uwzględnia tylko wydatki z tej kategorii w danym miesiącu. Przelewy między własnymi kontami nie są liczone.</p>
        {error && <div className="error-box" role="alert">{error}</div>}
      </form>
    </Modal>
  )
}
