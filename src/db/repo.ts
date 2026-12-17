/**
 * Operacje zapisu. Każda zmiana: nowy updatedAt (monotoniczny), dirty = 1,
 * usuwanie = tombstone bez danych (deleted = 1), co pozwala zsynchronizować usunięcie.
 */
import { db } from './db'
import type { AnyRecord, BaseRecord, EntityMap, EntityName, Transaction, TxChange, TxChangeSource } from './types'
import { validateRecord } from '../lib/validation'

type Listener = () => void
const listeners = new Set<Listener>()

/** Subskrypcja zmian lokalnych (np. do uruchomienia synchronizacji). */
export function onLocalChange(fn: Listener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export function notifyLocalChange() {
  for (const l of listeners) l()
}

export function newId(prefix: string): string {
  let uuid: string
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto && typeof crypto.randomUUID === 'function') {
    uuid = crypto.randomUUID()
  } else {
    const b = new Uint8Array(16)
    crypto.getRandomValues(b)
    b[6] = (b[6] & 0x0f) | 0x40
    b[8] = (b[8] & 0x3f) | 0x80
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
    uuid = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
  }
  return `${prefix}_${uuid}`
}

export class ValidationError extends Error {}

export type Draft<T extends BaseRecord> = Omit<T, 'createdAt' | 'updatedAt' | 'deleted' | 'dirty' | 'id'> & {
  id?: string
}

const PREFIX: Record<EntityName, string> = {
  accounts: 'acc',
  categories: 'cat',
  transactions: 'tx',
  recurring: 'rec',
  budgets: 'bud',
  settings: 'set',
  templates: 'tpl',
  rules: 'rule',
  goals: 'goal',
  debts: 'debt',
  reports: 'rep',
  history: 'hist',
  words: 'word',
  notes: 'note',
  scenarios: 'scen',
}

/* ---------- Historia zmian operacji ---------- */

export interface WriteOptions {
  /** Skąd pochodzi zmiana (do historii) */
  source?: TxChangeSource
  /** Id zmiany cofanej tym zapisem */
  revertOf?: string | null
}

export const HISTORY_ENABLED_KEY = 'finanse.history.enabled'
function historyEnabled(): boolean {
  try {
    return localStorage.getItem(HISTORY_ENABLED_KEY) !== '0'
  } catch {
    return true
  }
}

function snapshot(r: AnyRecord | undefined): Transaction | null {
  if (!r || r.deleted === 1) return null
  const { dirty: _d, ...rest } = r as Transaction
  return rest as Transaction
}

const IGNORED = new Set(['createdAt', 'updatedAt', 'dirty'])
export function sameTransaction(a: Transaction, b: Transaction): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const k of keys) {
    if (IGNORED.has(k)) continue
    if (JSON.stringify((a as unknown as Record<string, unknown>)[k] ?? null) !== JSON.stringify((b as unknown as Record<string, unknown>)[k] ?? null)) return false
  }
  return true
}

function buildChange(txId: string, before: Transaction | null, after: Transaction | null, opts: WriteOptions | undefined, now: number): TxChange | null {
  if (!before && !after) return null
  if (before && after && sameTransaction(before, after)) return null
  return {
    id: newId('hist'),
    createdAt: now,
    updatedAt: now,
    deleted: 0,
    dirty: 1,
    txId,
    action: !before ? 'create' : !after ? 'delete' : 'update',
    source: opts?.source ?? 'user',
    before,
    after,
    revertOf: opts?.revertOf ?? null,
  }
}

/** Zapisuje w historii zmiany wykonane poza saveRecord/putMany (np. automatyczne księgowanie). */
export async function logTransactionChanges(pairs: { before: Transaction | null; after: Transaction | null }[], opts?: WriteOptions) {
  const now = Date.now()
  await logChanges(pairs.map((p) => buildChange((p.after ?? p.before)!.id, p.before, p.after, opts, now)))
}

async function logChanges(changes: (TxChange | null)[]) {
  if (!historyEnabled()) return
  const list = changes.filter((c): c is TxChange => !!c)
  if (list.length) await db.history.bulkPut(list)
}

/** Zapis (utworzenie lub aktualizacja) z walidacją. */
export async function saveRecord<E extends EntityName>(entity: E, draft: Draft<EntityMap[E]>, opts?: WriteOptions): Promise<EntityMap[E]> {
  const table = db.table(entity)
  const id = draft.id ?? newId(PREFIX[entity])
  const prev = (await table.get(id)) as AnyRecord | undefined
  const now = Date.now()
  const record = {
    ...draft,
    id,
    createdAt: prev && prev.deleted !== 1 ? prev.createdAt : now,
    updatedAt: Math.max(now, (prev?.updatedAt ?? 0) + 1),
    deleted: 0 as const,
  }
  const res = validateRecord(entity, record)
  if (!res.ok) throw new ValidationError(res.error)
  const stored = { ...res.value, dirty: 1 as const }
  await table.put(stored)
  if (entity === 'transactions') await logChanges([buildChange(id, snapshot(prev), snapshot(stored as AnyRecord), opts, now)])
  notifyLocalChange()
  return stored as EntityMap[E]
}

/** Zapis wielu rekordów w jednej transakcji bazy (np. import, generowanie płatności). */
export async function putMany<E extends EntityName>(entity: E, records: EntityMap[E][], opts?: WriteOptions): Promise<void> {
  if (!records.length) return
  const prevs = entity === 'transactions' ? ((await db.table(entity).bulkGet(records.map((r) => r.id))) as (AnyRecord | undefined)[]) : []
  await db.table(entity).bulkPut(records.map((r) => ({ ...r, dirty: 1 })))
  if (entity === 'transactions') {
    const now = Date.now()
    await logChanges(records.map((r, i) => buildChange(r.id, snapshot(prevs[i]), snapshot(r as AnyRecord), { source: 'bulk', ...opts }, now)))
  }
  notifyLocalChange()
}

/** Usunięcie – zostawia wyłącznie tombstone bez danych finansowych. */
export async function deleteRecord(entity: EntityName, id: string, opts?: WriteOptions): Promise<void> {
  const table = db.table(entity)
  const prev = (await table.get(id)) as AnyRecord | undefined
  if (!prev) return
  const tomb: BaseRecord = {
    id,
    createdAt: prev.createdAt,
    updatedAt: Math.max(Date.now(), prev.updatedAt + 1),
    deleted: 1,
    dirty: 1,
  }
  await table.put(tomb)
  if (entity === 'transactions') await logChanges([buildChange(id, snapshot(prev), null, opts, Date.now())])
  notifyLocalChange()
}

export async function liveTransactions(): Promise<Transaction[]> {
  return (await db.transactions.toArray()).filter((t) => t.deleted !== 1)
}

/** Usuwa konto tylko gdy nie jest nigdzie używane; w przeciwnym razie należy je zarchiwizować. */
export async function deleteAccount(id: string): Promise<void> {
  const used =
    (await db.transactions.where('accountId').equals(id).filter((t) => t.deleted !== 1).count()) +
    (await db.transactions.where('toAccountId').equals(id).filter((t) => t.deleted !== 1).count()) +
    (await db.recurring.filter((r) => r.deleted !== 1 && (r.accountId === id || r.toAccountId === id)).count())
  if (used > 0)
    throw new ValidationError('Konto ma powiązane transakcje lub płatności cykliczne. Zamiast usuwać, zarchiwizuj je.')
  // Szablony z tym kontem wracają do „ostatnio używanego konta”.
  const tpls = await db.templates.filter((t) => t.deleted !== 1 && (t.accountId === id || t.toAccountId === id)).toArray()
  for (const t of tpls) {
    const { dirty: _d, createdAt: _c, updatedAt: _u, deleted: _x, ...rest } = t
    await saveRecord('templates', {
      ...rest,
      accountId: t.accountId === id ? null : t.accountId,
      toAccountId: t.toAccountId === id ? null : t.toAccountId,
    })
  }
  // Cele powiązane z kontem przechodzą na postęp liczony ręcznie (zachowując bieżącą kwotę jako start).
  const goals = await db.goals.filter((g) => g.deleted !== 1 && g.accountId === id).toArray()
  for (const g of goals) {
    const { dirty: _d, createdAt: _c, updatedAt: _u, deleted: _x, ...rest } = g
    await saveRecord('goals', { ...rest, mode: 'manual', accountId: null })
  }
  await deleteRecord('accounts', id)
}

export async function deleteCategory(id: string): Promise<void> {
  const used =
    (await db.transactions.where('categoryId').equals(id).filter((t) => t.deleted !== 1).count()) +
    (await db.transactions.filter((t) => t.deleted !== 1 && !!t.splits?.some((p) => p.categoryId === id)).count()) +
    (await db.recurring.filter((r) => r.deleted !== 1 && r.categoryId === id).count()) +
    (await db.categories.where('parentId').equals(id).filter((c) => c.deleted !== 1).count()) +
    (await db.templates.filter((t) => t.deleted !== 1 && t.categoryId === id).count())
  if (used > 0)
    throw new ValidationError('Kategoria jest używana (transakcje, płatności, szablony lub podkategorie). Zamiast usuwać, zarchiwizuj ją.')
  const rules = await db.rules.filter((r) => r.deleted !== 1 && r.categoryId === id).toArray()
  for (const r of rules) await deleteRecord('rules', r.id)
  const budgets = await db.budgets.where('categoryId').equals(id).toArray()
  for (const b of budgets) await deleteRecord('budgets', b.id)
  await deleteRecord('categories', id)
}

/** Sprawdza spójność transakcji z kontami i kategoriami przed zapisem. */
export async function saveTransaction(draft: Draft<Transaction>, opts?: WriteOptions): Promise<Transaction> {
  const acc = await db.accounts.get(draft.accountId)
  if (!acc || acc.deleted === 1) throw new ValidationError('Wybierz konto')
  if (draft.type === 'transfer') {
    const to = draft.toAccountId ? await db.accounts.get(draft.toAccountId) : undefined
    if (!to || to.deleted === 1) throw new ValidationError('Wybierz konto docelowe')
    if (to.id === acc.id) throw new ValidationError('Konto źródłowe i docelowe muszą być różne')
    if (to.currency === acc.currency) draft = { ...draft, toAmount: null }
    else if (!draft.toAmount) throw new ValidationError('Podaj kwotę w walucie konta docelowego')
    draft = { ...draft, categoryId: null, splits: null }
  } else {
    draft = { ...draft, toAccountId: null, toAmount: null }
    if (draft.splits && draft.splits.length > 0) {
      if (draft.splits.length < 2) throw new ValidationError('Podział wymaga co najmniej dwóch części')
      const sum = draft.splits.reduce((s, p) => s + p.amount, 0)
      if (sum !== draft.amount) throw new ValidationError('Suma części podziału musi być równa kwocie operacji')
      for (const p of draft.splits) {
        const cat = await db.categories.get(p.categoryId)
        if (!cat || cat.deleted === 1) throw new ValidationError('Kategoria w podziale nie istnieje')
        if (cat.kind !== draft.type) throw new ValidationError(`Kategoria „${cat.name}” nie pasuje do rodzaju operacji`)
      }
      draft = { ...draft, categoryId: draft.splits[0].categoryId }
    } else {
      draft = { ...draft, splits: null }
    }
    if (draft.categoryId) {
      const cat = await db.categories.get(draft.categoryId)
      if (!cat || cat.deleted === 1) throw new ValidationError('Wybrana kategoria nie istnieje')
      if (cat.kind !== draft.type) throw new ValidationError('Kategoria nie pasuje do rodzaju operacji')
    }
  }
  return saveRecord('transactions', draft, opts)
}
