/** Edytor harmonogramu rat i tabela harmonogramu. */
import { Plus, Trash2, Wand2 } from 'lucide-react'
import type { DebtPlan, DebtPlanKind } from '../db/types'
import { loanSchedule, loanSummary, type InstallmentRow, type LoanSummary } from '../lib/loan'
import { addMonths, formatDate, isValidISODate, todayISO, type DateFormat } from '../lib/dates'
import { minorToInput, parseAmount } from '../lib/money'
import { Field, Money, Segmented } from './ui'

export interface PlanDraft {
  kind: DebtPlanKind
  rate: string
  count: string
  firstDate: string
  every: string
  fee: string
  custom: { date: string; amount: string }[]
}

export function planToDraft(p: DebtPlan | null | undefined, dec: number, start: string): PlanDraft {
  if (!p) return { kind: 'annuity', rate: '', count: '12', firstDate: addMonths(start, 1), every: '1', fee: '', custom: [] }
  return {
    kind: p.kind,
    rate: p.rateBp ? (p.rateBp / 100).toString().replace('.', ',') : '',
    count: String(p.count),
    firstDate: p.firstDate,
    every: String(p.everyMonths),
    fee: p.fee ? minorToInput(p.fee, dec) : '',
    custom: p.custom.map((c) => ({ date: c.date, amount: minorToInput(c.amount, dec) })),
  }
}

/** Zamienia formularz na harmonogram; zwraca komunikat błędu, gdy dane są niepełne. */
export function draftToPlan(d: PlanDraft, dec: number): DebtPlan | string {
  const rateNum = d.rate.trim() ? Number(d.rate.replace(',', '.').replace('%', '').trim()) : 0
  if (!Number.isFinite(rateNum) || rateNum < 0 || rateNum > 1000) return 'Nieprawidłowe oprocentowanie.'
  const fee = d.fee.trim() ? parseAmount(d.fee, dec) : 0
  if (fee == null || fee < 0) return 'Nieprawidłowa prowizja.'
  const every = parseInt(d.every, 10)
  if (!(every >= 1 && every <= 12)) return 'Co ile miesięcy: od 1 do 12.'
  if (d.kind === 'custom') {
    if (!d.custom.length) return 'Dodaj co najmniej jedną ratę.'
    const custom: { date: string; amount: number }[] = []
    for (const [i, c] of d.custom.entries()) {
      const a = parseAmount(c.amount, dec)
      if (!isValidISODate(c.date)) return `Rata ${i + 1}: nieprawidłowa data.`
      if (a == null || a <= 0) return `Rata ${i + 1}: podaj kwotę.`
      custom.push({ date: c.date, amount: a })
    }
    return { kind: 'custom', rateBp: Math.round(rateNum * 100), count: custom.length, firstDate: custom[0].date, everyMonths: every, fee, custom }
  }
  const count = parseInt(d.count, 10)
  if (!(count >= 1 && count <= 600)) return 'Liczba rat: od 1 do 600.'
  if (!isValidISODate(d.firstDate)) return 'Podaj datę pierwszej raty.'
  return { kind: d.kind, rateBp: Math.round(rateNum * 100), count, firstDate: d.firstDate, everyMonths: every, fee, custom: [] }
}

export function PlanEditor({
  draft, setDraft, amount, currency, dec, dateFormat,
}: {
  draft: PlanDraft
  setDraft: (d: PlanDraft) => void
  amount: number | null
  currency: string
  dec: number
  dateFormat: DateFormat
}) {
  const set = (p: Partial<PlanDraft>) => setDraft({ ...draft, ...p })
  const plan = draftToPlan(draft, dec)
  const preview: LoanSummary | null = amount && typeof plan !== 'string' ? loanSummary(amount, plan, 0, todayISO()) : null

  function generateCustom() {
    const base = draftToPlan({ ...draft, kind: 'annuity' }, dec)
    if (typeof base === 'string' || !amount) return
    set({ kind: 'custom', custom: loanSchedule(amount, base).map((r) => ({ date: r.date, amount: minorToInput(r.total, dec) })) })
  }

  return (
    <div className="stack-sm plan-editor" data-testid="plan-editor">
      <Segmented
        value={draft.kind}
        onChange={(kind) => set({ kind })}
        ariaLabel="Rodzaj rat"
        options={[
          { value: 'annuity', label: 'Raty równe' },
          { value: 'decreasing', label: 'Raty malejące' },
          { value: 'custom', label: 'Ręcznie' },
        ]}
      />
      <div className="grid-2 tight">
        {draft.kind !== 'custom' && (
          <>
            <Field label="Oprocentowanie roczne (%)">
              <input className="input" inputMode="decimal" value={draft.rate} onChange={(e) => set({ rate: e.target.value })} placeholder="0" data-testid="plan-rate" />
            </Field>
            <Field label="Liczba rat">
              <input className="input" inputMode="numeric" value={draft.count} onChange={(e) => set({ count: e.target.value })} data-testid="plan-count" />
            </Field>
            <Field label="Pierwsza rata">
              <input className="input" type="date" value={draft.firstDate} onChange={(e) => set({ firstDate: e.target.value })} data-testid="plan-first" />
            </Field>
            <Field label="Co ile miesięcy">
              <select className="input" value={draft.every} onChange={(e) => set({ every: e.target.value })}>
                {[1, 2, 3, 6, 12].map((m) => <option key={m} value={m}>{m === 1 ? 'co miesiąc' : m === 3 ? 'co kwartał' : m === 12 ? 'co rok' : `co ${m} mies.`}</option>)}
              </select>
            </Field>
          </>
        )}
        <Field label={`Prowizja / opłata (${currency})`}>
          <input className="input" inputMode="decimal" value={draft.fee} onChange={(e) => set({ fee: e.target.value })} placeholder="0,00" />
        </Field>
      </div>
      {draft.kind === 'custom' && (
        <div className="stack-sm">
          {draft.custom.map((c, i) => (
            <div key={i} className="row" style={{ gap: 6 }}>
              <span className="tiny faint" style={{ width: 22 }}>{i + 1}.</span>
              <input className="input" type="date" value={c.date} onChange={(e) => set({ custom: draft.custom.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)) })} aria-label={`Data raty ${i + 1}`} />
              <input className="input" inputMode="decimal" value={c.amount} onChange={(e) => set({ custom: draft.custom.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)) })} placeholder="0,00" aria-label={`Kwota raty ${i + 1}`} />
              <button className="icon-btn" type="button" onClick={() => set({ custom: draft.custom.filter((_, j) => j !== i) })} aria-label={`Usuń ratę ${i + 1}`}><Trash2 size={15} /></button>
            </div>
          ))}
          <div className="row wrap" style={{ gap: 6 }}>
            <button
              className="btn sm"
              type="button"
              onClick={() => {
                const last = draft.custom[draft.custom.length - 1]
                set({ custom: [...draft.custom, { date: last ? addMonths(last.date, 1) : todayISO(), amount: last?.amount ?? '' }] })
              }}
            >
              <Plus size={14} /> Rata
            </button>
            <button className="btn sm ghost" type="button" onClick={generateCustom} disabled={!amount} title="Wylicz raty równe z oprocentowania i liczby rat, a potem popraw je ręcznie">
              <Wand2 size={14} /> Wygeneruj i edytuj
            </button>
          </div>
          <p className="tiny faint" style={{ margin: 0 }}>Wpisz całe kwoty rat (kapitał + odsetki) — dokładnie tak, jak w umowie lub aplikacji banku.</p>
        </div>
      )}
      {typeof plan === 'string' ? (
        <span className="tiny neg">{plan}</span>
      ) : preview ? (
        <div className="plan-preview small" data-testid="plan-preview">
          <span>Rata: <b><Money value={preview.rows[0]?.total - preview.rows[0]?.fee || 0} currency={currency} /></b>{plan.kind === 'decreasing' && ' (pierwsza)'}</span>
          <span>Odsetki: <b><Money value={preview.totalInterest} currency={currency} /></b></span>
          <span>Razem do spłaty: <b><Money value={preview.totalDue} currency={currency} /></b></span>
          <span className="muted">Ostatnia rata: {preview.rows.length ? formatDate(preview.rows[preview.rows.length - 1].date, dateFormat) : '—'}</span>
        </div>
      ) : (
        <span className="tiny faint">Podaj kwotę, aby zobaczyć wyliczenie.</span>
      )}
    </div>
  )
}

const STATE_LABEL: Record<InstallmentRow['state'], string> = {
  paid: 'zapłacona', partial: 'częściowo', overdue: 'zaległa', next: 'najbliższa', future: '',
}

export function ScheduleTable({ s, currency, dateFormat }: { s: LoanSummary; currency: string; dateFormat: DateFormat }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="rtable" data-testid="schedule-table">
        <thead>
          <tr><th>#</th><th>Termin</th><th>Kapitał</th><th>Odsetki</th><th>Rata</th><th>Pozostało</th><th /></tr>
        </thead>
        <tbody>
          {s.rows.map((r) => (
            <tr key={r.n} className={`sched-${r.state}`}>
              <td>{r.n}</td>
              <td>{formatDate(r.date, dateFormat)}</td>
              <td><Money value={r.principal} currency={currency} /></td>
              <td><Money value={r.interest} currency={currency} /></td>
              <td><b><Money value={r.total} currency={currency} /></b>{r.fee > 0 && <span className="tiny faint"> (w tym opłata)</span>}</td>
              <td className="muted"><Money value={r.remaining} currency={currency} /></td>
              <td>
                {STATE_LABEL[r.state] && (
                  <span className={`badge ${r.state === 'paid' ? 'pos' : r.state === 'overdue' ? 'neg' : r.state === 'next' ? 'accent' : 'warn'}`}>{STATE_LABEL[r.state]}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={2}>Razem</th>
            <td><Money value={s.totalPrincipal} currency={currency} /></td>
            <td><Money value={s.totalInterest} currency={currency} /></td>
            <td><Money value={s.totalDue} currency={currency} /></td>
            <td colSpan={2} />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
