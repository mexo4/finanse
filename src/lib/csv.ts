/** Eksport transakcji do CSV (separator ";" i przecinek dziesiętny – zgodnie z polskim Excelem). */
import type { Account, Category, Transaction } from '../db/types'
import { currencyDecimals, minorToDecimalString } from './money'
import { TYPE_LABELS } from '../db/types'

function cell(v: string): string {
  // Ochrona przed wstrzykiwaniem formuł w arkuszach kalkulacyjnych.
  let s = v
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`
  if (/[";\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

export function transactionsToCsv(txs: Transaction[], accounts: Account[], categories: Category[]): string {
  const acc = new Map(accounts.map((a) => [a.id, a]))
  const cat = new Map(categories.map((c) => [c.id, c]))
  const header = [
    'Data', 'Godzina', 'Rodzaj', 'Kwota', 'Waluta', 'Konto', 'Konto docelowe', 'Kwota docelowa',
    'Kategoria', 'Podkategoria', 'Tytuł', 'Opis', 'Oznaczenia', 'ID', 'Podział',
  ]
  const rows = [header.join(';')]
  for (const t of txs) {
    if (t.deleted === 1) continue
    const a = acc.get(t.accountId)
    const to = t.toAccountId ? acc.get(t.toAccountId) : undefined
    const cur = a?.currency ?? 'PLN'
    const c = t.categoryId ? cat.get(t.categoryId) : undefined
    const parent = c?.parentId ? cat.get(c.parentId) : undefined
    const signed = t.type === 'income' ? t.amount : -t.amount
    const toAmount = t.type === 'transfer' ? (t.toAmount ?? t.amount) : null
    rows.push(
      [
        t.date,
        t.time ?? '',
        TYPE_LABELS[t.type],
        minorToDecimalString(signed, currencyDecimals(cur)).replace('.', ','),
        cur,
        a?.name ?? '',
        to?.name ?? '',
        toAmount != null ? minorToDecimalString(toAmount, currencyDecimals(to?.currency ?? cur)).replace('.', ',') : '',
        parent ? parent.name : (c?.name ?? ''),
        parent ? (c?.name ?? '') : '',
        t.title,
        t.note,
        t.tags.join(', '),
        t.id,
        // Podział na kategorie: „Jedzenie 30,00 | Chemia 15,20”
        (t.type !== 'transfer' && t.splits && t.splits.length > 1
          ? t.splits.map((p) => `${cat.get(p.categoryId)?.name ?? '?'} ${minorToDecimalString(p.amount, currencyDecimals(cur)).replace('.', ',')}${p.note ? ` (${p.note})` : ''}`).join(' | ')
          : ''),
      ]
        .map((v) => cell(String(v)))
        .join(';'),
    )
  }
  return '﻿' + rows.join('\r\n')
}
