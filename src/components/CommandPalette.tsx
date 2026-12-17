/** Wyszukiwanie globalne (Ctrl+K / ⌘K): operacje, kategorie, konta, cele, długi, szablony, ekrany i akcje. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeftRight, ArrowRight, BookA, CalendarDays, ChartColumn, ChartPie, CloudCog, FileText, HandCoins, History, House, List, Minus, Palette as PaletteIcon, PiggyBank,
  Plus, Repeat, Search, Settings, SlidersHorizontal, Sparkles, Tags, Target, Wallet, Zap,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useData } from '../state/data'
import { normalizeText } from '../lib/finance'
import { formatDate } from '../lib/dates'
import { formatMoney, minorToInput } from '../lib/money'
import { txLink } from '../lib/links'
import { useTxEditor } from './TxEditor'
import { useTemplateActions } from './QuickAdd'
import { QuickEntryPreview, useQuickEntryParser, useQuickEntrySave } from './QuickEntry'
import { CatIcon } from './ui'
import { categoryLabel } from './CategoryPicker'
import { useAppearance } from '../state/appearance'
import { NAV_ITEMS } from '../lib/navItems'

const OPEN_EVENT = 'finanse:palette'
export function openPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT))
}

export const PAGES: { to: string; label: string; icon: LucideIcon; kw?: string }[] = [
  { to: '/', label: 'Pulpit', icon: House, kw: 'start glowna dashboard' },
  { to: '/transakcje', label: 'Transakcje', icon: List, kw: 'operacje historia lista' },
  { to: '/konta', label: 'Konta', icon: Wallet, kw: 'portfele salda' },
  { to: '/kalendarz', label: 'Kalendarz', icon: CalendarDays, kw: 'dni terminy' },
  { to: '/raporty', label: 'Wykresy i raporty', icon: ChartPie, kw: 'statystyki' },
  { to: '/raport', label: 'Raport do druku / PDF', icon: FileText, kw: 'pdf drukuj roczny miesieczny porownanie excel csv xlsx' },
  { to: '/moje-raporty', label: 'Moje raporty (własne wykresy)', icon: ChartColumn, kw: 'wlasne raporty wykres porownanie okresow excel csv xlsx eksport' },
  { to: '/moje-raporty/nowy', label: 'Nowy własny raport', icon: ChartColumn, kw: 'kreator raport wykres' },
  { to: '/historia', label: 'Historia zmian operacji', icon: History, kw: 'cofnij zmiany edycje przywroc usuniete' },
  { to: '/slownik', label: 'Słownik szybkiego wpisu', icon: BookA, kw: 'skroty slowa aliasy szybki wpis' },
  { to: '/wyglad', label: 'Wygląd i motywy', icon: PaletteIcon, kw: 'motyw tlo czcionka zaokraglenia gestosc menu kolory ikony pasek' },
  { to: '/budzety', label: 'Budżety', icon: Target, kw: 'limity tygodniowe' },
  { to: '/cele', label: 'Cele oszczędnościowe', icon: PiggyBank, kw: 'oszczednosci skarbonka' },
  { to: '/dlugi', label: 'Długi i pożyczki', icon: HandCoins, kw: 'pozyczki dlug splaty' },
  { to: '/kategorie', label: 'Kategorie', icon: Tags },
  { to: '/cykliczne', label: 'Regularne płatności', icon: Repeat, kw: 'cykliczne subskrypcje abonamenty' },
  { to: '/szablony', label: 'Szablony', icon: Zap },
  { to: '/przeplywy', label: 'Przepływy kont', icon: ArrowLeftRight, kw: 'wplaty na konto' },
  { to: '/reguly', label: 'Reguły kategoryzacji', icon: SlidersHorizontal },
  { to: '/import', label: 'Import z banku (CSV)', icon: SlidersHorizontal, kw: 'csv bank' },
  { to: '/zaawansowane', label: 'Zaawansowane', icon: SlidersHorizontal },
  { to: '/ustawienia', label: 'Ustawienia', icon: Settings, kw: 'eksport kopia motyw kolor' },
  { to: '/synchronizacja', label: 'Synchronizacja', icon: CloudCog, kw: 'konto logowanie supabase' },
]

interface Item {
  key: string
  group: string
  icon: ReactNode
  title: ReactNode
  sub?: ReactNode
  right?: ReactNode
  run: () => void
}

const iconBox = (Icon: LucideIcon, bg = 'var(--surface-3)', color = 'var(--accent)') => (
  <span className="cat-icon" style={{ width: 32, height: 32, background: bg, color }}><Icon size={16} /></span>
)

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((v) => !v)
      }
    }
    const onOpen = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_EVENT, onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(OPEN_EVENT, onOpen)
    }
  }, [])
  if (!open) return null
  return <Palette onClose={() => setOpen(false)} />
}

function Palette({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const nav = useNavigate()
  const { transactions, categories, categoriesById, accounts, accountsById, goals, debts, templates, settings } = useData()
  const { openNew, openDetail } = useTxEditor()
  const { openForm } = useTemplateActions()
  const parsed = useQuickEntryParser(q)
  const menuNames = useAppearance().menu.names
  const saveQuick = useQuickEntrySave()
  // Stabilne referencje: lista wyników nie przelicza się przy każdym ruchu myszy.
  const fns = useRef({ saveQuick, onClose, openForm })
  fns.current = { saveQuick, onClose, openForm }

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    inputRef.current?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
      prev?.focus?.()
    }
  }, [])

  const items = useMemo<Item[]>(() => {
    const go = (fn: () => void) => () => {
      fns.current.onClose()
      fn()
    }
    const n = normalizeText(q.trim())
    const words = n.split(/\s+/).filter(Boolean)
    const hit = (...fields: (string | undefined | null)[]) => {
      const hay = normalizeText(fields.filter(Boolean).join(' '))
      return words.every((w) => hay.includes(w))
    }
    const out: Item[] = []
    // Szybki wpis: „bus 8”, „biedronka 45,20 jedzenie”
    if (q.trim() && parsed.amount !== null && !parsed.error) {
      out.push({
        key: 'quick',
        group: 'Szybki wpis — Enter zapisuje',
        icon: iconBox(Sparkles),
        title: <QuickEntryPreview r={parsed} />,
        run: go(() => void fns.current.saveQuick(parsed)),
      })
    }
    const actions: Item[] = [
      { key: 'a-exp', group: 'Akcje', icon: iconBox(Minus, 'var(--neg)', '#fff'), title: 'Dodaj wydatek', run: go(() => openNew({ type: 'expense' })) },
      { key: 'a-inc', group: 'Akcje', icon: iconBox(Plus, 'var(--pos)', '#fff'), title: 'Dodaj przychód', run: go(() => openNew({ type: 'income' })) },
      { key: 'a-tr', group: 'Akcje', icon: iconBox(ArrowLeftRight), title: 'Dodaj przelew między kontami', run: go(() => openNew({ type: 'transfer' })) },
    ]
    out.push(...(words.length ? actions.filter((a) => hit(String(a.title), 'nowa operacja')) : actions))
    // Własne nazwy z menu (ekran „Wygląd”) też są wyszukiwane i wyświetlane.
    const customName = (to: string) => {
      const item = NAV_ITEMS.find((n) => n.to === to)
      return item ? menuNames[item.key] : undefined
    }
    const pages = PAGES.filter((p) => !words.length || hit(p.label, `${p.kw ?? ''} ${customName(p.to) ?? ''}`))
    out.push(...pages.slice(0, words.length ? 6 : 30).map((p) => ({
      key: `p-${p.to}`, group: 'Ekrany', icon: iconBox(p.icon), title: customName(p.to) ?? p.label, run: go(() => nav(p.to)),
    })))
    if (!words.length) return out

    for (const tpl of templates.filter((t) => hit(t.name, t.title)).slice(0, 5)) {
      const c = tpl.categoryId ? categoriesById.get(tpl.categoryId) : undefined
      out.push({
        key: `t-${tpl.id}`, group: 'Szablony', icon: <CatIcon icon={c?.icon ?? 'zap'} color={c?.color ?? '#64748b'} size={32} />,
        title: tpl.name, sub: 'Otwórz formularz z szablonu', run: go(() => fns.current.openForm(tpl)),
      })
    }
    for (const a of accounts.filter((a) => hit(a.name)).slice(0, 5)) {
      out.push({
        key: `a-${a.id}`, group: 'Konta', icon: <CatIcon icon={a.icon} color={a.color} size={32} />,
        title: a.name, sub: a.archived ? 'zarchiwizowane' : a.currency, run: go(() => nav(`/konta/${a.id}`)),
      })
    }
    for (const c of categories.filter((c) => hit(categoryLabel(c.id, categoriesById))).slice(0, 6)) {
      out.push({
        key: `c-${c.id}`, group: 'Kategorie', icon: <CatIcon icon={c.icon} color={c.color} size={32} />,
        title: categoryLabel(c.id, categoriesById), sub: c.kind === 'income' ? 'Przychody — pokaż operacje' : 'Wydatki — pokaż operacje',
        run: go(() => nav(txLink({ cat: c.id }))),
      })
    }
    for (const g of goals.filter((g) => hit(g.name, g.note)).slice(0, 4)) {
      out.push({ key: `g-${g.id}`, group: 'Cele', icon: <CatIcon icon={g.icon} color={g.color} size={32} />, title: g.name, run: go(() => nav('/cele')) })
    }
    for (const d of debts.filter((d) => hit(d.person, d.title, d.note)).slice(0, 4)) {
      out.push({
        key: `d-${d.id}`, group: 'Długi i pożyczki', icon: iconBox(HandCoins), title: d.person, sub: d.title,
        right: <span className="small">{formatMoney(d.amount, d.currency)}</span>, run: go(() => nav('/dlugi')),
      })
    }
    // Operacje: opis, notatka, tagi, kategoria, konto, kwota („45,20” / „45.20”)
    const amountQuery = /^\d+([.,]\d{1,2})?$/.test(q.trim()) ? q.trim().replace('.', ',') : null
    const txHits: Item[] = []
    for (const t of transactions) {
      if (txHits.length >= 40) break
      const amountTxt = minorToInput(t.amount, 2)
      const ok = amountQuery
        ? amountTxt === amountQuery || amountTxt.startsWith(`${amountQuery},`) || amountTxt === `${amountQuery},00`
        : hit(t.title, t.note, t.tags.map((x) => `#${x}`).join(' '), t.categoryId ? categoryLabel(t.categoryId, categoriesById) : '', accountsById.get(t.accountId)?.name, amountTxt)
      if (!ok) continue
      const c = t.categoryId ? categoriesById.get(t.categoryId) : undefined
      const acc = accountsById.get(t.accountId)
      txHits.push({
        key: `x-${t.id}`,
        group: 'Operacje',
        icon: t.type === 'transfer' ? iconBox(ArrowLeftRight) : <CatIcon icon={c?.icon ?? 'circle-help'} color={c?.color ?? '#64748b'} size={32} />,
        title: t.title || c?.name || (t.type === 'transfer' ? 'Przelew' : 'Bez opisu'),
        sub: `${formatDate(t.date, settings.dateFormat)} · ${acc?.name ?? ''}${c && t.title ? ` · ${c.name}` : ''}`,
        right: (
          <span className={`small amount ${t.type === 'income' ? 'pos' : t.type === 'expense' ? 'neg' : ''}`}>
            {formatMoney(t.type === 'expense' ? -t.amount : t.amount, acc?.currency ?? settings.baseCurrency, { sign: t.type === 'transfer' ? 'auto' : 'exceptZero' })}
          </span>
        ),
        run: go(() => openDetail(t.id)),
      })
    }
    out.push(...txHits)
    if (txHits.length >= 40) {
      out.push({ key: 'x-more', group: 'Operacje', icon: iconBox(Search), title: `Pokaż wszystkie wyniki dla „${q.trim()}”`, run: go(() => nav(txLink({ q: q.trim() }))) })
    }
    return out
  }, [q, parsed, menuNames, transactions, categories, categoriesById, accounts, accountsById, goals, debts, templates, settings, nav, openNew, openDetail])

  useEffect(() => setSel(0), [q])
  useEffect(() => {
    listRef.current?.querySelector('[data-sel="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSel((s) => Math.min(items.length - 1, s + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSel((s) => Math.max(0, s - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      items[sel]?.run()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  let lastGroup = ''
  return createPortal(
    <div className="backdrop palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Wyszukiwanie" data-testid="palette">
        <div className="palette-input">
          <Search size={18} className="muted" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="Szukaj operacji, kategorii, kont… albo wpisz „bus 8”"
            aria-label="Szukaj"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={items[sel] ? `pi-${items[sel].key}` : undefined}
            autoComplete="off"
            enterKeyHint="go"
            data-testid="palette-input"
          />
          <kbd className="desktop-only">Esc</kbd>
        </div>
        <div className="palette-list" id="palette-list" role="listbox" ref={listRef}>
          {items.length === 0 && <div className="muted small" style={{ padding: 16 }}>Brak wyników.</div>}
          {items.map((it, i) => {
            const head = it.group !== lastGroup ? it.group : null
            lastGroup = it.group
            return (
              <div key={it.key}>
                {head && <div className="palette-group">{head}</div>}
                <div
                  id={`pi-${it.key}`}
                  role="option"
                  aria-selected={i === sel}
                  data-sel={i === sel}
                  className={`palette-item ${i === sel ? 'sel' : ''}`}
                  onMouseMove={() => sel !== i && setSel(i)}
                  onClick={it.run}
                  data-testid="palette-item"
                >
                  {it.icon}
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="ellipsis">{it.title}</div>
                    {it.sub && <div className="tiny muted ellipsis">{it.sub}</div>}
                  </div>
                  {it.right}
                  {i === sel && <ArrowRight size={15} className="muted desktop-only" />}
                </div>
              </div>
            )
          })}
        </div>
        <div className="palette-foot tiny faint desktop-only">↑↓ wybór · Enter otwórz · Ctrl+K / ⌘K zamknij</div>
      </div>
    </div>,
    document.body,
  )
}
