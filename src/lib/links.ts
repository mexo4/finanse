import type { TransactionType } from '../db/types'
import type { DateRange } from './dates'

/** Link do listy transakcji z filtrami (używany przez wykresy, kafelki i kategorie). */
export function txLink(f: { range?: DateRange; type?: TransactionType; cat?: string; acc?: string; q?: string }): string {
  const p = new URLSearchParams()
  if (f.range) {
    p.set('from', f.range.from)
    p.set('to', f.range.to)
  }
  if (f.type) p.set('type', f.type)
  if (f.cat) p.set('cat', f.cat)
  if (f.acc) p.set('acc', f.acc)
  if (f.q) p.set('q', f.q)
  const s = p.toString()
  return `/transakcje${s ? `?${s}` : ''}`
}
