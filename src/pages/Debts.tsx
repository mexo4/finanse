import { useMemo, useState, type FormEvent } from 'react'
import { CalendarClock, CircleCheck, HandCoins, ListOrdered, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { draftToPlan, planToDraft, PlanEditor, ScheduleTable } from '../components/LoanPlan'
import { PageHeader } from '../components/Layout'
import { Empty, errorMessage, Field, Modal, Money, Segmented, ToggleRow, useConfirm, useToast } from '../components/ui'
import { plural } from '../components/AccountFlows'
import { useData } from '../state/data'
import { getLastAccount, useToday } from '../state/prefs'
import type { Debt, DebtPayment } from '../db/types'
import { deleteRecord, newId, saveRecord, saveTransaction, type Draft } from '../db/repo'
import { debtStatus, debtTotals, type DebtStatus } from '../lib/debts'
import { formatDate, isValidISODate, nowTime, todayISO } from '../lib/dates'
import { CURRENCIES, currencyDecimals, formatPercent, minorToInput, parseAmount } from '../lib/money'

type Filter = 'open' | 'lent' | 'borrowed' | 'closed' | 'all'

function strip(d: Debt): Draft<Debt> {
  const { createdAt: _c, updatedAt: _u, deleted: _d, dirty: _y, ...rest } = d
  return rest
}

const DIR = {
  lent: { label: 'Pożyczyłem komuś', short: 'Winni mi', payLabel: 'Otrzymana spłata' },
  borrowed: { label: 'Pożyczyłem od kogoś', short: 'Ja jestem winien', payLabel: 'Moja spłata' },
} as const

export default function DebtsPage() {
  const { debts, settings } = useData()
  const today = useToday()
  const [filter, setFilter] = useState<Filter>('open')
  const [form, setForm] = useState<{ d?: Debt; direction?: Debt['direction'] } | null>(null)
  const [pay, setPay] = useState<{ d: Debt; p?: DebtPayment } | null>(null)
  const statuses = useMemo(() => debts.map((d) => debtStatus(d, today)), [debts, today])
  const totals = useMemo(() => debtTotals(debts, today), [debts, today])
  const visible = statuses.filter((s) =>
    filter === 'all' ? true : filter === 'closed' ? s.closed : !s.closed && (filter === 'open' || s.debt.direction === filter),
  )
  const fmtTotals = (m: Map<string, number>) =>
    m.size === 0 ? [<Money key="0" value={0} currency={settings.baseCurrency} />] : [...m].map(([c, v]) => <Money key={c} value={v} currency={c} />)

  return (
    <>
      <PageHeader
        title="Długi i pożyczki"
        actions={<button className="btn primary sm" type="button" onClick={() => setForm({})} data-testid="add-debt"><Plus size={17} /> Dodaj</button>}
      />
      <div className="grid-2 tight" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="small muted">Inni są mi winni</div>
          <div className="debt-total pos" data-testid="debt-owed-to-me">{fmtTotals(totals.owedToMe).map((x, i) => <div key={i}>{x}</div>)}</div>
        </div>
        <div className="card">
          <div className="small muted">Ja jestem winien</div>
          <div className="debt-total neg" data-testid="debt-i-owe">{fmtTotals(totals.iOwe).map((x, i) => <div key={i}>{x}</div>)}</div>
          {totals.overdue > 0 && (
            <span className="badge neg"><CalendarClock size={13} /> {totals.overdue} {plural(totals.overdue, 'pozycja', 'pozycje', 'pozycji')} po terminie</span>
          )}
        </div>
      </div>
      <div className="chips" style={{ marginBottom: 12 }}>
        {([
          ['open', 'Otwarte'],
          ['lent', 'Winni mi'],
          ['borrowed', 'Ja jestem winien'],
          ['closed', 'Rozliczone'],
          ['all', 'Wszystkie'],
        ] as const).map(([k, l]) => (
          <button key={k} type="button" className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      {visible.length === 0 ? (
        <div className="card">
          <Empty icon={<HandCoins size={28} />} title={debts.length ? 'Brak pozycji w tym widoku' : 'Brak długów i pożyczek'}>
            <span className="small">Zapisz, komu pożyczyłeś albo od kogo pożyczyłeś pieniądze — z terminem i spłatami częściowymi.</span>
            <div className="row wrap" style={{ gap: 8, justifyContent: 'center' }}>
              <button className="btn sm primary" type="button" onClick={() => setForm({ direction: 'lent' })}>Pożyczyłem komuś</button>
              <button className="btn sm" type="button" onClick={() => setForm({ direction: 'borrowed' })}>Pożyczyłem od kogoś</button>
            </div>
          </Empty>
        </div>
      ) : (
        <div className="grid-2">
          {visible.map((s) => (
            <DebtCard key={s.debt.id} s={s} onEdit={() => setForm({ d: s.debt })} onPay={(p) => setPay({ d: s.debt, p })} />
          ))}
        </div>
      )}
      {form && <DebtForm d={form.d} direction={form.direction} onClose={() => setForm(null)} />}
      {pay && <PaymentForm debt={pay.d} payment={pay.p} onClose={() => setPay(null)} />}
    </>
  )
}

function DebtCard({ s, onEdit, onPay }: { s: DebtStatus; onEdit: () => void; onPay: (p?: DebtPayment) => void }) {
  const { settings } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const d = s.debt
  const [open, setOpen] = useState(false)
  const [sched, setSched] = useState(false)
  async function toggleSettled() {
    await saveRecord('debts', { ...strip(d), settled: !d.settled })
    toast(d.settled ? 'Otwarto ponownie' : 'Oznaczono jako rozliczone')
  }
  async function removePayment(p: DebtPayment) {
    if (!(await confirm({ title: 'Usunąć spłatę?', confirmLabel: 'Usuń', danger: true }))) return
    await saveRecord('debts', { ...strip(d), payments: d.payments.filter((x) => x.id !== p.id) })
    toast('Usunięto spłatę')
  }
  return (
    <div className={`card stack-sm ${s.closed ? 'dimmed' : ''}`} data-testid="debt-card">
      <div className="row">
        <span className={`badge ${d.direction === 'lent' ? 'pos' : 'neg'}`}>{DIR[d.direction].short}</span>
        <div className="grow" style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 650 }} className="ellipsis">{d.person}</div>
          {d.title && <div className="tiny faint ellipsis">{d.title}</div>}
        </div>
        <button className="icon-btn" type="button" onClick={onEdit} aria-label={`Edytuj: ${d.person}`}><Pencil size={16} /></button>
      </div>
      <div className="progress" role="progressbar" aria-valuenow={Math.round(s.percent)} aria-valuemin={0} aria-valuemax={100}>
        <div style={{ width: `${s.percent}%` }} />
      </div>
      <div className="row between small">
        <span>Spłacono <b><Money value={s.paid} currency={d.currency} /></b> z <Money value={s.due} currency={d.currency} /></span>
        <span className="muted">{formatPercent(s.percent, 0)}</span>
      </div>
      <div className="row wrap small" style={{ gap: 8 }}>
        {s.closed ? (
          <span className="badge pos"><CircleCheck size={13} /> Rozliczone{d.settled && s.paid < s.due ? ' (zamknięte ręcznie)' : ''}</span>
        ) : (
          <span>Pozostało <b><Money value={s.remaining} currency={d.currency} /></b></span>
        )}
        <span className="muted">od {formatDate(d.date, settings.dateFormat)}</span>
        {d.dueDate && (
          <span className={s.overdue ? 'badge neg' : 'muted'}>
            {s.overdue
              ? `Po terminie ${-(s.daysLeft ?? 0)} ${plural(-(s.daysLeft ?? 0), 'dzień', 'dni', 'dni')}`
              : `termin ${formatDate(d.dueDate, settings.dateFormat)}${!s.closed && s.daysLeft !== null ? ` (za ${s.daysLeft} ${plural(s.daysLeft, 'dzień', 'dni', 'dni')})` : ''}`}
          </span>
        )}
      </div>
      {s.loan && !s.closed && (
        <div className="small stack-xs" data-testid="debt-loan">
          {s.loan.next && (
            <span>
              Najbliższa rata: <b><Money value={s.loan.next.total - s.loan.next.paid} currency={d.currency} /></b> · {formatDate(s.loan.next.date, settings.dateFormat)}
            </span>
          )}
          {s.loan.overdueCount > 0 && (
            <span className="badge neg">Zaległe raty: {s.loan.overdueCount} (<Money value={s.loan.overdueAmount} currency={d.currency} />)</span>
          )}
          <span className="tiny muted">
            Kapitał <Money value={s.loan.totalPrincipal} currency={d.currency} /> · odsetki <Money value={s.loan.totalInterest} currency={d.currency} />
            {s.loan.totalFee > 0 && <> · opłaty <Money value={s.loan.totalFee} currency={d.currency} /></>}
            {d.plan && d.plan.kind !== 'custom' && <> · {(d.plan.rateBp / 100).toLocaleString('pl-PL')}% rocznie</>}
          </span>
        </div>
      )}
      {d.note && <div className="small muted">{d.note}</div>}
      <div className="row wrap" style={{ gap: 8 }}>
        {!s.closed && <button className="btn sm primary" type="button" onClick={() => onPay()} data-testid="debt-pay"><Plus size={15} /> Spłata</button>}
        <button className="btn sm" type="button" onClick={() => void toggleSettled()}>
          {d.settled ? <><RotateCcw size={15} /> Otwórz ponownie</> : <><CircleCheck size={15} /> Rozlicz</>}
        </button>
        {d.payments.length > 0 && (
          <button className="btn sm ghost" type="button" onClick={() => setOpen(!open)}>Spłaty ({d.payments.length})</button>
        )}
        {s.loan && (
          <button className="btn sm ghost" type="button" onClick={() => setSched(!sched)} data-testid="debt-schedule">
            <ListOrdered size={15} /> Harmonogram ({s.loan.rows.length})
          </button>
        )}
      </div>
      {sched && s.loan && <ScheduleTable s={s.loan} currency={d.currency} dateFormat={settings.dateFormat} />}
      {open && (
        <div className="card flush list inset">
          {[...d.payments].sort((a, b) => b.date.localeCompare(a.date)).map((p) => (
            <div key={p.id} className="list-item">
              <div className="grow">
                <div className="title">{formatDate(p.date, settings.dateFormat)}</div>
                {p.note && <div className="sub">{p.note}</div>}
              </div>
              <Money value={p.amount} currency={d.currency} />
              <button className="icon-btn" type="button" onClick={() => onPay(p)} aria-label="Edytuj spłatę"><Pencil size={15} /></button>
              <button className="icon-btn" type="button" onClick={() => void removePayment(p)} aria-label="Usuń spłatę"><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Opcjonalne zapisanie ruchu pieniędzy także jako operacji na koncie. */
function AccountTxOption({
  on, setOn, accountId, setAccountId, label,
}: { on: boolean; setOn: (v: boolean) => void; accountId: string; setAccountId: (v: string) => void; label: string }) {
  const { accounts } = useData()
  return (
    <div className="stack-sm">
      <ToggleRow checked={on} onChange={setOn} label={label} />
      {on && (
        <Field label="Konto" hint="Operacja dostanie tag #pożyczka i nie będzie miała kategorii — możesz ją później dowolnie zmienić.">
          <select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
        </Field>
      )}
    </div>
  )
}

function useDefaultAccount() {
  const { accounts } = useData()
  const last = getLastAccount()
  return (last && accounts.some((a) => a.id === last && !a.archived) ? last : accounts.find((a) => !a.archived)?.id) ?? ''
}

async function recordAccountTx(type: 'income' | 'expense', accountId: string, amount: number, date: string, title: string) {
  await saveTransaction({
    type, amount, accountId, toAccountId: null, toAmount: null, categoryId: null, date,
    time: date === todayISO() ? nowTime() : null, title: title.slice(0, 120), note: '', tags: ['pożyczka'], recurringId: null,
  })
}

function DebtForm({ d, direction, onClose }: { d?: Debt; direction?: Debt['direction']; onClose: () => void }) {
  const { settings, accountsById } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const [dir, setDir] = useState<Debt['direction']>(d?.direction ?? direction ?? 'lent')
  const [person, setPerson] = useState(d?.person ?? '')
  const [title, setTitle] = useState(d?.title ?? '')
  const [currency, setCurrency] = useState(d?.currency ?? settings.baseCurrency)
  const dec = currencyDecimals(currency)
  const [amount, setAmount] = useState(d ? minorToInput(d.amount, dec) : '')
  const [date, setDate] = useState(d?.date ?? todayISO())
  const [dueDate, setDueDate] = useState(d?.dueDate ?? '')
  const [note, setNote] = useState(d?.note ?? '')
  const [settled, setSettled] = useState(d?.settled ?? false)
  const [withTx, setWithTx] = useState(false)
  const [accountId, setAccountId] = useState(useDefaultAccount())
  const [error, setError] = useState<string | null>(null)
  const [usePlan, setUsePlan] = useState(!!d?.plan)
  const [planDraft, setPlanDraft] = useState(() => planToDraft(d?.plan, dec, d?.date ?? todayISO()))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const a = parseAmount(amount, dec)
    if (a == null || a <= 0) return setError('Podaj kwotę.')
    if (!isValidISODate(date)) return setError('Nieprawidłowa data.')
    if (withTx && accountsById.get(accountId)?.currency !== currency) return setError('Waluta konta musi być taka sama jak waluta pożyczki.')
    const plan = usePlan ? draftToPlan(planDraft, dec) : null
    if (typeof plan === 'string') return setError(`Harmonogram: ${plan}`)
    try {
      await saveRecord('debts', {
        id: d?.id, direction: dir, person, title, amount: a, currency, date, dueDate: dueDate || null,
        payments: d?.payments ?? [], settled, note, plan,
      })
      if (withTx) {
        await recordAccountTx(dir === 'lent' ? 'expense' : 'income', accountId, a, date, `Pożyczka: ${person.trim()}${title.trim() ? ` – ${title.trim()}` : ''}`)
      }
      toast(d ? 'Zapisano' : 'Dodano')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  async function remove() {
    if (!(await confirm({ title: `Usunąć „${d!.person}”?`, message: 'Usunięte zostaną też zapisane spłaty. Operacje na kontach pozostaną bez zmian.', confirmLabel: 'Usuń', danger: true }))) return
    await deleteRecord('debts', d!.id)
    toast('Usunięto')
    onClose()
  }

  return (
    <Modal
      title={d ? 'Edytuj dług / pożyczkę' : 'Nowy dług / pożyczka'}
      onClose={onClose}
      footer={
        <>
          {d && <button className="btn danger" type="button" onClick={remove}><Trash2 size={16} /> Usuń</button>}
          <button className="btn primary" type="submit" form="debt-form" data-testid="debt-save">Zapisz</button>
        </>
      }
    >
      <form id="debt-form" className="stack" onSubmit={submit} noValidate>
        <Segmented value={dir} onChange={setDir} options={[{ value: 'lent', label: DIR.lent.label }, { value: 'borrowed', label: DIR.borrowed.label }]} />
        <Field label={dir === 'lent' ? 'Komu (osoba)' : 'Od kogo (osoba / bank)'}>
          <input className="input" value={person} onChange={(e) => setPerson(e.target.value)} maxLength={80} data-autofocus data-testid="debt-person" />
        </Field>
        <Field label="Za co / opis (opcjonalnie)">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        </Field>
        <div className="grid-2 tight">
          <Field label="Kwota">
            <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" data-testid="debt-amount" />
          </Field>
          <Field label="Waluta">
            <select className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
            </select>
          </Field>
          <Field label="Data">
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Do kiedy (opcjonalnie)">
            <input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} data-testid="debt-due" />
          </Field>
        </div>
        <Field label="Notatka">
          <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </Field>
        <ToggleRow checked={usePlan} onChange={setUsePlan} label="Spłata w ratach (harmonogram z odsetkami)" />
        {usePlan && (
          <PlanEditor draft={planDraft} setDraft={setPlanDraft} amount={parseAmount(amount, dec)} currency={currency} dec={dec} dateFormat={settings.dateFormat} />
        )}
        {d && <ToggleRow checked={settled} onChange={setSettled} label="Rozliczone (zamknij niezależnie od spłat)" />}
        {!d && (
          <AccountTxOption
            on={withTx}
            setOn={setWithTx}
            accountId={accountId}
            setAccountId={setAccountId}
            label={dir === 'lent' ? 'Zapisz też wydatek na koncie (pieniądze wyszły)' : 'Zapisz też przychód na koncie (pieniądze wpłynęły)'}
          />
        )}
        {error && <div className="error-box" role="alert">{error}</div>}
      </form>
    </Modal>
  )
}

function PaymentForm({ debt, payment, onClose }: { debt: Debt; payment?: DebtPayment; onClose: () => void }) {
  const { accountsById } = useData()
  const toast = useToast()
  const dec = currencyDecimals(debt.currency)
  const s = debtStatus(debt, todayISO())
  const firstOpen = s.loan?.rows.find((r) => r.state !== 'paid')
  const [amount, setAmount] = useState(
    payment ? minorToInput(payment.amount, dec) : minorToInput(firstOpen ? firstOpen.total - firstOpen.paid : s.remaining, dec),
  )
  const [date, setDate] = useState(payment?.date ?? todayISO())
  const [note, setNote] = useState(payment?.note ?? '')
  const [withTx, setWithTx] = useState(false)
  const [accountId, setAccountId] = useState(useDefaultAccount())
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const a = parseAmount(amount, dec)
    if (a == null || a <= 0) return setError('Podaj kwotę spłaty.')
    if (!isValidISODate(date)) return setError('Nieprawidłowa data.')
    if (withTx && accountsById.get(accountId)?.currency !== debt.currency) return setError('Waluta konta musi być taka sama jak waluta pożyczki.')
    const next: DebtPayment = { id: payment?.id ?? newId('dp'), date, amount: a, note: note.trim() }
    const payments = payment ? debt.payments.map((x) => (x.id === payment.id ? next : x)) : [...debt.payments, next]
    try {
      await saveRecord('debts', { ...strip(debt), payments })
      if (withTx) {
        await recordAccountTx(debt.direction === 'lent' ? 'income' : 'expense', accountId, a, date, `Spłata pożyczki: ${debt.person}`)
      }
      const paid = payments.reduce((x, p) => x + p.amount, 0)
      toast(paid >= s.due ? 'Spłacono w całości' : 'Zapisano spłatę')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  return (
    <Modal
      title={`${DIR[debt.direction].payLabel}: ${debt.person}`}
      onClose={onClose}
      footer={<button className="btn primary" type="submit" form="debt-pay-form" data-testid="debt-pay-save">Zapisz</button>}
    >
      <form id="debt-pay-form" className="stack" onSubmit={submit} noValidate>
        <div className="grid-2 tight">
          <Field label={`Kwota (${debt.currency})`} hint={!payment ? <>Pozostało: <Money value={s.remaining} currency={debt.currency} /></> : undefined}>
            <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} data-autofocus data-testid="debt-pay-amount" />
          </Field>
          <Field label="Data">
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <Field label="Notatka">
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </Field>
        {!payment && (
          <AccountTxOption
            on={withTx}
            setOn={setWithTx}
            accountId={accountId}
            setAccountId={setAccountId}
            label={debt.direction === 'lent' ? 'Zapisz też przychód na koncie' : 'Zapisz też wydatek na koncie'}
          />
        )}
        {error && <div className="error-box" role="alert">{error}</div>}
      </form>
    </Modal>
  )
}
