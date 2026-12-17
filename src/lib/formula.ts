/**
 * Własne wskaźniki w raportach, np. „jedzenie ÷ przychody”.
 * Bezpieczny parser (tokenizer + zejście rekurencyjne) – żadnego eval ani Function.
 *
 * Zmienne:
 *  - przychody, wydatki, bilans – kwoty w walucie głównej (w złotych, nie groszach),
 *  - operacje – liczba operacji (bez przelewów), dni – liczba dni okresu,
 *  - nazwa kategorii (bez polskich znaków i wielkości liter) lub [Nazwa ze spacjami] – suma operacji
 *    w kategorii wraz z podkategoriami (z uwzględnieniem podziału operacji na części),
 *  - #tag – suma operacji z tym tagiem (wydatki i przychody liczone jako wartości dodatnie).
 * Działania: + − * × / ÷ ( ) oraz liczby z przecinkiem lub kropką.
 */
import type { Account, Category, Transaction } from '../db/types'
import { diffDays, type DateRange } from './dates'
import { normalizeText, partsInBase, txInBase, withDescendants, type FxSettings } from './finance'
import { currencyDecimals } from './money'

export type IndicatorFormat = 'percent' | 'money' | 'number'
export interface ReportIndicator {
  name: string
  expr: string
  format: IndicatorFormat
}

type Node =
  | { k: 'num'; v: number }
  | { k: 'var'; name: string; ref: VarRef }
  | { k: 'neg'; e: Node }
  | { k: 'bin'; op: '+' | '-' | '*' | '/'; l: Node; r: Node }

export type VarRef =
  | { kind: 'builtin'; key: 'income' | 'expense' | 'net' | 'count' | 'days' }
  | { kind: 'category'; ids: string[] }
  | { kind: 'tag'; tag: string }

type Tok = { t: 'num'; v: number } | { t: 'op'; v: string } | { t: 'id'; v: string; raw: string } | { t: 'cat'; v: string } | { t: 'tag'; v: string }

const BUILTINS: Record<string, VarRef & { kind: 'builtin' }> = {
  przychody: { kind: 'builtin', key: 'income' },
  przychod: { kind: 'builtin', key: 'income' },
  wplywy: { kind: 'builtin', key: 'income' },
  wydatki: { kind: 'builtin', key: 'expense' },
  wydatek: { kind: 'builtin', key: 'expense' },
  bilans: { kind: 'builtin', key: 'net' },
  oszczednosci: { kind: 'builtin', key: 'net' },
  operacje: { kind: 'builtin', key: 'count' },
  dni: { kind: 'builtin', key: 'days' },
}

export const FORMULA_VARIABLES: { name: string; desc: string }[] = [
  { name: 'przychody', desc: 'suma przychodów' },
  { name: 'wydatki', desc: 'suma wydatków' },
  { name: 'bilans', desc: 'przychody − wydatki' },
  { name: 'operacje', desc: 'liczba operacji' },
  { name: 'dni', desc: 'liczba dni okresu' },
  { name: 'jedzenie', desc: 'kategoria (z podkategoriami)' },
  { name: '[Dom i rachunki]', desc: 'kategoria ze spacjami' },
  { name: '#wakacje', desc: 'operacje z tagiem' },
]

export class FormulaError extends Error {}

function tokenize(src: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  const s = src.replace(/−/g, '-')
  while (i < s.length) {
    const c = s[i]
    if (/\s/.test(c)) { i++; continue }
    if ('+-*/()×÷:'.includes(c)) {
      out.push({ t: 'op', v: c === '×' ? '*' : c === '÷' || c === ':' ? '/' : c })
      i++
      continue
    }
    if (/[0-9]/.test(c) || ((c === ',' || c === '.') && /[0-9]/.test(s[i + 1] ?? ''))) {
      let j = i
      while (j < s.length && /[0-9\s]/.test(s[j]) && !(s[j] === ' ' && !/[0-9]/.test(s[j + 1] ?? ''))) j++
      if (s[j] === ',' || s[j] === '.') {
        j++
        while (j < s.length && /[0-9]/.test(s[j])) j++
      }
      const v = Number(s.slice(i, j).replace(/\s/g, '').replace(',', '.'))
      if (!Number.isFinite(v)) throw new FormulaError(`Nieprawidłowa liczba „${s.slice(i, j)}”`)
      // procent zapisany wprost, np. 30%
      if (s[j] === '%') {
        out.push({ t: 'num', v: v / 100 })
        j++
      } else out.push({ t: 'num', v })
      i = j
      continue
    }
    if (c === '[') {
      const j = s.indexOf(']', i)
      if (j < 0) throw new FormulaError('Brak zamykającego nawiasu ]')
      const name = s.slice(i + 1, j).trim()
      if (!name) throw new FormulaError('Pusta nazwa kategorii w [ ]')
      out.push({ t: 'cat', v: name })
      i = j + 1
      continue
    }
    if (c === '#') {
      let j = i + 1
      while (j < s.length && /[\p{L}\p{N}_-]/u.test(s[j])) j++
      if (j === i + 1) throw new FormulaError('Po # podaj nazwę tagu')
      out.push({ t: 'tag', v: s.slice(i + 1, j) })
      i = j
      continue
    }
    if (/[\p{L}_]/u.test(c)) {
      let j = i
      while (j < s.length && /[\p{L}\p{N}_]/u.test(s[j])) j++
      const raw = s.slice(i, j)
      out.push({ t: 'id', v: normalizeText(raw), raw })
      i = j
      continue
    }
    throw new FormulaError(`Niedozwolony znak „${c}”`)
  }
  return out
}

/** Parsuje formułę; nazwy kategorii rozwiązywane według listy kategorii. */
export function parseFormula(src: string, categories: Category[]): Node {
  if (!src.trim()) throw new FormulaError('Wpisz formułę, np. jedzenie / przychody')
  if (src.length > 300) throw new FormulaError('Formuła jest za długa (maks. 300 znaków)')
  const toks = tokenize(src)
  let p = 0
  const live = categories.filter((c) => c.deleted !== 1)
  const resolveCat = (name: string, raw: string): VarRef => {
    const n = normalizeText(name).replace(/\s+/g, ' ').trim()
    const hits = live.filter((c) => {
      const cn = normalizeText(c.name).replace(/\s+/g, ' ').trim()
      return cn === n || cn.replace(/\s/g, '_') === n
    })
    if (!hits.length) throw new FormulaError(`Nie znam „${raw}” – to nie jest zmienna ani nazwa kategorii`)
    return { kind: 'category', ids: hits.map((c) => c.id) }
  }
  let depth = 0
  const peek = () => toks[p]
  const isOp = (v: string) => peek()?.t === 'op' && (peek() as { v: string }).v === v
  function primary(): Node {
    const t = toks[p++]
    if (!t) throw new FormulaError('Formuła urywa się – brakuje liczby lub zmiennej')
    if (t.t === 'num') return { k: 'num', v: t.v }
    if (t.t === 'op' && t.v === '-') return { k: 'neg', e: primary() }
    if (t.t === 'op' && t.v === '+') return primary()
    if (t.t === 'op' && t.v === '(') {
      if (++depth > 30) throw new FormulaError('Za dużo zagnieżdżonych nawiasów')
      const e = expr()
      depth--
      if (!isOp(')')) throw new FormulaError('Brak zamykającego nawiasu )')
      p++
      return e
    }
    if (t.t === 'id') {
      const b = BUILTINS[t.v]
      return { k: 'var', name: t.raw, ref: b ?? resolveCat(t.raw, t.raw) }
    }
    if (t.t === 'cat') return { k: 'var', name: `[${t.v}]`, ref: resolveCat(t.v, t.v) }
    if (t.t === 'tag') return { k: 'var', name: `#${t.v}`, ref: { kind: 'tag', tag: t.v.toLowerCase() } }
    throw new FormulaError(`Nieoczekiwany znak „${(t as { v: string }).v}”`)
  }
  function term(): Node {
    let l = primary()
    while (isOp('*') || isOp('/')) {
      const op = (toks[p++] as { v: '*' | '/' }).v
      l = { k: 'bin', op, l, r: primary() }
    }
    return l
  }
  function expr(): Node {
    let l = term()
    while (isOp('+') || isOp('-')) {
      const op = (toks[p++] as { v: '+' | '-' }).v
      l = { k: 'bin', op, l, r: term() }
    }
    return l
  }
  const n = expr()
  if (p < toks.length) {
    const t = toks[p]
    throw new FormulaError(t.t === 'op' && t.v === ')' ? 'Nadmiarowy nawias )' : 'Brakuje działania między wartościami (np. + lub ÷)')
  }
  return n
}

/** Wartości zmiennych dla zakresu dat (kwoty w jednostkach głównych waluty). */
export interface FormulaEnv {
  income: number
  expense: number
  count: number
  days: number
  byCategory: Map<string, number>
  byTag: Map<string, number>
  categories: Category[]
}

export function formulaEnv(
  d: { transactions: Transaction[]; accounts: Account[]; categories: Category[]; fx: FxSettings },
  range: DateRange,
  accountIds: string[] = [],
): FormulaEnv {
  const accById = new Map(d.accounts.map((a) => [a.id, a]))
  const accSet = accountIds.length ? new Set(accountIds) : null
  const unit = 10 ** currencyDecimals(d.fx.baseCurrency)
  const env: FormulaEnv = { income: 0, expense: 0, count: 0, days: diffDays(range.from, range.to) + 1, byCategory: new Map(), byTag: new Map(), categories: d.categories }
  for (const t of d.transactions) {
    if (t.deleted === 1 || t.type === 'transfer' || t.date < range.from || t.date > range.to) continue
    if (accSet && !accSet.has(t.accountId)) continue
    const base = txInBase(t, accById, d.fx)
    if (base === null) continue
    const v = base / unit
    env.count++
    if (t.type === 'income') env.income += v
    else env.expense += v
    for (const part of partsInBase(t, accById, d.fx) ?? []) {
      if (part.categoryId) env.byCategory.set(part.categoryId, (env.byCategory.get(part.categoryId) ?? 0) + part.value / unit)
    }
    for (const tg of new Set(t.tags.map((x) => x.toLowerCase()))) env.byTag.set(tg, (env.byTag.get(tg) ?? 0) + v)
  }
  return env
}

function varValue(ref: VarRef, env: FormulaEnv): number {
  if (ref.kind === 'builtin') {
    switch (ref.key) {
      case 'income': return env.income
      case 'expense': return env.expense
      case 'net': return env.income - env.expense
      case 'count': return env.count
      case 'days': return env.days
    }
  }
  if (ref.kind === 'tag') return env.byTag.get(ref.tag) ?? 0
  let sum = 0
  for (const id of withDescendants(ref.ids, env.categories)) sum += env.byCategory.get(id) ?? 0
  return sum
}

/** Oblicza wartość; null przy dzieleniu przez zero. */
export function evalFormula(n: Node, env: FormulaEnv): number | null {
  switch (n.k) {
    case 'num': return n.v
    case 'var': return varValue(n.ref, env)
    case 'neg': {
      const v = evalFormula(n.e, env)
      return v === null ? null : -v
    }
    case 'bin': {
      const l = evalFormula(n.l, env)
      const r = evalFormula(n.r, env)
      if (l === null || r === null) return null
      if (n.op === '+') return l + r
      if (n.op === '-') return l - r
      if (n.op === '*') return l * r
      if (Math.abs(r) < 1e-12) return null
      return l / r
    }
  }
}

/** Sprawdza formułę; zwraca komunikat błędu albo null. */
export function formulaError(expr: string, categories: Category[]): string | null {
  try {
    parseFormula(expr, categories)
    return null
  } catch (e) {
    return e instanceof FormulaError ? e.message : 'Nieprawidłowa formuła'
  }
}

export function formatIndicator(v: number | null, format: IndicatorFormat, currency: string): string {
  if (v === null || !Number.isFinite(v)) return '—'
  if (format === 'percent') return `${new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(v * 100)}%`
  if (format === 'money') {
    return new Intl.NumberFormat('pl-PL', { style: 'currency', currency, minimumFractionDigits: currencyDecimals(currency), maximumFractionDigits: currencyDecimals(currency) }).format(v)
  }
  return new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 }).format(v)
}

/** Sugerowany format na podstawie formuły (dzielenie kwot = procent). */
export function guessFormat(expr: string): IndicatorFormat {
  const n = normalizeText(expr)
  if (/[/÷:]/.test(expr) && !/\bdni\b|\boperacje\b/.test(n)) return 'percent'
  if (/\boperacje\b/.test(n) && !/[/÷:]/.test(expr)) return 'number'
  return 'money'
}
