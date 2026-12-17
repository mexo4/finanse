import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeftRight, CalendarDays, ChartPie, CloudCog, FileText, HandCoins, House, List, Menu, Minus, PiggyBank, Plus, Repeat, Search, Settings,
  SlidersHorizontal, Sparkles, Tags, Target, Wallet, Zap,
} from 'lucide-react'
import { getSyncState, subscribeSync, type SyncState } from '../sync/sync'
import { useTxEditor } from './TxEditor'
import { Modal } from './ui'
import { CommandPalette, openPalette } from './CommandPalette'
import { TemplateIcon, useTemplateActions } from './QuickAdd'
import { useData } from '../state/data'

const NAV = [
  { to: '/', label: 'Pulpit', icon: House, end: true },
  { to: '/transakcje', label: 'Transakcje', icon: List },
  { to: '/konta', label: 'Konta', icon: Wallet },
  { to: '/kalendarz', label: 'Kalendarz', icon: CalendarDays },
  { to: '/raporty', label: 'Wykresy i raporty', icon: ChartPie },
  { to: '/raport', label: 'Raport / PDF', icon: FileText },
  { to: '/budzety', label: 'Budżety', icon: Target },
  { to: '/cele', label: 'Cele', icon: PiggyBank },
  { to: '/dlugi', label: 'Długi i pożyczki', icon: HandCoins },
  { to: '/kategorie', label: 'Kategorie', icon: Tags },
  { to: '/cykliczne', label: 'Regularne płatności', icon: Repeat },
  { to: '/szablony', label: 'Szablony', icon: Zap },
  { to: '/zaawansowane', label: 'Zaawansowane', icon: SlidersHorizontal },
  { to: '/ustawienia', label: 'Ustawienia', icon: Settings },
  { to: '/synchronizacja', label: 'Synchronizacja', icon: CloudCog },
]

export function useSync(): SyncState {
  return useSyncExternalStore(subscribeSync, getSyncState)
}

export function syncLabel(s: SyncState): { text: string; dot: string } {
  switch (s.status) {
    case 'disabled':
      return { text: 'Tylko lokalnie', dot: '' }
    case 'signed-out':
      return { text: 'Niezalogowano', dot: 'warn' }
    case 'offline':
      return { text: s.pending ? `Offline · ${s.pending} do wysłania` : 'Offline', dot: 'warn' }
    case 'syncing':
      return { text: 'Synchronizacja…', dot: 'busy' }
    case 'error':
      return { text: 'Błąd synchronizacji', dot: 'err' }
    case 'blocked':
      return { text: 'Synchronizacja wstrzymana', dot: 'err' }
    default:
      return { text: s.pending ? `${s.pending} do wysłania` : 'Zsynchronizowano', dot: s.pending ? 'busy' : 'ok' }
  }
}

export function SyncBadge({ compact }: { compact?: boolean }) {
  const s = useSync()
  const nav = useNavigate()
  const { text, dot } = syncLabel(s)
  return (
    <button
      type="button"
      className={compact ? 'icon-btn' : 'btn ghost sm'}
      onClick={() => nav('/synchronizacja')}
      title={text}
      aria-label={`Stan synchronizacji: ${text}`}
      data-testid="sync-badge"
    >
      <span className={`sync-dot ${dot}`} />
      {!compact && <span className="small muted">{text}</span>}
    </button>
  )
}

export function PageHeader({ title, actions, back }: { title: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <header className="topbar">
      {back}
      <h1 className="ellipsis">{title}</h1>
      {actions}
      <span className="mobile-only row" style={{ gap: 2 }}>
        <button className="icon-btn" type="button" onClick={openPalette} aria-label="Szukaj" title="Szukaj" data-testid="search-btn-mobile">
          <Search size={20} />
        </button>
        <SyncBadge compact />
      </span>
    </header>
  )
}

export function Layout() {
  const { openNew } = useTxEditor()
  const [more, setMore] = useState(false)
  const [fabMenu, setFabMenu] = useState(false)
  const fab = useLongPress(() => setFabMenu(true), () => openNew())
  const loc = useLocation()
  const nav = useNavigate()
  // Nowy ekran zaczyna się od góry.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [loc.pathname])
  const inMore = [
    '/kalendarz', '/raport', '/kategorie', '/cykliczne', '/budzety', '/cele', '/dlugi', '/szablony', '/zaawansowane', '/reguly', '/import',
    '/przeplywy', '/ustawienia', '/synchronizacja',
  ].some((p) =>
    loc.pathname.startsWith(p),
  )
  return (
    <div className="app">
      <aside className="sidebar" aria-label="Nawigacja główna">
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" />
          Finanse
        </div>
        <button className="btn primary add-btn" type="button" onClick={() => openNew()} data-testid="add-tx-desktop">
          <Plus size={18} /> Dodaj operację
        </button>
        <button className="btn ghost search-btn" type="button" onClick={openPalette} data-testid="search-btn">
          <Search size={17} /> <span className="grow" style={{ textAlign: 'left' }}>Szukaj</span> <kbd>Ctrl K</kbd>
        </button>
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className="nav-link">
            <Icon size={19} />
            {label}
          </NavLink>
        ))}
        <div className="spacer" />
        <SyncBadge />
      </aside>

      <main className="main">
        <Outlet />
      </main>

      <nav className="bottom-nav" aria-label="Nawigacja">
        <NavLink to="/" end>
          <House size={22} />
          Pulpit
        </NavLink>
        <NavLink to="/transakcje">
          <List size={22} />
          Transakcje
        </NavLink>
        <button className="fab" type="button" aria-label="Dodaj operację (przytrzymaj, aby zobaczyć skróty)" {...fab} data-testid="add-tx">
          <Plus size={28} />
        </button>
        <NavLink to="/konta">
          <Wallet size={22} />
          Konta
        </NavLink>
        <button type="button" className={`nav-btn ${inMore ? 'active' : ''}`} onClick={() => setMore(true)}>
          <Menu size={22} />
          Więcej
        </button>
      </nav>

      {fabMenu && <FabMenu onClose={() => setFabMenu(false)} />}
      <CommandPalette />

      {more && (
        <Modal title="Menu" onClose={() => setMore(false)}>
          <div className="card flush list">
            {NAV.filter((n) => !['/', '/transakcje', '/konta'].includes(n.to)).map(({ to, label, icon: Icon }) => (
              <button
                key={to}
                type="button"
                className="list-item"
                onClick={() => {
                  setMore(false)
                  nav(to)
                }}
              >
                <span className="cat-icon" style={{ width: 38, height: 38, background: 'var(--surface-3)', color: 'var(--accent)' }}>
                  <Icon size={19} />
                </span>
                <span className="grow title">{label}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  )
}

/** Przytrzymanie (≥ 450 ms) lub prawy przycisk otwiera menu; krótkie dotknięcie działa jak zwykle. */
function useLongPress(onLong: () => void, onClick: () => void) {
  const timer = useRef<number | null>(null)
  const fired = useRef(false)
  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
  }
  return {
    onPointerDown: () => {
      fired.current = false
      clear()
      timer.current = window.setTimeout(() => {
        fired.current = true
        navigator.vibrate?.(15)
        onLong()
      }, 450)
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault()
      clear()
      fired.current = true
      onLong()
    },
    onClick: () => {
      if (fired.current) {
        fired.current = false
        return
      }
      onClick()
    },
  }
}

function FabMenu({ onClose }: { onClose: () => void }) {
  const { openNew } = useTxEditor()
  const { templates } = useData()
  const { openForm, addNow } = useTemplateActions()
  const act = (fn: () => void) => () => {
    onClose()
    fn()
  }
  const row = (key: string, icon: ReactNode, label: ReactNode, fn: () => void, sub?: string) => (
    <button key={key} type="button" className="list-item" onClick={act(fn)} data-testid="fab-menu-item">
      {icon}
      <span className="grow">
        <span className="title" style={{ display: 'block' }}>{label}</span>
        {sub && <span className="sub">{sub}</span>}
      </span>
    </button>
  )
  const box = (Icon: typeof Plus, bg: string) => (
    <span className="cat-icon" style={{ width: 38, height: 38, background: bg, color: '#fff' }}><Icon size={19} /></span>
  )
  return (
    <Modal title="Dodaj" onClose={onClose}>
      <div className="card flush list" data-testid="fab-menu">
        {row('exp', box(Minus, 'var(--neg)'), 'Wydatek', () => openNew({ type: 'expense' }))}
        {row('inc', box(Plus, 'var(--pos)'), 'Przychód', () => openNew({ type: 'income' }))}
        {row('tr', box(ArrowLeftRight, 'var(--accent)'), 'Przelew między kontami', () => openNew({ type: 'transfer' }))}
        {row('quick', box(Sparkles, 'var(--accent)'), 'Szybki wpis tekstem', openPalette, 'np. „bus 8”, „biedronka 45,20 jedzenie”')}
      </div>
      {templates.length > 0 && (
        <>
          <div className="tiny muted" style={{ margin: '14px 4px 6px' }}>Szablony — dotknij, aby dodać od razu (z kwotą) lub otworzyć formularz</div>
          <div className="card flush list">
            {templates.slice(0, 12).map((tpl) =>
              row(`t-${tpl.id}`, <TemplateIcon tpl={tpl} size={38} />, tpl.name, () => (tpl.amount ? void addNow(tpl) : openForm(tpl)), tpl.amount ? 'dodaj od razu' : 'otwórz formularz'),
            )}
          </div>
        </>
      )}
    </Modal>
  )
}
