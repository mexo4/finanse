import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { PeriodPicker } from '../components/PeriodPicker'
import { CatIcon, Empty, Money, Switch } from '../components/ui'
import { useData } from '../state/data'
import { usePeriod } from '../state/prefs'
import { accountFlows } from '../lib/finance'
import { addDays, formatDate } from '../lib/dates'

/** Zestawienie przepływów wszystkich kont w okresie: saldo na początek, wpłaty, wypłaty, netto, saldo na koniec. */
export default function FlowsPage() {
  const { accounts, transactions, settings } = useData()
  const nav = useNavigate()
  const [period, setPeriod] = usePeriod('flows', 'year')
  const [showArchived, setShowArchived] = useState(false)
  const { range } = period
  const rows = useMemo(
    () =>
      accounts
        .filter((a) => showArchived || !a.archived)
        .map((a) => ({ a, f: accountFlows(a, transactions, range) })),
    [accounts, transactions, range, showArchived],
  )
  const fmt = (d: string) => formatDate(d, settings.dateFormat)
  return (
    <>
      <PageHeader
        title="Przepływy kont"
        back={<button className="icon-btn" type="button" aria-label="Wróć" onClick={() => nav(-1)}><ArrowLeft size={20} /></button>}
      />
      <p className="small muted" style={{ marginTop: 0 }}>
        Ile pieniędzy wpłynęło na każde konto i z niego wypłynęło w wybranym okresie. „Netto” to suma przelewów
        (wpłaty − wypłaty), np. ile łącznie przelałeś na konto maklerskie w danym roku.
      </p>
      <PeriodPicker value={period} onChange={setPeriod} />
      {rows.length === 0 ? (
        <div className="card"><Empty title="Brak kont" /></div>
      ) : (
        <div className="card flush table-wrap">
          <table className="table flows-table" data-testid="flows-table">
            <thead>
              <tr>
                <th>Konto</th>
                <th className="num">Saldo {fmt(addDays(range.from, -1))}</th>
                <th className="num">Wpłaty przelewem</th>
                <th className="num">Wypłaty przelewem</th>
                <th className="num">Netto przelewów</th>
                <th className="num">Przychody − wydatki</th>
                <th className="num">Saldo {fmt(range.to)}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ a, f }) => (
                <tr key={a.id} data-testid="flows-row">
                  <td>
                    <Link to={`/konta/${a.id}`} className="row" style={{ color: 'inherit', gap: 8 }}>
                      <CatIcon icon={a.icon} color={a.color} size={26} />
                      <span className="ellipsis">{a.name}</span>
                    </Link>
                  </td>
                  <td className="num"><Money value={f.opening} currency={a.currency} /></td>
                  <td className="num pos"><Money value={f.transfersIn} currency={a.currency} /></td>
                  <td className="num neg"><Money value={f.transfersOut} currency={a.currency} /></td>
                  <td className="num strong"><Money value={f.netTransfers} currency={a.currency} sign="always" color="auto" /></td>
                  <td className="num"><Money value={f.income - f.expense} currency={a.currency} sign="always" /></td>
                  <td className="num"><Money value={f.closing} currency={a.currency} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {accounts.some((a) => a.archived) && (
        <label className="row small muted" style={{ marginTop: 12, gap: 10, cursor: 'pointer' }}>
          <Switch checked={showArchived} onChange={setShowArchived} label="Pokaż konta archiwalne" /> Pokaż konta archiwalne
        </label>
      )}
    </>
  )
}
