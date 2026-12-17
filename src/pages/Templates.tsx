import { useMemo, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, Link2, Pencil, Plus, Trash2, Zap } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { CategoryPicker, categoryLabel } from '../components/CategoryPicker'
import { TemplateIcon, useTemplateActions } from '../components/QuickAdd'
import { Empty, errorMessage, Field, Modal, Segmented, useConfirm, useToast } from '../components/ui'
import { useData } from '../state/data'
import type { Template, TransactionType } from '../db/types'
import { deleteRecord, saveRecord } from '../db/repo'
import { suggestTemplates, templateUsage } from '../lib/automation'
import { currencyDecimals, formatMoney, minorToInput, parseAmount } from '../lib/money'
import { todayISO } from '../lib/dates'

export default function TemplatesPage() {
  const { templates, transactions, accountsById, categoriesById, fx } = useData()
  const [form, setForm] = useState<{ tpl?: Template; preset?: Partial<Template> } | null>(null)
  const { openForm, addNow } = useTemplateActions()
  const confirm = useConfirm()
  const toast = useToast()
  const today = todayISO()
  const usage = useMemo(() => templateUsage(templates, transactions, today), [templates, transactions, today])
  const suggestions = useMemo(() => suggestTemplates(transactions, templates, today), [transactions, templates, today])

  async function copyLink(tpl: Template) {
    const url = `${location.origin}${import.meta.env.BASE_URL}#/dodaj?szablon=${encodeURIComponent(tpl.id)}`
    try {
      await navigator.clipboard.writeText(url)
      toast('Skopiowano link skrótu do schowka')
    } catch {
      window.prompt('Skopiuj link skrótu:', url)
    }
  }

  async function move(tpl: Template, dir: -1 | 1) {
    const list = [...templates]
    const i = list.findIndex((t) => t.id === tpl.id)
    const j = i + dir
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    // Zapisujemy tylko szablony, których pozycja się zmieniła.
    for (let k = 0; k < list.length; k++) {
      if (list[k].sortOrder !== k) {
        const { createdAt: _c, updatedAt: _u, deleted: _d, dirty: _x, ...rest } = list[k]
        await saveRecord('templates', { ...rest, sortOrder: k })
      }
    }
  }

  async function remove(tpl: Template) {
    const ok = await confirm({
      title: `Usunąć szablon „${tpl.name}”?`,
      message: 'Wcześniej dodane operacje pozostaną bez zmian.',
      confirmLabel: 'Usuń',
      danger: true,
    })
    if (!ok) return
    await deleteRecord('templates', tpl.id)
    toast('Usunięto szablon')
  }

  return (
    <>
      <PageHeader
        title="Szablony operacji"
        actions={
          <button className="btn primary sm" type="button" onClick={() => setForm({})} data-testid="tpl-new">
            <Plus size={16} /> Nowy
          </button>
        }
      />
      <p className="muted small" style={{ marginTop: 0 }}>
        Szablon to operacja, którą powtarzasz nieregularnie – np. „Bus Legnica–Lubin 8 zł” albo przelew, którego kwota
        czasem się zmienia. Na pulpicie dotknięcie kafelka dodaje operację od razu, a ołówek pozwala zmienić kwotę.
        Szablony są też dostępne na górze formularza nowej operacji.
      </p>

      {templates.length === 0 ? (
        <div className="card">
          <Empty icon={<Zap size={28} />} title="Nie masz jeszcze szablonów">
            <button className="btn sm primary" type="button" onClick={() => setForm({})}>Dodaj szablon</button>
          </Empty>
        </div>
      ) : (
        <div className="card flush list">
          {templates.map((tpl, i) => {
            const cur = accountsById.get(tpl.accountId ?? '')?.currency ?? fx.baseCurrency
            const sub =
              tpl.type === 'transfer'
                ? `${accountsById.get(tpl.accountId ?? '')?.name ?? 'ostatnie konto'} → ${accountsById.get(tpl.toAccountId ?? '')?.name ?? '?'}`
                : `${categoryLabel(tpl.categoryId, categoriesById)} · ${accountsById.get(tpl.accountId ?? '')?.name ?? 'ostatnio używane konto'}`
            return (
              <div key={tpl.id} className="list-item" data-testid="tpl-row">
                <TemplateIcon tpl={tpl} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="title ellipsis">{tpl.name}</div>
                  <div className="tiny muted ellipsis">
                    {sub} · użyto {usage.get(tpl.id) ?? 0}× w 90 dni
                  </div>
                </div>
                <span className={`amount ${tpl.type === 'income' ? 'pos' : tpl.type === 'expense' ? 'neg' : ''}`}>
                  {tpl.amount != null ? formatMoney(tpl.amount, cur) : '—'}
                </span>
                <div className="row" style={{ gap: 2 }}>
                  <button className="icon-btn" type="button" onClick={() => void addNow(tpl)} aria-label={`Dodaj teraz: ${tpl.name}`} title="Dodaj teraz">
                    <Zap size={16} />
                  </button>
                  <button className="icon-btn desktop-only" type="button" onClick={() => openForm(tpl)} aria-label="Dodaj ze zmianą kwoty" title="Dodaj ze zmianą kwoty">
                    <ArrowRight size={16} />
                  </button>
                  <button className="icon-btn" type="button" onClick={() => void copyLink(tpl)} aria-label={`Kopiuj link skrótu: ${tpl.name}`} title="Kopiuj link skrótu (zakładka, skrót na pulpicie)">
                    <Link2 size={16} />
                  </button>
                  <button className="icon-btn" type="button" onClick={() => void move(tpl, -1)} disabled={i === 0} aria-label="Przesuń wyżej">
                    <ArrowUp size={16} />
                  </button>
                  <button className="icon-btn" type="button" onClick={() => void move(tpl, 1)} disabled={i === templates.length - 1} aria-label="Przesuń niżej">
                    <ArrowDown size={16} />
                  </button>
                  <button className="icon-btn" type="button" onClick={() => setForm({ tpl })} aria-label={`Edytuj ${tpl.name}`}>
                    <Pencil size={16} />
                  </button>
                  <button className="icon-btn" type="button" onClick={() => void remove(tpl)} aria-label={`Usuń ${tpl.name}`}>
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {suggestions.length > 0 && (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="card-head">
            <h2>Sugestie z historii</h2>
          </div>
          <p className="small muted" style={{ marginTop: 0 }}>Operacje wpisane ręcznie co najmniej 3 razy w ostatnich 4 miesiącach.</p>
          <div className="list">
            {suggestions.map((sg) => (
              <div key={`${sg.type}|${sg.title}`} className="list-item">
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="title ellipsis">{sg.title}</div>
                  <div className="tiny muted">
                    {sg.type === 'transfer' ? 'Przelew' : categoryLabel(sg.categoryId, categoriesById)} · {sg.count}× ·{' '}
                    {formatMoney(sg.amount, accountsById.get(sg.accountId)?.currency ?? fx.baseCurrency)}
                  </div>
                </div>
                <button
                  className="btn sm"
                  type="button"
                  onClick={() =>
                    setForm({
                      preset: {
                        name: sg.title.slice(0, 60),
                        type: sg.type,
                        amount: sg.amount,
                        accountId: sg.accountId,
                        toAccountId: sg.toAccountId,
                        categoryId: sg.categoryId,
                        title: sg.title,
                      },
                    })
                  }
                >
                  <Plus size={15} /> Utwórz
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-head"><h2>Skróty</h2></div>
        <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
          <li><b>W aplikacji:</b> przytrzymaj przycisk „+” na dolnym pasku — pojawi się menu z wydatkiem, przychodem, przelewem, szybkim wpisem i szablonami.</li>
          <li><b>Android, Windows, Chrome OS:</b> przytrzymaj (lub kliknij prawym) ikonę zainstalowanej aplikacji — są tam skróty „Dodaj wydatek”, „Dodaj przychód”, „Szybki wpis” i „Kalendarz”.</li>
          <li><b>iPhone:</b> iOS nie pokazuje skrótów po przytrzymaniu ikony aplikacji dodanej do ekranu początkowego — to ograniczenie systemu. Użyj przytrzymania „+” w aplikacji.</li>
          <li><b>Link szablonu</b> (ikona łańcucha) otwiera formularz z tym szablonem — możesz go dodać do zakładek.</li>
        </ul>
      </div>

      {form && <TemplateForm tpl={form.tpl} preset={form.preset} onClose={() => setForm(null)} />}
    </>
  )
}

export function TemplateForm({ tpl, preset, onClose }: { tpl?: Template; preset?: Partial<Template>; onClose: () => void }) {
  const { accounts, categories, templates, accountsById, fx } = useData()
  const toast = useToast()
  const src = tpl ?? preset ?? {}
  const active = accounts.filter((a) => !a.archived || a.id === src.accountId || a.id === src.toAccountId)
  const [type, setType] = useState<TransactionType>(src.type ?? 'expense')
  const [name, setName] = useState(src.name ?? '')
  const [accountId, setAccountId] = useState(src.accountId ?? '')
  const [toAccountId, setToAccountId] = useState(src.toAccountId ?? '')
  const cur = accountsById.get(accountId)?.currency ?? fx.baseCurrency
  const [amountText, setAmountText] = useState(src.amount ? minorToInput(src.amount, currencyDecimals(cur)) : '')
  const [categoryId, setCategoryId] = useState<string | null>(src.categoryId ?? null)
  const [title, setTitle] = useState(src.title ?? '')
  const [note, setNote] = useState(src.note ?? '')
  const [tagsText, setTagsText] = useState((src.tags ?? []).join(', '))
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    let amount: number | null = null
    if (amountText.trim()) {
      amount = parseAmount(amountText, currencyDecimals(cur))
      if (amount == null || amount <= 0) return setError('Podaj prawidłową kwotę albo zostaw pole puste (kwota podawana za każdym razem).')
    }
    if (type === 'transfer' && !toAccountId) return setError('Wybierz konto docelowe przelewu.')
    if (type === 'transfer' && toAccountId === accountId) return setError('Konta przelewu muszą być różne.')
    try {
      await saveRecord('templates', {
        id: tpl?.id,
        name: name.trim() || title.trim(),
        type,
        amount,
        accountId: accountId || null,
        toAccountId: type === 'transfer' ? toAccountId || null : null,
        categoryId: type === 'transfer' ? null : categoryId,
        title: title.trim(),
        note: note.trim(),
        tags: tagsText.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20),
        sortOrder: tpl?.sortOrder ?? templates.length,
      })
      toast(tpl ? 'Zapisano szablon' : 'Dodano szablon')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <Modal
      title={tpl ? 'Edytuj szablon' : 'Nowy szablon'}
      onClose={onClose}
      footer={<button className="btn primary" type="submit" form="tpl-form" data-testid="tpl-save">Zapisz</button>}
    >
      <form id="tpl-form" className="stack" onSubmit={submit} noValidate>
        <Field label="Nazwa (na kafelku)">
          <input className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="np. Bus Legnica–Lubin" data-autofocus data-testid="tpl-name" />
        </Field>
        <Segmented
          className="type"
          ariaLabel="Rodzaj operacji"
          value={type}
          onChange={(t) => {
            setType(t)
            const c = categoryId ? categories.find((x) => x.id === categoryId) : undefined
            if (c && c.kind !== t) setCategoryId(null)
          }}
          options={[
            { value: 'expense', label: 'Wydatek', className: 'expense' },
            { value: 'income', label: 'Przychód', className: 'income' },
            { value: 'transfer', label: 'Przelew', className: 'transfer' },
          ]}
        />
        <Field label="Domyślna kwota" hint="Zostaw puste, jeśli kwota za każdym razem jest inna – wtedy aplikacja o nią zapyta.">
          <input className="input" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder={`np. 8,00 ${cur}`} data-testid="tpl-amount" />
        </Field>
        {type === 'transfer' ? (
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <Field label="Z konta" className="grow">
              <select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">Ostatnio używane</option>
                {active.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
              </select>
            </Field>
            <ArrowRight size={18} style={{ marginBottom: 13, flex: 'none' }} className="faint" />
            <Field label="Na konto" className="grow">
              <select className="input" value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
                <option value="">— wybierz —</option>
                {active.filter((a) => a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
              </select>
            </Field>
          </div>
        ) : (
          <>
            <CategoryPicker kind={type} value={categoryId} onChange={setCategoryId} categories={categories} />
            <Field label="Konto">
              <select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)} data-testid="tpl-account">
                <option value="">Ostatnio używane</option>
                {active.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
              </select>
            </Field>
          </>
        )}
        <Field label="Tytuł operacji" hint="Puste = taki sam jak nazwa szablonu.">
          <input className="input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder={name || 'np. Bilet autobusowy'} />
        </Field>
        <details className="more" open={!!(note || tagsText)}>
          <summary>Opis i oznaczenia</summary>
          <div className="stack" style={{ marginTop: 8 }}>
            <Field label="Opis">
              <textarea className="input" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Field label="Oznaczenia (oddzielone przecinkami)">
              <input className="input" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
            </Field>
          </div>
        </details>
        {error && <div className="error-box" role="alert">{error}</div>}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
