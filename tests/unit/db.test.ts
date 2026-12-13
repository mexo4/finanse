import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../src/db/db'
import { deleteAccount, deleteCategory, deleteRecord, liveTransactions, saveRecord, saveTransaction, ValidationError } from '../../src/db/repo'
import Dexie from 'dexie'
import { FinanceDB } from '../../src/db/db'
import { ensureSeed } from '../../src/db/seed'
import { processRecurring } from '../../src/db/recurringRunner'
import { clearLocalDevice, exportAll, importBackup, parseBackup, wipeAllData } from '../../src/db/backup'
import { accountBalance } from '../../src/lib/finance'
import type { Account } from '../../src/db/types'

async function reset() {
  await clearLocalDevice()
  await ensureSeed()
}

async function makeAccount(name: string, opening = 0): Promise<Account> {
  return saveRecord('accounts', {
    name, type: 'bank', currency: 'PLN', openingBalance: opening, description: '', color: '#338ced', icon: 'wallet',
    archived: false, includeInTotal: true, sortOrder: 1,
  })
}

const baseTx = {
  toAccountId: null, toAmount: null, categoryId: null, date: '2026-12-10', time: null, title: '', note: '', tags: [], recurringId: null,
}

describe('trwały zapis w IndexedDB', () => {
  beforeEach(reset)

  it('tworzy dane startowe tylko raz', async () => {
    const n = await db.categories.count()
    await ensureSeed()
    expect(await db.categories.count()).toBe(n)
    expect(await db.accounts.get('acc_main')).toBeTruthy()
  })

  it('konto, przychód, wydatek i ponowny odczyt z bazy', async () => {
    const acc = await makeAccount('Bank', 10000)
    await saveTransaction({ ...baseTx, type: 'income', amount: 5000, accountId: acc.id, categoryId: 'cat_inc_salary' })
    const e = await saveTransaction({ ...baseTx, type: 'expense', amount: 1250, accountId: acc.id, categoryId: 'cat_exp_groceries' })
    const fromDb = (await db.accounts.get(acc.id))!
    expect(accountBalance(fromDb, await liveTransactions())).toBe(13750)
    // edycja
    await saveTransaction({ ...e, amount: 2000 })
    expect(accountBalance(fromDb, await liveTransactions())).toBe(13000)
    // usunięcie → tombstone bez danych
    await deleteRecord('transactions', e.id)
    expect(accountBalance(fromDb, await liveTransactions())).toBe(15000)
    const tomb = await db.transactions.get(e.id)
    expect(tomb).toMatchObject({ deleted: 1, dirty: 1 })
    expect((tomb as unknown as Record<string, unknown>).amount).toBeUndefined()
  })

  it('odrzuca nieprawidłowe dane', async () => {
    const acc = await makeAccount('Bank')
    await expect(saveTransaction({ ...baseTx, type: 'expense', amount: 0, accountId: acc.id })).rejects.toThrow(ValidationError)
    await expect(saveTransaction({ ...baseTx, type: 'expense', amount: 1.5, accountId: acc.id })).rejects.toThrow()
    await expect(saveTransaction({ ...baseTx, type: 'expense', amount: 100, accountId: 'nie-ma' })).rejects.toThrow('Wybierz konto')
    await expect(saveTransaction({ ...baseTx, type: 'expense', amount: 100, accountId: acc.id, date: '2026-02-30' })).rejects.toThrow()
    await expect(
      saveTransaction({ ...baseTx, type: 'transfer', amount: 100, accountId: acc.id, toAccountId: acc.id }),
    ).rejects.toThrow()
    await expect(
      saveTransaction({ ...baseTx, type: 'expense', amount: 100, accountId: acc.id, categoryId: 'cat_inc_salary' }),
    ).rejects.toThrow('nie pasuje')
    await expect(saveRecord('accounts', { ...acc, id: undefined, name: '  ' })).rejects.toThrow()
  })

  it('nie pozwala usunąć konta z historią', async () => {
    const acc = await makeAccount('Bank')
    await saveTransaction({ ...baseTx, type: 'expense', amount: 100, accountId: acc.id })
    await expect(deleteAccount(acc.id)).rejects.toThrow('zarchiwizuj')
  })

  it('płatność cykliczna: wielokrotne uruchomienie nie tworzy duplikatów', async () => {
    const acc = await makeAccount('Bank')
    await saveRecord('recurring', {
      title: 'Netflix', type: 'expense', amount: 4999, accountId: acc.id, toAccountId: null, toAmount: null,
      categoryId: 'cat_exp_subscriptions', frequency: 'monthly', interval: 1, startDate: '2026-09-05', endDate: null,
      nextIndex: 0, paused: false, mode: 'auto', note: '',
    })
    const [a, b] = await Promise.all([processRecurring('2026-12-13'), processRecurring('2026-12-13')])
    expect(a + b).toBeGreaterThanOrEqual(4)
    expect(await processRecurring('2026-12-13')).toBe(0)
    const txs = (await liveTransactions()).filter((t) => t.recurringId)
    expect(txs.map((t) => t.date).sort()).toEqual(['2026-09-05', '2026-10-05', '2026-11-05', '2026-12-05'])
    // Usunięcie wygenerowanej transakcji nie powoduje jej ponownego utworzenia
    await deleteRecord('transactions', txs[0].id)
    expect(await processRecurring('2026-12-13')).toBe(0)
  })
})

describe('szablony i reguły w bazie', () => {
  beforeEach(reset)

  const tplDraft = {
    name: 'Bus', type: 'expense' as const, amount: 800, accountId: null, toAccountId: null, categoryId: 'cat_exp_transport',
    title: '', note: '', tags: [], sortOrder: 0,
  }

  it('aktualizacja bazy z wersji 1 zachowuje dane i dodaje nowe tabele', async () => {
    const name = 'finanse-upgrade-test'
    const old = new Dexie(name)
    old.version(1).stores({
      accounts: 'id, dirty', categories: 'id, kind, parentId, dirty',
      transactions: 'id, date, accountId, toAccountId, categoryId, type, recurringId, dirty',
      recurring: 'id, dirty', budgets: 'id, month, categoryId, dirty', settings: 'id, dirty', meta: 'key', backups: '++id, createdAt',
    })
    await old.table('transactions').put({ id: 'stary', amount: 123, deleted: 0 })
    old.close()
    const fresh = new FinanceDB(name)
    expect((await fresh.transactions.get('stary'))?.amount).toBe(123)
    await fresh.templates.put({ ...tplDraft, id: 't1', createdAt: 1, updatedAt: 1, deleted: 0 })
    expect(await fresh.templates.count()).toBe(1)
    fresh.close()
    await Dexie.delete(name)
  })

  it('usunięcie konta odłącza je od szablonów zamiast blokować', async () => {
    const acc = await makeAccount('Do usunięcia')
    const t = await saveRecord('templates', { ...tplDraft, accountId: acc.id })
    await deleteAccount(acc.id)
    expect((await db.templates.get(t.id))!.accountId).toBeNull()
  })

  it('kategoria używana przez szablon nie może zostać usunięta; reguły usuwane razem z kategorią', async () => {
    const cat = await saveRecord('categories', { name: 'Nowa', kind: 'expense', icon: 'tag', color: '#338ced', parentId: null, archived: false, sortOrder: 99 })
    const t = await saveRecord('templates', { ...tplDraft, categoryId: cat.id })
    await expect(deleteCategory(cat.id)).rejects.toBeInstanceOf(ValidationError)
    await deleteRecord('templates', t.id)
    const r = await saveRecord('rules', { pattern: 'xyz', match: 'contains', kind: 'expense', categoryId: cat.id, tags: [], enabled: true, sortOrder: 0 })
    await deleteCategory(cat.id)
    expect((await db.rules.get(r.id))!.deleted).toBe(1)
  })

  it('szablony i reguły są w eksporcie i wracają po imporcie', async () => {
    await saveRecord('templates', tplDraft)
    await saveRecord('rules', { pattern: 'bus', match: 'contains', kind: 'expense', categoryId: 'cat_exp_transport', tags: [], enabled: true, sortOrder: 0 })
    const file = await exportAll()
    expect(file.data.templates).toHaveLength(1)
    expect(file.data.rules).toHaveLength(1)
    await wipeAllData()
    expect((await db.templates.toArray()).filter((x) => x.deleted !== 1)).toHaveLength(0)
    const preview = parseBackup(JSON.stringify(file))
    expect(preview.ok).toBe(true)
    await importBackup(preview.file!, 'replace')
    expect((await db.templates.toArray()).filter((x) => x.deleted !== 1)).toHaveLength(1)
    expect((await db.rules.toArray()).filter((x) => x.deleted !== 1)).toHaveLength(1)
  })

  it('stara kopia zapasowa (bez szablonów i reguł) nadal się importuje', () => {
    const preview = parseBackup(JSON.stringify({
      app: 'finanse-osobiste', version: 1, exportedAt: '', data: { accounts: [], categories: [], transactions: [], recurring: [], budgets: [], settings: [] },
    }))
    expect(preview.ok).toBe(true)
    expect(preview.counts.templates).toBe(0)
  })
})

describe('eksport i import kopii zapasowej', () => {
  beforeEach(reset)

  it('eksport → usunięcie wszystkiego → import przywraca dane', async () => {
    const acc = await makeAccount('Oszczędności', 123456)
    await saveTransaction({ ...baseTx, type: 'expense', amount: 999, accountId: acc.id, title: 'Test' })
    const file = await exportAll()
    const json = JSON.stringify(file)
    await wipeAllData()
    expect(await liveTransactions()).toHaveLength(0)
    const preview = parseBackup(json)
    expect(preview.ok).toBe(true)
    await importBackup(preview.file!, 'replace')
    const txs = await liveTransactions()
    expect(txs).toHaveLength(1)
    expect(txs[0].title).toBe('Test')
    const restored = (await db.accounts.get(acc.id))!
    expect(accountBalance(restored, txs)).toBe(123456 - 999)
  })

  it('scalanie nie nadpisuje nowszych danych lokalnych', async () => {
    const acc = await makeAccount('A')
    const file = await exportAll()
    await saveRecord('accounts', { ...acc, name: 'Nowsza nazwa' })
    const preview = parseBackup(JSON.stringify(file))
    await importBackup(preview.file!, 'merge')
    expect((await db.accounts.get(acc.id))!.name).toBe('Nowsza nazwa')
  })

  it('odrzuca uszkodzone i obce pliki', () => {
    expect(parseBackup('nie json').ok).toBe(false)
    expect(parseBackup(JSON.stringify({ app: 'inna' })).ok).toBe(false)
    const bad = {
      app: 'finanse-osobiste', version: 1, exportedAt: '', data: {
        accounts: [], categories: [], recurring: [], budgets: [], settings: [],
        transactions: [{ id: 't', createdAt: 1, updatedAt: 1, deleted: 0, type: 'expense', amount: -5, accountId: 'x' }],
      },
    }
    const r = parseBackup(JSON.stringify(bad))
    expect(r.ok).toBe(false)
    expect(r.errors.length).toBeGreaterThan(0)
  })

  it('wykrywa transakcje z nieznanym kontem', () => {
    const file = {
      app: 'finanse-osobiste', version: 1, exportedAt: '', data: {
        accounts: [], categories: [], recurring: [], budgets: [], settings: [],
        transactions: [{
          id: 't', createdAt: 1, updatedAt: 1, deleted: 0, type: 'expense', amount: 5, accountId: 'brak', toAccountId: null,
          toAmount: null, categoryId: null, date: '2026-01-01', time: null, title: '', note: '', tags: [], recurringId: null,
        }],
      },
    }
    const r = parseBackup(JSON.stringify(file))
    expect(r.ok).toBe(false)
    expect(r.errors[0]).toContain('nieznane konto')
  })
})

// Symulowany serwer Supabase (logika LWW identyczna z funkcją sync_push w supabase/schema.sql)
interface Row { id: string; entity: string; data: unknown; updated_at: number; deleted: boolean; server_updated_at: string }
const server = new Map<string, Row>()
let tick = 0
const fakeClient = {
  auth: {
    getSession: async () => ({ data: { session: { user: { id: 'user-1', email: 'a@b.c' } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
  rpc: async (_name: string, { items }: { items: Row[] }) => {
    for (const it of items) {
      const key = `${it.entity}|${it.id}`
      const cur = server.get(key)
      if (!cur || cur.updated_at < it.updated_at) {
        server.set(key, { ...it, server_updated_at: new Date(Date.UTC(2026, 0, 1) + ++tick * 1000).toISOString() })
      }
    }
    return { data: items.map((it) => server.get(`${it.entity}|${it.id}`)), error: null }
  },
  from: () => {
    let since = ''
    const q = {
      select: () => q,
      gt: (_c: string, v: string) => ((since = v), q),
      order: () => q,
      range: async (a: number, b: number) => ({
        data: [...server.values()].filter((r) => r.server_updated_at > since).sort((x, y) => x.server_updated_at.localeCompare(y.server_updated_at)).slice(a, b + 1),
        error: null,
      }),
    }
    return q
  },
}
vi.mock('../../src/sync/client', () => ({
  getSupabase: () => fakeClient,
  getSupabaseConfig: () => ({ url: 'https://x.supabase.co', anonKey: 'anon', source: 'env' }),
}))

describe('synchronizacja (symulowany serwer)', () => {
  beforeEach(async () => {
    server.clear()
    await reset()
  })

  it('dane z urządzenia A pojawiają się na urządzeniu B', async () => {
    const { syncNow, getSyncState } = await import('../../src/sync/sync')
    const acc = await makeAccount('Wspólne', 5000)
    await saveTransaction({ ...baseTx, type: 'expense', amount: 700, accountId: acc.id })
    await syncNow()
    expect(getSyncState().status).toBe('idle')
    expect(getSyncState().pending).toBe(0)
    // "Urządzenie B": czysta baza, ten sam użytkownik
    await clearLocalDevice()
    await ensureSeed()
    await syncNow()
    const restored = (await db.accounts.get(acc.id))!
    expect(restored.name).toBe('Wspólne')
    expect(accountBalance(restored, await liveTransactions())).toBe(4300)
  })

  it('ponowna synchronizacja jest idempotentna, a nowsza zmiana wygrywa konflikt', async () => {
    const { syncNow, getSyncState } = await import('../../src/sync/sync')
    const acc = await makeAccount('Konto', 0)
    await syncNow()
    const size = server.size
    await syncNow()
    expect(server.size).toBe(size)
    // Zmiana z "innego urządzenia" (nowsza) i starsza zmiana lokalna
    const key = `accounts|${acc.id}`
    const remote = server.get(key)!
    const newer = { ...(remote.data as Account), name: 'Z telefonu', updatedAt: Date.now() + 60_000 }
    server.set(key, { ...remote, data: newer, updated_at: newer.updatedAt, server_updated_at: new Date(Date.UTC(2026, 0, 1) + ++tick * 1000).toISOString() })
    await db.accounts.put({ ...(await db.accounts.get(acc.id))!, name: 'Z komputera', updatedAt: Date.now(), dirty: 1 })
    await syncNow()
    expect((await db.accounts.get(acc.id))!.name).toBe('Z telefonu')
    expect((server.get(key)!.data as Account).name).toBe('Z telefonu')
    expect(getSyncState().lastConflicts).toBeGreaterThanOrEqual(1)
  })

  it('szablony i reguły synchronizują się między urządzeniami', async () => {
    const { syncNow } = await import('../../src/sync/sync')
    const t = await saveRecord('templates', {
      name: 'Bus', type: 'expense', amount: 800, accountId: null, toAccountId: null, categoryId: 'cat_exp_transport', title: '', note: '', tags: [], sortOrder: 0,
    })
    const r = await saveRecord('rules', { pattern: 'bus', match: 'contains', kind: 'expense', categoryId: 'cat_exp_transport', tags: [], enabled: true, sortOrder: 0 })
    await syncNow()
    expect(server.get(`templates|${t.id}`)).toBeTruthy()
    await clearLocalDevice()
    await ensureSeed()
    await syncNow()
    expect((await db.templates.get(t.id))?.name).toBe('Bus')
    expect((await db.rules.get(r.id))?.pattern).toBe('bus')
  })

  it('usunięcie synchronizuje się jako tombstone', async () => {
    const { syncNow } = await import('../../src/sync/sync')
    const acc = await makeAccount('Konto', 0)
    const t = await saveTransaction({ ...baseTx, type: 'expense', amount: 100, accountId: acc.id })
    await syncNow()
    await deleteRecord('transactions', t.id)
    await syncNow()
    expect(server.get(`transactions|${t.id}`)!.deleted).toBe(true)
    await clearLocalDevice()
    await ensureSeed()
    await syncNow()
    expect(await liveTransactions()).toHaveLength(0)
  })
})
