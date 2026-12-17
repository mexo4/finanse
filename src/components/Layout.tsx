import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  ChartPie, CloudCog, House, List, Menu, Plus, Repeat, Settings, SlidersHorizontal, Tags, Target, Wallet, Zap,
} from 'lucide-react'
import { getSyncState, subscribeSync, type SyncState } from '../sync/sync'
import { useTxEditor } from './TxEditor'
import { Modal } from './ui'

const NAV = [
  { to: '/', label: 'Pulpit', icon: House, end: true },
  { to: '/transakcje', label: 'Transakcje', icon: List },
  { to: '/konta', label: 'Konta', icon: Wallet },
  { to: '/raporty', label: 'Wykresy i raporty', icon: ChartPie },
  { to: '/kategorie', label: 'Kategorie', icon: Tags },
  { to: '/cykliczne', label: 'Regularne płatności', icon: Repeat },
  { to: '/budzety', label: 'Budżety', icon: Target },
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
      <span className="mobile-only">
        <SyncBadge compact />
      </span>
    </header>
  )
}

export function Layout() {
  const { openNew } = useTxEditor()
  const [more, setMore] = useState(false)
  const loc = useLocation()
  const nav = useNavigate()
  // Nowy ekran zaczyna się od góry.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [loc.pathname])
  const inMore = [
    '/raporty', '/kategorie', '/cykliczne', '/budzety', '/szablony', '/zaawansowane', '/reguly', '/import', '/przeplywy', '/ustawienia', '/synchronizacja',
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
        <button className="fab" type="button" aria-label="Dodaj operację" onClick={() => openNew()} data-testid="add-tx">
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
