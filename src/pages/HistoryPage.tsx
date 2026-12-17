import { useMemo, useState } from 'react'
import { History as HistoryIcon, Trash2 } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { ChangeItem, useHistory } from '../components/History'
import { Empty, Field, ToggleRow, useConfirm, useToast } from '../components/ui'
import { useLocalPref, useToday } from '../state/prefs'
import { useData } from '../state/data'
import { clearHistory, HISTORY_DAYS_KEY, pruneHistory } from '../lib/history'
import { HISTORY_ENABLED_KEY } from '../db/repo'
import { dayHeading, todayISO } from '../lib/dates'
import { normalizeText } from '../lib/finance'
import type { TxChange } from '../db/types'

type Filter = 'all' | 'create' | 'update' | 'delete' | 'trash' | 'undo'

export default function HistoryPage() {
  const all = useHistory()
  const { transactions } = useData()
  const today = useToday()
  const toast = useToast()
  const confirm = useConfirm()
  const [enabled, setEnabled] = useLocalPref<'1' | '0'>(HISTORY_ENABLED_KEY, '1')
  const [days, setDays] = useLocalPref<string>(HISTORY_DAYS_KEY, '365')
  const [filter, setFilter] = useState<Filter>('all')
  const [source, setSource] = useState<'all' | TxChange['source']>('all')
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(100)

  const alive = useMemo(() => new Set(transactions.map((t) => t.id)), [transactions])
  const list = useMemo(() => {
    const words = normalizeText(q.trim()).split(/\s+/).filter(Boolean)
    return (all ?? []).filter((c) => {
      if (filter === 'trash') {
        if (c.action !== 'delete' || alive.has(c.txId)) return false
      } else if (filter === 'undo') {
        if (c.source !== 'undo') return false
      } else if (filter !== 'all' && c.action !== filter) return false
      if (source !== 'all' && c.source !== source) return false
      if (words.length) {
        const t = c.after ?? c.before
        const hay = normalizeText(`${t?.title ?? ''} ${t?.note ?? ''} ${(t?.tags ?? []).join(' ')} ${c.before?.title ?? ''}`)
        if (!words.every((w) => hay.includes(w))) return false
      }
      return true
    })
  }, [all, filter, source, q, alive])

  // Kosz: pokazujemy tylko ostatnie usunięcie każdej operacji
  const shown = useMemo(() => {
    if (filter !== 'trash') return list
    const seen = new Set<string>()
    return list.filter((c) => (seen.has(c.txId) ? false : (seen.add(c.txId), true)))
  }, [list, filter])

  const groups = useMemo(() => {
    const g: { day: string; items: TxChange[] }[] = []
    for (const c of shown.slice(0, limit)) {
      const day = todayISO(new Date(c.createdAt))
      if (g[g.length - 1]?.day !== day) g.push({ day, items: [] })
      g[g.length - 1].items.push(c)
    }
    return g
  }, [shown, limit])

  async function clearAll() {
    if (!(await confirm({ title: 'Wyczyścić całą historię zmian?', message: 'Operacje pozostaną bez zmian, ale nie będzie można cofać wcześniejszych edycji.', confirmLabel: 'Wyczyść', danger: true }))) return
    const n = await clearHistory()
    toast(`Usunięto ${n} wpisów historii`)
  }

  return (
    <>
      <PageHeader title="Historia zmian" />
      <div className="card stack-sm" style={{ marginBottom: 14 }}>
        <ToggleRow checked={enabled === '1'} onChange={(v) => setEnabled(v ? '1' : '0')} label="Zapisuj historię zmian operacji na tym urządzeniu" />
        <div className="row wrap" style={{ gap: 10, alignItems: 'flex-end' }}>
          <Field label="Przechowuj wpisy">
            <select
              className="input"
              value={days}
              onChange={(e) => {
                setDays(e.target.value)
                void pruneHistory(parseInt(e.target.value, 10))
              }}
            >
              <option value="30">30 dni</option>
              <option value="90">90 dni</option>
              <option value="180">pół roku</option>
              <option value="365">rok</option>
              <option value="730">2 lata</option>
              <option value="0">bez limitu</option>
            </select>
          </Field>
          <button className="btn sm danger" type="button" onClick={() => void clearAll()} disabled={!all?.length}>
            <Trash2 size={15} /> Wyczyść historię
          </button>
        </div>
        <p className="tiny faint" style={{ margin: 0 }}>
          Każda zmiana zapisuje pełną kopię operacji przed i po — możesz cofnąć dowolną edycję, przywrócić usuniętą operację albo wrócić do dowolnej wersji.
          Historia synchronizuje się między urządzeniami (jeśli synchronizacja jest włączona). Cofnięcie też trafia do historii, więc można je odwrócić.
        </p>
      </div>
      <div className="chips" style={{ marginBottom: 10 }}>
        {([
          ['all', 'Wszystko'],
          ['create', 'Dodane'],
          ['update', 'Zmienione'],
          ['delete', 'Usunięte'],
          ['trash', 'Kosz (do przywrócenia)'],
          ['undo', 'Cofnięcia'],
        ] as const).map(([k, l]) => (
          <button key={k} type="button" className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)} data-testid={`history-filter-${k}`}>{l}</button>
        ))}
      </div>
      <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
        <input className="input grow" style={{ minWidth: 180 }} placeholder="Szukaj w opisie, notatce, tagach…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" style={{ width: 'auto' }} value={source} onChange={(e) => setSource(e.target.value as typeof source)} aria-label="Źródło zmiany">
          <option value="all">Każde źródło</option>
          <option value="user">Ręcznie</option>
          <option value="auto">Automatycznie</option>
          <option value="bulk">Zbiorczo</option>
          <option value="import">Import</option>
          <option value="undo">Cofnięcia</option>
        </select>
      </div>
      {all === undefined ? null : shown.length === 0 ? (
        <div className="card">
          <Empty icon={<HistoryIcon size={28} />} title="Brak wpisów">
            <span className="small">{enabled === '1' ? 'Zmiany operacji pojawią się tutaj automatycznie.' : 'Zapisywanie historii jest wyłączone.'}</span>
          </Empty>
        </div>
      ) : (
        <div className="stack">
          {groups.map((g) => (
            <div key={g.day} className="card stack-sm">
              <div className="small muted" style={{ fontWeight: 600 }}>{dayHeading(g.day, today)}</div>
              {g.items.map((c) => <ChangeItem key={c.id} c={c} />)}
            </div>
          ))}
          {shown.length > limit && (
            <button className="btn" type="button" onClick={() => setLimit((l) => l + 200)}>Pokaż więcej ({shown.length - limit})</button>
          )}
        </div>
      )}
    </>
  )
}
