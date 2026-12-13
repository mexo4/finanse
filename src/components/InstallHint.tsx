import { useEffect, useState } from 'react'
import { Share, SquarePlus, X } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useToast } from './ui'

export function isIOS(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}
export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

/** Instrukcja dodania do ekranu początkowego iPhone'a (Safari nie ma przycisku instalacji). */
export function IOSInstallSteps() {
  return (
    <ol className="small" style={{ margin: '6px 0 0', paddingLeft: 18, lineHeight: 1.7 }}>
      <li>Otwórz tę stronę w <b>Safari</b>.</li>
      <li>
        Stuknij <b>Udostępnij</b> <Share size={14} style={{ verticalAlign: -2 }} /> na dolnym pasku.
      </li>
      <li>
        Wybierz <b>Do ekranu początkowego</b> <SquarePlus size={14} style={{ verticalAlign: -2 }} />, potem <b>Dodaj</b>.
      </li>
      <li>Uruchamiaj aplikację z ikony „Finanse” – działa wtedy na pełnym ekranie i offline.</li>
    </ol>
  )
}

export function InstallHint() {
  const [hidden, setHidden] = useState(() => localStorage.getItem('finanse.installHintHidden') === '1')
  if (hidden || !isIOS() || isStandalone()) return null
  return (
    <div className="banner">
      <div className="grow">
        <b>Zainstaluj aplikację na iPhonie</b>
        <IOSInstallSteps />
      </div>
      <button
        className="icon-btn"
        type="button"
        aria-label="Ukryj"
        onClick={() => {
          localStorage.setItem('finanse.installHintHidden', '1')
          setHidden(true)
        }}
      >
        <X size={18} />
      </button>
    </div>
  )
}

/** Obsługa aktualizacji aplikacji (service worker). */
export function UpdatePrompt() {
  const toast = useToast()
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Sprawdzaj aktualizacje co godzinę, gdy aplikacja jest otwarta.
      if (reg) setInterval(() => void reg.update(), 60 * 60 * 1000)
    },
  })
  useEffect(() => {
    if (needRefresh) {
      toast('Dostępna jest nowa wersja aplikacji.', {
        action: { label: 'Aktualizuj', onClick: () => void updateServiceWorker(true) },
        duration: 60_000,
      })
    }
  }, [needRefresh, toast, updateServiceWorker])
  return null
}
