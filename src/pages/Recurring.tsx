import { useEffect, useState, type FormEvent } from 'react'
import { Inbox, Pause, Play, Plus } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { DueConfirmations } from '../components/RecurringWidgets'
import { CategoryPicker } from '../components/CategoryPicker'
import { CatIcon, Empty, errorMessage, Field, Modal, Money, Segmented, useConfirm, useToast } from '../components/ui'
import { useData } from '../state/data'
import { FREQUENCY_LABELS, type Frequency, type Recurring, type RecurringMode, type TransactionType } from '../db/types'
import { deleteRecord, saveRecord } from '../db/repo'
import { processRecurring } from '../db/recurringRunner'
import { formatDate, isValidISODate, todayISO } from '../lib/dates'
import { currencyDecimals, minorToInput, parseAmount } from '../lib/money'
import { indexOnOrAfter, nextOccurrence, occurrenceDate } from '../lib/recurring'

const UNIT: Record<Frequency, [string, string]> = {
  daily: ['dzień', 'dni'],
  weekly: ['tydzień', 'tygodnie'],
  monthly: ['miesiąc', 'miesiące'],
  yearly: ['rok', 'lata'],
}

export function frequencyText(r: Pick<Recurring, 'frequency' | 'interval'>): string {
  if (r.interval <= 1) return FREQUENCY_LABELS[r.frequency]
  return `Co ${r.interval} ${UNIT[r.frequency][1]}`
}

export default function RecurringPage() {
  const { recurring, categoriesById, accountsById, settings } = useData()
  const [form, setForm] = useState<{ r?: Recurring } | null>(null)
  const list = [...recurring].sort((a, b) => (nextOccurrence(a) ?? '9999') .localeCompare(nextOccurrence(b) ?? '9999'))

  return (
    <>
      <PageHeader
        title="Regularne płatności"
        actions={<button className="btn primary sm" type="button" onClick={() => setForm({})} data-testid="add-recurring"><Plus size={17} /> Dodaj</button>}
      />
      <div className="info-box small" style={{ marginBottom: 14 }}>
        Płatności w trybie <b>automatycznym</b> są księgowane przy uruchomieniu aplikacji (także zaległe – np. po kilku dniach bez internetu).
        W trybie <b>z potwierdzeniem</b> czekają na Twoją decyzję. Przeglądarka nie działa w tle, więc księgowanie następuje dopiero po otwarciu aplikacji.
      </div>
      <DueConfirmations />
      <div className="card flush list" style={{ marginTop: 14 }}>
        {list.length === 0 && <Empty icon={<Inbox size={28} />} title="Brak płatności cyklicznych"><span className="small">Dodaj np. abonament, kieszonkowe lub pensję.</span></Empty>}
        {list.map((r) => {
          const cat = r.categoryId ? categoriesById.get(r.categoryId) : undefined
          const acc = accountsById.get(r.accountId)
          const next = nextOccurrence(r)
          const status = !next ? <span className="badge">Zakończona</span> : r.paused ? <span className="badge warn">Wstrzymana</span> : <span className="badge pos">Aktywna</span>
          return (
            <button key={r.id} type="button" className="list-item" onClick={() => setForm({ r })} data-testid="recurring-row">
              <CatIcon icon={r.type === 'transfer' ? 'repeat' : (cat?.icon ?? 'repeat')} color={r.type === 'transfer' ? '#64748b' : (cat?.color ?? '#64748b')} />
              <div className="grow">
                <div className="title">{r.title}</div>
                <div className="sub">
                  {frequencyText(r)} · {acc?.name ?? '?'} · {next ? `następna: ${formatDate(next, settings.dateFormat)}` : 'brak kolejnych terminów'}
                  {r.mode === 'confirm' ? ' · z potwierdzeniem' : ''}
                </div>
              </div>
              <div style={{ textAlign: 'right' }} className="stack-sm">
                <Money value={r.type === 'income' ? r.amount : -r.amount} currency={acc?.currency} sign={r.type === 'transfer' ? 'auto' : 'always'} color={r.type === 'income' ? 'pos' : r.type === 'expense' ? 'neg' : 'none'} />
                <span>{status}</span>
              </div>
            </button>
          )
        })}
      </div>
      {form && <RecurringForm r={form.r} onClose={() => setForm(null)} />}
    </>
  )
}

function RecurringForm({ r, onClose }: { r?: Recurring; onClose: () => void }) {
  const { accounts, categories, accountsById, settings } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const active = accounts.filter((a) => !a.archived || a.id === r?.accountId || a.id === r?.toAccountId)
  const today = todayISO()
  const [title, setTitle] = useState(r?.title ?? '')
  const [type, setType] = useState<TransactionType>(r?.type ?? 'expense')
  const [accountId, setAccountId] = useState(r?.accountId ?? active[0]?.id ?? '')
  const acc = accountsById.get(accountId)
  const dec = currencyDecimals(acc?.currency ?? settings.baseCurrency)
  const [amount, setAmount] = useState(r ? minorToInput(r.amount, dec) : '')
  const [toAccountId, setToAccountId] = useState(r?.toAccountId ?? active.find((a) => a.id !== accountId)?.id ?? '')
  const toAcc = accountsById.get(toAccountId)
  const [toAmount, setToAmount] = useState(r?.toAmount ? minorToInput(r.toAmount, currencyDecimals(toAcc?.currency ?? 'PLN')) : '')
  const [categoryId, setCategoryId] = useState<string | null>(r?.categoryId ?? null)
  const [frequency, setFrequency] = useState<Frequency>(r?.frequency ?? 'monthly')
  const [interval, setInterval_] = useState(String(r?.interval ?? 1))
  const [startDate, setStartDate] = useState(r?.startDate ?? today)
  const [endDate, setEndDate] = useState(r?.endDate ?? '')
  const [mode, setMode] = useState<RecurringMode>(r?.mode ?? 'auto')
  const [paused, setPaused] = useState(r?.paused ?? false)
  const [note, setNote] = useState(r?.note ?? '')
  const [backfill, setBackfill] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!accountId && active[0]) setAccountId(active[0].id)
  }, [accountId, active])

  const cross = type === 'transfer' && acc && toAcc && acc.currency !== toAcc.currency
  const intervalNum = Math.max(1, Math.min(365, parseInt(interval, 10) || 1))
  const preview = isValidISODate(startDate)
    ? [0, 1, 2].map((i) => occurrenceDate({ startDate, frequency, interval: intervalNum }, i))
    : []

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const amt = parseAmount(amount, dec)
    if (amt == null || amt <= 0) return setError('Podaj prawidłową kwotę.')
    if (!isValidISODate(startDate)) return setError('Podaj datę rozpoczęcia.')
    if (endDate && !isValidISODate(endDate)) return setError('Nieprawidłowa data zakończenia.')
    let toAmt: number | null = null
    if (cross) {
      toAmt = parseAmount(toAmount, currencyDecimals(toAcc!.currency))
      if (toAmt == null || toAmt <= 0) return setError(`Podaj kwotę w walucie ${toAcc!.currency}.`)
    }
    if (type !== 'transfer' && categoryId) {
      const c = categories.find((x) => x.id === categoryId)
      if (c && c.kind !== type) return setError('Kategoria nie pasuje do rodzaju operacji.')
    }
    const schedule = { startDate, frequency, interval: intervalNum }
    let nextIndex: number
    if (!r) {
      // Nowy harmonogram: domyślnie bez księgowania przeszłych terminów.
      nextIndex = backfill ? 0 : indexOnOrAfter(schedule, today)
    } else if (r.startDate !== startDate || r.frequency !== frequency || r.interval !== intervalNum) {
      // Zmiana harmonogramu: kontynuujemy od pierwszego terminu nie wcześniejszego niż dotychczasowy następny.
      const prevNext = occurrenceDate(r, r.nextIndex)
      nextIndex = indexOnOrAfter(schedule, prevNext < startDate ? startDate : prevNext)
    } else {
      nextIndex = r.nextIndex
    }
    try {
      await saveRecord('recurring', {
        id: r?.id,
        title: title.trim(),
        type,
        amount: amt,
        accountId,
        toAccountId: type === 'transfer' ? toAccountId : null,
        toAmount: type === 'transfer' ? toAmt : null,
        categoryId: type === 'transfer' ? null : categoryId,
        frequency,
        interval: intervalNum,
        startDate,
        endDate: endDate || null,
        nextIndex,
        paused,
        mode,
        note: note.trim(),
      })
      const created = await processRecurring()
      toast(created ? `Zapisano. Zaksięgowano ${created} operacji.` : 'Zapisano płatność cykliczną')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function remove() {
    const ok = await confirm({
      title: `Usunąć „${r!.title}”?`,
      message: 'Przyszłe operacje nie będą tworzone. Operacje już zaksięgowane pozostaną w historii.',
      confirmLabel: 'Usuń',
      danger: true,
    })
    if (!ok) return
    await deleteRecord('recurring', r!.id)
    toast('Usunięto płatność cykliczną')
    onClose()
  }

  return (
    <Modal
      title={r ? 'Edytuj płatność cykliczną' : 'Nowa płatność cykliczna'}
      onClose={onClose}
      footer={
        <>
          {r && <button className="btn danger" type="button" onClick={remove}>Usuń</button>}
          {r && (
            <button className="btn" type="button" onClick={() => setPaused((p) => !p)}>
              {paused ? <Play size={16} /> : <Pause size={16} />} {paused ? 'Wznów' : 'Wstrzymaj'}
            </button>
          )}
          <button className="btn primary" type="submit" form="rec-form" data-testid="recurring-save">Zapisz</button>
        </>
      }
    >
      <form id="rec-form" className="stack" onSubmit={submit} noValidate>
        {r && paused && <div className="warn-box small">Płatność jest wstrzymana – zapisz, aby zastosować.</div>}
        <Segmented
          className="type"
          value={type}
          onChange={(t) => { setType(t); setCategoryId(null) }}
          options={[
            { value: 'expense', label: 'Wydatek', className: 'expense' },
            { value: 'income', label: 'Przychód', className: 'income' },
            { value: 'transfer', label: 'Przelew', className: 'transfer' },
          ]}
        />
        <div className="form-grid">
          <Field label="Nazwa" className="full">
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="np. Spotify, Kieszonkowe" data-autofocus data-testid="recurring-title" />
          </Field>
          <Field label={`Kwota (${acc?.currency ?? ''})`}>
            <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" data-testid="recurring-amount" />
          </Field>
          <Field label={type === 'transfer' ? 'Z konta' : 'Konto'}>
            <select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {active.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          {type === 'transfer' && (
            <Field label="Na konto">
              <select className="input" value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
                <option value="">— wybierz —</option>
                {active.filter((a) => a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
          )}
          {cross && (
            <Field label={`Kwota docelowa (${toAcc!.currency})`}>
              <input className="input" inputMode="decimal" value={toAmount} onChange={(e) => setToAmount(e.target.value)} />
            </Field>
          )}
        </div>
        {type !== 'transfer' && <CategoryPicker kind={type} value={categoryId} onChange={setCategoryId} categories={categories} />}
        <div className="form-grid">
          <Field label="Częstotliwość">
            <select className="input" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
              {Object.entries(FREQUENCY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label={`Co ile (${UNIT[frequency][1]})`}>
            <input className="input" type="number" min={1} max={365} inputMode="numeric" value={interval} onChange={(e) => setInterval_(e.target.value)} />
          </Field>
          <Field label="Data rozpoczęcia">
            <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="Data zakończenia (opcjonalnie)">
            <input className="input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
        </div>
        {preview.length > 0 && (
          <div className="small muted">Najbliższe terminy od startu: {preview.map((d) => formatDate(d, settings.dateFormat)).join(', ')}…</div>
        )}
        <Field label="Księgowanie">
          <select className="input" value={mode} onChange={(e) => setMode(e.target.value as RecurringMode)}>
            <option value="auto">Automatycznie w dniu płatności</option>
            <option value="confirm">Czekaj na moje potwierdzenie</option>
          </select>
        </Field>
        {!r && startDate < today && (
          <label className="row small" style={{ cursor: 'pointer' }}>
            <input type="checkbox" checked={backfill} onChange={(e) => setBackfill(e.target.checked)} />
            Uwzględnij także terminy przeszłe (od daty rozpoczęcia)
          </label>
        )}
        <Field label="Opis (opcjonalnie)">
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />
        </Field>
        {error && <div className="error-box" role="alert">{error}</div>}
      </form>
    </Modal>
  )
}
