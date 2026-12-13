/** Szablony operacji: zamiana szablonu na operację i operacji na szablon. */
import type { Account, Template, Transaction } from '../db/types'
import type { Draft } from '../db/repo'
import { templateTitle } from './automation'
import type { ISODate } from './dates'

/**
 * Konto dla operacji z szablonu: zapisane w szablonie (jeśli nadal aktywne),
 * inaczej ostatnio używane, inaczej pierwsze wliczane do sumy.
 */
export function resolveTemplateAccount(tpl: Template, accounts: Account[], lastAccountId: string | null): string | null {
  const active = accounts.filter((a) => !a.archived && a.deleted !== 1)
  const ok = (id: string | null | undefined) => (id && active.some((a) => a.id === id) ? id : null)
  return ok(tpl.accountId) ?? ok(lastAccountId) ?? active.find((a) => a.includeInTotal)?.id ?? active[0]?.id ?? null
}

/** Dane początkowe formularza operacji na podstawie szablonu. */
export function templateToInitial(
  tpl: Template,
  accounts: Account[],
  lastAccountId: string | null,
): Partial<Transaction> {
  const accountId = resolveTemplateAccount(tpl, accounts, lastAccountId) ?? undefined
  let toAccountId: string | null = null
  if (tpl.type === 'transfer') {
    const active = accounts.filter((a) => !a.archived && a.deleted !== 1 && a.id !== accountId)
    toAccountId = tpl.toAccountId && active.some((a) => a.id === tpl.toAccountId) ? tpl.toAccountId : active[0]?.id ?? null
  }
  return {
    type: tpl.type,
    amount: tpl.amount ?? undefined,
    accountId,
    toAccountId,
    categoryId: tpl.type === 'transfer' ? null : tpl.categoryId,
    title: templateTitle(tpl),
    note: tpl.note,
    tags: tpl.tags,
  }
}

/** Pełny szkic operacji z szablonu (dodawanie jednym dotknięciem). Zwraca null, gdy brakuje danych. */
export function templateToDraft(
  tpl: Template,
  accounts: Account[],
  lastAccountId: string | null,
  date: ISODate,
  time: string | null,
): Draft<Transaction> | null {
  const init = templateToInitial(tpl, accounts, lastAccountId)
  if (!tpl.amount || !init.accountId) return null
  if (tpl.type === 'transfer' && !init.toAccountId) return null
  return {
    type: tpl.type,
    amount: tpl.amount,
    accountId: init.accountId,
    toAccountId: init.toAccountId ?? null,
    toAmount: null,
    categoryId: init.categoryId ?? null,
    date,
    time,
    title: init.title ?? '',
    note: init.note ?? '',
    tags: init.tags ?? [],
    recurringId: null,
  }
}

/** Szablon utworzony z istniejącej operacji. */
export function transactionToTemplate(t: Transaction, name: string, sortOrder: number): Draft<Template> {
  return {
    name: name.trim().slice(0, 60) || 'Szablon',
    type: t.type,
    amount: t.amount,
    accountId: t.accountId,
    toAccountId: t.type === 'transfer' ? t.toAccountId : null,
    categoryId: t.type === 'transfer' ? null : t.categoryId,
    title: t.title.trim(),
    note: t.note,
    tags: t.tags,
    sortOrder,
  }
}
