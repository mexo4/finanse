/**
 * Operacje na datach kalendarzowych w strefie Europe/Warsaw.
 *
 * Daty transakcji przechowujemy jako łańcuch "YYYY-MM-DD" (data lokalna w Warszawie),
 * a arytmetykę wykonujemy w UTC, dzięki czemu zmiana czasu (DST) nie przesuwa dni.
 */

export const TIME_ZONE = 'Europe/Warsaw'
export type ISODate = string // YYYY-MM-DD

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isValidISODate(s: unknown): s is ISODate {
  if (typeof s !== 'string') return false
  const m = DATE_RE.exec(s)
  if (!m) return false
  const y = +m[1]
  const mo = +m[2]
  const d = +m[3]
  if (mo < 1 || mo > 12 || d < 1) return false
  return d <= daysInMonth(y, mo)
}

export function isValidTime(s: unknown): s is string {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s)
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function warsawParts(now: Date) {
  const parts = Object.fromEntries(partsFormatter.formatToParts(now).map((p) => [p.type, p.value]))
  return parts as Record<string, string>
}

/** Dzisiejsza data w Warszawie. */
export function todayISO(now: Date = new Date()): ISODate {
  const p = warsawParts(now)
  return `${p.year}-${p.month}-${p.day}`
}

/** Bieżąca godzina w Warszawie "HH:mm". */
export function nowTime(now: Date = new Date()): string {
  const p = warsawParts(now)
  return `${p.hour}:${p.minute}`
}

export function parseISO(s: ISODate): { y: number; m: number; d: number } {
  const m = DATE_RE.exec(s)
  if (!m) throw new Error(`Nieprawidłowa data: ${s}`)
  return { y: +m[1], m: +m[2], d: +m[3] }
}

export function toUTCms(s: ISODate): number {
  const { y, m, d } = parseISO(s)
  return Date.UTC(y, m - 1, d)
}

export function fromUTCms(ms: number): ISODate {
  const dt = new Date(ms)
  const y = dt.getUTCFullYear()
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function makeISO(y: number, m: number, d: number): ISODate {
  return fromUTCms(Date.UTC(y, m - 1, d))
}

export function addDays(s: ISODate, n: number): ISODate {
  return fromUTCms(toUTCms(s) + n * 86_400_000)
}

/** Dodaje miesiące; dzień jest przycinany do końca miesiąca (31.01 + 1 m = 28/29.02). */
export function addMonths(s: ISODate, n: number): ISODate {
  const { y, m, d } = parseISO(s)
  const total = y * 12 + (m - 1) + n
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  return makeISO(ny, nm, Math.min(d, daysInMonth(ny, nm)))
}

export function addYears(s: ISODate, n: number): ISODate {
  return addMonths(s, n * 12)
}

/** Liczba dni od a do b (b - a). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toUTCms(b) - toUTCms(a)) / 86_400_000)
}

export function compareISO(a: ISODate, b: ISODate): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function minISO(a: ISODate, b: ISODate) {
  return a < b ? a : b
}
export function maxISO(a: ISODate, b: ISODate) {
  return a > b ? a : b
}

/** Dzień tygodnia: 0 = poniedziałek ... 6 = niedziela. */
export function weekdayMon0(s: ISODate): number {
  return (new Date(toUTCms(s)).getUTCDay() + 6) % 7
}

export function startOfWeek(s: ISODate): ISODate {
  return addDays(s, -weekdayMon0(s))
}
export function endOfWeek(s: ISODate): ISODate {
  return addDays(startOfWeek(s), 6)
}
export function startOfMonth(s: ISODate): ISODate {
  const { y, m } = parseISO(s)
  return makeISO(y, m, 1)
}
export function endOfMonth(s: ISODate): ISODate {
  const { y, m } = parseISO(s)
  return makeISO(y, m, daysInMonth(y, m))
}
export function startOfYear(s: ISODate): ISODate {
  return makeISO(parseISO(s).y, 1, 1)
}
export function endOfYear(s: ISODate): ISODate {
  return makeISO(parseISO(s).y, 12, 31)
}

export function monthKey(s: ISODate): string {
  return s.slice(0, 7)
}

export function monthRange(key: string): DateRange {
  const start = `${key}-01`
  return { from: start, to: endOfMonth(start) }
}

export interface DateRange {
  from: ISODate
  to: ISODate
}

export type PeriodKind = 'day' | 'week' | 'month' | 'year' | 'custom'

export function rangeFor(kind: Exclude<PeriodKind, 'custom'>, anchor: ISODate): DateRange {
  switch (kind) {
    case 'day':
      return { from: anchor, to: anchor }
    case 'week':
      return { from: startOfWeek(anchor), to: endOfWeek(anchor) }
    case 'month':
      return { from: startOfMonth(anchor), to: endOfMonth(anchor) }
    case 'year':
      return { from: startOfYear(anchor), to: endOfYear(anchor) }
  }
}

/**
 * O ile okresów zakres `r` jest przesunięty względem okresu zawierającego `today`
 * (0 = bieżący, -1 = poprzedni, 1 = następny).
 */
export function periodOffset(kind: Exclude<PeriodKind, 'custom'>, r: DateRange, today: ISODate): number {
  const cur = rangeFor(kind, today)
  switch (kind) {
    case 'day':
      return diffDays(cur.from, r.from)
    case 'week':
      return Math.round(diffDays(cur.from, startOfWeek(r.from)) / 7)
    case 'month': {
      const a = parseISO(cur.from)
      const b = parseISO(r.from)
      return (b.y - a.y) * 12 + (b.m - a.m)
    }
    case 'year':
      return parseISO(r.from).y - parseISO(cur.from).y
  }
}

/** Zakres okresu przesuniętego o `offset` względem okresu zawierającego `today`. */
export function rangeAt(kind: Exclude<PeriodKind, 'custom'>, today: ISODate, offset: number): DateRange {
  const cur = rangeFor(kind, today)
  return offset === 0 ? cur : shiftRange(kind, cur, offset)
}

/** Liczba dni w zakresie (włącznie z oboma końcami). */
export function rangeLength(r: DateRange): number {
  return diffDays(r.from, r.to) + 1
}

export function inRange(s: ISODate, r: DateRange): boolean {
  return s >= r.from && s <= r.to
}

/** Przesuwa okres o `dir` jednostek (np. poprzedni / następny miesiąc). */
export function shiftRange(kind: PeriodKind, r: DateRange, dir: number): DateRange {
  switch (kind) {
    case 'day':
      return { from: addDays(r.from, dir), to: addDays(r.to, dir) }
    case 'week':
      return { from: addDays(r.from, 7 * dir), to: addDays(r.to, 7 * dir) }
    case 'month': {
      const from = addMonths(startOfMonth(r.from), dir)
      return { from, to: endOfMonth(from) }
    }
    case 'year': {
      const from = addYears(startOfYear(r.from), dir)
      return { from, to: endOfYear(from) }
    }
    case 'custom': {
      const len = rangeLength(r)
      return { from: addDays(r.from, len * dir), to: addDays(r.to, len * dir) }
    }
  }
}

/** Okres poprzedni do porównań (ta sama długość / jednostka). */
export function previousRange(kind: PeriodKind, r: DateRange): DateRange {
  return shiftRange(kind, r, -1)
}

export function eachDay(r: DateRange): ISODate[] {
  const out: ISODate[] = []
  const n = rangeLength(r)
  for (let i = 0; i < n && i < 4000; i++) out.push(addDays(r.from, i))
  return out
}

export type DateFormat = 'dd.MM.yyyy' | 'yyyy-MM-dd' | 'd MMM yyyy'

const MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia']
const MONTHS_NOM = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień']
const MONTHS_SHORT = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru']
const WEEKDAYS = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela']
const WEEKDAYS_SHORT = ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd']

export function formatDate(s: ISODate, fmt: DateFormat = 'dd.MM.yyyy'): string {
  if (!isValidISODate(s)) return s
  const { y, m, d } = parseISO(s)
  switch (fmt) {
    case 'yyyy-MM-dd':
      return s
    case 'd MMM yyyy':
      return `${d} ${MONTHS_SHORT[m - 1]} ${y}`
    default:
      return `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`
  }
}

export function monthName(m: number): string {
  return MONTHS_NOM[m - 1]
}
export function monthShort(m: number): string {
  return MONTHS_SHORT[m - 1]
}
export function weekdayShort(s: ISODate): string {
  return WEEKDAYS_SHORT[weekdayMon0(s)]
}

/** Nagłówek grupy dnia na liście transakcji, np. "Dziś", "Wczoraj", "środa, 9 grudnia". */
export function dayHeading(s: ISODate, today: ISODate): string {
  const diff = diffDays(s, today)
  const { y, m, d } = parseISO(s)
  const base = `${WEEKDAYS[weekdayMon0(s)]}, ${d} ${MONTHS_GEN[m - 1]}${y !== parseISO(today).y ? ' ' + y : ''}`
  if (diff === 0) return `Dziś · ${base}`
  if (diff === 1) return `Wczoraj · ${base}`
  if (diff === -1) return `Jutro · ${base}`
  return base
}

export function shortDay(s: ISODate): string {
  const { m, d } = parseISO(s)
  return `${d} ${MONTHS_SHORT[m - 1]}`
}

/** Opis okresu do nagłówka selektora. */
export function rangeLabel(kind: PeriodKind, r: DateRange, today: ISODate): string {
  const f = parseISO(r.from)
  const t = parseISO(r.to)
  switch (kind) {
    case 'day': {
      const diff = diffDays(r.from, today)
      if (diff === 0) return 'Dziś'
      if (diff === 1) return 'Wczoraj'
      return `${f.d} ${MONTHS_GEN[f.m - 1]} ${f.y}`
    }
    case 'week': {
      if (inRange(today, r)) return 'Ten tydzień'
      if (inRange(addDays(today, -7), r)) return 'Poprzedni tydzień'
      return `${shortDay(r.from)} – ${shortDay(r.to)} ${t.y}`
    }
    case 'month':
      return `${MONTHS_NOM[f.m - 1]} ${f.y}`
    case 'year':
      return `${f.y}`
    case 'custom':
      if (r.from === r.to) return `${f.d} ${MONTHS_SHORT[f.m - 1]} ${f.y}`
      return `${f.d} ${MONTHS_SHORT[f.m - 1]}${f.y !== t.y ? ' ' + f.y : ''} – ${t.d} ${MONTHS_SHORT[t.m - 1]} ${t.y}`
  }
}
