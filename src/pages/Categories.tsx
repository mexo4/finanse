import { useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Archive, ArchiveRestore, List, Pencil, Plus, Trash2 } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { TimeBars } from '../components/Charts'
import { IconPicker } from '../components/IconPicker'
import { CatIcon, errorMessage, Field, Modal, Money, Segmented, Switch, useConfirm, useToast } from '../components/ui'
import { useData } from '../state/data'
import type { Category, CategoryKind } from '../db/types'
import { deleteCategory, saveRecord } from '../db/repo'
import { COLORS } from '../lib/icons'
import { addMonths, endOfMonth, monthKey, startOfMonth, todayISO } from '../lib/dates'
import { timeSeries, withDescendants } from '../lib/finance'
import { txLink } from '../lib/links'

export default function Categories() {
  const { categories } = useData()
  const [kind, setKind] = useState<CategoryKind>('expense')
  const [showArchived, setShowArchived] = useState(false)
  const [form, setForm] = useState<{ category?: Category; parentId?: string } | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const roots = categories.filter((c) => c.kind === kind && !c.parentId && (showArchived || !c.archived))

  return (
    <>
      <PageHeader
        title="Kategorie"
        actions={
          <button className="btn primary sm" type="button" onClick={() => setForm({})} data-testid="add-category">
            <Plus size={17} /> Kategoria
          </button>
        }
      />
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: 'expense', label: 'Wydatki' },
          { value: 'income', label: 'Przychody' },
        ]}
      />
      <div className="card" style={{ marginTop: 14 }}>
        <div className="cat-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))' }}>
          {roots.map((c) => {
            const subs = categories.filter((s) => s.parentId === c.id && (showArchived || !s.archived)).length
            return (
              <button key={c.id} type="button" className={`cat-cell ${c.archived ? 'archived' : ''}`} onClick={() => setOpenId(c.id)}>
                <CatIcon icon={c.icon} color={c.color} size={58} />
                <span className="name" style={{ fontSize: 13, color: 'var(--text)' }}>{c.name}</span>
                {subs > 0 && <span className="tiny faint">{subs} podkat.</span>}
              </button>
            )
          })}
        </div>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <Switch checked={showArchived} onChange={setShowArchived} label="Pokaż archiwalne" />
        <span className="small muted">Pokaż archiwalne</span>
      </div>
      {openId && (
        <CategorySheet
          id={openId}
          onClose={() => setOpenId(null)}
          onEdit={(c) => setForm({ category: c })}
          onAddSub={(parentId) => setForm({ parentId })}
          onOpen={setOpenId}
        />
      )}
      {form && (
        <CategoryForm
          category={form.category}
          parentId={form.parentId}
          defaultKind={kind}
          onClose={() => setForm(null)}
        />
      )}
    </>
  )
}

function CategorySheet({
  id, onClose, onEdit, onAddSub, onOpen,
}: {
  id: string
  onClose: () => void
  onEdit: (c: Category) => void
  onAddSub: (parentId: string) => void
  onOpen: (id: string) => void
}) {
  const { categories, transactions, accounts, fx } = useData()
  const nav = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const c = categories.find((x) => x.id === id)
  const today = todayISO()
  const range = { from: startOfMonth(addMonths(today, -11)), to: endOfMonth(today) }
  const history = useMemo(
    () => (c ? timeSeries(transactions, range, { accounts, categories, fx }, { bucket: 'month', categoryIds: [c.id] }) : []),
    [c, transactions, accounts, categories, fx, range.from], // eslint-disable-line react-hooks/exhaustive-deps
  )
  if (!c) return null
  const parent = c.parentId ? categories.find((x) => x.id === c.parentId) : undefined
  const subs = categories.filter((s) => s.parentId === c.id)
  const ids = withDescendants([c.id], categories)
  const count = transactions.filter((t) => t.categoryId && ids.has(t.categoryId)).length
  const key = c.kind === 'income' ? 'income' : 'expense'
  const thisMonth = history.find((p) => p.key === monthKey(today))?.[key] ?? 0
  const total12 = history.reduce((s, p) => s + p[key], 0)

  async function toggleArchive() {
    await saveRecord('categories', { ...c!, archived: !c!.archived })
    toast(c!.archived ? 'Przywrócono kategorię' : 'Zarchiwizowano kategorię – historia operacji pozostaje bez zmian')
  }
  async function remove() {
    const ok = await confirm({ title: `Usunąć kategorię „${c!.name}”?`, message: 'Można usunąć tylko kategorię, która nie jest używana. W przeciwnym razie zarchiwizuj ją.', confirmLabel: 'Usuń', danger: true })
    if (!ok) return
    try {
      await deleteCategory(c!.id)
      toast('Usunięto kategorię')
      onClose()
    } catch (e) {
      toast(errorMessage(e), { kind: 'error' })
    }
  }

  return (
    <Modal
      title={<span className="row"><CatIcon icon={c.icon} color={c.color} size={30} /> {c.name}</span>}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn danger" type="button" onClick={remove} aria-label="Usuń"><Trash2 size={17} /></button>
          <button className="btn" type="button" onClick={toggleArchive}>
            {c.archived ? <ArchiveRestore size={17} /> : <Archive size={17} />} {c.archived ? 'Przywróć' : 'Archiwizuj'}
          </button>
          <button className="btn primary" type="button" onClick={() => { onClose(); onEdit(c) }}><Pencil size={17} /> Edytuj</button>
        </>
      }
    >
      <div className="stack">
        {parent && <div className="small muted">Podkategoria: {parent.name}</div>}
        <div className="grid-3">
          <div className="stat" style={{ cursor: 'default' }}><span className="k">Ten miesiąc</span><span className="v"><Money value={thisMonth} currency={fx.baseCurrency} /></span></div>
          <div className="stat" style={{ cursor: 'default' }}><span className="k">12 miesięcy</span><span className="v"><Money value={total12} currency={fx.baseCurrency} /></span></div>
          <div className="stat" style={{ cursor: 'default' }}><span className="k">Operacje</span><span className="v">{count}</span></div>
        </div>
        <div>
          <div className="small muted" style={{ marginBottom: 6 }}>Historia – ostatnie 12 miesięcy</div>
          <TimeBars
            data={history}
            series={[key]}
            currency={fx.baseCurrency}
            ariaLabel={`Historia kategorii ${c.name}`}
            onSelect={(p) => { onClose(); nav(txLink({ range: { from: p.from, to: p.to }, cat: c.id })) }}
          />
        </div>
        <button className="btn" type="button" onClick={() => { onClose(); nav(txLink({ cat: c.id })) }}>
          <List size={17} /> Pokaż wszystkie operacje
        </button>
        {!c.parentId && (
          <div className="stack-sm">
            <div className="row between">
              <span className="small muted">Podkategorie</span>
              <button className="btn sm" type="button" onClick={() => { onClose(); onAddSub(c.id) }}><Plus size={15} /> Dodaj</button>
            </div>
            {subs.length === 0 ? (
              <span className="small faint">Brak podkategorii.</span>
            ) : (
              <div className="chips">
                {subs.map((s) => (
                  <button key={s.id} type="button" className="chip" onClick={() => onOpen(s.id)} style={s.archived ? { opacity: 0.5 } : undefined}>
                    <span className="dot" style={{ background: s.color }} /> {s.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}

function CategoryForm({
  category, parentId, defaultKind, onClose,
}: {
  category?: Category
  parentId?: string
  defaultKind: CategoryKind
  onClose: () => void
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
      await saveRecord('categories', {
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
        {!category && (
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
