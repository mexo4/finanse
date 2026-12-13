import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowRight } from 'lucide-react'
import type { Transaction, TransactionType } from '../db/types'
import { saveTransaction } from '../db/repo'
import { useData } from '../state/data'
import { getLastAccount, setLastAccount } from '../state/prefs'
import { addDays, isValidISODate, nowTime, todayISO } from '../lib/dates'
import { convertMinor, currencyDecimals, minorToInput, parseAmount } from '../lib/money'
import { CategoryPicker } from './CategoryPicker'
import { errorMessage, Field, Modal, Segmented, useToast } from './ui'

export interface TxFormProps {
  /** Dane początkowe; z `id` = edycja */
  initial?: Partial<Transaction>
  onClose: () => void
  onSaved?: (t: Transaction) => void
}

export function TxForm({ initial, onClose, onSaved }: TxFormProps) {
  const { accounts, categories, fx, accountsById } = useData()
  const toast = useToast()
  const isEdit = !!initial?.id
  const active = accounts.filter((a) => !a.archived || a.id === initial?.accountId || a.id === initial?.toAccountId)
  const defaultAccount =
    initial?.accountId ??
    (active.find((a) => a.id === getLastAccount()) ?? active.find((a) => a.includeInTotal) ?? active[0])?.id ??
    ''

  const [type, setType] = useState<TransactionType>(initial?.type ?? 'expense')
  const [accountId, setAccountId] = useState(defaultAccount)
  const acc = accountsById.get(accountId)
  const decimals = currencyDecimals(acc?.currency ?? fx.baseCurrency)
  const [amountText, setAmountText] = useState(initial?.amount ? minorToInput(initial.amount, decimals) : '')
  const [toAccountId, setToAccountId] = useState(
    initial?.toAccountId ?? active.find((a) => a.id !== defaultAccount)?.id ?? '',
  )
  const toAcc = accountsById.get(toAccountId)
  const [toAmountText, setToAmountText] = useState(
    initial?.toAmount ? minorToInput(initial.toAmount, currencyDecimals(toAcc?.currency ?? 'PLN')) : '',
  )
  const [categoryId, setCategoryId] = useState<string | null>(initial?.categoryId ?? null)
  const [date, setDate] = useState(initial?.date ?? todayISO())
  const [time, setTime] = useState(initial?.time ?? '')
  const [title, setTitle] = useState(initial?.title ?? '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [tagsText, setTagsText] = useState((initial?.tags ?? []).join(', '))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // Gdy dane jeszcze się ładowały przy otwarciu formularza – uzupełnij domyślne konta.
  useEffect(() => {
    if (!accountId && defaultAccount) setAccountId(defaultAccount)
    if (!toAccountId) {
      const other = active.find((a) => a.id !== (accountId || defaultAccount))
      if (other) setToAccountId(other.id)
    }
  }, [accountId, toAccountId, defaultAccount, active])

  const today = todayISO()
  const crossCurrency = type === 'transfer' && acc && toAcc && acc.currency !== toAcc.currency
  const suggestedToAmount = useMemo(() => {
    if (!crossCurrency) return null
    const a = parseAmount(amountText, decimals)
    if (a == null) return null
    return convertMinor(a, acc!.currency, toAcc!.currency, fx.rates, fx.baseCurrency)
  }, [crossCurrency, amountText, decimals, acc, toAcc, fx])

  function changeType(t: TransactionType) {
    setType(t)
    const cat = categoryId ? categories.find((c) => c.id === categoryId) : undefined
    if (cat && cat.kind !== t) setCategoryId(null)
  }

  async function submit(e?: FormEvent, keep = false) {
    e?.preventDefault()
    setError(null)
    const amount = parseAmount(amountText, decimals)
    if (amount == null || amount <= 0) return setError('Podaj prawidłową kwotę większą od zera (np. 12,50).')
    if (!accountId) return setError('Wybierz konto.')
    if (!isValidISODate(date)) return setError('Podaj prawidłową datę.')
    let toAmount: number | null = null
    if (crossCurrency) {
      toAmount = toAmountText ? parseAmount(toAmountText, currencyDecimals(toAcc!.currency)) : suggestedToAmount
      if (toAmount == null || toAmount <= 0) return setError(`Podaj kwotę w walucie ${toAcc!.currency}.`)
    }
    const tags = tagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20)
    setSaving(true)
    try {
      const saved = await saveTransaction({
        id: initial?.id,
        type,
        amount,
        accountId,
        toAccountId: type === 'transfer' ? toAccountId : null,
        toAmount,
        categoryId: type === 'transfer' ? null : categoryId,
        date,
        time: time || null,
        title: title.trim(),
        note: note.trim(),
        tags,
        recurringId: initial?.recurringId ?? null,
      })
      setLastAccount(accountId)
      onSaved?.(saved)
      if (keep && !isEdit) {
        toast('Zapisano. Dodaj kolejną operację.')
        setAmountText('')
        setTitle('')
        setNote('')
        setTagsText('')
      } else {
        toast(isEdit ? 'Zapisano zmiany' : 'Dodano operację')
        onClose()
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const heading = isEdit ? 'Edytuj operację' : initial ? 'Nowa operacja (kopia)' : 'Nowa operacja'

  return (
    <Modal
      title={heading}
      onClose={onClose}
      footer={
        <>
          {!isEdit && (
            <button className="btn" type="button" disabled={saving} onClick={() => void submit(undefined, true)}>
              Zapisz i dodaj
            </button>
          )}
          <button className="btn primary" type="submit" form="tx-form" disabled={saving} data-testid="tx-save">
            {isEdit ? 'Zapisz zmiany' : 'Zapisz'}
          </button>
        </>
      }
    >
      <form id="tx-form" className="stack" onSubmit={submit} noValidate>
        <Segmented
          className="type"
          ariaLabel="Rodzaj operacji"
          value={type}
          onChange={changeType}
          options={[
            { value: 'expense', label: 'Wydatek', className: 'expense' },
            { value: 'income', label: 'Przychód', className: 'income' },
            { value: 'transfer', label: 'Przelew', className: 'transfer' },
          ]}
        />
        <label className="field">
          <span className="sr-only">Kwota</span>
          <input
            className={`input amount-input ${type === 'expense' ? 'neg' : type === 'income' ? 'pos' : ''}`}
            inputMode="decimal"
            enterKeyHint="done"
            placeholder={`0,00 ${acc?.currency ?? ''}`}
            value={amountText}
            onChange={(e) => setAmountText(e.target.value.replace(/[^\d.,\s]/g, ''))}
            aria-label="Kwota"
            data-autofocus
            data-testid="tx-amount"
          />
        </label>

        {type === 'transfer' ? (
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <Field label="Z konta" className="grow">
              <select
                className="input"
                value={accountId}
                onChange={(e) => {
                  setAccountId(e.target.value)
                  if (e.target.value === toAccountId) setToAccountId(active.find((a) => a.id !== e.target.value)?.id ?? '')
                }}
                data-testid="tx-account"
              >
                {active.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                ))}
              </select>
            </Field>
            <ArrowRight size={18} style={{ marginBottom: 13, flex: 'none' }} className="faint" />
            <Field label="Na konto" className="grow">
              <select className="input" value={toAccountId} onChange={(e) => setToAccountId(e.target.value)} data-testid="tx-to-account">
                <option value="">— wybierz —</option>
                {active.filter((a) => a.id !== accountId).map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                ))}
              </select>
            </Field>
          </div>
        ) : (
          <>
            <CategoryPicker kind={type} value={categoryId} onChange={setCategoryId} categories={categories} />
            <Field label="Konto">
              <select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)} data-testid="tx-account">
                {active.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                ))}
              </select>
            </Field>
          </>
        )}

        {crossCurrency && (
          <Field
            label={`Kwota na koncie docelowym (${toAcc!.currency})`}
            hint={suggestedToAmount != null ? `Według kursu z ustawień: ${minorToInput(suggestedToAmount, currencyDecimals(toAcc!.currency))}` : 'Brak kursu w ustawieniach – wpisz kwotę ręcznie.'}
          >
            <input
              className="input"
              inputMode="decimal"
              value={toAmountText}
              placeholder={suggestedToAmount != null ? minorToInput(suggestedToAmount, currencyDecimals(toAcc!.currency)) : ''}
              onChange={(e) => setToAmountText(e.target.value)}
            />
          </Field>
        )}

        <div className="stack-sm">
          <div className="chips">
            <button type="button" className={`chip ${date === today ? 'on' : ''}`} onClick={() => setDate(today)}>Dziś</button>
            <button type="button" className={`chip ${date === addDays(today, -1) ? 'on' : ''}`} onClick={() => setDate(addDays(today, -1))}>Wczoraj</button>
            <button type="button" className={`chip ${date === addDays(today, -2) ? 'on' : ''}`} onClick={() => setDate(addDays(today, -2))}>Przedwczoraj</button>
          </div>
          <div className="form-grid">
            <Field label="Data">
              <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} required data-testid="tx-date" />
            </Field>
            <Field label="Godzina (opcjonalnie)">
              <div className="row" style={{ gap: 6 }}>
                <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
                {!time && <button type="button" className="btn sm ghost" onClick={() => setTime(nowTime())}>Teraz</button>}
              </div>
            </Field>
          </div>
        </div>

        <Field label="Tytuł">
          <input className="input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="np. Zakupy w Biedronce" data-testid="tx-title" />
        </Field>

        <details className="more" open={!!(note || tagsText)}>
          <summary>Opis i oznaczenia</summary>
          <div className="stack" style={{ marginTop: 8 }}>
            <Field label="Opis">
              <textarea className="input" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Field label="Oznaczenia (oddzielone przecinkami)">
              <input className="input" value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="np. wakacje, firma" />
            </Field>
          </div>
        </details>

        {error && <div className="error-box" role="alert">{error}</div>}
        {/* Enter w polu tekstowym zapisuje formularz */}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
