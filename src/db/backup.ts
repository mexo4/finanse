/** Eksport, import, migawki kopii zapasowych i usuwanie danych. */
import { db, setMeta } from './db'
import { notifyLocalChange } from './repo'
import { defaultAccount, defaultCategories, defaultSettings } from './seed'
import { ENTITY_NAMES, type AnyRecord, type EntityName } from './types'
import { validateRecord } from '../lib/validation'

export const BACKUP_APP = 'finanse-osobiste'
export const BACKUP_VERSION = 1

export interface BackupFile {
  app: typeof BACKUP_APP
  version: number
  exportedAt: string
  data: Record<EntityName, AnyRecord[]>
}

function strip(r: AnyRecord): AnyRecord {
  const { dirty: _d, ...rest } = r as AnyRecord & { dirty?: 0 | 1 }
  return rest as AnyRecord
}

/** Pełny eksport (bez rekordów usuniętych). */
export async function exportAll(): Promise<BackupFile> {
  const data = {} as Record<EntityName, AnyRecord[]>
  for (const name of ENTITY_NAMES) {
    const rows = (await db.table(name).toArray()) as AnyRecord[]
    data[name] = rows.filter((r) => r.deleted !== 1).map(strip)
  }
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data }
}

export interface ImportPreview {
  ok: boolean
  errors: string[]
  counts: Record<EntityName, number>
  file?: BackupFile
}

/** Parsuje i waliduje plik kopii zapasowej, nie zmieniając danych. */
export function parseBackup(json: string, existingAccountIds: Set<string> = new Set(), existingCategoryIds: Set<string> = new Set()): ImportPreview {
  const counts = Object.fromEntries(ENTITY_NAMES.map((n) => [n, 0])) as Record<EntityName, number>
  const errors: string[] = []
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    return { ok: false, errors: ['Plik nie jest poprawnym plikiem JSON.'], counts }
  }
  const obj = raw as Partial<BackupFile>
  if (!obj || typeof obj !== 'object' || obj.app !== BACKUP_APP) {
    return { ok: false, errors: ['To nie jest kopia zapasowa tej aplikacji.'], counts }
  }
  if (typeof obj.version !== 'number' || obj.version > BACKUP_VERSION) {
    return { ok: false, errors: ['Nieobsługiwana wersja kopii zapasowej.'], counts }
  }
  if (!obj.data || typeof obj.data !== 'object') return { ok: false, errors: ['Brak danych w pliku.'], counts }
  const data = {} as Record<EntityName, AnyRecord[]>
  for (const name of ENTITY_NAMES) {
    const list = (obj.data as Record<string, unknown>)[name] ?? []
    if (!Array.isArray(list)) {
      errors.push(`${name}: oczekiwano listy rekordów`)
      continue
    }
    data[name] = []
    const seen = new Set<string>()
    list.forEach((item, i) => {
      const res = validateRecord(name, item)
      if (!res.ok) {
        if (errors.length < 20) errors.push(`${name}[${i}] ${res.error}`)
        return
      }
      if (seen.has(res.value.id)) {
        if (errors.length < 20) errors.push(`${name}[${i}]: zduplikowany identyfikator`)
        return
      }
      seen.add(res.value.id)
      data[name].push(res.value)
    })
    counts[name] = data[name].length
  }
  // Spójność referencyjna
  const accIds = new Set([...existingAccountIds, ...(data.accounts ?? []).map((a) => a.id)])
  const catIds = new Set([...existingCategoryIds, ...(data.categories ?? []).map((c) => c.id)])
  for (const t of (data.transactions ?? []) as Extract<AnyRecord, { type: string; accountId: string }>[]) {
    if (t.deleted === 1) continue
    if (!accIds.has(t.accountId) || (t.toAccountId && !accIds.has(t.toAccountId))) {
      if (errors.length < 20) errors.push(`Transakcja ${t.id}: nieznane konto`)
    }
    if (t.categoryId && !catIds.has(t.categoryId)) {
      if (errors.length < 20) errors.push(`Transakcja ${t.id}: nieznana kategoria`)
    }
  }
  return {
    ok: errors.length === 0,
    errors,
    counts,
    file: { app: BACKUP_APP, version: obj.version, exportedAt: String(obj.exportedAt ?? ''), data },
  }
}

export type ImportMode = 'merge' | 'replace'

/**
 * Importuje zweryfikowaną kopię.
 * merge – dodaje nowe rekordy i aktualizuje starsze wersje (nowsze lokalne zostają),
 * replace – zastępuje wszystkie dane (pozostałe rekordy są oznaczane jako usunięte,
 *           aby usunięcie zsynchronizowało się z innymi urządzeniami).
 * Przed importem zawsze tworzona jest lokalna migawka.
 */
export async function importBackup(file: BackupFile, mode: ImportMode): Promise<{ written: number }> {
  await createSnapshot(mode === 'replace' ? 'Przed importem (zastąpienie)' : 'Przed importem (scalenie)')
  const now = Date.now()
  let written = 0
  await db.transaction('rw', ENTITY_NAMES.map((n) => db.table(n)), async () => {
    for (const name of ENTITY_NAMES) {
      const table = db.table(name)
      const incoming = file.data[name] ?? []
      const incomingIds = new Set(incoming.map((r) => r.id))
      if (mode === 'replace') {
        const existing = (await table.toArray()) as AnyRecord[]
        for (const r of existing) {
          if (!incomingIds.has(r.id) && r.deleted !== 1) {
            await table.put({ id: r.id, createdAt: r.createdAt, updatedAt: Math.max(now, r.updatedAt + 1), deleted: 1, dirty: 1 })
          }
        }
        for (const r of incoming) {
          const prev = (await table.get(r.id)) as AnyRecord | undefined
          await table.put({ ...r, updatedAt: Math.max(now, (prev?.updatedAt ?? 0) + 1), dirty: 1 })
          written++
        }
      } else {
        for (const r of incoming) {
          const prev = (await table.get(r.id)) as AnyRecord | undefined
          if (prev && prev.updatedAt >= r.updatedAt) continue
          await table.put({ ...r, dirty: 1 })
          written++
        }
      }
    }
  })
  notifyLocalChange()
  return { written }
}

const MAX_SNAPSHOTS = 10

export async function createSnapshot(reason: string): Promise<void> {
  const file = await exportAll()
  const json = JSON.stringify(file)
  await db.backups.add({ createdAt: Date.now(), reason, json, size: json.length })
  const all = await db.backups.orderBy('createdAt').toArray()
  const excess = all.length - MAX_SNAPSHOTS
  if (excess > 0) await db.backups.bulkDelete(all.slice(0, excess).map((b) => b.id!))
}

/** Automatyczna migawka raz na dobę (wywoływana przy starcie aplikacji). */
export async function autoSnapshot(): Promise<void> {
  const last = await db.backups.orderBy('createdAt').last()
  if (last && Date.now() - last.createdAt < 24 * 3600 * 1000) return
  const txCount = await db.transactions.count()
  if (txCount === 0) return
  await createSnapshot('Automatyczna kopia dzienna')
}

/**
 * Usuwa wszystkie dane: każdy rekord staje się tombstonem bez treści
 * (usunięcie trafi na serwer i na inne urządzenia), po czym odtwarzane są dane startowe.
 */
export async function wipeAllData(): Promise<void> {
  await createSnapshot('Przed usunięciem wszystkich danych')
  const now = Date.now()
  await db.transaction('rw', [...ENTITY_NAMES.map((n) => db.table(n)), db.meta], async () => {
    for (const name of ENTITY_NAMES) {
      const table = db.table(name)
      const rows = (await table.toArray()) as AnyRecord[]
      await table.bulkPut(
        rows.map((r) => ({ id: r.id, createdAt: r.createdAt, updatedAt: Math.max(now, r.updatedAt + 1), deleted: 1, dirty: 1 })),
      )
    }
    const stamp = now + 10
    const fresh = [
      ...defaultCategories().map((c) => ({ ...c, updatedAt: stamp, createdAt: stamp, dirty: 1 as const })),
    ]
    await db.categories.bulkPut(fresh)
    await db.accounts.put({ ...defaultAccount(), updatedAt: stamp, createdAt: stamp, dirty: 1 })
    await db.settings.put({ ...defaultSettings(), updatedAt: stamp, createdAt: stamp, dirty: 1 })
    await setMeta('seeded', true)
  })
  notifyLocalChange()
}

/** Usuwa całą lokalną bazę tego urządzenia (np. przy wylogowaniu). Nie wysyła nic na serwer. */
export async function clearLocalDevice(): Promise<void> {
  await db.transaction('rw', [...ENTITY_NAMES.map((n) => db.table(n)), db.meta, db.backups], async () => {
    for (const name of ENTITY_NAMES) await db.table(name).clear()
    await db.meta.clear()
    await db.backups.clear()
  })
}
