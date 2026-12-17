import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, TrendingDown, TrendingUp } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { PeriodPicker } from '../components/PeriodPicker'
import { CategoryDonut, CumulativeArea, TimeBars } from '../components/Charts'
import { TxRow } from '../components/TxList'
import { Money, Segmented } from '../components/ui'
import { useData } from '../state/data'
import { usePeriod } from '../state/prefs'
import {
  balanceHistory, byCategory, compare, dailyAverage, periodSummary, timeSeries, topTransactions,
} from '../lib/finance'
import { previousRange, rangeLabel, todayISO } from '../lib/dates'
import { formatPercent } from '../lib/money'
import { txLink } from '../lib/links'

type Tab = 'expense' | 'income' | 'flow'

export default function Reports() {
  const { accounts, categories, transactions, fx, categoriesById } = useData()
  const [period, setPeriod] = usePeriod('reports', 'month')
  const [tab, setTab] = useState<Tab>('expense')
  const [accIds, setAccIds] = useState<string[]>([])
  const [drill, setDrill] = useState<string | null>(null)
  const nav = useNavigate()
  const today = todayISO()
  const { range, kind } = period
  const prev = previousRange(kind, range)
  const ctx = { accounts, categories, fx }
  const accFilter = accIds.length ? accIds : undefined

  const cur = useMemo(() => periodSummary(transactions, range, ctx, accFilter), [transactions, range, accounts, categories, fx, accIds]) // eslint-disable-line react-hooks/exhaustive-deps
  const before = useMemo(() => periodSummary(transactions, prev, ctx, accFilter), [transactions, prev.from, prev.to, accounts, categories, fx, accIds]) // eslint-disable-line react-hooks/exhaustive-deps
  const series = useMemo(() => timeSeries(transactions, range, ctx, { accountIds: accFilter }), [transactions, range, accounts, categories, fx, accIds]) // eslint-disable-line react-hooks/exhaustive-deps

  const k = tab === 'income' ? 'income' : 'expense'
  const slices = useMemo(
    () => byCategory(transactions, k, range, ctx, { accountIds: accFilter, parentId: drill ?? undefined }),
    [transactions, k, range, accounts, categories, fx, accIds, drill], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const top = useMemo(() => topTransactions(transactions, k, range, ctx, 8, accFilter), [transactions, k, range, accounts, categories, fx, accIds]) // eslint-disable-line react-hooks/exhaustive-deps
  const balanceSeries = useMemo(() => {
    if (tab !== 'flow') return []
    const accs = accounts.filter((a) => (accIds.length ? accIds.includes(a.id) : a.includeInTotal && !a.archived))
    const to = range.to > today ? today : range.to
    return range.from <= to ? balanceHistory(accs, transactions, { from: range.from, to }, fx) : []
  }, [tab, accounts, accIds, transactions, range, today, fx])

  const total = tab === 'income' ? cur.income : cur.expense
  const cmp = compare(total, tab === 'income' ? before.income : before.expense)
  const drillCat = drill ? categoriesById.get(drill) : undefined
  const sliceTotal = slices.reduce((s, x) => s + x.amount, 0)

  function changeTab(t: Tab) {
    setTab(t)
    setDrill(null)
  }

  const goodChange = tab === 'income' ? (cmp.diff >= 0) : (cmp.diff <= 0)

  return (
    <>
      <PageHeader title="Wykresy i raporty" />
      <PeriodPicker value={period} onChange={setPeriod} />
      <div className="row wrap" style={{ gap: 6, marginBottom: 12 }}>
        <button type="button" className={`chip ${accIds.length === 0 ? 'on' : ''}`} onClick={() => setAccIds([])}>Wszystkie konta</button>
        {accounts.filter((a) => !a.archived).map((a) => (
          <button key={a.id} type="button" className={`chip ${accIds.includes(a.id) ? 'on' : ''}`} onClick={() => setAccIds((l) => (l.includes(a.id) ? l.filter((x) => x !== a.id) : [...l, a.id]))}>
            <span className="dot" style={{ background: a.color }} /> {a.name}
          </button>
        ))}
      </div>
      <Segmented
        value={tab}
        onChange={changeTab}
        options={[
          { value: 'expense', label: 'Wydatki' },
          { value: 'income', label: 'Przychody' },
          { value: 'flow', label: 'Przepływy' },
        ]}
      />

      {tab !== 'flow' ? (
        <div className="dash-grid" style={{ marginTop: 14 }}>
          <div className="grid-3 span-12" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
            <div className="stat" style={{ cursor: 'default' }}>
              <span className="k">{tab === 'income' ? 'Przychody' : 'Wydatki'}</span>
              <span className={`v ${tab === 'income' ? 'pos' : 'neg'}`}><Money value={total} currency={fx.baseCurrency} /></span>
            </div>
            <div className="stat" style={{ cursor: 'default' }}>
              <span className="k">vs {rangeLabel(kind, prev, today).toLowerCase()}</span>
              <span className="v">
                <Money value={cmp.diff} currency={fx.baseCurrency} sign="always" />
              </span>
              <span className={`kpi-change ${goodChange ? 'pos' : 'neg'}`}>
                {cmp.diff >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}{' '}
                {cmp.changePct == null ? 'brak danych z poprzedniego okresu' : formatPercent(cmp.changePct, 0)}
              </span>
            </div>
            <div className="stat" style={{ cursor: 'default' }} data-testid="reports-net">
              <span className="k">Bilans (przychody − wydatki)</span>
              <span className="v"><Money value={cur.income - cur.expense} currency={fx.baseCurrency} color="auto" sign="always" /></span>
            </div>
            <div className="stat" style={{ cursor: 'default' }}>
              <span className="k">Średnio dziennie</span>
              <span className="v"><Money value={dailyAverage(total, range, today)} currency={fx.baseCurrency} /></span>
            </div>
            <div className="stat" style={{ cursor: 'default' }}>
              <span className="k">Liczba operacji</span>
              <span className="v">{slices.reduce((s, x) => s + x.count, 0)}</span>
            </div>
          </div>

          <div className="card span-5">
            <div className="card-head">
              <h2 className="row">
                {drill && (
                  <button className="icon-btn" type="button" aria-label="Wróć do kategorii głównych" onClick={() => setDrill(null)} style={{ width: 32, height: 32 }}>
                    <ArrowLeft size={17} />
                  </button>
                )}
                {drillCat ? drillCat.name : 'Struktura według kategorii'}
              </h2>
            </div>
            {slices.length === 0 ? (
              <p className="muted small">Brak danych w wybranym okresie.</p>
            ) : (
              <CategoryDonut
                slices={slices}
                total={sliceTotal}
                currency={fx.baseCurrency}
                centerLabel={tab === 'income' ? 'Przychody' : 'Wydatki'}
                onSelect={(s) => {
                  const hasChildren = !drill && categories.some((c) => c.parentId === s.categoryId)
                  if (hasChildren) setDrill(s.categoryId)
                  else nav(txLink({ range, type: k, cat: s.categoryId === '__none' ? undefined : s.categoryId, acc: accIds.join(',') || undefined }))
                }}
              />
            )}
            {!drill && slices.length > 0 && <p className="tiny faint" style={{ marginBottom: 0 }}>Kliknij kategorię z podkategoriami, aby zobaczyć ich podział.</p>}
          </div>

          <div className="card span-7">
            <div className="card-head"><h2>Zmiany w czasie</h2></div>
            <TimeBars
              data={series}
              series={[k]}
              currency={fx.baseCurrency}
              tall
              ariaLabel={`${tab === 'income' ? 'Przychody' : 'Wydatki'} w czasie`}
              onSelect={(p) => nav(txLink({ range: { from: p.from, to: p.to }, type: k, acc: accIds.join(',') || undefined }))}
            />
          </div>

          <div className="card flush span-12">
            <div className="card-head" style={{ padding: '14px 16px 0' }}><h2>Największe {tab === 'income' ? 'przychody' : 'wydatki'}</h2></div>
            {top.length === 0 ? (
              <p className="muted small" style={{ padding: '0 16px 8px' }}>Brak operacji.</p>
            ) : (
              <div className="list">{top.map((t) => <TxRow key={t.id} t={t} showDate />)}</div>
            )}
          </div>
        </div>
      ) : (
        <div className="dash-grid" style={{ marginTop: 14 }}>
          <div className="card span-12">
            <div className="card-head"><h2>Porównanie z poprzednim okresem</h2></div>
            <table className="table">
              <thead>
                <tr><th></th><th className="r">{rangeLabel(kind, range, today)}</th><th className="r">{rangeLabel(kind, prev, today)}</th><th className="r">Zmiana</th></tr>
              </thead>
              <tbody>
                {([['Przychody', cur.income, before.income, true], ['Wydatki', cur.expense, before.expense, false], ['Bilans', cur.net, before.net, true]] as const).map(([label, a, b, upGood]) => {
                  const c = compare(a, b)
                  const good = upGood ? c.diff >= 0 : c.diff <= 0
                  return (
                    <tr key={label}>
                      <td>{label}</td>
                      <td className="r"><Money value={a} currency={fx.baseCurrency} /></td>
                      <td className="r muted"><Money value={b} currency={fx.baseCurrency} /></td>
                      <td className={`r ${c.diff === 0 ? '' : good ? 'pos' : 'neg'}`}>
                        {c.changePct == null ? '–' : formatPercent(c.changePct, 0)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="card span-7">
            <div className="card-head"><h2>Przychody i wydatki</h2></div>
            <TimeBars
              data={series}
              series={['income', 'expense']}
              currency={fx.baseCurrency}
              tall
              ariaLabel="Przychody i wydatki w czasie"
              onSelect={(p) => nav(txLink({ range: { from: p.from, to: p.to }, acc: accIds.join(',') || undefined }))}
            />
          </div>
          <div className="card span-5">
            <div className="card-head"><h2>Bilans narastająco</h2></div>
            <CumulativeArea data={series as unknown as Record<string, unknown>[]} dataKey="cumulative" currency={fx.baseCurrency} name="Bilans" ariaLabel="Bilans narastająco w okresie" />
          </div>
          <div className="card span-12">
            <div className="card-head">
              <h2>Saldo {accIds.length ? 'wybranych kont' : 'kont wliczanych do sumy'}</h2>
            </div>
            {balanceSeries.length ? (
              <CumulativeArea data={balanceSeries} dataKey="balance" currency={fx.baseCurrency} name="Saldo" ariaLabel="Saldo w czasie" />
            ) : (
              <p className="muted small">Okres w przyszłości – brak danych.</p>
            )}
          </div>
        </div>
      )}
    </>
  )
}
