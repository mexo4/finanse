/**
 * Notatki przypięte do dni kalendarza i scenariusze „co jeśli” dla prognozy salda.
 * Kwoty w walucie głównej (jednostki minimalne).
 */
import type { DayNote, Scenario } from '../db/types'
import { addDays, addMonths, type ISODate } from './dates'
import type { ForecastDay } from './forecast'

/** Kolejne daty od `start` co krok (bez dryfu: zawsze liczone od daty początkowej). */
function stepped(start: ISODate, step: 'week' | 'month' | 'year', from: ISODate, to: ISODate, until: ISODate | null, limit: number): ISODate[] {
  const out: ISODate[] = []
  const end = until && until < to ? until : to
  if (start > end) return out
  let k = 0
  // Przeskok blisko początku zakresu, aby nie iterować przez lata historii
  if (start < from) {
    if (step === 'week') k = Math.max(0, Math.floor((Date.parse(from) - Date.parse(start)) / (7 * 86_400_000)) - 1)
    else {
      const months = (Number(from.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + (Number(from.slice(5, 7)) - Number(start.slice(5, 7)))
      k = Math.max(0, Math.floor(months / (step === 'year' ? 12 : 1)) - 1)
    }
  }
  for (; out.length < limit && k < 100_000; k++) {
    const d = step === 'week' ? addDays(start, 7 * k) : addMonths(start, (step === 'year' ? 12 : 1) * k)
    if (d > end) break
    if (d >= from) out.push(d)
  }
  return out
}

/** Daty wystąpień notatki w zakresie. */
export function noteOccurrences(n: Pick<DayNote, 'date' | 'repeat'>, from: ISODate, to: ISODate, limit = 400): ISODate[] {
  if (n.repeat === 'none') return n.date >= from && n.date <= to ? [n.date] : []
  return stepped(n.date, n.repeat === 'monthly' ? 'month' : 'year', from, to, null, limit)
}

export function isNoteDone(n: Pick<DayNote, 'doneDates'>, date: ISODate): boolean {
  return n.doneDates.includes(date)
}

/** Najbliższe niezrobione wystąpienia notatek od dziś. */
export function upcomingNotes(notes: DayNote[], today: ISODate, days = 60, limit = 20): { note: DayNote; date: ISODate }[] {
  const out: { note: DayNote; date: ISODate }[] = []
  const to = addDays(today, days)
  for (const n of notes) {
    if (n.deleted === 1) continue
    for (const d of noteOccurrences(n, today, to, 50)) if (!isNoteDone(n, d)) out.push({ note: n, date: d })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.note.title.localeCompare(b.note.title, 'pl')).slice(0, limit)
}

/** Pozycje do prognozy z notatek z kwotą (tylko przyszłe, niezrobione, z włączonym „wliczaj do prognozy”). */
export function notePlannedItems(notes: DayNote[], from: ISODate, to: ISODate): { date: ISODate; label: string; amount: number }[] {
  const out: { date: ISODate; label: string; amount: number }[] = []
  for (const n of notes) {
    if (n.deleted === 1 || !n.inForecast || !n.amount) continue
    for (const d of noteOccurrences(n, from, to)) {
      if (isNoteDone(n, d)) continue
      out.push({ date: d, label: `Notatka: ${n.title}`, amount: n.kind === 'income' ? n.amount : -n.amount })
    }
  }
  return out
}

/** Daty wystąpień scenariusza w zakresie. */
export function scenarioOccurrences(s: Pick<Scenario, 'date' | 'repeat' | 'until'>, from: ISODate, to: ISODate, limit = 800): ISODate[] {
  if (s.repeat === 'once') return s.date >= from && s.date <= to ? [s.date] : []
  return stepped(s.date, s.repeat === 'weekly' ? 'week' : s.repeat === 'monthly' ? 'month' : 'year', from, to, s.until, limit)
}

export interface ScenarioDay {
  date: ISODate
  /** Saldo bez scenariuszy */
  base: number
  /** Saldo z włączonymi scenariuszami */
  scenario: number
  forecast: boolean
  items: { label: string; amount: number }[]
}

/**
 * Nakłada scenariusze na prognozę: każde wystąpienie po dniu dzisiejszym zmienia saldo od tego dnia.
 * Wystąpienia z przeszłości są pomijane – scenariusz to hipoteza na przyszłość.
 */
export function applyScenarios(days: ForecastDay[], scenarios: Scenario[], today: ISODate): ScenarioDay[] {
  if (!days.length) return []
  const from = days[0].date > today ? days[0].date : addDays(today, 1)
  const to = days[days.length - 1].date
  const byDay = new Map<ISODate, { label: string; amount: number }[]>()
  if (from <= to) {
    for (const s of scenarios) {
      if (s.deleted === 1 || !s.enabled) continue
      for (const d of scenarioOccurrences(s, from, to)) {
        const l = byDay.get(d) ?? []
        l.push({ label: s.name, amount: s.type === 'income' ? s.amount : -s.amount })
        byDay.set(d, l)
      }
    }
  }
  let shift = 0
  return days.map((f) => {
    const items = byDay.get(f.date) ?? []
    shift += items.reduce((s, x) => s + x.amount, 0)
    return { date: f.date, base: f.balance, scenario: f.balance + shift, forecast: f.forecast, items }
  })
}

export interface ScenarioSummary {
  endBase: number
  endScenario: number
  lowBase: { date: ISODate; value: number } | null
  lowScenario: { date: ISODate; value: number } | null
  /** Pierwszy dzień, w którym saldo ze scenariuszami spada poniżej zera (a bez nich nie) */
  firstNegative: ISODate | null
  totalEffect: number
}

export function summarizeScenarios(days: ScenarioDay[]): ScenarioSummary | null {
  if (!days.length) return null
  const fut = days.filter((d) => d.forecast)
  const low = (k: 'base' | 'scenario') =>
    fut.reduce<{ date: ISODate; value: number } | null>((m, d) => (!m || d[k] < m.value ? { date: d.date, value: d[k] } : m), null)
  const last = days[days.length - 1]
  const neg = fut.find((d) => d.scenario < 0 && d.base >= 0)
  return {
    endBase: last.base,
    endScenario: last.scenario,
    lowBase: low('base'),
    lowScenario: low('scenario'),
    firstNegative: neg?.date ?? null,
    totalEffect: last.scenario - last.base,
  }
}
