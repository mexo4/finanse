import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Sparkles, Zap } from 'lucide-react'
import type { Template, Transaction, TransactionType } from '../db/types'
import { saveRecord, saveTransaction } from '../db/repo'
import { useData } from '../state/data'
import { getLastAccount, setLastAccount } from '../state/prefs'
import { addDays, isValidISODate, nowTime, todayISO } from '../lib/dates'
import { convertMinor, currencyDecimals, formatMoney, minorToInput, parseAmount } from '../lib/money'
import {
  autoCategory, matchesTemplate, sortTemplatesByUsage, templateUsage, titleSuggestions, type TitleSuggestion,
} from '../lib/automation'
import { templateToInitial, transactionToTemplate } from '../lib/templates'
import { CategoryPicker, categoryLabel } from './CategoryPicker'
import { errorMessage, Field, Modal, Segmented, useToast } from './ui'

export interface TxFormProps {
  /** Dane początkowe; z `id` = edycja */
  initial?: Partial<Transaction>
  onClose: () => void
  onSaved?: (t: Transaction) => void
  /** Formularz otwarty jako kopia istniejącej operacji */
  copy?: boolean
}

export function TxForm({ initial, onClose, onSaved, copy }: TxFormProps) {
  const { accounts, categories, fx, accountsById, transactions, templates, rules, categoriesById } = useData()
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
  // Kategoria wybrana ręcznie (lub z szablonu) nie jest nadpisywana automatycznie.
  const [categoryTouched, setCategoryTouched] = useState(!!initial?.categoryId)
  const [autoInfo, setAutoInfo] = useState<{ label: string; tags: string[] } | null>(null)
  const [showSuggest, setShowSuggest] = useState(false)
  const [saveAsTemplate, setSaveAsTemplate] = useState(false)
  const blurTimer = useRef<number | undefined>(undefined)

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
    if (cat && cat.kind !== t) {
      setCategoryId(null)
      setCategoryTouched(false)
    }
  }

  // Szablony (najczęściej używane najpierw) – tylko przy dodawaniu nowej operacji.
  const sortedTemplates = useMemo(() => {
    if (isEdit) return []
    return sortTemplatesByUsage(templates, templateUsage(templates, transactions, today))
  }, [isEdit, templates, transactions, today])

  function applyTemplate(tpl: Template) {
    const init = templateToInitial(tpl, accounts, getLastAccount())
    setType(tpl.type)
    if (init.accountId) setAccountId(init.accountId)
    if (init.toAccountId) setToAccountId(init.toAccountId)
    const acc2 = init.accountId ? accountsById.get(init.accountId) : acc
    setAmountText(tpl.amount ? minorToInput(tpl.amount, currencyDecimals(acc2?.currency ?? fx.baseCurrency)) : '')
    setCategoryId(init.categoryId ?? null)
    setCategoryTouched(true)
    setAutoInfo(null)
    setTitle(init.title ?? '')
    setNote(init.note ?? '')
    setTagsText((init.tags ?? []).join(', '))
    setError(null)
  }

  // Automatyczny dobór kategorii na podstawie tytułu (reguły, potem historia).
  useEffect(() => {
    if (categoryTouched || type === 'transfer') return
    const auto = autoCategory(rules, transactions, title, type)
    if (auto && categoriesById.has(auto.categoryId)) {
      setCategoryId(auto.categoryId)
      setAutoInfo({ label: auto.label, tags: auto.tags })
    } else if (autoInfo) {
      setCategoryId(null)
      setAutoInfo(null)
    }
  }, [title, type, categoryTouched, rules, transactions, categoriesById])

  const suggestions = useMemo(
    () => (showSuggest ? titleSuggestions(transactions, title, { type, limit: 5 }) : []),
    [showSuggest, transactions, title, type],
  )

  function pickSuggestion(s: TitleSuggestion) {
    setTitle(s.title)
    setShowSuggest(false)
    if (!categoryTouched && s.categoryId && s.type !== 'transfer') {
      setCategoryId(s.categoryId)
      setCategoryTouched(true)
      setAutoInfo(null)
    }
    if (!amountText.trim()) {
      const a = accountsById.get(s.accountId)
      setAmountText(minorToInput(s.amount, currencyDecimals(a?.currency ?? fx.baseCurrency)))
    }
    if (s.type === 'transfer' && s.toAccountId && accountsById.has(s.toAccountId)) {
      setAccountId(s.accountId)
      setToAccountId(s.toAccountId)
    }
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
    const tags = [
      ...new Set([
        ...tagsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        ...(autoInfo?.tags ?? []),
      ]),
    ].slice(0, 20)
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
      if (saveAsTemplate && !isEdit && !templates.some((tpl) => matchesTemplate(saved, tpl))) {
        const name = saved.title || (saved.type === 'transfer' ? 'Przelew' : categoryLabel(saved.categoryId, categoriesById))
        await saveRecord('templates', transactionToTemplate(saved, name, templates.length))
      }
      if (keep && !isEdit) {
        toast('Zapisano. Dodaj kolejną operację.')
        setAmountText('')
        setTitle('')
        setNote('')
        setTagsText('')
        setSaveAsTemplate(false)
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

  const heading = isEdit ? 'Edytuj operację' : copy ? 'Nowa operacja (kopia)' : 'Nowa operacja'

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
        {sortedTemplates.length > 0 && (
          <div className="tpl-strip" aria-label="Szablony">
            {sortedTemplates.map((tpl) => (
              <button key={tpl.id} type="button" className="chip tpl-chip" onClick={() => applyTemplate(tpl)} data-testid="tpl-chip">
                <Zap size={13} />
                <span className="ellipsis">{tpl.name}</span>
                {tpl.amount != null && (
                  <span className="faint">
                    {formatMoney(tpl.amount, accountsById.get(tpl.accountId ?? '')?.currency ?? fx.baseCurrency)}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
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
            <CategoryPicker
              kind={type}
              value={categoryId}
              onChange={(id) => {
                setCategoryId(id)
                setCategoryTouched(id != null)
                setAutoInfo(null)
              }}
              categories={categories}
            />
            {autoInfo && categoryId && (
              <div className="tiny muted row" style={{ gap: 6 }} data-testid="auto-category">
                <Sparkles size={13} className="accent" /> Kategoria „{categoryLabel(categoryId, categoriesById)}” dobrana automatycznie – {autoInfo.label}.
              </div>
            )}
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
          <div className="suggest-wrap">
            <input
              className="input"
              value={title}
              maxLength={120}
              onChange={(e) => {
                setTitle(e.target.value)
                setShowSuggest(true)
              }}
              onFocus={() => setShowSuggest(true)}
              onBlur={() => {
                blurTimer.current = window.setTimeout(() => setShowSuggest(false), 150)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && showSuggest && suggestions.length) {
                  e.stopPropagation()
                  setShowSuggest(false)
                }
              }}
              placeholder="np. Zakupy w Biedronce"
              autoComplete="off"
              data-testid="tx-title"
            />
            {suggestions.length > 0 && (
              <div className="suggest" role="listbox" aria-label="Podpowiedzi z historii">
                {suggestions.map((sg) => (
                  <button
                    key={sg.title}
                    type="button"
                    role="option"
                    aria-selected={false}
                    className="suggest-item"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      window.clearTimeout(blurTimer.current)
                      pickSuggestion(sg)
                    }}
                  >
                    <span className="grow ellipsis">{sg.title}</span>
                    <span className="tiny faint">
                      {sg.type !== 'transfer' && sg.categoryId ? `${categoryLabel(sg.categoryId, categoriesById)} · ` : ''}
                      {formatMoney(sg.amount, accountsById.get(sg.accountId)?.currency ?? fx.baseCurrency)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </Field>

        {!isEdit && (
          <label className="row small muted" style={{ gap: 8, cursor: 'pointer' }}>
            <input type="checkbox" checked={saveAsTemplate} onChange={(e) => setSaveAsTemplate(e.target.checked)} data-testid="save-as-template" />
            Zapamiętaj jako szablon (szybkie dodawanie na pulpicie)
          </label>
        )}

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
