import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, Inbox, Search, SlidersHorizontal, X } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { GroupedTxList } from '../components/TxList'
import { Empty, Field, Modal, Money } from '../components/ui'
import { useData } from '../state/data'
import type { TransactionType } from '../db/types'
import { filterTransactions, sortTransactions, txInBase, type SortKey, type TxFilter } from '../lib/finance'
import { formatDate, isValidISODate, rangeFor, todayISO } from '../lib/dates'
import { parseAmount } from '../lib/money'
import { transactionsToCsv } from '../lib/csv'
import { downloadText, stamp } from '../lib/download'
import { categoryLabel } from '../components/CategoryPicker'

const PAGE = 150

export default function Transactions() {
  const { transactions, accounts, categories, accountsById, categoriesById, fx, settings } = useData()
  const [params, setParams] = useSearchParams()
  const [showFilters, setShowFilters] = useState(false)
  const [limit, setLimit] = useState(PAGE)

  const q = params.get('q') ?? ''
  const types = (params.get('type')?.split(',').filter(Boolean) ?? []) as TransactionType[]
  const accIds = params.get('acc')?.split(',').filter(Boolean) ?? []
  const catIds = params.get('cat')?.split(',').filter(Boolean) ?? []
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const tag = params.get('tag') ?? ''
  const min = params.get('min') ?? ''
  const max = params.get('max') ?? ''
  const sort = (params.get('sort') as SortKey) || 'date-desc'

  function update(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
    setLimit(PAGE)
  }

  const filter: TxFilter = {
    search: q,
    types,
    accountIds: accIds,
    categoryIds: catIds,
    tag: tag || undefined,
    range: isValidISODate(from) && isValidISODate(to) ? { from, to } : undefined,
    minAmount: min ? (parseAmount(min) ?? undefined) : undefined,
    maxAmount: max ? (parseAmount(max) ?? undefined) : undefined,
  }

  const filtered = useMemo(
    () => sortTransactions(filterTransactions(transactions, filter, { accounts, categories }), sort),
    [transactions, accounts, categories, sort, params], // eslint-disable-line react-hooks/exhaustive-deps
  )

  const totals = useMemo(() => {
    let income = 0
    let expense = 0
    for (const t of filtered) {
      if (t.type === 'transfer') continue
      const v = txInBase(t, accountsById, fx) ?? 0
      if (t.type === 'income') income += v
      else expense += v
    }
    return { income, expense }
  }, [filtered, accountsById, fx])

  const activeChips: { label: string; clear: () => void }[] = []
  if (filter.range)
    activeChips.push({
      label: from === to ? formatDate(from, settings.dateFormat) : `${formatDate(from, settings.dateFormat)} – ${formatDate(to, settings.dateFormat)}`,
      clear: () => update({ from: null, to: null }),
    })
  for (const id of accIds) activeChips.push({ label: accountsById.get(id)?.name ?? 'Konto', clear: () => update({ acc: accIds.filter((x) => x !== id).join(',') }) })
  for (const id of catIds) activeChips.push({ label: categoryLabel(id, categoriesById), clear: () => update({ cat: catIds.filter((x) => x !== id).join(',') }) })
  if (tag) activeChips.push({ label: `#${tag}`, clear: () => update({ tag: null }) })
  if (min || max) activeChips.push({ label: `Kwota ${min || '0'} – ${max || '∞'}`, clear: () => update({ min: null, max: null }) })

  const allTags = useMemo(() => [...new Set(transactions.flatMap((t) => t.tags))].sort(), [transactions])
  const sortedCats = useMemo(
    () => categories.filter((c) => !c.archived).sort((a, b) => categoryLabel(a.id, categoriesById).localeCompare(categoryLabel(b.id, categoriesById), 'pl')),
    [categories, categoriesById],
  )

  function exportCsv() {
    downloadText(`transakcje_${stamp()}.csv`, transactionsToCsv(filtered, accounts, categories), 'text/csv;charset=utf-8')
  }

  const toggleType = (t: TransactionType) =>
    update({ type: (types.includes(t) ? types.filter((x) => x !== t) : [...types, t]).join(',') })

  return (
    <>
      <PageHeader
        title="Transakcje"
        actions={
          <button className="icon-btn" type="button" onClick={exportCsv} aria-label="Eksportuj widoczne do CSV" title="Eksportuj widoczne do CSV">
            <Download size={20} />
          </button>
        }
      />
      <div className="filters-bar">
        <label className="search">
          <Search size={17} />
          <input className="input" type="search" placeholder="Szukaj (tytuł, opis, kategoria, kwota)" value={q} onChange={(e) => update({ q: e.target.value })} aria-label="Szukaj" data-testid="tx-search" />
        </label>
        <button className="btn" type="button" onClick={() => setShowFilters(true)} aria-label="Filtry">
          <SlidersHorizontal size={18} /> <span className="desktop-only">Filtry</span>
        </button>
      </div>
      <div className="row wrap" style={{ marginBottom: 6, gap: 6 }}>
        {(['expense', 'income', 'transfer'] as const).map((t) => (
          <button key={t} type="button" className={`chip ${types.includes(t) ? 'on' : ''}`} onClick={() => toggleType(t)}>
            {t === 'expense' ? 'Wydatki' : t === 'income' ? 'Przychody' : 'Przelewy'}
          </button>
        ))}
        {activeChips.map((c) => (
          <button key={c.label} type="button" className="chip on" onClick={c.clear} aria-label={`Usuń filtr ${c.label}`}>
            {c.label} <X size={14} />
          </button>
        ))}
        <span className="grow" />
        <select className="input" style={{ width: 'auto', minHeight: 36, padding: '4px 34px 4px 10px', fontSize: 14 }} value={sort} onChange={(e) => update({ sort: e.target.value === 'date-desc' ? null : e.target.value })} aria-label="Sortowanie">
          <option value="date-desc">Najnowsze</option>
          <option value="date-asc">Najstarsze</option>
          <option value="amount-desc">Największe kwoty</option>
          <option value="amount-asc">Najmniejsze kwoty</option>
        </select>
      </div>
      <div className="row small muted" style={{ gap: 14, margin: '4px 4px 0' }}>
        <span>{filtered.length} operacji</span>
        <span>Przychody: <Money value={totals.income} currency={fx.baseCurrency} color="pos" /></span>
        <span>Wydatki: <Money value={totals.expense} currency={fx.baseCurrency} color="neg" /></span>
        <span data-testid="tx-net">Bilans: <Money value={totals.income - totals.expense} currency={fx.baseCurrency} color="auto" sign="always" /></span>
      </div>

      {filtered.length === 0 ? (
        <div className="card" style={{ marginTop: 14 }}>
          <Empty icon={<Inbox size={28} />} title="Brak operacji">
            <span className="small">Zmień filtry lub dodaj nową operację.</span>
          </Empty>
        </div>
      ) : (
        <>
          <GroupedTxList txs={filtered.slice(0, limit)} contextAccountId={accIds.length === 1 ? accIds[0] : undefined} />
          {filtered.length > limit && (
            <button className="btn block" type="button" style={{ marginTop: 14 }} onClick={() => setLimit((l) => l + PAGE)}>
              Pokaż więcej ({filtered.length - limit})
            </button>
          )}
        </>
      )}

      {showFilters && (
        <Modal
          title="Filtry"
          onClose={() => setShowFilters(false)}
          footer={
            <>
              <button className="btn" type="button" onClick={() => setParams(new URLSearchParams(), { replace: true })}>Wyczyść</button>
              <button className="btn primary" type="button" onClick={() => setShowFilters(false)}>Pokaż wyniki ({filtered.length})</button>
            </>
          }
        >
          <div className="stack">
            <div className="stack-sm">
              <span className="small muted">Okres</span>
              <div className="chips">
                {(['week', 'month', 'year'] as const).map((k) => {
                  const r = rangeFor(k, todayISO())
                  const on = from === r.from && to === r.to
                  return (
                    <button key={k} type="button" className={`chip ${on ? 'on' : ''}`} onClick={() => update(on ? { from: null, to: null } : { from: r.from, to: r.to })}>
                      {k === 'week' ? 'Ten tydzień' : k === 'month' ? 'Ten miesiąc' : 'Ten rok'}
                    </button>
                  )
                })}
              </div>
              <div className="form-grid">
                <Field label="Od"><input className="input" type="date" value={from} onChange={(e) => update({ from: e.target.value, to: to || e.target.value })} /></Field>
                <Field label="Do"><input className="input" type="date" value={to} onChange={(e) => update({ to: e.target.value, from: from || e.target.value })} /></Field>
              </div>
            </div>
            <div className="stack-sm">
              <span className="small muted">Konta</span>
              <div className="chips">
                {accounts.map((a) => (
                  <button key={a.id} type="button" className={`chip ${accIds.includes(a.id) ? 'on' : ''}`} onClick={() => update({ acc: (accIds.includes(a.id) ? accIds.filter((x) => x !== a.id) : [...accIds, a.id]).join(',') })}>
                    <span className="dot" style={{ background: a.color }} /> {a.name}
                  </button>
                ))}
              </div>
            </div>
            <Field label="Kategoria">
              <select className="input" value="" onChange={(e) => e.target.value && update({ cat: [...new Set([...catIds, e.target.value])].join(',') })}>
                <option value="">+ dodaj kategorię do filtra</option>
                {sortedCats.map((c) => (
                  <option key={c.id} value={c.id}>{c.kind === 'income' ? '↑ ' : '↓ '}{categoryLabel(c.id, categoriesById)}</option>
                ))}
              </select>
            </Field>
            <div className="form-grid">
              <Field label="Kwota od"><input className="input" inputMode="decimal" value={min} onChange={(e) => update({ min: e.target.value })} /></Field>
              <Field label="Kwota do"><input className="input" inputMode="decimal" value={max} onChange={(e) => update({ max: e.target.value })} /></Field>
            </div>
            {allTags.length > 0 && (
              <Field label="Oznaczenie">
                <select className="input" value={tag} onChange={(e) => update({ tag: e.target.value })}>
                  <option value="">Wszystkie</option>
                  {allTags.map((t) => <option key={t} value={t}>#{t}</option>)}
                </select>
              </Field>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
