/**
 * Dane startowe: domyślne kategorie, konto główne i ustawienia.
 * Mają deterministyczne identyfikatory i updatedAt = 1, więc na wielu urządzeniach
 * powstają identyczne rekordy, a każda zmiana użytkownika (nowszy czas) wygrywa.
 */
import { db, getMeta, setMeta } from './db'
import { DEFAULT_SETTINGS, SETTINGS_ID, type Account, type Category, type CategoryKind, type Settings } from './types'

const SEED_TIME = 1

type SeedCat = [id: string, name: string, icon: string, color: string, parent?: string]

const EXPENSE: SeedCat[] = [
  ['food', 'Jedzenie', 'utensils', '#e76624'],
  ['groceries', 'Artykuły spożywcze', 'basket', '#0aac23', 'food'],
  ['cafes', 'Kawiarnie', 'coffee', '#9887ef', 'food'],
  ['fastfood', 'Fast food', 'hamburger', '#d28e05', 'food'],
  ['transport', 'Transport', 'bus', '#338ced'],
  ['shopping', 'Zakupy', 'shopping-bag', '#e24d8b'],
  ['entertainment', 'Rozrywka', 'ticket', '#be185d'],
  ['games', 'Gry', 'gamepad', '#7c3aed', 'entertainment'],
  ['gifts', 'Prezenty', 'gift', '#4f6bed'],
  ['health', 'Zdrowie', 'heart-pulse', '#eb6263'],
  ['supplements', 'Suplementy', 'pill', '#65a30d', 'health'],
  ['education', 'Edukacja', 'graduation-cap', '#0e7490'],
  ['bills', 'Rachunki', 'receipt', '#a16207'],
  ['subscriptions', 'Subskrypcje', 'repeat', '#14b8a6'],
  ['clothes', 'Odzież', 'shirt', '#9887ef'],
  ['leisure', 'Wypoczynek', 'tree-palm', '#00a888'],
  ['repairs', 'Naprawy', 'hammer', '#64748b'],
  ['investments', 'Inwestycje', 'chart-line', '#0aac23'],
  ['charity', 'Zbiórki charytatywne', 'hand-heart', '#eb6263'],
  ['other', 'Pozostałe', 'circle-help', '#64748b'],
]

const INCOME: SeedCat[] = [
  ['pocket', 'Kieszonkowe', 'coins', '#00a888'],
  ['salary', 'Wynagrodzenie', 'briefcase', '#338ced'],
  ['gifts', 'Prezenty', 'gift', '#e24d8b'],
  ['interest', 'Odsetki', 'percent', '#d28e05'],
  ['dividends', 'Dywidendy', 'trending-up', '#0aac23'],
  ['other', 'Inne przychody', 'hand-coins', '#64748b'],
]

function toCategories(list: SeedCat[], kind: CategoryKind): Category[] {
  const prefix = kind === 'expense' ? 'cat_exp_' : 'cat_inc_'
  return list.map(([key, name, icon, color, parent], i) => ({
    id: prefix + key,
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
    deleted: 0,
    dirty: 0,
    name,
    kind,
    icon,
    color,
    parentId: parent ? prefix + parent : null,
    archived: false,
    sortOrder: i,
  }))
}

export function defaultCategories(): Category[] {
  return [...toCategories(EXPENSE, 'expense'), ...toCategories(INCOME, 'income')]
}

export function defaultAccount(): Account {
  return {
    id: 'acc_main',
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
    deleted: 0,
    dirty: 0,
    name: 'Główne',
    type: 'spending',
    currency: 'PLN',
    openingBalance: 0,
    description: '',
    color: '#338ced',
    icon: 'wallet',
    archived: false,
    includeInTotal: true,
    sortOrder: 0,
  }
}

export function defaultSettings(): Settings {
  return { id: SETTINGS_ID, createdAt: SEED_TIME, updatedAt: SEED_TIME, deleted: 0, dirty: 0, ...DEFAULT_SETTINGS }
}

/** Tworzy dane startowe przy pierwszym uruchomieniu (tylko brakujące rekordy). */
export async function ensureSeed(): Promise<void> {
  const seeded = await getMeta<boolean>('seeded', false)
  await db.transaction('rw', [db.categories, db.accounts, db.settings, db.meta], async () => {
    if (!(await db.settings.get(SETTINGS_ID))) await db.settings.put(defaultSettings())
    if (seeded) return
    for (const c of defaultCategories()) if (!(await db.categories.get(c.id))) await db.categories.put(c)
    if (!(await db.accounts.get('acc_main'))) await db.accounts.put(defaultAccount())
    await setMeta('seeded', true)
  })
}
