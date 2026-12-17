import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeftRight, BookA, CalendarDays, ChartColumn, ChevronRight, Copy, FileText, FileUp, HandCoins, History, Palette, PiggyBank, Repeat, Shuffle, TrendingUp, Wand2, Zap } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { CumulativeArea } from '../components/Charts'
import { categoryLabel } from '../components/CategoryPicker'
import { Field, Money, Segmented, useConfirm, useToast } from '../components/ui'
import { useTxEditor } from '../components/TxEditor'
import { useData } from '../state/data'
import type { CategoryKind, Transaction } from '../db/types'
import { db } from '../db/db'
import { deleteRecord, putMany, saveRecord } from '../db/repo'
import { createSnapshot } from '../db/backup'
import { findDuplicates, forecastBalance, suggestRecurring, type RecurringSuggestion } from '../lib/automation'
import { addDays, formatDate, shortDay, todayISO } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { frequencyText } from './Recurring'

const DUP_IGNORE_KEY = 'finanse.duplicates.ignored'

function loadIgnored(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(DUP_IGNORE_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

export default function Advanced() {
  const { templates, rules, reports, words } = useData()
  const tools = [
    { to: '/moje-raporty', icon: ChartColumn, title: 'Moje raporty', sub: `${reports.length} własnych raportów – dowolne wykresy, porównanie okresów, Excel/CSV` },
    { to: '/historia', icon: History, title: 'Historia zmian', sub: 'Każda edycja i usunięcie operacji – z cofaniem' },
    { to: '/slownik', icon: BookA, title: 'Słownik szybkiego wpisu', sub: `${words.length} skrótów i słów – np. „b” = Biedronka + Jedzenie` },
    { to: '/wyglad', icon: Palette, title: 'Wygląd i menu', sub: 'Tło, kształty, czcionka, gęstość, własne nazwy i kolejność menu' },
    { to: '/cele', icon: PiggyBank, title: 'Cele oszczędnościowe', sub: 'Postęp, termin i sugerowana kwota miesięczna' },
    { to: '/dlugi', icon: HandCoins, title: 'Długi i pożyczki', sub: 'Kto, ile, do kiedy – ze spłatami częściowymi' },
    { to: '/kalendarz', icon: CalendarDays, title: 'Kalendarz', sub: 'Wydatki każdego dnia i nadchodzące płatności' },
    { to: '/raport', icon: FileText, title: 'Raport miesięczny / roczny', sub: 'Do druku lub PDF, z porównaniem do poprzedniego roku' },
    { to: '/szablony', icon: Zap, title: 'Szablony operacji', sub: `${templates.length} szablonów – dodawanie jednym dotknięciem` },
    { to: '/reguly', icon: Wand2, title: 'Reguły kategoryzacji', sub: `${rules.length} reguł – kategoria dobierana z tytułu` },
    { to: '/przeplywy', icon: ArrowLeftRight, title: 'Przepływy kont', sub: 'Ile wpłaciłeś i wypłaciłeś z każdego konta w okresie' },
    { to: '/import', icon: FileUp, title: 'Import wyciągu z banku', sub: 'Plik CSV z bankowości internetowej' },
    { to: '/cykliczne', icon: Repeat, title: 'Regularne płatności', sub: 'Abonamenty, pensja, kieszonkowe' },
  ]
  return (
    <>
      <PageHeader title="Zaawansowane" />
      <div className="card flush list">
        {tools.map(({ to, icon: Icon, title, sub }) => (
          <Link key={to} to={to} className="list-item" style={{ color: 'inherit' }}>
            <span className="cat-icon" style={{ width: 38, height: 38, background: 'var(--surface-3)', color: 'var(--accent)' }}>
              <Icon size={19} />
            </span>
            <span className="grow" style={{ minWidth: 0 }}>
              <span className="title">{title}</span>
              <span className="tiny muted" style={{ display: 'block' }}>{sub}</span>
            </span>
            <ChevronRight size={18} className="faint" />
          </Link>
        ))}
      </div>
      <div className="grid-2" style={{ marginTop: 14 }}>
        <ForecastCard />
        <RecurringDetector />
        <DuplicatesCard />
        <BulkRecategorize />
      </div>
    </>
  )
}

/* ---------------- Prognoza salda ---------------- */

function ForecastCard() {
  const { accounts, balances, transactions, recurring, fx } = useData()
  const [horizon, setHorizon] = useState<'month' | '30' | '90'>('month')
  const today = todayISO()
  const f = useMemo(
    () =>
      forecastBalance({
        accounts, balances, transactions, recurring, fx, today,
        endDate: horizon === 'month' ? undefined : addDays(today, Number(horizon)),
      }),
    [accounts, balances, transactions, recurring, fx, today, horizon],
  )
  const data = f.points.map((p) => ({ label: shortDay(p.date), balance: p.balance }))
  return (
    <div className="card stack" data-testid="forecast">
      <div className="card-head">
        <h2><TrendingUp size={16} className="accent" style={{ verticalAlign: -2 }} /> Prognoza salda</h2>
      </div>
      <Segmented
        value={horizon}
        onChange={setHorizon}
        options={[
          { value: 'month', label: 'Koniec miesiąca' },
          { value: '30', label: '30 dni' },
          { value: '90', label: '90 dni' },
        ]}
      />
      <div className="row between">
        <div>
          <div className="tiny muted">Dziś</div>
          <b><Money value={f.start} currency={fx.baseCurrency} /></b>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="tiny muted">{formatDate(f.endDate)}</div>
          <b className={f.end < 0 ? 'neg' : ''} data-testid="forecast-end"><Money value={f.end} currency={fx.baseCurrency} /></b>
        </div>
      </div>
      {data.length > 1 && <CumulativeArea data={data} dataKey="balance" currency={fx.baseCurrency} name="Prognoza" ariaLabel="Prognoza salda" />}
      <div className="tiny muted">
        Kont wliczanych do sumy. Uwzględnia {f.recurringCount} zaplanowanych płatności cyklicznych (
        {formatMoney(f.recurringNet, fx.baseCurrency, { sign: 'always' })}) oraz średni dzienny wynik pozostałych operacji
        z ostatnich 90 dni: przychody {formatMoney(f.dailyIncome, fx.baseCurrency)}, wydatki {formatMoney(f.dailyExpense, fx.baseCurrency)}.
        To szacunek, nie gwarancja.
        {f.missingRates && ' Brakuje kursów niektórych walut – uzupełnij je w Ustawieniach.'}
      </div>
    </div>
  )
}

/* ---------------- Wykrywanie płatności cyklicznych ---------------- */

function RecurringDetector() {
  const { transactions, recurring, accountsById, categoriesById, fx, settings } = useData()
  const toast = useToast()
  const today = todayISO()
  const list = useMemo(() => suggestRecurring(transactions, recurring, today), [transactions, recurring, today])

  async function create(s: RecurringSuggestion) {
    await saveRecord('recurring', {
      title: s.title,
      type: s.type,
      amount: s.amount,
      accountId: s.accountId,
      toAccountId: s.type === 'transfer' ? s.toAccountId : null,
      toAmount: null,
      categoryId: s.type === 'transfer' ? null : s.categoryId,
      frequency: s.frequency,
      interval: s.interval,
      startDate: s.nextDate < today ? today : s.nextDate,
      endDate: null,
      nextIndex: 0,
      paused: false,
      mode: 'confirm',
      note: '',
    })
    toast(`Dodano płatność cykliczną „${s.title}” (z potwierdzeniem)`)
  }

  return (
    <div className="card stack" data-testid="recurring-detector">
      <div className="card-head">
        <h2><Repeat size={16} className="accent" style={{ verticalAlign: -2 }} /> Wykryte powtarzające się operacje</h2>
      </div>
      {list.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>
          Nie znaleziono regularnych operacji, które nie są jeszcze płatnościami cyklicznymi. Analiza szuka operacji
          o tym samym tytule powtarzających się co tydzień, co 2 tygodnie, co miesiąc lub co rok.
        </p>
      ) : (
        <div className="list">
          {list.map((s) => (
            <div key={`${s.type}|${s.title}`} className="list-item">
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="title ellipsis">{s.title}</div>
                <div className="tiny muted">
                  {frequencyText(s)} · {s.count}× · {s.type === 'transfer' ? 'przelew' : categoryLabel(s.categoryId, categoriesById)} ·
                  następna ok. {formatDate(s.nextDate, settings.dateFormat)}
                </div>
              </div>
              <span className="amount small">{formatMoney(s.amount, accountsById.get(s.accountId)?.currency ?? fx.baseCurrency)}</span>
              <button className="btn sm" type="button" onClick={() => void create(s)}>Dodaj</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------------- Duplikaty ---------------- */

function DuplicatesCard() {
  const { transactions, accountsById, fx, settings } = useData()
  const { openDetail } = useTxEditor()
  const confirm = useConfirm()
  const [ignored, setIgnored] = useState(loadIgnored)
  const groups = useMemo(() => findDuplicates(transactions, ignored), [transactions, ignored])

  function ignore(key: string) {
    const next = new Set(ignored)
    next.add(key)
    localStorage.setItem(DUP_IGNORE_KEY, JSON.stringify([...next].slice(-500)))
    setIgnored(next)
  }

  async function remove(t: Transaction) {
    const ok = await confirm({ title: 'Usunąć tę operację?', message: `${t.title || 'Bez tytułu'} – ${formatDate(t.date, settings.dateFormat)}`, confirmLabel: 'Usuń', danger: true })
    if (ok) await deleteRecord('transactions', t.id)
  }

  return (
    <div className="card stack" data-testid="duplicates">
      <div className="card-head">
        <h2><Copy size={16} className="accent" style={{ verticalAlign: -2 }} /> Możliwe duplikaty</h2>
      </div>
      {groups.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>Brak podejrzanych powtórzeń (ta sama kwota i konto w ciągu jednego dnia).</p>
      ) : (
        groups.slice(0, 20).map((g) => (
          <div key={g.key} className="dup-group">
            {g.items.map((t) => (
              <div key={t.id} className="row" style={{ gap: 8 }}>
                <button type="button" className="link-btn grow ellipsis small" style={{ textAlign: 'left' }} onClick={() => openDetail(t.id)}>
                  {formatDate(t.date, settings.dateFormat)} · {t.title || 'Bez tytułu'}
                </button>
                <span className="amount small">{formatMoney(t.amount, accountsById.get(t.accountId)?.currency ?? fx.baseCurrency)}</span>
                <button className="btn sm ghost" type="button" onClick={() => void remove(t)}>Usuń</button>
              </div>
            ))}
            <button className="btn sm ghost" type="button" onClick={() => ignore(g.key)} style={{ alignSelf: 'flex-start' }}>
              To nie duplikat
            </button>
          </div>
        ))
      )}
    </div>
  )
}

/* ---------------- Zbiorcza zmiana kategorii ---------------- */

function BulkRecategorize() {
  const { categories, transactions, categoriesById } = useData()
  const confirm = useConfirm()
  const toast = useToast()
  const [kind, setKind] = useState<CategoryKind>('expense')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [archiveFrom, setArchiveFrom] = useState(false)
  const options = categories.filter((c) => c.kind === kind && !c.archived)
  const ordered = options
    .filter((c) => !c.parentId)
    .flatMap((root) => [root, ...options.filter((c) => c.parentId === root.id)])
  const affected = useMemo(
    () => transactions.filter((t) => t.type === kind && (from === '__none' ? !t.categoryId : from && t.categoryId === from)),
    [transactions, kind, from],
  )

  async function run() {
    if (!to || !from || from === to) return
    const ok = await confirm({
      title: `Przenieść ${affected.length} operacji?`,
      message: `Do kategorii „${categoryLabel(to, categoriesById)}”. Przed zmianą tworzona jest kopia zapasowa.`,
      confirmLabel: 'Przenieś',
    })
    if (!ok) return
    await createSnapshot('Przed zbiorczą zmianą kategorii')
    const now = Date.now()
    const ids = affected.map((t) => t.id)
    const current = (await db.transactions.bulkGet(ids)).filter((t): t is Transaction => !!t && t.deleted !== 1)
    await putMany('transactions', current.map((t) => ({ ...t, categoryId: to, updatedAt: Math.max(now, t.updatedAt + 1) })))
    if (archiveFrom && from !== '__none') {
      const c = categoriesById.get(from)
      if (c) {
        const { createdAt: _c, updatedAt: _u, deleted: _d, dirty: _x, ...rest } = c
        await saveRecord('categories', { ...rest, archived: true })
      }
    }
    toast(`Przeniesiono ${current.length} operacji`)
    setFrom('')
  }

  const label = (id: string) => {
    const c = categoriesById.get(id)
    return c?.parentId ? `  › ${c.name}` : c?.name ?? ''
  }

  return (
    <div className="card stack" data-testid="bulk-recategorize">
      <div className="card-head">
        <h2><Shuffle size={16} className="accent" style={{ verticalAlign: -2 }} /> Zbiorcza zmiana kategorii</h2>
      </div>
      <p className="small muted" style={{ margin: 0 }}>Przenieś wszystkie operacje z jednej kategorii do innej (np. przy łączeniu kategorii).</p>
      <Segmented
        value={kind}
        onChange={(k) => { setKind(k); setFrom(''); setTo('') }}
        options={[{ value: 'expense', label: 'Wydatki' }, { value: 'income', label: 'Przychody' }]}
      />
      <div className="form-grid">
        <Field label="Z kategorii">
          <select className="input" value={from} onChange={(e) => setFrom(e.target.value)} data-testid="bulk-from">
            <option value="">— wybierz —</option>
            <option value="__none">Bez kategorii</option>
            {ordered.map((c) => <option key={c.id} value={c.id}>{label(c.id)}</option>)}
          </select>
        </Field>
        <Field label="Do kategorii">
          <select className="input" value={to} onChange={(e) => setTo(e.target.value)} data-testid="bulk-to">
            <option value="">— wybierz —</option>
            {ordered.filter((c) => c.id !== from).map((c) => <option key={c.id} value={c.id}>{label(c.id)}</option>)}
          </select>
        </Field>
      </div>
      {from && from !== '__none' && (
        <label className="row small muted" style={{ gap: 8 }}>
          <input type="checkbox" checked={archiveFrom} onChange={(e) => setArchiveFrom(e.target.checked)} />
          Potem zarchiwizuj kategorię źródłową
        </label>
      )}
      <button className="btn" type="button" disabled={!from || !to || !affected.length} onClick={() => void run()} data-testid="bulk-run">
        Przenieś {from ? affected.length : ''} operacji
      </button>
    </div>
  )
}
