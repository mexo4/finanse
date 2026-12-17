import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowLeftRight, ChartNoAxesColumn, Coins, EyeOff, History, Inbox, Pencil, Plus } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { AccountForm } from '../components/AccountForm'
import { CumulativeArea } from '../components/Charts'
import { GroupedTxList } from '../components/TxList'
import { AccountFlowsCard } from '../components/AccountFlows'
import { CatIcon, Empty, Money } from '../components/ui'
import { useTxEditor } from '../components/TxEditor'
import { useData } from '../state/data'
import { ACCOUNT_TYPE_LABELS, type Account } from '../db/types'
import { balanceHistory, periodSummary, sortTransactions, totalBalance } from '../lib/finance'
import { addDays, formatDate, rangeFor, todayISO } from '../lib/dates'
import { txLink } from '../lib/links'

export default function Accounts() {
  const { accounts, balances, fx } = useData()
  const { openNew } = useTxEditor()
  const nav = useNavigate()
  const [form, setForm] = useState<{ account?: Account } | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const active = accounts.filter((a) => !a.archived)
  const archived = accounts.filter((a) => a.archived)
  const included = totalBalance(accounts, balances, fx, { onlyIncluded: true })
  const all = totalBalance(accounts, balances, fx)

  return (
    <>
      <PageHeader
        title="Konta"
        actions={
          <button className="btn primary sm" type="button" onClick={() => setForm({})} data-testid="add-account">
            <Plus size={17} /> Konto
          </button>
        }
      />
      <div className="card hero" style={{ textAlign: 'center', marginBottom: 14 }}>
        <div className="label">Suma</div>
        <div className="big" data-testid="accounts-total"><Money value={included.total} currency={fx.baseCurrency} /></div>
        <div className="row small muted" style={{ justifyContent: 'center' }} title="Suma wszystkich kont, również niewliczanych do salda">
          <Coins size={15} /> <Money value={all.total} currency={fx.baseCurrency} />
        </div>
        <div className="row wrap" style={{ justifyContent: 'center', gap: 10, marginTop: 14 }}>
          <button className="btn" type="button" onClick={() => nav(txLink({ type: 'transfer' }))}>
            <History size={18} /> Historia przelewów
          </button>
          <button className="btn" type="button" onClick={() => openNew({ type: 'transfer' })} disabled={active.length < 2} data-testid="new-transfer">
            <ArrowLeftRight size={18} /> Nowy przelew
          </button>
          <button className="btn" type="button" onClick={() => nav('/przeplywy')} data-testid="open-flows">
            <ChartNoAxesColumn size={18} /> Przepływy
          </button>
        </div>
      </div>

      <div className="stack-sm">
        {active.map((a) => (
          <AccountRow key={a.id} a={a} balance={balances.get(a.id) ?? 0} />
        ))}
        {active.length === 0 && (
          <div className="card"><Empty icon={<Inbox size={28} />} title="Brak aktywnych kont" /></div>
        )}
      </div>

      {archived.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <button className="btn ghost sm" type="button" onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? 'Ukryj' : 'Pokaż'} archiwalne ({archived.length})
          </button>
          {showArchived && (
            <div className="stack-sm" style={{ marginTop: 8, opacity: 0.75 }}>
              {archived.map((a) => <AccountRow key={a.id} a={a} balance={balances.get(a.id) ?? 0} />)}
            </div>
          )}
        </div>
      )}
      {form && <AccountForm account={form.account} onClose={() => setForm(null)} />}
    </>
  )
}

function AccountRow({ a, balance }: { a: Account; balance: number }) {
  const nav = useNavigate()
  return (
    <button type="button" className="account-card" onClick={() => nav(`/konta/${a.id}`)} data-testid="account-row">
      <CatIcon icon={a.icon} color={a.color} size={44} />
      <div className="grow">
        <div className="name ellipsis">{a.name}</div>
        <div className="tiny faint">{ACCOUNT_TYPE_LABELS[a.type]}{a.currency !== 'PLN' ? ` · ${a.currency}` : ''}</div>
      </div>
      {!a.includeInTotal && <EyeOff size={18} className="faint" aria-label="Nie wliczane do salda" />}
      <span className="bal"><Money value={balance} currency={a.currency} color={balance < 0 ? 'neg' : 'none'} /></span>
    </button>
  )
}

export function AccountDetail() {
  const { id } = useParams()
  const { accounts, transactions, balances, categories, fx, settings } = useData()
  const { openNew } = useTxEditor()
  const nav = useNavigate()
  const [editing, setEditing] = useState(false)
  const a = accounts.find((x) => x.id === id)
  const today = todayISO()
  const txs = useMemo(
    () => sortTransactions(transactions.filter((t) => t.accountId === id || t.toAccountId === id)),
    [transactions, id],
  )
  const history = useMemo(
    () => (a ? balanceHistory([a], transactions, { from: addDays(today, -89), to: today }, { ...fx, baseCurrency: a.currency }) : []),
    [a, transactions, today, fx],
  )
  if (!a) {
    return (
      <>
        <PageHeader title="Konto" back={<Link to="/konta" className="icon-btn" aria-label="Wróć"><ArrowLeft size={20} /></Link>} />
        <div className="card"><Empty title="Nie znaleziono konta" /></div>
      </>
    )
  }
  const month = periodSummary(transactions, rangeFor('month', today), { accounts: [a], categories, fx: { ...fx, baseCurrency: a.currency } }, [a.id])
  const balance = balances.get(a.id) ?? 0
  return (
    <>
      <PageHeader
        title={a.name}
        back={<button className="icon-btn" type="button" aria-label="Wróć" onClick={() => nav('/konta')}><ArrowLeft size={20} /></button>}
        actions={<button className="icon-btn" type="button" aria-label="Edytuj konto" onClick={() => setEditing(true)} data-testid="edit-account"><Pencil size={19} /></button>}
      />
      <div className="dash-grid">
        <div className="card hero span-5">
          <div className="row">
            <CatIcon icon={a.icon} color={a.color} size={40} />
            <div>
              <div className="label">{ACCOUNT_TYPE_LABELS[a.type]} · {a.currency}{a.archived ? ' · archiwalne' : ''}</div>
              {a.description && <div className="small muted">{a.description}</div>}
            </div>
          </div>
          <div className="big" data-testid="account-balance"><Money value={balance} currency={a.currency} color={balance < 0 ? 'neg' : 'none'} /></div>
          <div className="small muted">Saldo początkowe: <Money value={a.openingBalance} currency={a.currency} /> · utworzone {formatDate(new Date(a.createdAt).toISOString().slice(0, 10), settings.dateFormat)}</div>
          <div className="grid-3" style={{ marginTop: 12 }}>
            <div className="stat" style={{ cursor: 'default' }}><span className="k">Przychody (mies.)</span><span className="v pos small"><Money value={month.income} currency={a.currency} /></span></div>
            <div className="stat" style={{ cursor: 'default' }}><span className="k">Wydatki (mies.)</span><span className="v neg small"><Money value={month.expense} currency={a.currency} /></span></div>
            <div className="stat" style={{ cursor: 'default' }}><span className="k">Operacje</span><span className="v small">{txs.length}</span></div>
          </div>
          <div className="row" style={{ marginTop: 12, gap: 8 }}>
            <button className="btn sm" type="button" onClick={() => openNew({ accountId: a.id })}><Plus size={16} /> Operacja</button>
            <button className="btn sm" type="button" onClick={() => openNew({ type: 'transfer', accountId: a.id })}><ArrowLeftRight size={16} /> Przelew</button>
          </div>
        </div>
        <div className="card span-7">
          <div className="card-head"><h2>Saldo – ostatnie 90 dni</h2></div>
          <CumulativeArea data={history} dataKey="balance" currency={a.currency} name="Saldo" ariaLabel={`Saldo konta ${a.name} w czasie`} />
        </div>
        <div className="span-12">
          <AccountFlowsCard account={a} />
        </div>
        <div className="span-12">
          <h2 style={{ fontSize: 15, margin: '4px 4px 0' }}>Historia operacji</h2>
          {txs.length === 0 ? (
            <div className="card" style={{ marginTop: 14 }}><Empty icon={<Inbox size={28} />} title="Brak operacji na tym koncie" /></div>
          ) : (
            <GroupedTxList txs={txs} contextAccountId={a.id} limit={300} />
          )}
        </div>
      </div>
      {editing && <AccountForm account={a} onClose={() => setEditing(false)} onDeleted={() => nav('/konta')} />}
    </>
  )
}
