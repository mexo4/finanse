/** Edytory notatek przypiętych do dni kalendarza oraz scenariuszy „co jeśli” prognozy salda. */
import { useState, type FormEvent } from 'react'
import type { DayNote, NoteRepeat, Scenario, ScenarioRepeat } from '../db/types'
import { deleteRecord, saveRecord } from '../db/repo'
import { useData } from '../state/data'
import { isValidISODate } from '../lib/dates'
import { currencyDecimals, minorToInput, parseAmount } from '../lib/money'
import { errorMessage, Field, Modal, Segmented, ToggleRow, useConfirm, useToast } from './ui'
import { ColorPicker } from './IconPicker'

export const NOTE_REPEAT_LABELS: Record<NoteRepeat, string> = { none: 'Jednorazowo', monthly: 'Co miesiąc', yearly: 'Co roku' }
export const SCENARIO_REPEAT_LABELS: Record<ScenarioRepeat, string> = { once: 'Jednorazowo', weekly: 'Co tydzień', monthly: 'Co miesiąc', yearly: 'Co roku' }

export function NoteEditor({ initial, onClose }: { initial: Partial<DayNote> & { date: string }; onClose: () => void }) {
  const { fx } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const dec = currencyDecimals(fx.baseCurrency)
  const [title, setTitle] = useState(initial.title ?? '')
  const [date, setDate] = useState(initial.date)
  const [amountText, setAmountText] = useState(initial.amount ? minorToInput(initial.amount, dec) : '')
  const [kind, setKind] = useState<DayNote['kind']>(initial.kind ?? 'expense')
  const [repeat, setRepeat] = useState<NoteRepeat>(initial.repeat ?? 'none')
  const [color, setColor] = useState(initial.color ?? '#e76624')
  const [inForecast, setInForecast] = useState(initial.inForecast ?? true)
  const [note, setNote] = useState(initial.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e?: FormEvent) {
    e?.preventDefault()
    setError(null)
    if (!title.trim()) return setError('Wpisz treść notatki, np. „Urodziny mamy — prezent”.')
    if (!isValidISODate(date)) return setError('Podaj prawidłową datę.')
    let amount: number | null = null
    if (amountText.trim()) {
      amount = parseAmount(amountText, dec)
      if (amount == null || amount <= 0) return setError('Kwota musi być większa od zera (albo zostaw puste pole).')
    }
    setBusy(true)
    try {
      await saveRecord('notes', {
        id: initial.id,
        title: title.trim(),
        date,
        amount,
        kind,
        repeat,
        color,
        inForecast,
        note: note.trim(),
        doneDates: initial.doneDates ?? [],
      })
      toast(initial.id ? 'Zapisano notatkę' : 'Dodano notatkę')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!initial.id) return
    if (!(await confirm({ title: `Usunąć notatkę „${initial.title}”?`, confirmLabel: 'Usuń', danger: true }))) return
    await deleteRecord('notes', initial.id)
    toast('Usunięto notatkę')
    onClose()
  }

  return (
    <Modal
      title={initial.id ? 'Edytuj notatkę' : 'Nowa notatka w kalendarzu'}
      onClose={onClose}
      footer={
        <>
          {initial.id && <button className="btn ghost danger" type="button" onClick={() => void remove()}>Usuń</button>}
          <span className="grow" />
          <button className="btn primary" type="submit" form="note-form" disabled={busy} data-testid="note-save">Zapisz</button>
        </>
      }
    >
      <form id="note-form" className="stack" onSubmit={submit} noValidate>
        <Field label="Treść">
          <input className="input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="np. Urodziny mamy — prezent" data-autofocus data-testid="note-title" />
        </Field>
        <div className="form-grid">
          <Field label="Dzień">
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="note-date" />
          </Field>
          <Field label="Powtarzaj">
            <select className="input" value={repeat} onChange={(e) => setRepeat(e.target.value as NoteRepeat)} data-testid="note-repeat">
              {(Object.keys(NOTE_REPEAT_LABELS) as NoteRepeat[]).map((r) => <option key={r} value={r}>{NOTE_REPEAT_LABELS[r]}</option>)}
            </select>
          </Field>
        </div>
        <div className="form-grid">
          <Field label={`Planowana kwota (${fx.baseCurrency}, opcjonalnie)`}>
            <input className="input" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value.replace(/[^\d.,\s]/g, ''))} placeholder="np. 200" data-testid="note-amount" />
          </Field>
          <div className="field">
            <span>Rodzaj kwoty</span>
            <Segmented ariaLabel="Rodzaj kwoty" value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Wydatek' }, { value: 'income', label: 'Wpływ' }]} />
          </div>
        </div>
        {amountText.trim() && (
          <ToggleRow checked={inForecast} onChange={setInForecast} label="Wliczaj kwotę do prognozy salda" hint="Dopóki notatka nie jest oznaczona jako zrobiona." />
        )}
        <div className="field">
          <span>Kolor znacznika</span>
          <ColorPicker value={color} onChange={setColor} />
        </div>
        <Field label="Szczegóły (opcjonalnie)">
          <textarea className="input" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="np. pomysł: perfumy, kwiaty" />
        </Field>
        {error && <div className="error-box" role="alert">{error}</div>}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

export function ScenarioEditor({ initial, onClose }: { initial: Partial<Scenario> & { date: string }; onClose: () => void }) {
  const { fx, scenarios } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const dec = currencyDecimals(fx.baseCurrency)
  const [name, setName] = useState(initial.name ?? '')
  const [type, setType] = useState<Scenario['type']>(initial.type ?? 'expense')
  const [amountText, setAmountText] = useState(initial.amount ? minorToInput(initial.amount, dec) : '')
  const [date, setDate] = useState(initial.date)
  const [repeat, setRepeat] = useState<ScenarioRepeat>(initial.repeat ?? 'once')
  const [until, setUntil] = useState(initial.until ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e?: FormEvent) {
    e?.preventDefault()
    setError(null)
    const amount = parseAmount(amountText, dec)
    if (!name.trim()) return setError('Podaj nazwę, np. „Nowy laptop” albo „Podwyżka”.')
    if (amount == null || amount <= 0) return setError('Podaj kwotę większą od zera.')
    if (!isValidISODate(date)) return setError('Podaj prawidłową datę.')
    if (until && (!isValidISODate(until) || until < date)) return setError('Data końca musi być po dacie początku.')
    setBusy(true)
    try {
      await saveRecord('scenarios', {
        id: initial.id,
        name: name.trim(),
        type,
        amount,
        date,
        repeat,
        until: repeat === 'once' || !until ? null : until,
        enabled: initial.enabled ?? true,
        sortOrder: initial.sortOrder ?? scenarios.length,
      })
      toast(initial.id ? 'Zapisano scenariusz' : 'Dodano scenariusz')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!initial.id) return
    if (!(await confirm({ title: `Usunąć scenariusz „${initial.name}”?`, confirmLabel: 'Usuń', danger: true }))) return
    await deleteRecord('scenarios', initial.id)
    toast('Usunięto scenariusz')
    onClose()
  }

  return (
    <Modal
      title={initial.id ? 'Edytuj scenariusz' : 'Nowy scenariusz „co jeśli”'}
      onClose={onClose}
      footer={
        <>
          {initial.id && <button className="btn ghost danger" type="button" onClick={() => void remove()}>Usuń</button>}
          <span className="grow" />
          <button className="btn primary" type="submit" form="scen-form" disabled={busy} data-testid="scen-save">Zapisz</button>
        </>
      }
    >
      <form id="scen-form" className="stack" onSubmit={submit} noValidate>
        <Segmented
          className="type"
          ariaLabel="Rodzaj zmiany"
          value={type}
          onChange={setType}
          options={[{ value: 'expense', label: 'Dodatkowy wydatek', className: 'expense' }, { value: 'income', label: 'Dodatkowy wpływ / podwyżka', className: 'income' }]}
        />
        <Field label="Nazwa">
          <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={type === 'expense' ? 'np. Nowy laptop' : 'np. Podwyżka'} data-autofocus data-testid="scen-name" />
        </Field>
        <div className="form-grid">
          <Field label={`Kwota (${fx.baseCurrency})`}>
            <input className="input" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value.replace(/[^\d.,\s]/g, ''))} placeholder="0,00" data-testid="scen-amount" />
          </Field>
          <Field label={repeat === 'once' ? 'Kiedy' : 'Od kiedy'}>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="scen-date" />
          </Field>
        </div>
        <div className="form-grid">
          <Field label="Powtarzaj">
            <select className="input" value={repeat} onChange={(e) => setRepeat(e.target.value as ScenarioRepeat)} data-testid="scen-repeat">
              {(Object.keys(SCENARIO_REPEAT_LABELS) as ScenarioRepeat[]).map((r) => <option key={r} value={r}>{SCENARIO_REPEAT_LABELS[r]}</option>)}
            </select>
          </Field>
          {repeat !== 'once' && (
            <Field label="Do kiedy (opcjonalnie)">
              <input className="input" type="date" value={until} min={date} onChange={(e) => setUntil(e.target.value)} />
            </Field>
          )}
        </div>
        <p className="tiny muted" style={{ margin: 0 }}>
          Scenariusz nie tworzy operacji – tylko pokazuje w prognozie, jak zmieniłoby się saldo. Wystąpienia z przeszłości są pomijane.
        </p>
        {error && <div className="error-box" role="alert">{error}</div>}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
