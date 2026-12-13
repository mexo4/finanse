/**
 * Rozstrzyganie konfliktów: "ostatni zapis wygrywa" na poziomie rekordu,
 * według updatedAt nadawanego przy każdej zmianie.
 */
import type { AnyRecord } from '../db/types'

export type MergeAction = 'apply' | 'keep-local'

export interface MergeDecision {
  action: MergeAction
  /** Lokalna, niewysłana zmiana została nadpisana nowszą wersją z serwera */
  conflict: boolean
}

export function decideMerge(local: (AnyRecord & { dirty?: 0 | 1 }) | undefined, remote: AnyRecord): MergeDecision {
  if (!local) return { action: 'apply', conflict: false }
  if (remote.updatedAt > local.updatedAt) return { action: 'apply', conflict: local.dirty === 1 }
  if (remote.updatedAt === local.updatedAt) return { action: 'apply', conflict: false }
  return { action: 'keep-local', conflict: false }
}

/** Format wiersza w tabeli `records` w Supabase. */
export interface RemoteRow {
  id: string
  entity: string
  data: unknown
  updated_at: number | string
  deleted: boolean
  server_updated_at: string
}

export function toRemote(entity: string, r: AnyRecord & { dirty?: 0 | 1 }) {
  const { dirty: _dirty, ...data } = r
  return { id: r.id, entity, data, updated_at: r.updatedAt, deleted: r.deleted === 1 }
}

/** Kursor z zakładką czasową – ponowne pobranie rekordów jest nieszkodliwe (idempotentne scalanie). */
export function cursorWithOverlap(cursor: string | null, overlapMs = 120_000): string {
  if (!cursor) return '1970-01-01T00:00:00.000Z'
  const t = Date.parse(cursor)
  if (Number.isNaN(t)) return '1970-01-01T00:00:00.000Z'
  return new Date(t - overlapMs).toISOString()
}
