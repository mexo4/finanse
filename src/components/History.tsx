/** Wpisy historii zmian operacji – wspólne dla ekranu „Historia zmian” i okna szczegółów operacji. */
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRight, Eye, RotateCcw, Undo2 } from 'lucide-react'
import { db } from '../db/db'
import type { Transaction, TxChange } from '../db/types'
import { TYPE_LABELS } from '../db/types'
import { useData } from '../state/data'
import { diffTransactions, restoreAfter, revertChange } from '../lib/history'
import { formatDate } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { categoryLabel } from './CategoryPicker'
import { useTxEditor } from './TxEditor'
import { errorMessage, useConfirm, useToast } from './ui'

export const ACTION_LABELS: Record<TxChange['action'], string> = { create: 'Dodano', update: 'Zmieniono', delete: 'Usunięto' }
export const SOURCE_LABELS: Record<TxChange['source'], string> = {
  user: 'ręcznie',
  auto: 'automatycznie (płatność cykliczna)',
  bulk: 'zmiana zbiorcza',
  import: 'import z banku',
  undo: 'cofnięcie / przywrócenie',
}

/** Historia (żywa) – całości albo jednej operacji, od najnowszych. */
export function useHistory(txId?: string): TxChange[] | undefined {
  return useLiveQuery(async () => {
    const list = txId ? await db.history.where('txId').equals(txId).toArray() : await db.history.toArray()
    return list.filter((h) => h.deleted !== 1).sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id))
  }, [txId])
}


export function ChangeItem({ c, showTitle = true }: { c: TxChange; showTitle?: boolean }) {
  const { accountsById, categoriesById, settings, transactions } = useData()
  const { openDetail } = useTxEditor()
  const confirm = useConfirm()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const ref = c.after ?? c.before
  const diffs = c.action === 'update' ? diffTransactions(c.before, c.after) : []
  const alive = transactions.some((t) => t.id === c.txId)

  const fmt = (field: keyof Transaction, value: unknown, t: Transaction | null): string => {
    if (value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) return '—'
    switch (field) {
      case 'amount':
        return formatMoney(value as number, (t && accountsById.get(t.accountId)?.currency) ?? settings.baseCurrency)
      case 'toAmount':
        return formatMoney(value as number, (t?.toAccountId && accountsById.get(t.toAccountId)?.currency) ?? settings.baseCurrency)
      case 'accountId':
      case 'toAccountId':
        return accountsById.get(value as string)?.name ?? 'usunięte konto'
      case 'categoryId':
        return categoryLabel(value as string, categoriesById)
      case 'date':
        return formatDate(value as string, settings.dateFormat)
      case 'type':
        return TYPE_LABELS[value as Transaction['type']] ?? String(value)
      case 'tags':
        return (value as string[]).map((x) => `#${x}`).join(' ')
      case 'splits':
        return (value as { categoryId: string; amount: number }[])
          .map((p) => `${categoryLabel(p.categoryId, categoriesById)} ${formatMoney(p.amount, (t && accountsById.get(t.accountId)?.currency) ?? settings.baseCurrency)}`)
          .join(' + ')
      default:
        return String(value)
    }
  }

  async function run(kind: 'revert' | 'restore') {
    const msg =
      kind === 'revert'
        ? c.action === 'create'
          ? 'Operacja zostanie usunięta (stan sprzed jej dodania).'
          : c.action === 'delete'
            ? 'Usunięta operacja zostanie przywrócona.'
            : 'Operacja wróci do stanu sprzed tej zmiany. Późniejsze zmiany tej operacji też zostaną zastąpione.'
        : 'Operacja zostanie ustawiona dokładnie tak, jak wyglądała zaraz po tej zmianie.'
    if (!(await confirm({ title: kind === 'revert' ? 'Cofnąć tę zmianę?' : 'Przywrócić ten stan?', message: msg, confirmLabel: kind === 'revert' ? 'Cofnij zmianę' : 'Przywróć' }))) return
    setBusy(true)
    try {
      await (kind === 'revert' ? revertChange(c) : restoreAfter(c))
      toast(kind === 'revert' ? 'Cofnięto zmianę' : 'Przywrócono stan operacji')
    } catch (e) {
      toast(errorMessage(e), { kind: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const time = new Date(c.createdAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
  const amountOf = (t: Transaction | null) => (t ? fmt('amount', t.amount, t) : '')
  return (
    <div className="change-item" data-testid="history-item">
      <div className="row" style={{ gap: 8, alignItems: 'baseline' }}>
        <span className={`badge ${c.action === 'create' ? 'pos' : c.action === 'delete' ? 'neg' : 'accent'}`}>{ACTION_LABELS[c.action]}</span>
        {showTitle && (
          <b className="ellipsis grow">
            {ref?.title || (ref?.type === 'transfer' ? 'Przelew' : ref?.categoryId ? categoryLabel(ref.categoryId, categoriesById) : 'Operacja')}
          </b>
        )}
        {!showTitle && <span className="grow" />}
        <span className="tiny faint">{showTitle ? '' : `${formatDate(new Date(c.createdAt).toISOString().slice(0, 10), settings.dateFormat)} `}{time}</span>
      </div>
      <div className="tiny muted">
        {SOURCE_LABELS[c.source]}
        {c.action !== 'update' && ref && <> · {TYPE_LABELS[ref.type]} {amountOf(ref)} · {fmt('date', ref.date, ref)} · {fmt('accountId', ref.accountId, ref)}</>}
      </div>
      {diffs.length > 0 && (
        <ul className="diff-list">
          {diffs.map((d) => (
            <li key={d.field}>
              <span className="muted">{d.label}:</span> <s className="faint">{fmt(d.field, d.before, c.before)}</s> <ArrowRight size={11} /> <b>{fmt(d.field, d.after, c.after)}</b>
            </li>
          ))}
        </ul>
      )}
      <div className="row wrap" style={{ gap: 6 }}>
        <button className="btn sm" type="button" disabled={busy} onClick={() => void run('revert')} data-testid="history-revert">
          <Undo2 size={14} /> {c.action === 'create' ? 'Cofnij dodanie' : c.action === 'delete' ? 'Przywróć operację' : 'Cofnij zmianę'}
        </button>
        {c.action === 'update' && (
          <button className="btn sm ghost" type="button" disabled={busy} onClick={() => void run('restore')} data-testid="history-restore">
            <RotateCcw size={14} /> Przywróć stan po zmianie
          </button>
        )}
        {alive && showTitle && (
          <button className="btn sm ghost" type="button" onClick={() => openDetail(c.txId)}>
            <Eye size={14} /> Pokaż
          </button>
        )}
      </div>
    </div>
  )
}
