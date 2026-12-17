import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Check, ChevronDown, ChevronRight, Coins, Eye, EyeOff, Inbox, Layers, Scale } from 'lucide-react'
import { PageHeader, useSync } from '../components/Layout'
import { PeriodPicker } from '../components/PeriodPicker'
import { CategoryDonut, TimeBars } from '../components/Charts'
import { GroupedTxList } from '../components/TxList'
import { DueConfirmations, UpcomingPayments } from '../components/RecurringWidgets'
import { CatIcon, Empty, Modal, Money, Switch } from '../components/ui'
import { useTxEditor } from '../components/TxEditor'
import { useData } from '../state/data'
import {
  useDashboardDefaultPeriod, useDashboardLayout, useDashboardScope, useHideBalance, usePeriod, useToday, type DashboardSection,
} from '../state/prefs'
import { byCategory, periodSummary, sortTransactions, timeSeries, totalBalance } from '../lib/finance'
import { budgetStatusesFor } from '../lib/budgets'
import { formatPercent } from '../lib/money'
import { txLink } from '../lib/links'
import { InstallHint } from '../components/InstallHint'
import { QuickAddCard } from '../components/QuickAdd'
import { QuickEntryBar } from '../components/QuickEntry'
import { GoalAdvice, GoalProgress, useGoalStatuses } from './Goals'
import { debtTotals } from '../lib/debts'
import type { Account } from '../db/types'
import { getSupabaseConfig } from '../sync/client'
import { layoutBlocks } from '../lib/dashboardLayout'
import { PinnedReports } from './CustomReports'

export default function Dashboard() {
  const data = useData()
  const { accounts, transactions, categories, fx, balances, budgets } = data
  const [defaultKind] = useDashboardDefaultPeriod()
  const [period, setPeriod] = usePeriod('dashboard', ['day', 'week', 'month', 'year'].includes(defaultKind) ? defaultKind : 'week')
  const [layout] = useDashboardLayout()
  const nav = useNavigate()
  const { openNew } = useTxEditor()
  const ctx = { accounts, categories, fx }
  const { range } = period
  const today = useToday()
  const [scope, setScope] = useDashboardScope()
  const [hidden, setHidden] = useHideBalance()
  const [picker, setPicker] = useState(false)
  // Wybrane konto (gdy zostało usunięte albo zarchiwizowane – wracamy do sumy).
  const scopeAcc = scope === 'sum' ? undefined : accounts.find((a) => a.id === scope && !a.archived && a.deleted !== 1)
  const accFilter = useMemo(() => (scopeAcc ? [scopeAcc.id] : undefined), [scopeAcc])

  const total = useMemo(() => totalBalance(accounts, balances, fx, { onlyIncluded: true }), [accounts, balances, fx])
  const all = useMemo(() => totalBalance(accounts, balances, fx), [accounts, balances, fx])
  const summary = useMemo(() => periodSummary(transactions, range, ctx, accFilter), [transactions, range, accounts, categories, fx, accFilter]) // eslint-disable-line react-hooks/exhaustive-deps
  const series = useMemo(() => timeSeries(transactions, range, ctx, { accountIds: accFilter }), [transactions, range, accounts, categories, fx, accFilter]) // eslint-disable-line react-hooks/exhaustive-deps
  const slices = useMemo(() => byCategory(transactions, 'expense', range, ctx, { accountIds: accFilter }), [transactions, range, accounts, categories, fx, accFilter]) // eslint-disable-line react-hooks/exhaustive-deps
  const recent = useMemo(
    () =>
      sortTransactions(
        scopeAcc ? transactions.filter((t) => t.accountId === scopeAcc.id || t.toAccountId === scopeAcc.id) : transactions,
      ).slice(0, 8),
    [transactions, scopeAcc],
  )
  const budgetList = useMemo(
    () => [
      ...budgetStatusesFor(budgets, 'month', today, transactions, categories, accounts, fx).slice(0, 4),
      ...budgetStatusesFor(budgets, 'week', today, transactions, categories, accounts, fx).slice(0, 3),
    ],
    [budgets, today, transactions, categories, accounts, fx],
  )
  const goalList = useGoalStatuses().slice(0, 3)
  const debtSum = useMemo(() => debtTotals(data.debts, today), [data.debts, today])
  const hasDemo = accounts.some((a) => a.id.startsWith('demo_'))

  if (!data.loaded) return null

  const sections: Record<DashboardSection, ReactNode> = {
    summary: (
      <Fragment key="summary">
        <div className="card hero span-5" data-testid="total-balance">
          <div className="row between">
            <button
              type="button"
              className="scope-btn"
              onClick={() => setPicker(true)}
              aria-haspopup="dialog"
              aria-label={`Widok salda: ${scopeAcc ? scopeAcc.name : 'Suma'}. Zmień`}
              data-testid="balance-scope"
            >
              {scopeAcc ? <CatIcon icon={scopeAcc.icon} color={scopeAcc.color} size={22} /> : <Layers size={16} />}
              <span className="ellipsis">{scopeAcc ? scopeAcc.name : 'Suma'}</span>
              <ChevronDown size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={hidden ? 'Pokaż saldo' : 'Ukryj saldo'}
              aria-pressed={hidden}
              onClick={() => setHidden(!hidden)}
              data-testid="toggle-balance"
            >
              {hidden ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <Link
            to={scopeAcc ? `/konta/${scopeAcc.id}` : '/konta'}
            className="big hero-amount"
            data-testid="hero-amount"
            aria-label={hidden ? 'Saldo ukryte – przejdź do kont' : undefined}
          >
            {hidden ? (
              <span className="masked">••••••</span>
            ) : scopeAcc ? (
              <Money value={balances.get(scopeAcc.id) ?? 0} currency={scopeAcc.currency} color={(balances.get(scopeAcc.id) ?? 0) < 0 ? 'neg' : 'none'} />
            ) : (
              <Money value={total.total} currency={fx.baseCurrency} />
            )}
          </Link>
          <Link to="/konta" className="row small muted" style={{ color: 'inherit' }} data-testid="all-accounts">
            <Coins size={15} />
            <span>Wszystkie konta: {hidden ? '•••' : <Money value={all.total} currency={fx.baseCurrency} />}</span>
            <ChevronRight size={14} />
          </Link>
          {!scopeAcc && total.missingRates.length > 0 && (
            <div className="tiny neg" style={{ marginTop: 6 }}>Brak kursu dla: {total.missingRates.join(', ')} – uzupełnij w Ustawieniach.</div>
          )}
        </div>

        <div className="grid-3 span-7" style={{ alignContent: 'stretch' }}>
          <button type="button" className="stat" onClick={() => nav(txLink({ range, type: 'income', acc: scopeAcc?.id }))} data-testid="stat-income">
            <span className="k"><ArrowUpRight size={14} className="pos" /> Przychody</span>
            <span className="v pos"><Money value={summary.income} currency={fx.baseCurrency} /></span>
          </button>
          <button type="button" className="stat" onClick={() => nav(txLink({ range, type: 'expense', acc: scopeAcc?.id }))} data-testid="stat-expense">
            <span className="k"><ArrowDownRight size={14} className="neg" /> Wydatki</span>
            <span className="v neg"><Money value={summary.expense} currency={fx.baseCurrency} /></span>
          </button>
          <button type="button" className="stat" onClick={() => nav(txLink({ range, acc: scopeAcc?.id }))} data-testid="stat-net">
            <span className="k"><Scale size={14} /> Bilans</span>
            <span className="v"><Money value={summary.net} currency={fx.baseCurrency} sign="always" color="auto" /></span>
          </button>
        </div>
      </Fragment>
    ),
    due: <DueConfirmations key="due" className="span-12" />,
    quick: <QuickAddCard key="quick" className="span-12" />,
    timeChart: (
        <div className="card">
          <div className="card-head">
            <h2>Wydatki w czasie{scopeAcc && <span className="muted small"> · {scopeAcc.name}</span>}</h2>
            <Link className="link" to="/raporty">Raporty</Link>
          </div>
          {summary.expense === 0 ? (
            <Empty icon={<Inbox size={28} />} title="Brak wydatków w tym okresie">
              <button className="btn sm" type="button" onClick={() => openNew()}>Dodaj operację</button>
            </Empty>
          ) : (
            <TimeBars
              data={series}
              series={['expense']}
              currency={fx.baseCurrency}
              ariaLabel="Wydatki w czasie"
              onSelect={(p) => nav(txLink({ range: { from: p.from, to: p.to }, type: 'expense', acc: scopeAcc?.id }))}
            />
          )}
        </div>
    ),
    categories: (
        <div className="card">
          <div className="card-head">
            <h2>Wydatki według kategorii{scopeAcc && <span className="muted small"> · {scopeAcc.name}</span>}</h2>
          </div>
          {slices.length === 0 ? (
            <p className="muted small">Brak danych w wybranym okresie.</p>
          ) : (
            <CategoryDonut
              slices={slices}
              total={summary.expense}
              currency={fx.baseCurrency}
              centerLabel="Wydatki"
              maxRows={6}
              onSelect={(s) => nav(txLink({ range, type: 'expense', acc: scopeAcc?.id, cat: s.categoryId === '__none' ? undefined : s.categoryId }))}
            />
          )}
        </div>
    ),
    recent: (
        <div>
          <div className="row between" style={{ margin: '4px 4px 0' }}>
            <h2 style={{ fontSize: 15 }}>Ostatnie operacje</h2>
            <Link className="small" to="/transakcje">Wszystkie</Link>
          </div>
          {recent.length === 0 ? (
            <div className="card" style={{ marginTop: 14 }}>
              <Empty icon={<Inbox size={28} />} title="Nie masz jeszcze żadnych operacji">
                <span className="small">Dodaj pierwszy wydatek lub przychód przyciskiem „+”.</span>
              </Empty>
            </div>
          ) : (
            <GroupedTxList txs={recent} contextAccountId={scopeAcc?.id} />
          )}
        </div>
    ),
    upcoming: <UpcomingPayments />,
    budgets: (
          <div className="card">
            <div className="card-head">
              <h2>Budżety</h2>
              <Link className="link" to="/budzety">Zarządzaj</Link>
            </div>
            {budgetList.length === 0 ? (
              <p className="muted small" style={{ margin: 0 }}>Nie ustawiono limitów. <Link to="/budzety">Dodaj budżet</Link></p>
            ) : (
              <div className="stack">
                {budgetList.map((b) => (
                  <div key={b.budget.id} className="stack-sm">
                    <div className="row between small">
                      <span className="ellipsis">{b.category?.name ?? 'Kategoria'}{b.period === 'week' && <span className="tiny faint"> · tydzień</span>}</span>
                      <span className="muted amount">
                        <Money value={b.spent} currency={fx.baseCurrency} /> / <Money value={b.limit} currency={fx.baseCurrency} />
                      </span>
                    </div>
                    <div className={`progress ${b.level === 'ok' ? '' : b.level}`} aria-label={`Wykorzystano ${formatPercent(b.percent, 0)}`}>
                      <div style={{ width: `${Math.min(100, b.percent)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
    ),
    quickEntry: <QuickEntryBar key="quickEntry" className="span-12" />,
    goals: (
          <div className="card">
            <div className="card-head">
              <h2>Cele oszczędnościowe</h2>
              <Link className="link" to="/cele">Wszystkie</Link>
            </div>
            {goalList.length === 0 ? (
              <p className="muted small" style={{ margin: 0 }}>Brak celów. <Link to="/cele">Dodaj cel</Link>, np. „Wakacje 3000 zł do czerwca”.</p>
            ) : (
              <div className="stack">
                {goalList.map((g) => (
                  <div key={g.goal.id} className="stack-sm" data-testid="dash-goal">
                    <div className="row small" style={{ gap: 8 }}>
                      <CatIcon icon={g.goal.icon} color={g.goal.color} size={24} />
                      <b className="ellipsis grow">{g.goal.name}</b>
                    </div>
                    <GoalProgress s={g} />
                    <GoalAdvice s={g} />
                  </div>
                ))}
              </div>
            )}
          </div>
    ),
    debts: (
          <div className="card">
            <div className="card-head">
              <h2>Długi i pożyczki</h2>
              <Link className="link" to="/dlugi">Szczegóły</Link>
            </div>
            {debtSum.owedToMe.size === 0 && debtSum.iOwe.size === 0 ? (
              <p className="muted small" style={{ margin: 0 }}>Brak otwartych pożyczek. <Link to="/dlugi">Dodaj</Link></p>
            ) : (
              <div className="stack-sm small">
                <div className="row between"><span>Inni są mi winni</span><span>{[...debtSum.owedToMe].map(([c, v]) => <Money key={c} value={v} currency={c} color="pos" />)}{debtSum.owedToMe.size === 0 && '—'}</span></div>
                <div className="row between"><span>Ja jestem winien</span><span>{[...debtSum.iOwe].map(([c, v]) => <Money key={c} value={v} currency={c} color="neg" />)}{debtSum.iOwe.size === 0 && '—'}</span></div>
                {debtSum.overdue > 0 && <span className="badge neg"><AlertTriangle size={13} /> Po terminie: {debtSum.overdue}</span>}
              </div>
            )}
          </div>
    ),
    reports: data.reports.some((r) => r.pinned) ? (
      <div key="reports" className="span-12 grid-2" data-testid="dash-reports">
        <PinnedReports />
      </div>
    ) : null,
  }
  const visible = layout.order.filter((id) => !layout.hidden.includes(id))

  return (
    <>
      <PageHeader title="Pulpit" />
      <InstallHint />
      {hasDemo && (
        <div className="banner warn-box">
          <span>Wyświetlasz <b>dane demonstracyjne</b>. Możesz je usunąć w Ustawieniach → Dane.</span>
        </div>
      )}
      <SyncWarning />
      <PeriodPicker value={period} onChange={setPeriod} />

      <div className="dash-grid">
        {layoutBlocks(visible).map((b) =>
          b.full ? (
            <Fragment key={b.ids.join('+')}>{b.ids.map((id) => sections[id])}</Fragment>
          ) : (
            <Fragment key={b.ids.join('+')}>
              <div className={`dash-col ${b.right.length ? 'span-7' : 'span-12'}`}>{b.ids.map((id) => <Fragment key={id}>{sections[id]}</Fragment>)}</div>
              {b.right.length > 0 && (
                <div className="dash-col span-5">{b.right.map((id) => <Fragment key={id}>{sections[id]}</Fragment>)}</div>
              )}
            </Fragment>
          ),
        )}
        {visible.length === 0 && (
          <div className="card span-12">
            <Empty title="Wszystkie sekcje pulpitu są ukryte">
              <Link className="btn sm" to="/ustawienia">Ustawienia pulpitu</Link>
            </Empty>
          </div>
        )}
      </div>
      {picker && (
        <ScopePicker
          accounts={accounts}
          balances={balances}
          includedTotal={total.total}
          baseCurrency={fx.baseCurrency}
          value={scopeAcc ? scopeAcc.id : 'sum'}
          hidden={hidden}
          onHidden={setHidden}
          onPick={(v) => {
            setScope(v)
            setPicker(false)
          }}
          onClose={() => setPicker(false)}
        />
      )}
    </>
  )
}

/** Okno „Wybierz konto”: suma kont wliczanych do salda albo pojedyncze konto. */
function ScopePicker({
  accounts, balances, includedTotal, baseCurrency, value, hidden, onHidden, onPick, onClose,
}: {
  accounts: Account[]
  balances: Map<string, number>
  includedTotal: number
  baseCurrency: string
  value: string
  hidden: boolean
  onHidden: (v: boolean) => void
  onPick: (v: string) => void
  onClose: () => void
}) {
  const active = accounts.filter((a) => !a.archived && a.deleted !== 1)
  return (
    <Modal title="Wybierz konto" onClose={onClose}>
      <div className="scope-list" role="radiogroup" aria-label="Widok salda na pulpicie">
        <button
          type="button"
          role="radio"
          aria-checked={value === 'sum'}
          className={`scope-item ${value === 'sum' ? 'on' : ''}`}
          onClick={() => onPick('sum')}
          data-testid="scope-sum"
        >
          <span className="scope-icon"><Layers size={20} /></span>
          <span className="grow">
            <span className="name">Suma</span>
            <span className="tiny faint">Konta wliczane do salda</span>
          </span>
          <span className="bal">{hidden ? '•••' : <Money value={includedTotal} currency={baseCurrency} />}</span>
          {value === 'sum' && <Check size={18} className="accent" />}
        </button>
        {active.map((a) => {
          const bal = balances.get(a.id) ?? 0
          return (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={value === a.id}
              className={`scope-item ${value === a.id ? 'on' : ''}`}
              onClick={() => onPick(a.id)}
              data-testid="scope-account"
            >
              <CatIcon icon={a.icon} color={a.color} size={36} />
              <span className="grow">
                <span className="name ellipsis">{a.name}</span>
                {!a.includeInTotal && <span className="tiny faint">Nie wliczane do sumy</span>}
              </span>
              <span className="bal">{hidden ? '•••' : <Money value={bal} currency={a.currency} color={bal < 0 ? 'neg' : 'none'} />}</span>
              {value === a.id && <Check size={18} className="accent" />}
            </button>
          )
        })}
      </div>
      <label className="setting-row scope-hide">
        <span className="grow">Ukryj saldo na pulpicie</span>
        <Switch checked={hidden} onChange={onHidden} label="Ukryj saldo na pulpicie" />
      </label>
    </Modal>
  )
}

/** Widoczne ostrzeżenie, gdy synchronizacja nie działa – inaczej brak danych z innego urządzenia byłby niezrozumiały. */
function SyncWarning() {
  const s = useSync()
  if (!getSupabaseConfig()) return null
  let text: string | null = null
  if (s.status === 'signed-out') text = 'Nie jesteś zalogowany na tym urządzeniu – operacje z innych urządzeń nie są pobierane.'
  else if (s.status === 'error') text = s.error ?? 'Błąd synchronizacji.'
  else if (s.status === 'blocked') text = 'Synchronizacja wstrzymana: dane na urządzeniu należą do innego konta.'
  if (!text) return null
  return (
    <Link to="/synchronizacja" className="banner warn-box sync-warning" data-testid="sync-warning">
      <AlertTriangle size={18} />
      <span className="grow">{text}</span>
      <ChevronRight size={16} />
    </Link>
  )
}
