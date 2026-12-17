import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownLeft, ArrowRight, ArrowUpRight, List } from 'lucide-react'
import type { Account } from '../db/types'
import { accountFlows } from '../lib/finance'
import { addDays, formatDate } from '../lib/dates'
import { txLink } from '../lib/links'
import { useData } from '../state/data'
import { usePeriod } from '../state/prefs'
import { PeriodPicker } from './PeriodPicker'
import { CatIcon, Money } from './ui'

/**
 * Przepływy konta w wybranym okresie: ile wpłynęło i wypłynęło przelewami
 * (np. wpłaty na konto maklerskie w danym roku), przychody, wydatki i salda na granicach okresu.
 */
export function AccountFlowsCard({ account }: { account: Account }) {
  const { transactions, accountsById, settings } = useData()
  const [period, setPeriod] = usePeriod('account-flows', 'year')
  const { range } = period
  const f = useMemo(() => accountFlows(account, transactions, range), [account, transactions, range])
  const cur = account.currency
  const fmt = (d: string) => formatDate(d, settings.dateFormat)
  return (
    <div className="card stack flows" data-testid="account-flows">
      <div className="card-head">
        <h2>Przepływy w okresie</h2>
        <Link className="link small" to={txLink({ range, type: 'transfer', acc: account.id })}>
          <List size={15} /> Przelewy
        </Link>
      </div>
      <PeriodPicker value={period} onChange={setPeriod} />

      <div className="flows-hero">
        <span className="k">Wpłaty netto przelewami</span>
        <span className="v" data-testid="flows-net">
          <Money value={f.netTransfers} currency={cur} sign="always" color="auto" />
        </span>
        <span className="tiny muted">
          {f.transferCount === 0 ? 'Brak przelewów w tym okresie.' : `${f.transferCount} ${plural(f.transferCount, 'przelew', 'przelewy', 'przelewów')}`}
        </span>
      </div>

      <div className="flows-balance" aria-label="Saldo na początku i na końcu okresu">
        <div>
          <span className="tiny muted">Saldo {fmt(addDays(range.from, -1))}</span>
          <b data-testid="flows-opening"><Money value={f.opening} currency={cur} /></b>
        </div>
        <ArrowRight size={18} className="faint" />
        <div>
          <span className="tiny muted">Saldo {fmt(range.to)}</span>
          <b data-testid="flows-closing"><Money value={f.closing} currency={cur} /></b>
        </div>
        <div className="flows-change">
          <span className="tiny muted">Zmiana</span>
          <b><Money value={f.change} currency={cur} sign="always" color="auto" /></b>
        </div>
      </div>

      <div className="grid-2 flows-grid">
        <div className="mini-stat">
          <span className="k"><ArrowDownLeft size={14} className="pos" /> Wpłaty przelewem</span>
          <span className="v pos" data-testid="flows-in"><Money value={f.transfersIn} currency={cur} /></span>
        </div>
        <div className="mini-stat">
          <span className="k"><ArrowUpRight size={14} className="neg" /> Wypłaty przelewem</span>
          <span className="v neg" data-testid="flows-out"><Money value={f.transfersOut} currency={cur} /></span>
        </div>
        <div className="mini-stat">
          <span className="k">Przychody</span>
          <span className="v"><Money value={f.income} currency={cur} /></span>
        </div>
        <div className="mini-stat">
          <span className="k">Wydatki</span>
          <span className="v"><Money value={f.expense} currency={cur} /></span>
        </div>
        <div className="mini-stat">
          <span className="k">Bilans (przychody − wydatki)</span>
          <span className="v"><Money value={f.income - f.expense} currency={cur} color="auto" sign="always" /></span>
        </div>
      </div>

      {f.counterparts.length > 0 && (
        <div className="stack-sm">
          <span className="small muted">Przelewy według konta</span>
          {f.counterparts.map((p) => {
            const other = accountsById.get(p.accountId)
            return (
              <Link key={p.accountId} to={`/konta/${p.accountId}`} className="flows-part" data-testid="flows-part">
                {other ? <CatIcon icon={other.icon} color={other.color} size={30} /> : <span className="cat-icon" style={{ width: 30, height: 30 }} />}
                <span className="grow ellipsis">{other?.name ?? 'Usunięte konto'}</span>
                <span className="tiny muted amount">
                  {p.in > 0 && <span className="pos">+<Money value={p.in} currency={cur} /></span>}
                  {p.in > 0 && p.out > 0 && ' · '}
                  {p.out > 0 && <span className="neg">−<Money value={p.out} currency={cur} /></span>}
                </span>
              </Link>
            )
          })}
        </div>
      )}
      <p className="tiny faint" style={{ margin: 0 }}>
        Zmiana salda = wpłaty netto przelewami + przychody − wydatki.
      </p>
    </div>
  )
}

export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one
  const d = n % 10
  const h = n % 100
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many
}
