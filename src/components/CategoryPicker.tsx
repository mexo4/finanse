import { useMemo } from 'react'
import type { Category, CategoryKind } from '../db/types'
import { CatIcon } from './ui'

/** Siatka kategorii głównych + wiersz podkategorii wybranej kategorii. */
export function CategoryPicker({
  kind, value, onChange, categories,
}: {
  kind: CategoryKind
  value: string | null
  onChange: (id: string | null) => void
  categories: Category[]
}) {
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const selected = value ? byId.get(value) : undefined
  const selectedRoot = selected?.parentId ? byId.get(selected.parentId) : selected
  const roots = categories.filter(
    (c) => c.kind === kind && !c.parentId && (!c.archived || c.id === selectedRoot?.id),
  )
  const children = selectedRoot
    ? categories.filter((c) => c.parentId === selectedRoot.id && (!c.archived || c.id === value))
    : []

  return (
    <div className="stack-sm">
      <div className="cat-grid" role="radiogroup" aria-label="Kategoria">
        {roots.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={selectedRoot?.id === c.id}
            className={`cat-cell ${selectedRoot?.id === c.id ? 'on' : ''}`}
            onClick={() => onChange(selectedRoot?.id === c.id && value === c.id ? null : c.id)}
          >
            <CatIcon icon={c.icon} color={c.color} size={42} />
            <span className="name">{c.name}</span>
          </button>
        ))}
      </div>
      {children.length > 0 && (
        <div className="chips" aria-label="Podkategoria">
          <button type="button" className={`chip ${value === selectedRoot!.id ? 'on' : ''}`} onClick={() => onChange(selectedRoot!.id)}>
            {selectedRoot!.name} – ogólnie
          </button>
          {children.map((c) => (
            <button key={c.id} type="button" className={`chip ${value === c.id ? 'on' : ''}`} onClick={() => onChange(c.id)}>
              <span className="dot" style={{ background: c.color }} />
              {c.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Pełna nazwa kategorii, np. "Jedzenie › Kawiarnie". */
export function categoryLabel(id: string | null, byId: Map<string, Category>): string {
  if (!id) return 'Bez kategorii'
  const c = byId.get(id)
  if (!c) return 'Nieznana kategoria'
  const p = c.parentId ? byId.get(c.parentId) : undefined
  return p ? `${p.name} › ${c.name}` : c.name
}
