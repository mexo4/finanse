/** Globalny kontekst: formularz transakcji i okno szczegółów dostępne z każdego ekranu. */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { Copy, History, Pencil, Trash2, Zap } from 'lucide-react'
import { applyState } from '../lib/history'
import { ChangeItem, useHistory } from './History'
import type { Transaction } from '../db/types'
import { TYPE_LABELS } from '../db/types'
import { db } from '../db/db'
import { deleteRecord, saveRecord } from '../db/repo'
import { matchesTemplate } from '../lib/automation'
import { transactionToTemplate } from '../lib/templates'
import { useData } from '../state/data'
import { formatDate, todayISO } from '../lib/dates'
import { FREQUENCY_LABELS } from '../db/types'
import { categoryLabel } from './CategoryPicker'
import { TxForm } from './TxForm'
import { errorMessage, Modal, Money, useConfirm, useToast } from './ui'

interface Editor {
  openNew: (initial?: Partial<Transaction>) => void
  openEdit: (t: Transaction) => void
  openDuplicate: (t: Transaction) => void
  openDetail: (id: string) => void
}

const Ctx = createContext<Editor | null>(null)

export function TxEditorProvider({ children }: { children: ReactNode }) {
  const [form, setForm] = useState<{ initial?: Partial<Transaction>; key: number; copy?: boolean } | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const openNew = useCallback((initial?: Partial<Transaction>) => setForm({ initial, key: Date.now() }), [])
  const openEdit = useCallback((t: Transaction) => {
    setDetailId(null)
    setForm({ initial: t, key: Date.now() })
  }, [])
  const openDuplicate = useCallback((t: Transaction) => {
    setDetailId(null)
    const { id: _id, createdAt: _c, updatedAt: _u, recurringId: _r, ...rest } = t
    setForm({ initial: { ...rest, date: todayISO(), time: null }, key: Date.now(), copy: true })
  }, [])
  const openDetail = useCallback((id: string) => setDetailId(id), [])
  const value = useMemo(() => ({ openNew, openEdit, openDuplicate, openDetail }), [openNew, openEdit, openDuplicate, openDetail])
  return (
    <Ctx.Provider value={value}>
      {children}
      {form && <TxForm key={form.key} initial={form.initial} copy={form.copy} onClose={() => setForm(null)} />}
      {detailId && <TxDetail id={detailId} onClose={() => setDetailId(null)} />}
    </Ctx.Provider>
  )
}

export function useTxEditor(): Editor {
  const v = useContext(Ctx)
  if (!v) throw new Error('useTxEditor poza TxEditorProvider')
  return v
}

function TxDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { transactions, accountsById, categoriesById, recurring, settings, templates } = useData()
  const { openEdit, openDuplicate } = useTxEditor()
  const confirm = useConfirm()
  const toast = useToast()
  const t = transactions.find((x) => x.id === id)
  if (!t) return null
  const acc = accountsById.get(t.accountId)
  const to = t.toAccountId ? accountsById.get(t.toAccountId) : undefined
  const rec = t.recurringId ? recurring.find((r) => r.id === t.recurringId) : undefined
  const signed = t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : t.amount

  async function remove() {
    const ok = await confirm({
      title: 'Usunąć operację?',
      message: 'Saldo konta zostanie przeliczone. Tej operacji nie można cofnąć (poza przywróceniem kopii zapasowej).',
      confirmLabel: 'Usuń',
      danger: true,
    })
    if (!ok) return
    const backup = await db.transactions.get(t!.id)
    await deleteRecord('transactions', t!.id)
    onClose()
    toast('Usunięto operację', {
      action: backup
        ? {
            label: 'Cofnij',
            onClick: () => {
              void applyState(backup.id, backup, null).catch((e) => toast(errorMessage(e), { kind: 'error' }))
            },
          }
        : undefined,
    })
  }

  const hasTemplate = templates.some((tpl) => matchesTemplate(t, tpl))

  async function makeTemplate() {
    const name = t!.title || (t!.type === 'transfer' ? 'Przelew' : categoryLabel(t!.categoryId, categoriesById))
    await saveRecord('templates', transactionToTemplate(t!, name, templates.length))
    toast(`Dodano szablon „${name.slice(0, 40)}” – znajdziesz go na pulpicie i w formularzu.`)
  }

  const rows: [string, ReactNode][] = [
    ['Rodzaj', TYPE_LABELS[t.type]],
    ['Data', `${formatDate(t.date, settings.dateFormat)}${t.time ? `, ${t.time}` : ''}`],
    t.type === 'transfer'
      ? ['Konta', `${acc?.name ?? '?'} → ${to?.name ?? '?'}`]
      : ['Konto', acc?.name ?? 'Nieznane konto'],
  ]
  if (t.type === 'transfer' && t.toAmount != null && to)
    rows.push(['Kwota docelowa', <Money key="ta" value={t.toAmount} currency={to.currency} />])
  if (t.type !== 'transfer' && t.splits && t.splits.length > 1) {
    rows.push([
      'Podział',
      <ul key="sp" className="split-view" data-testid="tx-split-view">
        {t.splits.map((p, i) => (
          <li key={i}>
            <span className="grow">{categoryLabel(p.categoryId, categoriesById)}{p.note ? <span className="faint"> · {p.note}</span> : null}</span>
            <Money value={p.amount} currency={acc?.currency ?? settings.baseCurrency} />
          </li>
        ))}
      </ul>,
    ])
  } else if (t.type !== 'transfer') rows.push(['Kategoria', categoryLabel(t.categoryId, categoriesById)])
  if (t.note) rows.push(['Opis', <span key="n" style={{ whiteSpace: 'pre-wrap' }}>{t.note}</span>])
  if (t.tags.length) rows.push(['Oznaczenia', t.tags.map((x) => `#${x}`).join(' ')])
  if (t.recurringId) rows.push(['Płatność cykliczna', rec ? `${rec.title} (${FREQUENCY_LABELS[rec.frequency].toLowerCase()})` : 'usunięta'])

  return (
    <Modal
      title={t.title || (t.type === 'transfer' ? 'Przelew własny' : categoryLabel(t.categoryId, categoriesById))}
      onClose={onClose}
      footer={
        <>
          <button className="btn danger" type="button" onClick={remove} aria-label="Usuń" data-testid="tx-delete">
            <Trash2 size={17} /> <span className="desktop-only">Usuń</span>
          </button>
          <button className="btn" type="button" onClick={() => openDuplicate(t)}>
            <Copy size={17} /> Duplikuj
          </button>
          <button className="btn primary" type="button" onClick={() => openEdit(t)} data-testid="tx-edit">
            <Pencil size={17} /> Edytuj
          </button>
        </>
      }
    >
      <div className="stack">
        <div style={{ textAlign: 'center', padding: '6px 0 4px', fontSize: 30, fontWeight: 700 }}>
          <Money
            value={signed}
            currency={acc?.currency ?? settings.baseCurrency}
            sign={t.type === 'transfer' ? 'auto' : 'always'}
            color={t.type === 'income' ? 'pos' : t.type === 'expense' ? 'neg' : 'none'}
          />
        </div>
        <table className="table">
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k}>
                <th style={{ width: '38%', borderTop: '1px solid var(--border)' }}>{k}</th>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <TxHistoryToggle txId={t.id} />
        {!hasTemplate && (
          <button className="btn sm ghost" type="button" onClick={() => void makeTemplate()} data-testid="tx-make-template">
            <Zap size={15} /> Utwórz szablon z tej operacji
          </button>
        )}
      </div>
    </Modal>
  )
}

function TxHistoryToggle({ txId }: { txId: string }) {
  const list = useHistory(txId)
  const [open, setOpen] = useState(false)
  if (!list || list.length === 0) return null
  return (
    <div className="stack-sm">
      <button className="btn sm ghost" type="button" onClick={() => setOpen(!open)} data-testid="tx-history">
        <History size={15} /> Historia zmian ({list.length})
      </button>
      {open && (
        <div className="stack-sm">
          {list.map((c) => <ChangeItem key={c.id} c={c} showTitle={false} />)}
        </div>
      )}
    </div>
  )
}
