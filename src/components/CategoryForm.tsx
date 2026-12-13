/** Formularz kategorii – używany na ekranie Kategorie i do szybkiego dodawania z formularza operacji. */
import { useState, type FormEvent } from 'react'
import type { Category, CategoryKind } from '../db/types'
import { saveRecord } from '../db/repo'
import { COLORS } from '../lib/icons'
import { useData } from '../state/data'
import { IconPicker } from './IconPicker'
import { CatIcon, errorMessage, Field, Modal, Segmented, useToast } from './ui'

export function CategoryForm({
  category, parentId, defaultKind, onClose, onSaved, lockKind,
}: {
  category?: Category
  parentId?: string
  defaultKind: CategoryKind
  onClose: () => void
  /** Wywoływane po zapisie (np. aby od razu wybrać nową kategorię w formularzu operacji) */
  onSaved?: (c: Category) => void
  /** Ukrywa wybór rodzaju (np. przy dodawaniu z formularza wydatku) */
  lockKind?: boolean
}) {
  const { categories } = useData()
  const toast = useToast()
  const parentInit = category?.parentId ?? parentId ?? ''
  const parentCat = categories.find((c) => c.id === parentInit)
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? parentCat?.kind ?? defaultKind)
  const [name, setName] = useState(category?.name ?? '')
  const [parent, setParent] = useState(parentInit)
  const [color, setColor] = useState(category?.color ?? parentCat?.color ?? COLORS[categories.length % COLORS.length])
  const [icon, setIcon] = useState(category?.icon ?? parentCat?.icon ?? 'tag')
  const [error, setError] = useState<string | null>(null)
  const hasChildren = !!category && categories.some((c) => c.parentId === category.id)
  // Tylko 2 poziomy: rodzicem może być wyłącznie kategoria główna tego samego rodzaju.
  const parentOptions = categories.filter((c) => c.kind === kind && !c.parentId && c.id !== category?.id && !c.archived)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      const saved = await saveRecord('categories', {
        id: category?.id,
        name: name.trim(),
        kind,
        icon,
        color,
        parentId: parent || null,
        archived: category?.archived ?? false,
        sortOrder: category?.sortOrder ?? categories.length,
      })
      toast(category ? 'Zapisano kategorię' : 'Dodano kategorię')
      onSaved?.(saved)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <Modal
      title={category ? 'Edytuj kategorię' : parentId ? 'Nowa podkategoria' : 'Nowa kategoria'}
      onClose={onClose}
      footer={<button className="btn primary" type="submit" form="category-form" data-testid="category-save">Zapisz</button>}
    >
      <form id="category-form" className="stack" onSubmit={submit} noValidate>
        <div className="row">
          <CatIcon icon={icon} color={color} size={52} />
          <Field label="Nazwa" className="grow">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} data-autofocus data-testid="category-name" />
          </Field>
        </div>
        {!category && !lockKind && (
          <Segmented
            value={kind}
            onChange={(k) => { setKind(k); setParent('') }}
            options={[{ value: 'expense', label: 'Wydatek' }, { value: 'income', label: 'Przychód' }]}
          />
        )}
        <Field label="Kategoria nadrzędna" hint={hasChildren ? 'Kategoria ma podkategorie, więc musi pozostać kategorią główną.' : 'Zmiana nie wpływa na wcześniejsze operacje – pozostają przypisane do tej kategorii.'}>
          <select className="input" value={parent} onChange={(e) => setParent(e.target.value)} disabled={hasChildren}>
            <option value="">— brak (kategoria główna) —</option>
            {parentOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <div className="swatches">
          {COLORS.map((c) => (
            <button key={c} type="button" className={color === c ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} aria-label={`Kolor ${c}`} />
          ))}
        </div>
        <IconPicker value={icon} onChange={setIcon} color={color} />
        {error && <div className="error-box" role="alert">{error}</div>}
      </form>
    </Modal>
  )
}
