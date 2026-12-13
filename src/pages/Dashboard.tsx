import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowDownRight, ArrowUpRight, Coins, Inbox, Scale } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { PeriodPicker } from '../components/PeriodPicker'
import { CategoryDonut, TimeBars } from '../components/Charts'
import { GroupedTxList } from '../components/TxList'
import { DueConfirmations, UpcomingPayments } from '../components/RecurringWidgets'
import { Empty, Money } from '../components/ui'
import { useTxEditor } from '../components/TxEditor'
import { useData } from '../state/data'
import { usePeriod } from '../state/prefs'
import { byCategory, periodSummary, sortTransactions, timeSeries, totalBalance } from '../lib/finance'
import { budgetStatuses } from '../lib/budgets'
import { monthKey, todayISO } from '../lib/dates'
import { formatPercent } from '../lib/money'
import { txLink } from '../lib/links'
import { InstallHint } from '../components/InstallHint'
import { QuickAddCard } from '../components/QuickAdd'

export default function Dashboard() {
  const data = useData()
  const { accounts, transactions, categories, fx, balances, budgets } = data
  const [period, setPeriod] = usePeriod('dashboard', 'week')
  const nav = useNavigate()
  const { openNew } = useTxEditor()
  const ctx = { accounts, categories, fx }
  const { range } = period

  const total = useMemo(() => totalBalance(accounts, balances, fx, { onlyIncluded: true }), [accounts, balances, fx])
  const all = useMemo(() => totalBalance(accounts, balances, fx), [accounts, balances, fx])
  const summary = useMemo(() => periodSummary(transactions, range, ctx), [transactions, range, accounts, categories, fx])
  const series = useMemo(() => timeSeries(transactions, range, ctx), [transactions, range, accounts, categories, fx])
  const slices = useMemo(() => byCategory(transactions, 'expense', range, ctx), [transactions, range, accounts, categories, fx])
  const recent = useMemo(() => sortTransactions(transactions).slice(0, 8), [transactions])
  const month = monthKey(todayISO())
  const budgetList = useMemo(
    () => budgetStatuses(budgets, month, transactions, categories, accounts, fx).slice(0, 4),
    [budgets, month, transactions, categories, accounts, fx],
  )
  const hasDemo = accounts.some((a) => a.id.startsWith('demo_'))

  if (!data.loaded) return null

  return (
    <>
      <PageHeader title="Pulpit" />
      <InstallHint />
      {hasDemo && (
        <div className="banner warn-box">
          Wyświetlasz <b>dane demonstracyjne</b>. Możesz je usunąć w Ustawieniach → Dane.
        </div>
      )}
      <PeriodPicker value={period} onChange={setPeriod} />

      <div className="dash-grid">
        <Link to="/konta" className="card hero span-5" style={{ color: 'inherit' }} data-testid="total-balance">
          <div className="label">Saldo kont</div>
          <div className="big"><Money value={total.total} currency={fx.baseCurrency} /></div>
          <div className="row small muted">
            <Coins size={15} />
            <span>Wszystkie konta: <Money value={all.total} currency={fx.baseCurrency} /></span>
          </div>
          {total.missingRates.length > 0 && (
            <div className="tiny neg" style={{ marginTop: 6 }}>Brak kursu dla: {total.missingRates.join(', ')} – uzupełnij w Ustawieniach.</div>
          )}
        </Link>

        <div className="grid-3 span-7" style={{ alignContent: 'stretch' }}>
          <button type="button" className="stat" onClick={() => nav(txLink({ range, type: 'income' }))} data-testid="stat-income">
            <span className="k"><ArrowUpRight size={14} className="pos" /> Przychody</span>
            <span className="v pos"><Money value={summary.income} currency={fx.baseCurrency} /></span>
          </button>
          <button type="button" className="stat" onClick={() => nav(txLink({ range, type: 'expense' }))} data-testid="stat-expense">
            <span className="k"><ArrowDownRight size={14} className="neg" /> Wydatki</span>
            <span className="v neg"><Money value={summary.expense} currency={fx.baseCurrency} /></span>
          </button>
          <button type="button" className="stat" onClick={() => nav(txLink({ range }))} data-testid="stat-net">
            <span className="k"><Scale size={14} /> Bilans</span>
            <span className="v"><Money value={summary.net} currency={fx.baseCurrency} sign="always" color="auto" /></span>
          </button>
        </div>

        <DueConfirmations className="span-12" />

        <QuickAddCard className="span-12" />

        <div className="card span-7">
          <div className="card-head">
            <h2>Wydatki w czasie</h2>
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
              onSelect={(p) => nav(txLink({ range: { from: p.from, to: p.to }, type: 'expense' }))}
            />
          )}
        </div>

        <div className="card span-5">
          <div className="card-head">
            <h2>Wydatki według kategorii</h2>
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
              onSelect={(s) => nav(txLink({ range, type: 'expense', cat: s.categoryId === '__none' ? undefined : s.categoryId }))}
            />
          )}
        </div>

        <div className="span-7">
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
            <GroupedTxList txs={recent} />
          )}
        </div>

        <div className="span-5 stack">
          <UpcomingPayments />
          <div className="card">
            <div className="card-head">
              <h2>Budżety w tym miesiącu</h2>
              <Link className="link" to="/budzety">Zarządzaj</Link>
            </div>
            {budgetList.length === 0 ? (
              <p className="muted small" style={{ margin: 0 }}>Nie ustawiono limitów. <Link to="/budzety">Dodaj budżet</Link></p>
            ) : (
              <div className="stack">
                {budgetList.map((b) => (
                  <div key={b.budget.id} className="stack-sm">
                    <div className="row between small">
                      <span className="ellipsis">{b.category?.name ?? 'Kategoria'}</span>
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
        </div>
      </div>
    </>
  )
}
