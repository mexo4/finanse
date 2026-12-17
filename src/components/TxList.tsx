import { ArrowLeftRight, Repeat } from 'lucide-react'
import type { Transaction } from '../db/types'
import { useData } from '../state/data'
import { dayHeading, formatDate, todayISO } from '../lib/dates'
import { groupByDay, txInBase } from '../lib/finance'
import { categoryLabel } from './CategoryPicker'
import { CatIcon, Money } from './ui'
import { useTxEditor } from './TxEditor'

export function TxRow({ t, showDate, contextAccountId }: { t: Transaction; showDate?: boolean; contextAccountId?: string }) {
  const { accountsById, categoriesById, settings } = useData()
  const { openDetail } = useTxEditor()
  const acc = accountsById.get(t.accountId)
  const cur = acc?.currency ?? settings.baseCurrency
  const cat = t.categoryId ? categoriesById.get(t.categoryId) : undefined
  let title: string
  let sub: string
  let signed: number
  let color: 'pos' | 'neg' | 'none'
  let currency = cur
  if (t.type === 'transfer') {
    const to = t.toAccountId ? accountsById.get(t.toAccountId) : undefined
    title = t.title || 'Przelew własny'
    sub = `${acc?.name ?? '?'} → ${to?.name ?? '?'}`
    // W widoku konta docelowego przelew jest wpływem
    if (contextAccountId && contextAccountId === t.toAccountId) {
      signed = t.toAmount ?? t.amount
      currency = to?.currency ?? cur
      color = 'pos'
    } else if (contextAccountId) {
      signed = -t.amount
      color = 'neg'
    } else {
      signed = t.amount
      color = 'none'
    }
  } else {
    title = t.title || cat?.name || (t.type === 'income' ? 'Przychód' : 'Wydatek')
    const split = t.splits && t.splits.length > 1
    const catText = split
      ? t.splits!.map((p) => categoriesById.get(p.categoryId)?.name ?? '?').join(' + ')
      : t.title ? categoryLabel(t.categoryId, categoriesById) : null
    if (split && !t.title) title = 'Operacja podzielona'
    sub = [catText, acc?.name].filter(Boolean).join(' · ')
    signed = t.type === 'income' ? t.amount : -t.amount
    color = t.type === 'income' ? 'pos' : 'neg'
  }
  if (showDate) sub = `${formatDate(t.date, settings.dateFormat)} · ${sub}`
  if (t.time) sub = `${t.time} · ${sub}`
  return (
    <button type="button" className="list-item" onClick={() => openDetail(t.id)} data-testid="tx-row">
      {t.type === 'transfer' ? (
        <span className="cat-icon" style={{ width: 40, height: 40, background: 'var(--surface-3)', color: 'var(--accent)' }}>
          <ArrowLeftRight size={19} />
        </span>
      ) : (
        <CatIcon icon={cat?.icon ?? 'circle-help'} color={cat?.color ?? '#64748b'} />
      )}
      <div className="grow">
        <div className="title">
          {title}
          {t.recurringId && <Repeat size={13} style={{ marginLeft: 6, verticalAlign: -1 }} className="faint" aria-label="cykliczna" />}
        </div>
        <div className="sub">{sub}</div>
      </div>
      <div style={{ textAlign: 'right' }}>
        <Money value={signed} currency={currency} sign={t.type === 'transfer' && !contextAccountId ? 'auto' : 'always'} color={color} />
        {t.tags.length > 0 && <div className="tiny faint ellipsis" style={{ maxWidth: 120 }}>#{t.tags.join(' #')}</div>}
      </div>
    </button>
  )
}

/** Lista transakcji pogrupowana według dni, z sumą dzienną (bez przelewów). */
export function GroupedTxList({ txs, contextAccountId, limit }: { txs: Transaction[]; contextAccountId?: string; limit?: number }) {
  const { accountsById, fx } = useData()
  const today = todayISO()
  const shown = limit ? txs.slice(0, limit) : txs
  const groups = groupByDay(shown)
  return (
    <div>
      {groups.map((g) => {
        let total = 0
        for (const t of g.items) {
          if (t.type === 'transfer') continue
          const v = txInBase(t, accountsById, fx) ?? 0
          total += t.type === 'income' ? v : -v
        }
        return (
          <section key={g.date}>
            <div className="day-head">
              <span>{dayHeading(g.date, today)}</span>
              {total !== 0 && <Money value={total} currency={fx.baseCurrency} sign="always" className="small" />}
            </div>
            <div className="card flush list">
              {g.items.map((t) => (
                <TxRow key={t.id} t={t} contextAccountId={contextAccountId} />
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
