/**
 * Import wyciągów bankowych (CSV) – parser odporny na formaty polskich banków:
 * separator ; , lub tabulator, cudzysłowy, przecinek dziesiętny, spacje tysięcy,
 * daty dd.MM.yyyy / dd-MM-yyyy / dd/MM/yyyy / yyyy-MM-dd.
 */
import type { CategoryKind, Rule, Transaction } from '../db/types'
import { isValidISODate, type ISODate } from './dates'
import { autoCategory } from './automation'
import { normalizeText } from './finance'

/** Wykrywa separator na podstawie pierwszych wierszy (poza cudzysłowami). */
export function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 10)
  let best = ';'
  let bestScore = -1
  for (const d of [';', '\t', ',']) {
    const counts = sample.map((l) => splitLine(l, d).length)
    if (!counts.length) continue
    const min = Math.min(...counts)
    // Separator daje stałą (lub prawie stałą) liczbę kolumn > 1.
    const score = min > 1 ? min * 10 - (Math.max(...counts) - min) : 0
    if (score > bestScore) {
      best = d
      bestScore = score
    }
  }
  return best
}

function splitLine(line: string, d: string): string[] {
  return parseDelimited(line, d)[0] ?? []
}

/** Parser CSV zgodny z RFC 4180 (cudzysłowy, "" wewnątrz pola, znaki nowej linii w polu). */
export function parseDelimited(text: string, delimiter?: string): string[][] {
  const src = text.replace(/^﻿/, '')
  const d = delimiter ?? detectDelimiter(src)
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += c
    } else if (c === '"' && field.trim() === '') {
      quoted = true
      field = ''
    } else if (c === d) {
      row.push(field.trim())
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(field.trim())
      if (row.some((x) => x !== '')) rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  row.push(field.trim())
  if (row.some((x) => x !== '')) rows.push(row)
  return rows
}

/** Data z wyciągu → ISO (obsługuje też datę z godziną). */
export function parseBankDate(input: string): ISODate | null {
  const s = input.trim()
  let m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(s)
  if (m) return iso(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})/.exec(s)
  if (m) return iso(+m[3], +m[2], +m[1])
  return null
}

function iso(y: number, m: number, d: number): ISODate | null {
  const v = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  return isValidISODate(v) ? v : null
}

/**
 * Kwota z wyciągu → jednostki minimalne ze znakiem (bez liczb zmiennoprzecinkowych).
 * Obsługuje: "-1 234,56", "1.234,56", "1,234.56", "-12.5 PLN", "(12,00)".
 */
export function parseBankAmount(input: string): number | null {
  let s = input.replace(/[\s  ]/g, '').replace(/[A-Za-zł]+$/u, '').replace(/^[A-Za-zł]+/u, '')
  if (!s) return null
  let negative = false
  if (/^\(.*\)$/.test(s)) {
    negative = true
    s = s.slice(1, -1)
  }
  if (s.startsWith('-') || s.startsWith('−')) {
    negative = !negative
    s = s.slice(1)
  } else if (s.startsWith('+')) s = s.slice(1)
  if (s.endsWith('-')) {
    negative = !negative
    s = s.slice(0, -1)
  }
  if (!/^[\d.,']+$/.test(s)) return null
  s = s.replace(/'/g, '')
  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')
  let intPart: string
  let frac = ''
  if (lastComma >= 0 && lastDot >= 0) {
    const decAt = Math.max(lastComma, lastDot)
    intPart = s.slice(0, decAt).replace(/[.,]/g, '')
    frac = s.slice(decAt + 1)
  } else if (lastComma >= 0 || lastDot >= 0) {
    const sep = lastComma >= 0 ? ',' : '.'
    const parts = s.split(sep)
    // "1.234.567" – wiele separatorów = separator tysięcy
    if (parts.length > 2) {
      intPart = parts.join('')
    } else {
      intPart = parts[0]
      frac = parts[1]
    }
  } else intPart = s
  if (!/^\d*$/.test(intPart) || !/^\d*$/.test(frac) || frac.length > 2 || (!intPart && !frac)) return null
  const minor = Number(intPart || '0') * 100 + Number((frac + '00').slice(0, 2))
  if (!Number.isSafeInteger(minor)) return null
  return negative ? -minor : minor
}

export interface ColumnMapping {
  date: number
  amount: number
  /** Kolumny łączone w tytuł (np. opis + kontrahent) */
  title: number[]
  /** Opcjonalnie osobne kolumny obciążeń i uznań zamiast jednej kwoty ze znakiem */
  debit?: number
  credit?: number
}

/** Zgaduje kolumny na podstawie nagłówków. */
export function guessMapping(header: string[]): ColumnMapping {
  const h = header.map((x) => normalizeText(x))
  const find = (re: RegExp, exclude: number[] = []) => h.findIndex((x, i) => re.test(x) && !exclude.includes(i))
  let date = find(/data (operacji|transakcji|ksiegowania)|^data|date/)
  if (date < 0) date = 0
  let amount = find(/^kwota|kwota operacji|kwota transakcji|amount|wartosc|^kwota w walucie rachunku/, [date])
  const debit = find(/obciazen|wydatk|debit|wyplat/, [date])
  const credit = find(/uznani|wplyw|credit|wplat/, [date])
  const titleCols: number[] = []
  for (const re of [/opis|tytul|title|description|szczegoly/, /kontrahent|odbiorca|nadawca|nazwa|payee|merchant/]) {
    const i = find(re, [date, amount, ...titleCols])
    if (i >= 0) titleCols.push(i)
  }
  if (amount < 0 && debit < 0) amount = Math.min(1, header.length - 1)
  const mapping: ColumnMapping = { date, amount, title: titleCols.length ? titleCols : [Math.min(2, header.length - 1)] }
  if (amount < 0 && debit >= 0 && credit >= 0) {
    mapping.amount = -1
    mapping.debit = debit
    mapping.credit = credit
  }
  return mapping
}

export interface ImportRow {
  line: number
  date: ISODate | null
  /** Kwota ze znakiem (ujemna = wydatek) */
  signed: number | null
  title: string
  error: string | null
  type: 'income' | 'expense'
  amount: number
  categoryId: string | null
  tags: string[]
  /** Identyfikator deterministyczny – ponowny import tego samego wiersza nie tworzy kopii */
  id: string
  duplicate: boolean
}

/** Krótki, stabilny skrót (FNV-1a 53-bit) do budowy identyfikatorów importu. */
export function hash(s: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 16777619)
    h2 = Math.imul(h2 ^ c, 2246822507)
  }
  return ((h2 >>> 0).toString(36) + (h1 >>> 0).toString(36)).slice(0, 14)
}

export interface BuildOptions {
  accountId: string
  hasHeader: boolean
  invert: boolean
  rules: Rule[]
  history: Transaction[]
  existing: Transaction[]
}

/** Zamienia wiersze CSV na operacje do importu (z kategoriami z reguł i wykrywaniem duplikatów). */
export function buildImportRows(rows: string[][], mapping: ColumnMapping, opts: BuildOptions): ImportRow[] {
  const data = opts.hasHeader ? rows.slice(1) : rows
  const existingKeys = new Set(
    opts.existing
      .filter((t) => t.deleted !== 1 && t.accountId === opts.accountId && t.type !== 'transfer')
      .map((t) => `${t.date}|${t.type}|${t.amount}`),
  )
  const existingIds = new Set(opts.existing.map((t) => t.id))
  const seen = new Map<string, number>()
  return data.map((r, i) => {
    const line = i + (opts.hasHeader ? 2 : 1)
    const date = parseBankDate(r[mapping.date] ?? '')
    let signed: number | null
    if (mapping.amount >= 0) signed = parseBankAmount(r[mapping.amount] ?? '')
    else {
      const debit = parseBankAmount(r[mapping.debit ?? -1] ?? '')
      const credit = parseBankAmount(r[mapping.credit ?? -1] ?? '')
      signed = debit ? -Math.abs(debit) : credit ? Math.abs(credit) : null
    }
    if (signed != null && opts.invert) signed = -signed
    const title = mapping.title
      .map((c) => r[c] ?? '')
      .filter(Boolean)
      .join(' · ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120)
    let error: string | null = null
    if (!date) error = 'Nieprawidłowa data'
    else if (signed == null) error = 'Nieprawidłowa kwota'
    else if (signed === 0) error = 'Kwota równa zero'
    const type: CategoryKind = (signed ?? 0) < 0 ? 'expense' : 'income'
    const amount = Math.abs(signed ?? 0)
    const base = `${opts.accountId}|${date}|${signed}|${normalizeText(title)}`
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    const id = `imp_${hash(`${base}|${n}`)}`
    const auto = error ? null : autoCategory(opts.rules, opts.history, title, type)
    const duplicate = !error && (existingIds.has(id) || existingKeys.has(`${date}|${type}|${amount}`))
    return {
      line,
      date,
      signed,
      title,
      error,
      type,
      amount,
      categoryId: auto?.categoryId ?? null,
      tags: auto?.tags ?? [],
      id,
      duplicate,
    }
  })
}
