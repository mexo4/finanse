import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeftRight, Menu, Minus, Palette, Plus, Search, Sparkles } from 'lucide-react'
import { getSyncState, subscribeSync, type SyncState } from '../sync/sync'
import { useTxEditor } from './TxEditor'
import { Modal } from './ui'
import { CommandPalette, openPalette } from './CommandPalette'
import { TemplateIcon, useTemplateActions } from './QuickAdd'
import { useData } from '../state/data'
import { useAppearance, useMenu, type ResolvedNavItem } from '../state/appearance'
import { navItemForPath } from '../lib/navItems'
import { emojiOf, getIcon, isEmojiIcon } from '../lib/icons'

/** Ikona pozycji menu: własna (z rejestru ikon lub emoji) albo domyślna. */
export function NavIcon({ item, size }: { item: Pick<ResolvedNavItem, 'icon' | 'Icon'>; size: number }) {
  if (item.icon && isEmojiIcon(item.icon)) return <span className="nav-emoji" style={{ fontSize: size - 2, width: size, height: size }} aria-hidden>{emojiOf(item.icon)}</span>
  const I = item.icon ? getIcon(item.icon) : item.Icon
  return <I size={size} />
}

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
  const loc = useLocation()
  const a = useAppearance()
  // Własna nazwa z menu zastępuje tytuł ekranu (tylko na głównym ekranie danej pozycji).
  const item = a.titles ? navItemForPath(loc.pathname) : undefined
  const custom = item && item.to === loc.pathname ? a.menu.names[item.key] : undefined
  return (
    <header className="topbar">
      {back}
      <h1 className="ellipsis">{custom || title}</h1>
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
  const menu = useMenu()
  const { bottom } = useAppearance()
  // Nowy ekran zaczyna się od góry.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [loc.pathname])
  const byKey = new Map(menu.map((m) => [m.key, m]))
  const current = navItemForPath(loc.pathname)
  const inMore = !current || !bottom.includes(current.key)
  const slot = (k: string) => {
    if (k === 'more') {
      return (
        <button key="more" type="button" className={`nav-btn ${inMore ? 'active' : ''}`} onClick={() => setMore(true)} data-testid="nav-more">
          <Menu size={22} />
          <span className="nav-label">Więcej</span>
        </button>
      )
    }
    const m = byKey.get(k)
    if (!m) return null
    return (
      <NavLink key={k} to={m.to} end={m.end} data-testid={`bottom-${k}`}>
        <NavIcon item={m} size={22} />
        <span className="nav-label ellipsis">{m.label}</span>
      </NavLink>
    )
  }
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
        {menu.filter((m) => m.visible).map((m) => (
          <NavLink key={m.key} to={m.to} end={m.end} className="nav-link">
            <NavIcon item={m} size={19} />
            <span className="ellipsis">{m.label}</span>
          </NavLink>
        ))}
        <div className="spacer" />
        <SyncBadge />
      </aside>

      <main className="main">
        <Outlet />
      </main>

      <nav className="bottom-nav" aria-label="Nawigacja">
        {bottom.slice(0, 2).map(slot)}
        <button className="fab" type="button" aria-label="Dodaj operację (przytrzymaj, aby zobaczyć skróty)" {...fab} data-testid="add-tx">
          <Plus size={28} />
        </button>
        {bottom.slice(2, 4).map(slot)}
      </nav>

      {fabMenu && <FabMenu onClose={() => setFabMenu(false)} />}
      <CommandPalette />

      {more && (
        <Modal title="Menu" onClose={() => setMore(false)}>
          <div className="card flush list" data-testid="more-menu">
            {menu.filter((m) => m.visible && !bottom.includes(m.key)).map((m) => (
              <button
                key={m.key}
                type="button"
                className="list-item"
                onClick={() => {
                  setMore(false)
                  nav(m.to)
                }}
              >
                <span className="cat-icon" style={{ width: 38, height: 38, background: 'var(--surface-3)', color: 'var(--accent)' }}>
                  <NavIcon item={m} size={19} />
                </span>
                <span className="grow title">{m.label}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn ghost sm"
            style={{ marginTop: 10 }}
            onClick={() => {
              setMore(false)
              nav('/wyglad#menu')
            }}
          >
            <Palette size={16} /> Dostosuj menu i wygląd
          </button>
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
