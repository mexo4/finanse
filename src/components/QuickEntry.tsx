import { Link } from 'react-router-dom'
import { useMemo, useState, type FormEvent } from 'react'
import { ArrowRight, Pencil, Sparkles } from 'lucide-react'
import { useData } from '../state/data'
import { getLastAccount, setLastAccount, useToday } from '../state/prefs'
import { parseQuickEntry, type QuickEntryResult } from '../lib/quickEntry'
import { deleteRecord, saveTransaction } from '../db/repo'
import { formatDate, nowTime, todayISO } from '../lib/dates'
import { categoryLabel } from './CategoryPicker'
import { useTxEditor } from './TxEditor'
import { errorMessage, Money, useToast } from './ui'

const TYPE_LABEL = { expense: 'Wydatek', income: 'Przychód', transfer: 'Przelew' } as const

/** Wynik szybkiego wpisu → dane początkowe formularza operacji. */
export function quickToInitial(r: QuickEntryResult) {
  return {
    type: r.type,
    amount: r.amount ?? undefined,
    title: r.title,
    categoryId: r.categoryId,
    accountId: r.accountId ?? undefined,
    toAccountId: r.toAccountId,
    date: r.date,
    tags: r.tags,
  }
}

export function useQuickEntryParser(text: string) {
  const { accounts, categories, templates, rules, transactions, words } = useData()
  const today = useToday()
  return useMemo(
    () => parseQuickEntry(text, { accounts, categories, templates, rules, history: transactions, today, lastAccountId: getLastAccount(), words }),
    [text, accounts, categories, templates, rules, transactions, today, words],
  )
}

/** Zapisuje rozpoznaną operację (z możliwością cofnięcia); przy brakach otwiera formularz. */
export function useQuickEntrySave() {
  const { openNew } = useTxEditor()
  const toast = useToast()
  return async (r: QuickEntryResult): Promise<boolean> => {
    if (r.error || r.amount === null || !r.accountId) {
      openNew(quickToInitial(r))
      return false
    }
    try {
      const saved = await saveTransaction({
        type: r.type,
        amount: r.amount,
        accountId: r.accountId,
        toAccountId: r.type === 'transfer' ? r.toAccountId : null,
        toAmount: null,
        categoryId: r.type === 'transfer' ? null : r.categoryId,
        date: r.date,
        time: r.date === todayISO() ? nowTime() : null,
        title: r.title,
        note: '',
        tags: r.tags,
        recurringId: null,
      })
      setLastAccount(saved.accountId)
      toast(`Dodano: ${r.title || TYPE_LABEL[r.type]}`, {
        action: { label: 'Cofnij', onClick: () => void deleteRecord('transactions', saved.id) },
      })
      return true
    } catch (e) {
      toast(errorMessage(e), { kind: 'error' })
      openNew(quickToInitial(r))
      return false
    }
  }
}

/** Podgląd tego, co zostanie zapisane. */
export function QuickEntryPreview({ r }: { r: QuickEntryResult }) {
  const { accountsById, categoriesById, settings } = useData()
  const acc = r.accountId ? accountsById.get(r.accountId) : undefined
  const to = r.toAccountId ? accountsById.get(r.toAccountId) : undefined
  return (
    <div className="qe-preview" data-testid="qe-preview" aria-live="polite">
      <span className={`badge ${r.type === 'income' ? 'pos' : r.type === 'expense' ? 'neg' : ''}`}>{TYPE_LABEL[r.type]}</span>
      {r.amount !== null && (
        <b className="amount">
          <Money value={r.amount} currency={acc?.currency ?? settings.baseCurrency} />
        </b>
      )}
      {r.title && <span className="ellipsis">„{r.title}”</span>}
      {r.type !== 'transfer' && (
        <span className="muted">{r.categoryId ? categoryLabel(r.categoryId, categoriesById) : 'bez kategorii'}</span>
      )}
      <span className="muted">
        {acc?.name ?? '—'}
        {r.type === 'transfer' && <> → {to?.name ?? '?'}</>}
      </span>
      <span className="muted">{formatDate(r.date, settings.dateFormat)}</span>
      {r.tags.map((t) => <span key={t} className="muted">#{t}</span>)}
    </div>
  )
}

/** Pole szybkiego wpisu z podglądem; Enter zapisuje, ołówek otwiera pełny formularz. */
export function QuickEntryBar({ className = '', autoFocus }: { className?: string; autoFocus?: boolean }) {
  const [text, setText] = useState('')
  const r = useQuickEntryParser(text)
  const save = useQuickEntrySave()
  const { openNew } = useTxEditor()

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    if (await save(r)) setText('')
  }
  return (
    <form className={`card qe ${className}`} onSubmit={submit} data-testid="quick-entry">
      <div className="qe-row">
        <Sparkles size={18} className="accent" aria-hidden />
        <input
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Szybki wpis: „bus 8”, „biedronka 45,20 jedzenie”, „+3000 pensja”"
          aria-label="Szybki wpis operacji tekstem"
          enterKeyHint="done"
          autoComplete="off"
          autoFocus={autoFocus}
          data-testid="quick-entry-input"
        />
        <button
          className="icon-btn"
          type="button"
          aria-label="Otwórz w formularzu"
          title="Otwórz w formularzu"
          disabled={!text.trim()}
          onClick={() => {
            openNew(quickToInitial(r))
            setText('')
          }}
        >
          <Pencil size={17} />
        </button>
        <button className="btn primary sm" type="submit" disabled={!text.trim()} data-testid="quick-entry-save">
          <ArrowRight size={16} /> Dodaj
        </button>
      </div>
      {text.trim() && (
        <>
          <QuickEntryPreview r={r} />
          {r.error ? (
            <span className="tiny neg">{r.error} Enter otworzy formularz.</span>
          ) : (
            r.hints.length > 0 && <span className="tiny faint">Rozpoznano: {r.hints.join(', ')}</span>
          )}
        </>
      )}
      {!text.trim() && (
        <Link className="tiny" to="/slownik" style={{ alignSelf: 'flex-start' }} data-testid="qe-words-link">Własne skróty i słowa (np. „b” = Biedronka + Jedzenie)</Link>
      )}
    </form>
  )
}
