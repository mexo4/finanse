import { useState, type FormEvent } from 'react'
import { BookA, Pencil, Plus, Trash2 } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { Empty, errorMessage, Field, Modal, Segmented, Switch, useConfirm, useToast } from '../components/ui'
import { categoryLabel } from '../components/CategoryPicker'
import { QuickEntryPreview, useQuickEntryParser } from '../components/QuickEntry'
import { useData } from '../state/data'
import type { QuickWord, TransactionType } from '../db/types'
import { deleteRecord, saveRecord, type Draft } from '../db/repo'
import { currencyDecimals, formatMoney, minorToInput, parseAmount } from '../lib/money'

const KIND_LABELS: Record<QuickWord['kind'], string> = { shortcut: 'Skróty', account: 'Słowa kont', category: 'Słowa kategorii' }

function strip(w: QuickWord): Draft<QuickWord> {
  const { createdAt: _c, updatedAt: _u, deleted: _d, dirty: _y, ...rest } = w
  return rest
}

export default function WordsPage() {
  const { words, accountsById, categoriesById, settings } = useData()
  const [form, setForm] = useState<{ w?: QuickWord; kind: QuickWord['kind'] } | null>(null)
  const [test, setTest] = useState('')
  const parsed = useQuickEntryParser(test)
  const toast = useToast()
  const confirm = useConfirm()

  async function toggle(w: QuickWord) {
    await saveRecord('words', { ...strip(w), enabled: !w.enabled })
  }
  async function remove(w: QuickWord) {
    if (!(await confirm({ title: `Usunąć „${w.word}”?`, confirmLabel: 'Usuń', danger: true }))) return
    await deleteRecord('words', w.id)
    toast('Usunięto')
  }

  const describe = (w: QuickWord) => {
    const parts: string[] = []
    if (w.kind === 'account') return `= konto ${accountsById.get(w.accountId ?? '')?.name ?? '(usunięte)'}`
    if (w.kind === 'category') return `= kategoria ${w.categoryId ? categoryLabel(w.categoryId, categoriesById) : '?'}`
    if (w.title) parts.push(`„${w.title}”`)
    if (w.type) parts.push(w.type === 'income' ? 'przychód' : w.type === 'transfer' ? 'przelew' : 'wydatek')
    if (w.categoryId) parts.push(categoryLabel(w.categoryId, categoriesById))
    if (w.amount) parts.push(formatMoney(w.amount, settings.baseCurrency))
    if (w.accountId) parts.push(`z ${accountsById.get(w.accountId)?.name ?? '?'}`)
    if (w.toAccountId) parts.push(`na ${accountsById.get(w.toAccountId)?.name ?? '?'}`)
    if (w.tags.length) parts.push(w.tags.map((t) => `#${t}`).join(' '))
    return `= ${parts.join(' · ') || '(pusty skrót)'}`
  }

  return (
    <>
      <PageHeader
        title="Słownik szybkiego wpisu"
        actions={<button className="btn primary sm" type="button" onClick={() => setForm({ kind: 'shortcut' })} data-testid="add-word"><Plus size={17} /> Słowo</button>}
      />
      <div className="card stack-sm" style={{ marginBottom: 14 }}>
        <Field label="Wypróbuj" hint="Wpisz tak jak w szybkim wpisie – podgląd pokazuje, co zostanie rozpoznane (nic nie jest zapisywane).">
          <input className="input" value={test} onChange={(e) => setTest(e.target.value)} placeholder="np. b 45,20" data-testid="word-test" />
        </Field>
        {test.trim() && (
          <>
            <QuickEntryPreview r={parsed} />
            {parsed.hints.length > 0 && <span className="tiny faint">Rozpoznano: {parsed.hints.join(', ')}</span>}
          </>
        )}
      </div>

      {(['shortcut', 'account', 'category'] as const).map((kind) => {
        const list = words.filter((w) => w.kind === kind)
        return (
          <div key={kind} className="card" style={{ marginBottom: 14 }}>
            <div className="card-head">
              <h2>{KIND_LABELS[kind]}</h2>
              <button className="btn sm ghost" type="button" onClick={() => setForm({ kind })}><Plus size={15} /> Dodaj</button>
            </div>
            {list.length === 0 ? (
              <p className="small muted" style={{ margin: 0 }}>
                {kind === 'shortcut' && 'Np. „b” = Biedronka + Jedzenie, „kawa” = 12 zł + Kawiarnie, „pal” = Paliwo z karty.'}
                {kind === 'account' && 'Np. „mb” = mBank, „got” = Gotówka – działa także z „z …” i „na …”.'}
                {kind === 'category' && 'Np. „żarcie” = Jedzenie, „apteka” = Zdrowie.'}
              </p>
            ) : (
              <div className="list">
                {list.map((w) => (
                  <div key={w.id} className={`list-item ${w.enabled ? '' : 'dimmed'}`} data-testid="word-row">
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="title"><code className="word-chip">{w.word}</code></div>
                      <div className="sub ellipsis">{describe(w)}</div>
                    </div>
                    <Switch checked={w.enabled} onChange={() => void toggle(w)} label="" />
                    <button className="icon-btn" type="button" onClick={() => setForm({ w, kind: w.kind })} aria-label={`Edytuj ${w.word}`}><Pencil size={16} /></button>
                    <button className="icon-btn" type="button" onClick={() => void remove(w)} aria-label={`Usuń ${w.word}`}><Trash2 size={16} /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}

      <div className="card">
        <Empty icon={<BookA size={24} />} title="Słowa wbudowane">
          <span className="small" style={{ textAlign: 'left' }}>
            Kwota: <code>8</code>, <code>45,20</code>, <code>+3000</code> (przychód) · daty: <code>dziś</code>, <code>wczoraj</code>, <code>przedwczoraj</code>, <code>jutro</code>, <code>12.05</code> ·
            rodzaj: <code>przychód</code>, <code>wydatek</code>, <code>przelew</code> · konta: <code>z mbank</code>, <code>na oszczędności</code> · tagi: <code>#wakacje</code>.
            Nazwy szablonów, kategorii i kont działają automatycznie.
          </span>
        </Empty>
      </div>
      {form && <WordForm w={form.w} kind={form.kind} onClose={() => setForm(null)} />}
    </>
  )
}

function WordForm({ w, kind: initialKind, onClose }: { w?: QuickWord; kind: QuickWord['kind']; onClose: () => void }) {
  const { accounts, categories, categoriesById, words, settings } = useData()
  const toast = useToast()
  const dec = currencyDecimals(settings.baseCurrency)
  const [kind, setKind] = useState<QuickWord['kind']>(w?.kind ?? initialKind)
  const [word, setWord] = useState(w?.word ?? '')
  const [title, setTitle] = useState(w?.title ?? '')
  const [type, setType] = useState<TransactionType | ''>(w?.type ?? '')
  const [categoryId, setCategoryId] = useState(w?.categoryId ?? '')
  const [accountId, setAccountId] = useState(w?.accountId ?? '')
  const [toAccountId, setToAccountId] = useState(w?.toAccountId ?? '')
  const [amount, setAmount] = useState(w?.amount ? minorToInput(w.amount, dec) : '')
  const [tags, setTags] = useState((w?.tags ?? []).join(' '))
  const [error, setError] = useState<string | null>(null)
  const cats = categories
    .filter((c) => !c.archived && (!type || type === 'transfer' || c.kind === type))
    .sort((a, b) => categoryLabel(a.id, categoriesById).localeCompare(categoryLabel(b.id, categoriesById), 'pl'))
  const activeAccounts = accounts.filter((a) => !a.archived)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const norm = word.trim().toLowerCase()
    if (words.some((x) => x.id !== w?.id && x.word.toLowerCase() === norm && x.kind === kind)) return setError('Takie słowo już istnieje.')
    const amt = amount.trim() ? parseAmount(amount, dec) : null
    if (amount.trim() && (amt == null || amt <= 0)) return setError('Nieprawidłowa kwota.')
    try {
      await saveRecord('words', {
        id: w?.id,
        kind,
        word: word.trim(),
        title: kind === 'shortcut' ? title.trim() : '',
        type: kind === 'shortcut' && type ? type : null,
        categoryId: kind === 'account' ? null : categoryId || null,
        accountId: kind === 'category' ? null : accountId || null,
        toAccountId: kind === 'shortcut' && type === 'transfer' ? toAccountId || null : null,
        amount: kind === 'shortcut' ? amt : null,
        tags: kind === 'shortcut' ? tags.split(/[\s,]+/).map((t) => t.replace(/^#/, '').toLowerCase()).filter(Boolean).slice(0, 20) : [],
        enabled: w?.enabled ?? true,
      })
      toast('Zapisano słowo')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <Modal
      title={w ? `Edytuj „${w.word}”` : 'Nowe słowo'}
      onClose={onClose}
      footer={<button className="btn primary" type="submit" form="word-form" data-testid="word-save">Zapisz</button>}
    >
      <form id="word-form" className="stack" onSubmit={submit} noValidate>
        {!w && (
          <Segmented
            value={kind}
            onChange={setKind}
            options={[{ value: 'shortcut', label: 'Skrót' }, { value: 'account', label: 'Konto' }, { value: 'category', label: 'Kategoria' }]}
          />
        )}
        <Field label="Słowo (bez spacji)" hint="Wielkość liter i polskie znaki nie mają znaczenia.">
          <input className="input" value={word} onChange={(e) => setWord(e.target.value.replace(/\s/g, ''))} maxLength={40} data-autofocus data-testid="word-word" />
        </Field>
        {kind === 'shortcut' && (
          <>
            <Field label="Opis operacji">
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="np. Biedronka" data-testid="word-title" />
            </Field>
            <div className="grid-2 tight">
              <Field label="Rodzaj">
                <select className="input" value={type} onChange={(e) => setType(e.target.value as TransactionType | '')}>
                  <option value="">bez zmian (wydatek)</option>
                  <option value="expense">Wydatek</option>
                  <option value="income">Przychód</option>
                  <option value="transfer">Przelew</option>
                </select>
              </Field>
              <Field label={`Kwota domyślna (${settings.baseCurrency})`}>
                <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="opcjonalnie" />
              </Field>
            </div>
          </>
        )}
        {kind !== 'account' && type !== 'transfer' && (
          <Field label="Kategoria">
            <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} data-testid="word-category">
              <option value="">{kind === 'category' ? 'wybierz…' : 'bez zmian'}</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{categoryLabel(c.id, categoriesById)}</option>)}
            </select>
          </Field>
        )}
        {kind !== 'category' && (
          <Field label={kind === 'account' ? 'Konto' : type === 'transfer' ? 'Z konta' : 'Konto'}>
            <select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)} data-testid="word-account">
              <option value="">{kind === 'account' ? 'wybierz…' : 'ostatnio używane'}</option>
              {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        )}
        {kind === 'shortcut' && type === 'transfer' && (
          <Field label="Na konto">
            <select className="input" value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
              <option value="">wybierz…</option>
              {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        )}
        {kind === 'shortcut' && (
          <Field label="Tagi (oddzielone spacją)">
            <input className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="np. zakupy dom" />
          </Field>
        )}
        {error && <div className="error-box" role="alert">{error}</div>}
      </form>
    </Modal>
  )
}
