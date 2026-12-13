/**
 * Arytmetyka pieniężna.
 *
 * Wszystkie kwoty przechowujemy jako liczby całkowite w najmniejszych jednostkach
 * waluty (np. grosze). Parsowanie tekstu odbywa się na łańcuchach znaków, bez
 * mnożenia liczb zmiennoprzecinkowych, a przeliczenia walut korzystają z BigInt.
 */

export interface CurrencyInfo {
  code: string
  name: string
  decimals: number
}

export const CURRENCIES: CurrencyInfo[] = [
  { code: 'PLN', name: 'Złoty polski', decimals: 2 },
  { code: 'EUR', name: 'Euro', decimals: 2 },
  { code: 'USD', name: 'Dolar amerykański', decimals: 2 },
  { code: 'GBP', name: 'Funt brytyjski', decimals: 2 },
  { code: 'CHF', name: 'Frank szwajcarski', decimals: 2 },
  { code: 'CZK', name: 'Korona czeska', decimals: 2 },
  { code: 'SEK', name: 'Korona szwedzka', decimals: 2 },
  { code: 'NOK', name: 'Korona norweska', decimals: 2 },
  { code: 'DKK', name: 'Korona duńska', decimals: 2 },
  { code: 'HUF', name: 'Forint węgierski', decimals: 2 },
  { code: 'UAH', name: 'Hrywna ukraińska', decimals: 2 },
  { code: 'JPY', name: 'Jen japoński', decimals: 0 },
]

/** Skala kursów walut: kurs przechowywany jako liczba całkowita * 1 000 000. */
export const RATE_SCALE = 1_000_000

export function currencyDecimals(code: string): number {
  return CURRENCIES.find((c) => c.code === code)?.decimals ?? 2
}

export function isValidMinor(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value)
}

/**
 * Zamienia tekst wpisany przez użytkownika ("12,50", "1 234.5", "7") na liczbę
 * całkowitą w jednostkach minimalnych. Zwraca null dla niepoprawnych danych.
 * Ujemne wartości są dozwolone tylko przy allowNegative.
 */
export function parseAmount(input: string, decimals = 2, allowNegative = false): number | null {
  if (typeof input !== 'string') return null
  let s = input.replace(/[\s  ]/g, '').replace(/zł|pln/gi, '')
  if (s === '') return null
  let negative = false
  if (s.startsWith('-')) {
    if (!allowNegative) return null
    negative = true
    s = s.slice(1)
  }
  // Dopuszczamy przecinek albo kropkę jako separator dziesiętny (jeden).
  s = s.replace(',', '.')
  const re = decimals > 0 ? new RegExp(`^(\\d+)(?:\\.(\\d{0,${decimals}}))?$`) : /^(\d+)$/
  const m = re.exec(s)
  if (!m) return null
  const intPart = m[1]
  const fracPart = (m[2] ?? '').padEnd(decimals, '0')
  const big = BigInt(intPart) * 10n ** BigInt(decimals) + (decimals > 0 ? BigInt(fracPart || '0') : 0n)
  if (big > BigInt(Number.MAX_SAFE_INTEGER)) return null
  const n = Number(big)
  return negative ? -n : n
}

/** Zamienia jednostki minimalne na tekst dziesiętny z kropką, np. 1250 -> "12.50". */
export function minorToDecimalString(minor: number, decimals = 2): string {
  const negative = minor < 0
  const abs = BigInt(Math.abs(minor))
  if (decimals === 0) return (negative ? '-' : '') + abs.toString()
  const base = 10n ** BigInt(decimals)
  const int = abs / base
  const frac = (abs % base).toString().padStart(decimals, '0')
  return `${negative ? '-' : ''}${int}.${frac}`
}

/** Wartość do pola formularza w polskim formacie ("12,50"). */
export function minorToInput(minor: number, decimals = 2): string {
  return minorToDecimalString(minor, decimals).replace('.', ',')
}

const formatters = new Map<string, Intl.NumberFormat>()

function getFormatter(currency: string, decimals: number, signDisplay: 'auto' | 'always' | 'exceptZero') {
  const key = `${currency}|${decimals}|${signDisplay}`
  let f = formatters.get(key)
  if (!f) {
    try {
      f = new Intl.NumberFormat('pl-PL', {
        style: 'currency',
        currency,
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
        signDisplay,
        // Grupujemy też liczby 4-cyfrowe ("1 234,56 zł") dla czytelności i wyrównania kolumn.
        useGrouping: 'always',
      })
    } catch {
      f = new Intl.NumberFormat('pl-PL', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
        signDisplay,
        useGrouping: 'always',
      })
    }
    formatters.set(key, f)
  }
  return f
}

/**
 * Formatuje kwotę do wyświetlenia. Formatowanie odbywa się z tekstu dziesiętnego,
 * więc nie traci precyzji nawet dla dużych kwot.
 */
export function formatMoney(
  minor: number,
  currency = 'PLN',
  opts: { sign?: 'auto' | 'always' | 'exceptZero'; compact?: boolean } = {},
): string {
  const decimals = currencyDecimals(currency)
  if (opts.compact && Math.abs(minor) >= 100_000 * 10 ** decimals) {
    const f = new Intl.NumberFormat('pl-PL', {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    })
    return f.format(minor / 10 ** decimals)
  }
  const f = getFormatter(currency, decimals, opts.sign ?? 'auto')
  // Intl.NumberFormat przyjmuje łańcuch dziesiętny i formatuje go dokładnie.
  return f.format(minorToDecimalString(minor, decimals) as unknown as number)
}

/** Dzielenie całkowite z zaokrągleniem "połówki od zera" (BigInt). */
function divRoundHalfAway(num: bigint, den: bigint): bigint {
  if (den === 0n) throw new Error('Dzielenie przez zero')
  const negative = num < 0n !== den < 0n
  const a = num < 0n ? -num : num
  const b = den < 0n ? -den : den
  const q = (a + b / 2n) / b
  return negative ? -q : q
}

/**
 * Przelicza kwotę z waluty `from` do `to`.
 * `rates` to kursy w skali RATE_SCALE wyrażające wartość 1 jednostki waluty
 * w walucie bazowej (dla waluty bazowej kurs = RATE_SCALE).
 * Zwraca null, gdy brak kursu.
 */
export function convertMinor(
  minor: number,
  from: string,
  to: string,
  rates: Record<string, number>,
  base: string,
): number | null {
  if (from === to) return minor
  const rFrom = from === base ? RATE_SCALE : rates[from]
  const rTo = to === base ? RATE_SCALE : rates[to]
  if (!rFrom || !rTo) return null
  const dFrom = currencyDecimals(from)
  const dTo = currencyDecimals(to)
  // amount_to = amount_from * rFrom / rTo, skorygowane o różnicę miejsc dziesiętnych
  let num = BigInt(minor) * BigInt(rFrom)
  let den = BigInt(rTo)
  if (dTo > dFrom) num *= 10n ** BigInt(dTo - dFrom)
  if (dFrom > dTo) den *= 10n ** BigInt(dFrom - dTo)
  const result = divRoundHalfAway(num, den)
  if (result > BigInt(Number.MAX_SAFE_INTEGER) || result < -BigInt(Number.MAX_SAFE_INTEGER)) return null
  return Number(result)
}

/** Bezpieczna suma liczb całkowitych (rzuca wyjątek przy przekroczeniu zakresu). */
export function sumMinor(values: Iterable<number>): number {
  let total = 0
  for (const v of values) {
    total += v
  }
  if (!Number.isSafeInteger(total)) throw new Error('Przekroczono zakres kwot')
  return total
}

/** Procent jako liczba (do wyświetlania), np. 12.5 */
export function percent(part: number, total: number): number {
  if (total === 0) return 0
  return (part / total) * 100
}

export function formatPercent(value: number, digits = 1): string {
  return new Intl.NumberFormat('pl-PL', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(value) + '%'
}

/** Dzielenie kwoty przez liczbę całkowitą z zaokrągleniem (np. średnia dzienna). */
export function divideMinor(minor: number, by: number): number {
  if (by <= 0) return 0
  return Number(divRoundHalfAway(BigInt(minor), BigInt(by)))
}
