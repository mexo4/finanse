/**
 * Konfiguracja klienta Supabase. Adres i klucz publiczny (anon / publishable) pochodzą
 * ze zmiennych środowiskowych budowania lub z ustawień w aplikacji (localStorage).
 * Klucz anon jest publiczny z założenia – bezpieczeństwo zapewnia RLS w bazie.
 * NIGDY nie używaj tu klucza service_role.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const LS_KEY = 'finanse.supabase'

export interface SupabaseConfig {
  url: string
  anonKey: string
  source: 'env' | 'local'
}

export function getSupabaseConfig(): SupabaseConfig | null {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (raw) {
      const v = JSON.parse(raw) as { url?: string; anonKey?: string }
      if (v.url && v.anonKey) return { url: v.url, anonKey: v.anonKey, source: 'local' }
    }
  } catch {
    /* ignoruj */
  }
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (url && anonKey) return { url, anonKey, source: 'env' }
  return null
}

export function validateSupabaseConfig(url: string, key: string): string | null {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') return 'Adres musi używać HTTPS'
  } catch {
    return 'Nieprawidłowy adres URL'
  }
  if (key.length < 20) return 'Klucz wygląda na nieprawidłowy'
  if (/service_role/.test(atobSafe(key)) || key.startsWith('sb_secret_'))
    return 'To jest klucz tajny (service_role / secret). Użyj klucza publicznego anon lub publishable.'
  return null
}

function atobSafe(jwt: string): string {
  try {
    const part = jwt.split('.')[1]
    return part ? atob(part.replace(/-/g, '+').replace(/_/g, '/')) : ''
  } catch {
    return ''
  }
}

export function saveSupabaseConfig(url: string, anonKey: string) {
  localStorage.setItem(LS_KEY, JSON.stringify({ url: url.trim(), anonKey: anonKey.trim() }))
  client = null
  clientKey = ''
}

export function clearSupabaseConfig() {
  localStorage.removeItem(LS_KEY)
  client = null
  clientKey = ''
}

let client: SupabaseClient | null = null
let clientKey = ''

export function getSupabase(): SupabaseClient | null {
  const cfg = getSupabaseConfig()
  if (!cfg) return null
  const key = cfg.url + '|' + cfg.anonKey
  if (!client || clientKey !== key) {
    client = createClient(cfg.url, cfg.anonKey, {
      // PKCE: link z e-maila wraca z parametrem ?code=, który nie koliduje z HashRouterem (#/...).
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'finanse.auth' },
    })
    clientKey = key
  }
  return client
}
