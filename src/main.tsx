import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import { initTheme } from './state/prefs'
import { ensureSeed } from './db/seed'
import { processRecurring } from './db/recurringRunner'
import { autoSnapshot } from './db/backup'
import { historyDays, pruneHistory } from './lib/history'
import { startSyncManager } from './sync/sync'
import { startPagePath } from './state/appearance'

initTheme()

// Ekran startowy wybrany w „Wyglądzie” – tylko przy świeżym uruchomieniu (bez #/… w adresie),
// więc skróty z ekranu początkowego (np. #/dodaj) i odświeżenie strony działają jak dotąd.
{
  const start = startPagePath()
  if (start && (location.hash === '' || location.hash === '#')) history.replaceState(null, '', `#${start}`)
}

async function boot() {
  try {
    await ensureSeed()
    await processRecurring()
    void autoSnapshot()
    void pruneHistory(historyDays()).catch(() => {})
    // Prośba o trwałe przechowywanie (zmniejsza ryzyko usunięcia danych przez przeglądarkę).
    void navigator.storage?.persist?.().catch(() => {})
  } catch (e) {
    console.error('Błąd inicjalizacji bazy', e)
    const el = document.getElementById('boot-error')
    if (el) {
      el.hidden = false
      el.textContent =
        'Nie udało się otworzyć lokalnej bazy danych (IndexedDB). Sprawdź, czy przeglądarka nie działa w trybie prywatnym i czy ma wolne miejsce. Szczegóły: ' +
        (e instanceof Error ? e.message : String(e))
    }
  }
  render()
  startSyncManager()
  // Księgowanie płatności cyklicznych także po powrocie do aplikacji (np. następnego dnia).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void processRecurring()
  })
}

// Interfejs renderujemy po przygotowaniu bazy (dane startowe), aby formularze miały domyślne konto.
function render() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void boot()
