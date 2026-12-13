import { useState } from 'react'
import { Check, SkipForward } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Recurring } from '../db/types'
import { useData } from '../state/data'
import { addDays, dayHeading, formatDate, todayISO } from '../lib/dates'
import { dueOccurrences, upcomingOccurrences, type Occurrence } from '../lib/recurring'
import { confirmOccurrence, skipOccurrence } from '../db/recurringRunner'
import { CatIcon, errorMessage, Money, useToast } from './ui'

/** Wystąpienia oczekujące na potwierdzenie (harmonogramy w trybie "z potwierdzeniem"). */
export function DueConfirmations({ className = '' }: { className?: string }) {
  const { recurring, categoriesById, accountsById, settings } = useData()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const today = todayISO()
  const items = recurring
    .filter((r) => r.mode === 'confirm' && !r.paused)
    .map((r) => ({ r, due: dueOccurrences(r, today, 100) }))
    .filter((x) => x.due.length > 0)
  if (!items.length) return null

  async function act(r: Recurring, occ: Occurrence, kind: 'confirm' | 'skip') {
    setBusy(r.id)
    try {
      if (kind === 'confirm') await confirmOccurrence(r, occ)
      else await skipOccurrence(r, occ)
      toast(kind === 'confirm' ? 'Zaksięgowano płatność' : 'Pominięto wystąpienie')
    } catch (e) {
      toast(errorMessage(e), { kind: 'error' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className={`card ${className}`} data-testid="due-confirmations">
      <div className="card-head">
        <h2>Do potwierdzenia</h2>
        <span className="badge warn">{items.reduce((s, x) => s + x.due.length, 0)}</span>
      </div>
      <div className="list">
        {items.map(({ r, due }) => {
          const cat = r.categoryId ? categoriesById.get(r.categoryId) : undefined
          const acc = accountsById.get(r.accountId)
          const occ = due[0]
          return (
            <div key={r.id} className="list-item" style={{ cursor: 'default' }}>
              <CatIcon icon={cat?.icon ?? 'repeat'} color={cat?.color ?? '#64748b'} size={36} />
              <div className="grow">
                <div className="title">{r.title}</div>
                <div className="sub">
                  {formatDate(occ.date, settings.dateFormat)}
                  {due.length > 1 ? ` · zaległych: ${due.length}` : ''}
                </div>
              </div>
              <Money value={r.type === 'income' ? r.amount : -r.amount} currency={acc?.currency} sign="always" color={r.type === 'income' ? 'pos' : r.type === 'expense' ? 'neg' : 'none'} />
              <button className="icon-btn bordered" type="button" aria-label="Pomiń" title="Pomiń" disabled={busy === r.id} onClick={() => act(r, occ, 'skip')}>
                <SkipForward size={17} />
              </button>
              <button className="icon-btn bordered" type="button" aria-label="Zaksięguj" title="Zaksięguj" disabled={busy === r.id} onClick={() => act(r, occ, 'confirm')} style={{ color: 'var(--pos)' }}>
                <Check size={18} />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Nadchodzące płatności cykliczne w najbliższych dniach. */
export function UpcomingPayments({ days = 14, limit = 6 }: { days?: number; limit?: number }) {
  const { recurring, categoriesById, accountsById } = useData()
  const today = todayISO()
  const list = recurring
    .flatMap((r) => upcomingOccurrences(r, addDays(today, 1), addDays(today, days), 10).map((o) => ({ r, o })))
    .sort((a, b) => (a.o.date < b.o.date ? -1 : 1))
    .slice(0, limit)
  return (
    <div className="card">
      <div className="card-head">
        <h2>Nadchodzące płatności</h2>
        <Link className="link" to="/cykliczne">Wszystkie</Link>
      </div>
      {list.length === 0 ? (
        <p className="muted small" style={{ margin: 0 }}>Brak płatności w ciągu {days} dni.</p>
      ) : (
        <div className="list">
          {list.map(({ r, o }) => {
            const cat = r.categoryId ? categoriesById.get(r.categoryId) : undefined
            const acc = accountsById.get(r.accountId)
            return (
              <div key={`${r.id}-${o.index}`} className="list-item" style={{ cursor: 'default', minHeight: 52, padding: '8px 2px' }}>
                <CatIcon icon={cat?.icon ?? 'repeat'} color={cat?.color ?? '#64748b'} size={32} />
                <div className="grow">
                  <div className="title small">{r.title}</div>
                  <div className="sub">{dayHeading(o.date, today)}{r.mode === 'confirm' ? ' · wymaga potwierdzenia' : ''}</div>
                </div>
                <Money value={r.type === 'income' ? r.amount : -r.amount} currency={acc?.currency} sign={r.type === 'transfer' ? 'auto' : 'always'} color={r.type === 'income' ? 'pos' : r.type === 'expense' ? 'neg' : 'none'} className="small" />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
