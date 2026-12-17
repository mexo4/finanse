/**
 * Wszystkie ekrany, które mogą pojawić się w menu. Nazwy, kolejność, ikony i widoczność
 * użytkownik zmienia na ekranie „Wygląd” (zapis w appearance.menu).
 */
import {
  ArrowLeftRight, BookA, CalendarDays, ChartColumn, ChartPie, CloudCog, FileText, HandCoins, History, House, List, Palette, PiggyBank, Repeat,
  Settings, SlidersHorizontal, Tags, Target, Upload, Wallet, WandSparkles, Zap, type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  key: string
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  /** Domyślnie ukryta w menu (dostępna z innego ekranu), ale można ją pokazać. */
  hidden?: boolean
}

export const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', to: '/', label: 'Pulpit', icon: House, end: true },
  { key: 'transactions', to: '/transakcje', label: 'Transakcje', icon: List },
  { key: 'accounts', to: '/konta', label: 'Konta', icon: Wallet },
  { key: 'calendar', to: '/kalendarz', label: 'Kalendarz', icon: CalendarDays },
  { key: 'charts', to: '/raporty', label: 'Wykresy i raporty', icon: ChartPie },
  { key: 'myReports', to: '/moje-raporty', label: 'Moje raporty', icon: ChartColumn },
  { key: 'report', to: '/raport', label: 'Raport / PDF', icon: FileText },
  { key: 'budgets', to: '/budzety', label: 'Budżety', icon: Target },
  { key: 'goals', to: '/cele', label: 'Cele', icon: PiggyBank },
  { key: 'debts', to: '/dlugi', label: 'Długi i pożyczki', icon: HandCoins },
  { key: 'categories', to: '/kategorie', label: 'Kategorie', icon: Tags },
  { key: 'recurring', to: '/cykliczne', label: 'Regularne płatności', icon: Repeat },
  { key: 'templates', to: '/szablony', label: 'Szablony', icon: Zap },
  { key: 'history', to: '/historia', label: 'Historia zmian', icon: History },
  { key: 'words', to: '/slownik', label: 'Słownik szybkiego wpisu', icon: BookA, hidden: true },
  { key: 'rules', to: '/reguly', label: 'Reguły automatyczne', icon: WandSparkles, hidden: true },
  { key: 'import', to: '/import', label: 'Import z banku', icon: Upload, hidden: true },
  { key: 'flows', to: '/przeplywy', label: 'Przepływy kont', icon: ArrowLeftRight, hidden: true },
  { key: 'advanced', to: '/zaawansowane', label: 'Zaawansowane', icon: SlidersHorizontal },
  { key: 'appearance', to: '/wyglad', label: 'Wygląd', icon: Palette },
  { key: 'settings', to: '/ustawienia', label: 'Ustawienia', icon: Settings },
  { key: 'sync', to: '/synchronizacja', label: 'Synchronizacja', icon: CloudCog },
]

export const NAV_BY_KEY = new Map(NAV_ITEMS.map((n) => [n.key, n]))

/** Domyślne 4 miejsca dolnego paska na telefonie (środek zajmuje przycisk „+”). */
export const DEFAULT_BOTTOM = ['dashboard', 'transactions', 'accounts', 'more'] as const

/** Pozycja na ekranie: najdłuższa pasująca ścieżka (np. /konta/123 → Konta). */
export function navItemForPath(path: string): NavItem | undefined {
  let best: NavItem | undefined
  for (const n of NAV_ITEMS) {
    const hit = n.to === '/' ? path === '/' : path === n.to || path.startsWith(`${n.to}/`)
    if (hit && (!best || n.to.length > best.to.length)) best = n
  }
  return best
}
