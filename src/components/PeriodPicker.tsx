import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { isValidISODate, rangeFor, rangeLabel, shiftRange, todayISO, type PeriodKind } from '../lib/dates'
import type { PeriodState } from '../state/prefs'
import { Field, Modal, Segmented } from './ui'

const KINDS: { value: PeriodKind; label: string }[] = [
  { value: 'day', label: 'Dzień' },
  { value: 'week', label: 'Tydzień' },
  { value: 'month', label: 'Miesiąc' },
  { value: 'year', label: 'Rok' },
  { value: 'custom', label: 'Zakres' },
]

export function PeriodPicker({ value, onChange }: { value: PeriodState; onChange: (p: PeriodState) => void }) {
  const today = todayISO()
  const [customOpen, setCustomOpen] = useState(false)
  const [from, setFrom] = useState(value.range.from)
  const [to, setTo] = useState(value.range.to)

  function pickKind(kind: PeriodKind) {
    if (kind === 'custom') {
      setFrom(value.range.from)
      setTo(value.range.to)
      setCustomOpen(true)
      return
    }
    // Zachowujemy kontekst: np. przejście z tygodnia na miesiąc pokazuje miesiąc tego tygodnia.
    const anchor = value.range.from <= today && today <= value.range.to ? today : value.range.from
    onChange({ kind, range: rangeFor(kind, anchor) })
  }

  const isCurrent = value.range.from <= today && today <= value.range.to
  const customValid = isValidISODate(from) && isValidISODate(to) && from <= to

  return (
    <div className="period">
      <Segmented ariaLabel="Okres" value={value.kind} onChange={pickKind} options={KINDS} />
      <div className="period-nav">
        <button className="icon-btn bordered" type="button" aria-label="Poprzedni okres" onClick={() => onChange({ ...value, range: shiftRange(value.kind, value.range, -1) })}>
          <ChevronLeft size={20} />
        </button>
        <button
          type="button"
          className="label"
          title={value.kind === 'custom' ? 'Zmień zakres' : isCurrent ? '' : 'Wróć do bieżącego okresu'}
          onClick={() => {
            if (value.kind === 'custom') pickKind('custom')
            else if (!isCurrent) onChange({ kind: value.kind, range: rangeFor(value.kind, today) })
          }}
          data-testid="period-label"
        >
          {rangeLabel(value.kind, value.range, today)}
        </button>
        <button className="icon-btn bordered" type="button" aria-label="Następny okres" onClick={() => onChange({ ...value, range: shiftRange(value.kind, value.range, 1) })}>
          <ChevronRight size={20} />
        </button>
      </div>
      {customOpen && (
        <Modal
          title="Własny zakres dat"
          onClose={() => setCustomOpen(false)}
          footer={
            <>
              <button className="btn" type="button" onClick={() => setCustomOpen(false)}>Anuluj</button>
              <button
                className="btn primary"
                type="button"
                disabled={!customValid}
                onClick={() => {
                  onChange({ kind: 'custom', range: { from, to } })
                  setCustomOpen(false)
                }}
              >
                Zastosuj
              </button>
            </>
          }
        >
          <div className="form-grid">
            <Field label="Od">
              <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="Do">
              <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>
          {!customValid && <p className="small neg">Data „od” musi być wcześniejsza lub równa dacie „do”.</p>}
        </Modal>
      )}
    </div>
  )
}
