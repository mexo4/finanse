/**
 * Silnik synchronizacji IndexedDB ↔ Supabase.
 *
 * 1. PUSH: rekordy z dirty = 1 są wysyłane funkcją RPC `sync_push`, która zapisuje je
 *    tylko wtedy, gdy są nowsze od wersji na serwerze (LWW), i zwraca aktualny stan.
 *    Ponowne wysłanie tego samego rekordu jest nieszkodliwe (upsert po kluczu).
 * 2. PULL: pobieramy rekordy zmienione na serwerze od ostatniego kursora
 *    (server_updated_at, z zakładką czasową) i scalamy według updatedAt.
 */
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { db, getMeta, setMeta } from '../db/db'
import { onLocalChange } from '../db/repo'
import { ENTITY_NAMES, type AnyRecord, type EntityName } from '../db/types'
import { validateRecord } from '../lib/validation'
import { getSupabase, getSupabaseConfig } from './client'
import { cursorWithOverlap, decideMerge, toRemote, type RemoteRow } from './merge'
import { processRecurring } from '../db/recurringRunner'

export type SyncStatus = 'disabled' | 'signed-out' | 'offline' | 'idle' | 'syncing' | 'error' | 'blocked'

export interface SyncState {
  status: SyncStatus
  user: { id: string; email: string | null } | null
  lastSyncAt: number | null
  error: string | null
  pending: number
  lastConflicts: number
  lastPushed: number
  lastPulled: number
}

let state: SyncState = {
  status: 'disabled',
  user: null,
  lastSyncAt: null,
  error: null,
  pending: 0,
  lastConflicts: 0,
  lastPushed: 0,
  lastPulled: 0,
}
const subs = new Set<() => void>()

function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch }
  for (const s of subs) s()
}
export function getSyncState() {
  return state
}
export function subscribeSync(fn: () => void) {
  subs.add(fn)
  return () => subs.delete(fn)
}

export async function countPending(): Promise<number> {
  let n = 0
  for (const name of ENTITY_NAMES) n += await db.table(name).where('dirty').equals(1).count()
  return n
}

const PUSH_BATCH = 200
const PULL_PAGE = 1000

async function pushAll(client: SupabaseClient): Promise<{ pushed: number; conflicts: number }> {
  let pushed = 0
  let conflicts = 0
  for (const name of ENTITY_NAMES) {
    const table = db.table(name)
    const dirty = (await table.where('dirty').equals(1).toArray()) as (AnyRecord & { dirty?: 0 | 1 })[]
    for (let i = 0; i < dirty.length; i += PUSH_BATCH) {
      const batch = dirty.slice(i, i + PUSH_BATCH)
      const sent = new Map(batch.map((r) => [r.id, r.updatedAt]))
      const { data, error } = await client.rpc('sync_push', { items: batch.map((r) => toRemote(name, r)) })
      if (error) throw new Error(`Wysyłanie (${name}): ${error.message}`)
      const rows = (data ?? []) as RemoteRow[]
      await db.transaction('rw', table, async () => {
        for (const row of rows) {
          const serverUpdated = Number(row.updated_at)
          const local = (await table.get(row.id)) as (AnyRecord & { dirty?: 0 | 1 }) | undefined
          if (!local) continue
          if (serverUpdated === sent.get(row.id) && local.updatedAt === serverUpdated) {
            // Serwer przyjął naszą wersję i lokalnie nic się w międzyczasie nie zmieniło.
            await table.update(row.id, { dirty: 0 })
            pushed++
          } else if (serverUpdated > local.updatedAt) {
            // Serwer ma nowszą wersję (zmiana z innego urządzenia) – przyjmujemy ją.
            const v = validateRecord(name, row.data)
            if (v.ok) {
              await table.put({ ...v.value, dirty: 0 })
              conflicts++
            }
          }
        }
      })
    }
  }
  return { pushed, conflicts }
}

async function pullAll(client: SupabaseClient): Promise<{ pulled: number; conflicts: number }> {
  const cursor = await getMeta<string | null>('pullCursor', null)
  const since = cursorWithOverlap(cursor)
  let maxCursor = cursor
  let pulled = 0
  let conflicts = 0
  for (let offset = 0; ; offset += PULL_PAGE) {
    const { data, error } = await client
      .from('records')
      .select('id, entity, data, updated_at, deleted, server_updated_at')
      .gt('server_updated_at', since)
      .order('server_updated_at', { ascending: true })
      .order('entity', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + PULL_PAGE - 1)
    if (error) throw new Error(`Pobieranie: ${error.message}`)
    const rows = (data ?? []) as RemoteRow[]
    const byEntity = new Map<EntityName, RemoteRow[]>()
    for (const row of rows) {
      if (!ENTITY_NAMES.includes(row.entity as EntityName)) continue
      const list = byEntity.get(row.entity as EntityName) ?? []
      list.push(row)
      byEntity.set(row.entity as EntityName, list)
      if (!maxCursor || row.server_updated_at > maxCursor) maxCursor = row.server_updated_at
    }
    for (const [name, list] of byEntity) {
      const table = db.table(name)
      await db.transaction('rw', table, async () => {
        for (const row of list) {
          const v = validateRecord(name, row.data)
          if (!v.ok) {
            console.warn('[sync] pominięto nieprawidłowy rekord', name, row.id, v.error)
            continue
          }
          const local = (await table.get(row.id)) as (AnyRecord & { dirty?: 0 | 1 }) | undefined
          const decision = decideMerge(local, v.value)
          if (decision.action === 'apply') {
            await table.put({ ...v.value, dirty: 0 })
            pulled++
            if (decision.conflict) conflicts++
          } else if (local && local.dirty !== 1) {
            // Lokalna wersja nowsza, ale nieoznaczona – upewnij się, że zostanie wysłana.
            await table.update(row.id, { dirty: 1 })
          }
        }
      })
    }
    if (rows.length < PULL_PAGE) break
  }
  if (maxCursor && maxCursor !== cursor) await setMeta('pullCursor', maxCursor)
  return { pulled, conflicts }
}

let inFlight: Promise<void> | null = null
let again = false

/** Uruchamia synchronizację (jeśli już trwa – zaplanuje kolejną po zakończeniu). */
export function syncNow(): Promise<void> {
  if (inFlight) {
    again = true
    return inFlight
  }
  inFlight = (async () => {
    do {
      again = false
      await runOnce()
    } while (again)
  })().finally(() => {
    inFlight = null
  })
  return inFlight
}

async function runOnce(): Promise<void> {
  const pending = await countPending()
  const client = getSupabase()
  if (!client) {
    setState({ status: 'disabled', user: null, pending, error: null })
    return
  }
  const { data: sessionData } = await client.auth.getSession()
  const user = sessionData.session?.user ?? null
  if (!user) {
    setState({ status: 'signed-out', user: null, pending, error: null })
    return
  }
  const u = { id: user.id, email: user.email ?? null }
  const owner = await getMeta<string | null>('ownerUserId', null)
  if (owner && owner !== user.id) {
    setState({
      status: 'blocked',
      user: u,
      pending,
      error: 'Dane na tym urządzeniu należą do innego użytkownika. Usuń dane lokalne, aby zsynchronizować to konto.',
    })
    return
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setState({ status: 'offline', user: u, pending })
    return
  }
  if (!owner) await setMeta('ownerUserId', user.id)
  setState({ status: 'syncing', user: u, pending, error: null })
  try {
    const p1 = await pushAll(client)
    const p2 = await pullAll(client)
    // Po pobraniu danych z innych urządzeń rozliczamy płatności cykliczne i wysyłamy wynik.
    const created = await processRecurring()
    let p3 = { pushed: 0, conflicts: 0 }
    if (created > 0 || (await countPending()) > 0) p3 = await pushAll(client)
    const now = Date.now()
    await setMeta('lastSyncAt', now)
    setState({
      status: 'idle',
      lastSyncAt: now,
      pending: await countPending(),
      lastConflicts: p1.conflicts + p2.conflicts + p3.conflicts,
      lastPushed: p1.pushed + p3.pushed,
      lastPulled: p2.pulled,
      error: null,
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    setState({
      status: offline ? 'offline' : 'error',
      error: offline ? null : humanizeError(msg),
      pending: await countPending(),
    })
  }
}

function humanizeError(msg: string): string {
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Brak połączenia z serwerem synchronizacji.'
  if (/sync_push|function .* does not exist|relation .*records/i.test(msg))
    return 'Baza Supabase nie jest skonfigurowana – uruchom skrypt supabase/schema.sql. (' + msg + ')'
  if (/JWT|token/i.test(msg)) return 'Sesja wygasła – zaloguj się ponownie.'
  return msg
}

export async function signIn(email: string, password: string): Promise<string | null> {
  const client = getSupabase()
  if (!client) return 'Synchronizacja nie jest skonfigurowana.'
  const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
  if (error) return error.message === 'Invalid login credentials' ? 'Nieprawidłowy e-mail lub hasło.' : error.message
  void syncNow()
  return null
}

export async function signUp(email: string, password: string): Promise<string | null> {
  const client = getSupabase()
  if (!client) return 'Synchronizacja nie jest skonfigurowana.'
  if (password.length < 10) return 'Hasło musi mieć co najmniej 10 znaków.'
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: location.origin + location.pathname },
  })
  if (error) return error.message
  if (!data.session) return 'Konto utworzone. Potwierdź adres e-mail (link w wiadomości), a następnie zaloguj się.'
  void syncNow()
  return null
}

export async function signOut(): Promise<void> {
  const client = getSupabase()
  if (client) await client.auth.signOut()
  setState({ status: 'signed-out', user: null })
}

export async function currentUser(): Promise<User | null> {
  const client = getSupabase()
  if (!client) return null
  const { data } = await client.auth.getSession()
  return data.session?.user ?? null
}

let started = false
let debounce: ReturnType<typeof setTimeout> | undefined

/** Automatyczne wyzwalacze: start, zmiany lokalne, powrót online, powrót do aplikacji, co 2 min. */
export function startSyncManager() {
  if (started) return
  started = true
  getMeta<number | null>('lastSyncAt', null).then((v) => setState({ lastSyncAt: v }))
  const schedule = (ms: number) => {
    clearTimeout(debounce)
    debounce = setTimeout(() => void syncNow(), ms)
  }
  onLocalChange(() => {
    countPending().then((pending) => setState({ pending }))
    if (getSupabaseConfig()) schedule(1500)
  })
  window.addEventListener('online', () => schedule(300))
  window.addEventListener('offline', () => setState({ status: state.user ? 'offline' : state.status }))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') schedule(300)
  })
  setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow()
  }, 120_000)
  const client = getSupabase()
  client?.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED') schedule(200)
  })
  void syncNow()
}

/** Wywoływane po zmianie konfiguracji Supabase w ustawieniach. */
export function restartSyncAfterConfigChange() {
  const client = getSupabase()
  client?.auth.onAuthStateChange(() => {
    setTimeout(() => void syncNow(), 200)
  })
  void syncNow()
}
