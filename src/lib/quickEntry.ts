/**
 * Szybkie wpisywanie tekstem, np. „bus 8”, „biedronka 45,20 jedzenie”, „+3000 pensja”,
 * „wczoraj kawa 12 alior”, „przelew 200 główne na maklerskie”.
 * Rozpoznaje: kwotę, rodzaj (wydatek / przychód / przelew), kategorię, konto, datę i szablon.
 * Wszystko, czego nie rozpoznano, staje się tytułem. Nic nie jest zapisywane bez podglądu.
 */
import type { Account, Category, QuickWord, Rule, Template, Transaction, TransactionType } from '../db/types'
import { autoCategory, templateTitle } from './automation'
import { addDays, isValidISODate, makeISO, parseISO, type ISODate } from './dates'
import { currencyDecimals, parseAmount } from './money'

export interface QuickEntryContext {
  accounts: Account[]
  categories: Category[]
  templates: Template[]
  rules: Rule[]
  history: Transaction[]
  today: ISODate
  lastAccountId: string | null
  /** Własny słownik: skróty oraz dodatkowe słowa dla kont i kategorii */
  words?: QuickWord[]
}

export interface QuickEntryResult {
  type: TransactionType
  amount: number | null
  title: string
  categoryId: string | null
  accountId: string | null
  toAccountId: string | null
  date: ISODate
  tags: string[]
  /** Skąd pochodzą rozpoznane wartości – do wyświetlenia w podglądzie */
  hints: string[]
  templateId: string | null
  error: string | null
}

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .trim()
}

const AMOUNT_RE = /^([+-]?)(\d{1,3}(?:[  ]\d{3})+|\d+)(?:[.,](\d{1,2}))?(zl|zł|pln|eur|usd|€|\$)?$/i
const CURRENCY_WORDS = new Set(['zl', 'pln', 'zlotych', 'zloty', 'zlote'])
const INCOME_WORDS = new Set(['przychod', 'wplyw', 'wplata', 'dochod', 'income'])
const EXPENSE_WORDS = new Set(['wydatek', 'wydalem', 'wydalam', 'expense'])
const TRANSFER_WORDS = new Set(['przelew', 'transfer'])
const FROM_WORDS = new Set(['z', 'ze', 'konto', 'kontem', 'z konta'])
const TO_WORDS = new Set(['na', 'do'])

function parseDateWord(w: string, today: ISODate): ISODate | null {
  if (w === 'dzis' || w === 'dzisiaj') return today
  if (w === 'wczoraj') return addDays(today, -1)
  if (w === 'przedwczoraj') return addDays(today, -2)
  if (w === 'jutro') return addDays(today, 1)
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(w)
  if (m && isValidISODate(w)) return w
  m = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?$/.exec(w)
  if (m) {
    const t = parseISO(today)
    let y = m[3] ? Number(m[3]) : t.y
    if (y < 100) y += 2000
    const iso = makeISO(y, Number(m[2]), Number(m[1]))
    if (!isValidISODate(iso)) return null
    // Bez roku: data z przyszłości (np. 30.12 wpisane w styczniu) oznacza poprzedni rok.
    if (!m[3] && iso > addDays(today, 7)) return makeISO(y - 1, Number(m[2]), Number(m[1]))
    return iso
  }
  return null
}

interface Token {
  raw: string
  norm: string
  used: boolean
}

/** Szuka nazwy (może być wielowyrazowa) w tokenach; zwraca indeksy dopasowanych tokenów. */
function findPhrase(tokens: Token[], name: string, allowPrefix: boolean): number[] | null {
  const words = normalize(name).split(/\s+/).filter(Boolean)
  if (!words.length) return null
  for (let i = 0; i + words.length <= tokens.length; i++) {
    let ok = true
    for (let k = 0; k < words.length; k++) {
      const t = tokens[i + k]
      if (t.used) { ok = false; break }
      const exact = t.norm === words[k]
      const prefix = allowPrefix && words.length === 1 && t.norm.length >= 4 && words[k].startsWith(t.norm)
      if (!exact && !prefix) { ok = false; break }
    }
    if (ok) return words.map((_, k) => i + k)
  }
  return null
}

export function parseQuickEntry(text: string, ctx: QuickEntryContext): QuickEntryResult {
  const hints: string[] = []
  const tokens: Token[] = text
    .replace(/(\d)\s*(zł|zl|pln)\b/gi, '$1$2')
    .split(/\s+/)
    .filter(Boolean)
    .map((raw) => ({ raw, norm: normalize(raw).replace(/[,;:!?]+$/, ''), used: false }))

  let type: TransactionType = 'expense'
  let typeExplicit = false
  let amount: number | null = null
  let date = ctx.today
  const tags: string[] = []

  // 1. Kwota, rodzaj, data, oznaczenia
  for (const t of tokens) {
    if (t.used) continue
    const m = AMOUNT_RE.exec(t.raw.replace(/zł$/i, 'zl'))
    if (amount === null && m) {
      const value = parseAmount(`${m[2].replace(/[  ]/g, '')}${m[3] ? ',' + m[3] : ''}`, 2)
      if (value !== null && value > 0) {
        amount = value
        if (m[1] === '+') { type = 'income'; typeExplicit = true }
        if (m[1] === '-') { type = 'expense'; typeExplicit = true }
        t.used = true
        continue
      }
    }
    if (CURRENCY_WORDS.has(t.norm)) { t.used = true; continue }
    if (INCOME_WORDS.has(t.norm)) { type = 'income'; typeExplicit = true; t.used = true; continue }
    if (EXPENSE_WORDS.has(t.norm)) { type = 'expense'; typeExplicit = true; t.used = true; continue }
    if (TRANSFER_WORDS.has(t.norm)) { type = 'transfer'; typeExplicit = true; t.used = true; continue }
    if (t.raw.startsWith('#') && t.raw.length > 1) { tags.push(t.raw.slice(1).toLowerCase()); t.used = true; continue }
    const d = parseDateWord(t.norm, ctx.today)
    if (d) { date = d; t.used = true; if (d !== ctx.today) hints.push('data z tekstu') }
  }

  const words = (ctx.words ?? []).filter((w) => w.enabled && w.deleted !== 1)
  const accounts = ctx.accounts.filter((a) => !a.archived && a.deleted !== 1)
  let accountId: string | null = null
  let toAccountId: string | null = null
  let categoryId: string | null = null
  const shortcutTitles: string[] = []

  // 1b. Własne skróty, np. „b” = Biedronka + Jedzenie
  for (const t of tokens) {
    if (t.used) continue
    const w = words.find((x) => x.kind === 'shortcut' && normalize(x.word) === t.norm)
    if (!w) continue
    t.used = true
    if (w.title.trim()) shortcutTitles.push(w.title.trim())
    if (w.type && !typeExplicit) { type = w.type; typeExplicit = true }
    if (amount === null && w.amount) amount = w.amount
    if (!categoryId && w.categoryId && ctx.categories.some((c) => c.id === w.categoryId && c.deleted !== 1)) categoryId = w.categoryId
    if (!accountId && w.accountId && accounts.some((a) => a.id === w.accountId)) accountId = w.accountId
    if (!toAccountId && w.toAccountId && accounts.some((a) => a.id === w.toAccountId)) toAccountId = w.toAccountId
    for (const tg of w.tags) if (!tags.includes(tg)) tags.push(tg)
    hints.push(`skrót „${w.word}”`)
  }
  if (categoryId && !typeExplicit) {
    const c = ctx.categories.find((x) => x.id === categoryId)
    if (c) type = c.kind
  }

  // 2. Konta: „z X” / „na X”, pełna nazwa konta albo własne słowo konta
  const accountNames = [
    ...accounts.map((a) => ({ id: a.id, name: a.name })),
    ...words.filter((w) => w.kind === 'account' && w.accountId && accounts.some((a) => a.id === w.accountId)).map((w) => ({ id: w.accountId!, name: w.word })),
  ]
  const byLength = accountNames.sort((a, b) => b.name.length - a.name.length)
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.used || !(FROM_WORDS.has(t.norm) || TO_WORDS.has(t.norm))) continue
    const rest = tokens.slice(i + 1)
    for (const a of byLength) {
      const idx = findPhrase(rest, a.name, true)
      if (idx && idx[0] === 0) {
        t.used = true
        for (const k of idx) rest[k].used = true
        if (TO_WORDS.has(t.norm) && (type === 'transfer' || accountId)) toAccountId = a.id
        else if (!accountId) accountId = a.id
        else toAccountId = a.id
        break
      }
    }
  }
  for (const a of byLength) {
    if (accountId && (type !== 'transfer' || toAccountId)) break
    const idx = findPhrase(tokens, a.name, false)
    if (!idx) continue
    for (const k of idx) tokens[k].used = true
    if (!accountId) accountId = a.id
    else if (type === 'transfer' && !toAccountId && a.id !== accountId) toAccountId = a.id
  }
  if (accountId) hints.push('konto z tekstu')

  // 3. Kategoria (pełna nazwa, własne słowo lub początek słowa, min. 4 litery)
  if (type !== 'transfer' && !categoryId) {
    const kinds: ('expense' | 'income')[] = typeExplicit ? [type as 'expense' | 'income'] : ['expense', 'income']
    const real = ctx.categories.filter((c) => !c.archived && c.deleted !== 1 && kinds.includes(c.kind))
    const cats = [
      ...real.map((c) => ({ id: c.id, name: c.name, kind: c.kind, label: c.name })),
      ...words
        .filter((w) => w.kind === 'category' && w.categoryId)
        .flatMap((w) => {
          const c = real.find((x) => x.id === w.categoryId)
          return c ? [{ id: c.id, name: w.word, kind: c.kind, label: c.name }] : []
        }),
    ].sort((a, b) => b.name.length - a.name.length)
    for (const prefix of [false, true]) {
      for (const c of cats) {
        const idx = findPhrase(tokens, c.name, prefix)
        // Pojedyncze słowo nie może być jednocześnie jedynym tytułem – zostawiamy je w tytule,
        // gdy poza nim nie ma innych słów (np. „kawa 12” → tytuł „kawa”, kategoria z reguł/historii).
        if (!idx) continue
        const others = tokens.filter((t, k) => !t.used && !idx.includes(k))
        if (others.length === 0 && !prefix && !shortcutTitles.length) {
          categoryId = c.id
          if (!typeExplicit) type = c.kind
          hints.push(`kategoria „${c.label}”`)
          break
        }
        if (others.length === 0 && !shortcutTitles.length) continue
        for (const k of idx) tokens[k].used = true
        categoryId = c.id
        if (!typeExplicit) type = c.kind
        hints.push(`kategoria „${c.label}”`)
        break
      }
      if (categoryId) break
    }
  }

  let title = [...shortcutTitles, ...tokens.filter((t) => !t.used).map((t) => t.raw)].join(' ').trim()

  // 4. Szablon o pasującej nazwie lub tytule uzupełnia brakujące pola
  let templateId: string | null = null
  const nTitle = normalize(title)
  if (nTitle) {
    const tpl = ctx.templates.find((t) => t.deleted !== 1 && (normalize(t.name) === nTitle || normalize(templateTitle(t)) === nTitle))
    if (tpl) {
      templateId = tpl.id
      if (!typeExplicit) type = tpl.type
      if (amount === null && tpl.amount) amount = tpl.amount
      if (!categoryId && tpl.categoryId) categoryId = tpl.categoryId
      if (!accountId && tpl.accountId) accountId = tpl.accountId
      if (!toAccountId && tpl.toAccountId) toAccountId = tpl.toAccountId
      title = templateTitle(tpl)
      for (const tg of tpl.tags) if (!tags.includes(tg)) tags.push(tg)
      hints.push(`szablon „${tpl.name}”`)
    }
  }

  // 5. Kategoria z reguł i historii
  if (!categoryId && type !== 'transfer' && title) {
    const auto = autoCategory(ctx.rules, ctx.history, title, type)
    if (auto) {
      categoryId = auto.categoryId
      for (const tg of auto.tags) if (!tags.includes(tg)) tags.push(tg)
      hints.push(auto.label)
    }
  }

  // 6. Konto domyślne
  if (!accountId) {
    const last = accounts.find((a) => a.id === ctx.lastAccountId)
    accountId = (last ?? accounts.find((a) => a.includeInTotal) ?? accounts[0])?.id ?? null
  }
  if (type === 'transfer' && toAccountId === accountId) toAccountId = null

  // Kwoty w walutach bez groszy (np. JPY)
  const acc = accounts.find((a) => a.id === accountId)
  if (acc && amount !== null && currencyDecimals(acc.currency) === 0) amount = Math.round(amount / 100)

  let error: string | null = null
  if (!text.trim()) error = 'Wpisz np. „bus 8” albo „biedronka 45,20 jedzenie”.'
  else if (amount === null) error = 'Nie rozpoznano kwoty – dopisz liczbę, np. 8 albo 45,20.'
  else if (!accountId) error = 'Brak konta – dodaj konto.'
  else if (type === 'transfer' && !toAccountId) error = 'Przelew: podaj konto docelowe, np. „przelew 200 na oszczędności”.'

  return { type, amount, title, categoryId, accountId, toAccountId, date, tags, hints, templateId, error }
}
