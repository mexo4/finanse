import { useMemo, useState, type FormEvent } from 'react'
import {
  Archive, ArrowDown, ArrowUp, CalendarClock, CircleCheck, History, Minus, Pencil, PiggyBank, Plus, Trash2, TrendingDown, TrendingUp,
} from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { CatIcon, Empty, errorMessage, Field, Modal, Money, Segmented, ToggleRow, useConfirm, useToast } from '../components/ui'
import { ColorPicker, IconPicker } from '../components/IconPicker'
import { plural } from '../components/AccountFlows'
import { useData } from '../state/data'
import { useToday } from '../state/prefs'
import type { Goal, GoalEntry } from '../db/types'
import { deleteRecord, newId, saveRecord, type Draft } from '../db/repo'
import { goalStatus, type GoalStatus } from '../lib/goals'
import { formatDate, isValidISODate, todayISO } from '../lib/dates'
import { currencyDecimals, formatPercent, minorToInput, parseAmount } from '../lib/money'

function strip(g: Goal): Draft<Goal> {
  const { createdAt: _c, updatedAt: _u, deleted: _d, dirty: _y, ...rest } = g
  return rest
}

export function useGoalStatuses(includeArchived = false): GoalStatus[] {
  const { goals, accountsById, balances, settings } = useData()
  const today = useToday()
  return useMemo(
    () => goals.filter((g) => includeArchived || !g.archived).map((g) => goalStatus(g, accountsById, balances, settings.baseCurrency, today)),
    [goals, accountsById, balances, settings.baseCurrency, today, includeArchived],
  )
}

export default function GoalsPage() {
  const { goals } = useData()
  const [showArchived, setShowArchived] = useState(false)
  const statuses = useGoalStatuses(true)
  const visible = statuses.filter((s) => showArchived || !s.goal.archived)
  const [form, setForm] = useState<{ g?: Goal } | null>(null)
  const [entry, setEntry] = useState<{ g: Goal; sign: 1 | -1; e?: GoalEntry } | null>(null)
  const [history, setHistory] = useState<string | null>(null)
  const archivedCount = goals.filter((g) => g.archived).length

  async function move(g: Goal, dir: -1 | 1) {
    const list = [...goals]
    const i = list.findIndex((x) => x.id === g.id)
    const j = i + dir
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    for (let k = 0; k < list.length; k++) if (list[k].sortOrder !== k) await saveRecord('goals', { ...strip(list[k]), sortOrder: k })
  }

  const historyGoal = history ? goals.find((g) => g.id === history) : undefined
  return (
    <>
      <PageHeader
        title="Cele oszczędnościowe"
        actions={<button className="btn primary sm" type="button" onClick={() => setForm({})} data-testid="add-goal"><Plus size={17} /> Cel</button>}
      />
      {visible.length === 0 ? (
        <div className="card">
          <Empty icon={<PiggyBank size={28} />} title="Brak celów">
            <span className="small">Np. „Wakacje 3000 zł do czerwca” — aplikacja policzy, ile odkładać co miesiąc.</span>
            <button className="btn sm primary" type="button" onClick={() => setForm({})}>Dodaj cel</button>
          </Empty>
        </div>
      ) : (
        <div className="grid-2">
          {visible.map((s) => (
            <GoalCard
              key={s.goal.id}
              s={s}
              first={goals[0]?.id === s.goal.id}
              last={goals[goals.length - 1]?.id === s.goal.id}
              onEdit={() => setForm({ g: s.goal })}
              onAdd={(sign) => setEntry({ g: s.goal, sign })}
              onHistory={() => setHistory(s.goal.id)}
              onMove={(d) => void move(s.goal, d)}
            />
          ))}
        </div>
      )}
      {archivedCount > 0 && (
        <div style={{ marginTop: 14 }}>
          <ToggleRow checked={showArchived} onChange={setShowArchived} label={`Pokaż zarchiwizowane (${archivedCount})`} />
        </div>
      )}
      {form && <GoalForm g={form.g} onClose={() => setForm(null)} />}
      {entry && <EntryForm goal={entry.g} sign={entry.sign} entry={entry.e} onClose={() => setEntry(null)} />}
      {historyGoal && (
        <GoalHistory goal={historyGoal} onClose={() => setHistory(null)} onEdit={(e) => setEntry({ g: historyGoal, sign: e.amount < 0 ? -1 : 1, e })} />
      )}
    </>
  )
}

export function GoalProgress({ s }: { s: GoalStatus }) {
  const pct = Math.max(0, Math.min(100, s.percent))
  return (
    <>
      <div className="progress goal" role="progressbar" aria-valuenow={Math.round(s.percent)} aria-valuemin={0} aria-valuemax={100} aria-label={`Postęp celu ${s.goal.name}`}>
        <div style={{ width: `${pct}%`, background: s.goal.color }} />
      </div>
      <div className="row between small">
        <span>
          <b><Money value={s.current} currency={s.currency} /></b> <span className="muted">z <Money value={s.target} currency={s.currency} /></span>
        </span>
        <span className="muted">{formatPercent(s.percent, 0)}</span>
      </div>
    </>
  )
}

function GoalCard({
  s, first, last, onEdit, onAdd, onHistory, onMove,
}: {
  s: GoalStatus
  first: boolean
  last: boolean
  onEdit: () => void
  onAdd: (sign: 1 | -1) => void
  onHistory: () => void
  onMove: (d: -1 | 1) => void
}) {
  const { settings } = useData()
  const g = s.goal
  return (
    <div className={`card stack-sm ${g.archived ? 'dimmed' : ''}`} data-testid="goal-card">
      <div className="row">
        <CatIcon icon={g.icon} color={g.color} size={40} />
        <div className="grow" style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 650 }} className="ellipsis">{g.name}</div>
          <div className="tiny faint">
            {g.mode === 'account' ? 'Saldo konta' : 'Wpłaty ręczne'}
            {g.deadline && <> · do {formatDate(g.deadline, settings.dateFormat)}</>}
            {g.archived && ' · archiwum'}
          </div>
        </div>
        <button className="icon-btn" type="button" onClick={() => onMove(-1)} disabled={first} aria-label="Przesuń wyżej"><ArrowUp size={16} /></button>
        <button className="icon-btn" type="button" onClick={() => onMove(1)} disabled={last} aria-label="Przesuń niżej"><ArrowDown size={16} /></button>
        <button className="icon-btn" type="button" onClick={onEdit} aria-label={`Edytuj cel ${g.name}`}><Pencil size={16} /></button>
      </div>
      <GoalProgress s={s} />
      <GoalAdvice s={s} />
      {g.note && <div className="small muted">{g.note}</div>}
      <div className="row wrap" style={{ gap: 8 }}>
        {g.mode === 'manual' ? (
          <>
            <button className="btn sm primary" type="button" onClick={() => onAdd(1)} data-testid="goal-deposit"><Plus size={15} /> Wpłać</button>
            <button className="btn sm" type="button" onClick={() => onAdd(-1)}><Minus size={15} /> Wypłać</button>
            <button className="btn sm ghost" type="button" onClick={onHistory}><History size={15} /> Historia ({g.entries.length})</button>
          </>
        ) : (
          <span className="tiny faint">Postęp liczony z salda konta — dodawaj przelewy na to konto.</span>
        )}
      </div>
    </div>
  )
}

export function GoalAdvice({ s }: { s: GoalStatus }) {
  if (s.accountMissing) return <span className="badge warn">Powiązane konto zostało usunięte</span>
  if (s.done) return <span className="badge pos"><CircleCheck size={13} /> Cel osiągnięty</span>
  if (!s.goal.deadline) {
    return <span className="small muted">Brakuje <Money value={s.remaining} currency={s.currency} />. Dodaj termin, aby zobaczyć sugerowaną kwotę miesięczną.</span>
  }
  return (
    <div className="stack-xs">
      {s.overdue ? (
        <span className="badge neg"><CalendarClock size={13} /> Termin minął — brakuje <Money value={s.remaining} currency={s.currency} /></span>
      ) : (
        <div className="small" data-testid="goal-per-month">
          Odkładaj <b><Money value={s.perMonth ?? 0} currency={s.currency} /></b> / mies.
          <span className="muted"> ({s.perWeek !== null && <Money value={s.perWeek} currency={s.currency} />} / tydz.) · {s.monthsLeft} {plural(s.monthsLeft ?? 0, 'miesiąc', 'miesiące', 'miesięcy')}</span>
        </div>
      )}
      {s.onTrack !== null && !s.overdue && (
        s.onTrack ? (
          <span className="tiny pos"><TrendingUp size={12} /> Zgodnie z planem</span>
        ) : (
          <span className="tiny warn-text">
            <TrendingDown size={12} /> Za planem o <Money value={Math.max(0, (s.expectedNow ?? 0) - s.current)} currency={s.currency} />
          </span>
        )
      )}
    </div>
  )
}

function GoalForm({ g, onClose }: { g?: Goal; onClose: () => void }) {
  const { goals, accounts, accountsById, settings } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const [name, setName] = useState(g?.name ?? '')
  const [mode, setMode] = useState<Goal['mode']>(g?.mode ?? 'manual')
  const [accountId, setAccountId] = useState(g?.accountId ?? accounts.find((a) => !a.archived)?.id ?? '')
  const currency = mode === 'account' ? (accountsById.get(accountId)?.currency ?? settings.baseCurrency) : settings.baseCurrency
  const dec = currencyDecimals(currency)
  const [target, setTarget] = useState(g ? minorToInput(g.target, dec) : '')
  const [start, setStart] = useState(g && g.startAmount ? minorToInput(g.startAmount, dec) : '')
  const [deadline, setDeadline] = useState(g?.deadline ?? '')
  const [icon, setIcon] = useState(g?.icon ?? 'piggy-bank')
  const [color, setColor] = useState(g?.color ?? '#10b981')
  const [note, setNote] = useState(g?.note ?? '')
  const [archived, setArchived] = useState(g?.archived ?? false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const t = parseAmount(target, dec)
    if (t == null || t <= 0) return setError('Podaj kwotę docelową.')
    const s = start.trim() ? parseAmount(start, dec, true) : 0
    if (s == null) return setError('Nieprawidłowa kwota początkowa.')
    if (deadline && !isValidISODate(deadline)) return setError('Nieprawidłowy termin.')
    try {
      await saveRecord('goals', {
        id: g?.id,
        name,
        target: t,
        deadline: deadline || null,
        mode,
        accountId: mode === 'account' ? accountId || null : null,
        startAmount: mode === 'account' ? 0 : s,
        entries: g?.entries ?? [],
        icon,
        color,
        note,
        archived,
        sortOrder: g?.sortOrder ?? goals.length,
      })
      toast(g ? 'Zapisano cel' : 'Dodano cel')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  async function remove() {
    if (!(await confirm({ title: `Usunąć cel „${g!.name}”?`, message: 'Historia wpłat celu zostanie usunięta. Operacje na kontach pozostaną bez zmian.', confirmLabel: 'Usuń', danger: true }))) return
    await deleteRecord('goals', g!.id)
    toast('Usunięto cel')
    onClose()
  }

  return (
    <Modal
      title={g ? 'Edytuj cel' : 'Nowy cel oszczędnościowy'}
      onClose={onClose}
      footer={
        <>
          {g && <button className="btn danger" type="button" onClick={remove}><Trash2 size={16} /> Usuń</button>}
          <button className="btn primary" type="submit" form="goal-form" data-testid="goal-save">Zapisz</button>
        </>
      }
    >
      <form id="goal-form" className="stack" onSubmit={submit} noValidate>
        <Field label="Nazwa">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="np. Wakacje" maxLength={60} data-autofocus data-testid="goal-name" />
        </Field>
        <div className="grid-2 tight">
          <Field label={`Kwota docelowa (${currency})`}>
            <input className="input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="0,00" data-testid="goal-target" />
          </Field>
          <Field label="Termin (opcjonalnie)">
            <input className="input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} data-testid="goal-deadline" />
          </Field>
        </div>
        <Field label="Jak liczyć postęp">
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: 'manual', label: 'Wpłaty ręczne' },
              { value: 'account', label: 'Saldo konta' },
            ]}
          />
        </Field>
        {mode === 'account' ? (
          <Field label="Konto celu" hint="Postęp = aktualne saldo tego konta (np. osobne konto oszczędnościowe).">
            <select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)} data-testid="goal-account">
              {accounts.filter((a) => !a.archived || a.id === accountId).map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
            </select>
          </Field>
        ) : (
          <Field label="Już odłożone na start (opcjonalnie)">
            <input className="input" inputMode="decimal" value={start} onChange={(e) => setStart(e.target.value)} placeholder="0,00" />
          </Field>
        )}
        <Field label="Notatka">
          <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </Field>
        <ColorPicker value={color} onChange={setColor} />
        <IconPicker value={icon} onChange={setIcon} color={color} />
        {g && <ToggleRow checked={archived} onChange={setArchived} label="Zarchiwizowany (ukryty z listy i pulpitu)" />}
        {error && <div className="error-box" role="alert">{error}</div>}
      </form>
    </Modal>
  )
}

function EntryForm({ goal, sign, entry, onClose }: { goal: Goal; sign: 1 | -1; entry?: GoalEntry; onClose: () => void }) {
  const { settings } = useData()
  const toast = useToast()
  const dec = currencyDecimals(settings.baseCurrency)
  const [dir, setDir] = useState<'in' | 'out'>(sign > 0 ? 'in' : 'out')
  const [amount, setAmount] = useState(entry ? minorToInput(Math.abs(entry.amount), dec) : '')
  const [date, setDate] = useState(entry?.date ?? todayISO())
  const [note, setNote] = useState(entry?.note ?? '')
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const a = parseAmount(amount, dec)
    if (a == null || a <= 0) return setError('Podaj kwotę.')
    if (!isValidISODate(date)) return setError('Nieprawidłowa data.')
    const next: GoalEntry = { id: entry?.id ?? newId('ge'), date, amount: dir === 'in' ? a : -a, note: note.trim() }
    const entries = entry ? goal.entries.map((x) => (x.id === entry.id ? next : x)) : [...goal.entries, next]
    entries.sort((x, y) => x.date.localeCompare(y.date))
    try {
      await saveRecord('goals', { ...strip(goal), entries })
      toast(dir === 'in' ? 'Zapisano wpłatę' : 'Zapisano wypłatę')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  return (
    <Modal
      title={`${entry ? 'Edytuj' : dir === 'in' ? 'Wpłata na' : 'Wypłata z'}: ${goal.name}`}
      onClose={onClose}
      footer={<button className="btn primary" type="submit" form="goal-entry-form" data-testid="goal-entry-save">Zapisz</button>}
    >
      <form id="goal-entry-form" className="stack" onSubmit={submit} noValidate>
        <Segmented value={dir} onChange={setDir} options={[{ value: 'in', label: 'Wpłata' }, { value: 'out', label: 'Wypłata' }]} />
        <div className="grid-2 tight">
          <Field label={`Kwota (${settings.baseCurrency})`}>
            <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" data-autofocus data-testid="goal-entry-amount" />
          </Field>
          <Field label="Data">
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <Field label="Notatka">
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </Field>
        <p className="tiny faint" style={{ margin: 0 }}>Wpłata na cel to tylko zapis postępu — nie zmienia sald kont. Jeśli przelewasz pieniądze na osobne konto, wybierz w celu tryb „Saldo konta”.</p>
        {error && <div className="error-box" role="alert">{error}</div>}
      </form>
    </Modal>
  )
}

function GoalHistory({ goal, onClose, onEdit }: { goal: Goal; onClose: () => void; onEdit: (e: GoalEntry) => void }) {
  const { settings } = useData()
  const confirm = useConfirm()
  const toast = useToast()
  async function remove(e: GoalEntry) {
    if (!(await confirm({ title: 'Usunąć wpis?', confirmLabel: 'Usuń', danger: true }))) return
    await saveRecord('goals', { ...strip(goal), entries: goal.entries.filter((x) => x.id !== e.id) })
    toast('Usunięto wpis')
  }
  const list = [...goal.entries].sort((a, b) => b.date.localeCompare(a.date))
  return (
    <Modal title={`Historia: ${goal.name}`} onClose={onClose}>
      {list.length === 0 ? (
        <Empty icon={<Archive size={26} />} title="Brak wpłat" />
      ) : (
        <div className="card flush list">
          {list.map((e) => (
            <div key={e.id} className="list-item">
              <div className="grow">
                <div className="title">{formatDate(e.date, settings.dateFormat)}</div>
                {e.note && <div className="sub">{e.note}</div>}
              </div>
              <Money value={e.amount} currency={settings.baseCurrency} sign="always" color="auto" />
              <button className="icon-btn" type="button" onClick={() => onEdit(e)} aria-label="Edytuj wpis"><Pencil size={15} /></button>
              <button className="icon-btn" type="button" onClick={() => void remove(e)} aria-label="Usuń wpis"><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      )}
      {goal.startAmount !== 0 && (
        <p className="small muted">Kwota początkowa: <Money value={goal.startAmount} currency={settings.baseCurrency} /></p>
      )}
    </Modal>
  )
}
