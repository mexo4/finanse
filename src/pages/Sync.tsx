import { useState, type FormEvent } from 'react'
import { CloudDownload, CloudOff, LogOut, RefreshCw, ShieldCheck } from 'lucide-react'
import { PageHeader, syncLabel, useSync } from '../components/Layout'
import { errorMessage, Field, useConfirm, useToast } from '../components/ui'
import {
  clearSupabaseConfig, getSupabaseConfig, saveSupabaseConfig, validateSupabaseConfig,
} from '../sync/client'
import { fullResync, getSyncState, restartSyncAfterConfigChange, signIn, signOut, signUp, syncNow } from '../sync/sync'
import { clearLocalDevice, createSnapshot } from '../db/backup'
import { ensureSeed } from '../db/seed'
import { db } from '../db/db'

export default function SyncPage() {
  const s = useSync()
  const cfg = getSupabaseConfig()
  const toast = useToast()
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const { text, dot } = syncLabel(s)

  async function run() {
    setBusy(true)
    await syncNow()
    setBusy(false)
  }

  async function resyncAll() {
    setBusy(true)
    await fullResync()
    setBusy(false)
    const st = getSyncState()
    if (st.status === 'idle') toast(`Pobrano ponownie dane z serwera (${st.lastPulled} rekordów).`)
  }

  async function logout(wipe: boolean) {
    const ok = await confirm({
      title: wipe ? 'Wylogować i usunąć dane z tego urządzenia?' : 'Wylogować?',
      message: wipe
        ? 'Dane zostaną usunięte tylko z tego urządzenia. Pozostaną na koncie i innych urządzeniach. Niewysłane zmiany zostaną utracone.'
        : 'Dane pozostaną na tym urządzeniu, ale nie będą synchronizowane do czasu ponownego zalogowania.',
      confirmLabel: 'Wyloguj',
      danger: wipe,
    })
    if (!ok) return
    if (wipe && s.pending > 0) {
      const sure = await confirm({ title: `Masz ${s.pending} niewysłanych zmian`, message: 'Zostaną utracone. Kontynuować?', confirmLabel: 'Tak, usuń', danger: true })
      if (!sure) return
    }
    await signOut()
    if (wipe) {
      await clearLocalDevice()
      await ensureSeed()
    }
    toast('Wylogowano')
  }

  async function resetForOtherUser() {
    const ok = await confirm({
      title: 'Usunąć dane lokalne?',
      message: 'Dane na tym urządzeniu należą do innego konta. Zostanie utworzona migawka do pobrania w Ustawieniach, a następnie dane zostaną usunięte i pobrane z bieżącego konta.',
      confirmLabel: 'Usuń i synchronizuj',
      danger: true,
    })
    if (!ok) return
    await createSnapshot('Przed zmianą konta synchronizacji')
    const backups = await db.backups.toArray()
    await clearLocalDevice()
    // Zachowujemy migawki – mogą być potrzebne do odzyskania danych poprzedniego konta.
    await db.backups.bulkPut(backups)
    await ensureSeed()
    await syncNow()
  }

  return (
    <>
      <PageHeader title="Synchronizacja" />
      <div className="stack" style={{ maxWidth: 680 }}>
        <div className="card">
          <div className="row" style={{ marginBottom: 10 }}>
            <span className={`sync-dot ${dot}`} />
            <b className="grow" data-testid="sync-status">{text}</b>
            {cfg && s.user && (
              <button className="btn sm" type="button" onClick={run} disabled={busy || s.status === 'syncing'}>
                <RefreshCw size={16} /> Synchronizuj teraz
              </button>
            )}
          </div>
          <div className="small muted stack-sm">
            {s.user && <div>Zalogowano jako <b>{s.user.email}</b></div>}
            <div>Ostatnia synchronizacja: {s.lastSyncAt ? new Date(s.lastSyncAt).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' }) : 'nigdy'}</div>
            <div>Zmiany oczekujące na wysłanie: {s.pending}</div>
            {s.lastSyncAt && (s.lastPushed > 0 || s.lastPulled > 0) && <div>Ostatnio wysłano {s.lastPushed}, pobrano {s.lastPulled} rekordów.</div>}
            {s.lastConflicts > 0 && (
              <div className="warn-box">Rozwiązano {s.lastConflicts} konflikt(ów) edycji – zachowano nowszą wersję rekordu.</div>
            )}
          </div>
          {s.error && <div className="error-box" style={{ marginTop: 10 }}>{s.error}</div>}
          {cfg && s.user && s.status !== 'blocked' && (
            <div className="row wrap" style={{ marginTop: 12, gap: 10 }}>
              <button className="btn sm" type="button" onClick={resyncAll} disabled={busy || s.status === 'syncing'} data-testid="full-resync">
                <CloudDownload size={16} /> Pobierz wszystko ponownie
              </button>
              <span className="tiny faint grow" style={{ minWidth: 180 }}>
                Gdy na tym urządzeniu brakuje operacji z innego – pobiera z serwera pełną kopię danych (bez duplikatów).
              </span>
            </div>
          )}
          {s.status === 'blocked' && (
            <button className="btn danger" type="button" style={{ marginTop: 10 }} onClick={resetForOtherUser}>Usuń dane lokalne i pobierz z konta</button>
          )}
        </div>

        {!cfg && (
          <div className="card stack">
            <div className="row"><CloudOff size={20} className="faint" /><b>Synchronizacja nie jest skonfigurowana</b></div>
            <p className="small muted" style={{ margin: 0 }}>
              Dane są zapisywane tylko na tym urządzeniu (IndexedDB) i działają offline. Aby mieć te same dane na komputerze i iPhonie,
              utwórz bezpłatny projekt Supabase, uruchom skrypt <code>supabase/schema.sql</code> i podaj poniżej adres projektu oraz klucz publiczny
              (anon / publishable). Instrukcja krok po kroku jest w pliku README.
            </p>
            <ConfigForm onSaved={() => { restartSyncAfterConfigChange(); toast('Zapisano konfigurację') }} />
          </div>
        )}

        {cfg && !s.user && s.status !== 'syncing' && <AuthForm />}

        {cfg && s.user && (
          <div className="card flush">
            <div className="setting-row">
              <div className="grow"><div>Wyloguj</div><div className="small muted">Dane pozostaną na tym urządzeniu.</div></div>
              <button className="btn sm" type="button" onClick={() => logout(false)}><LogOut size={16} /> Wyloguj</button>
            </div>
            <div className="setting-row">
              <div className="grow"><div>Wyloguj i wyczyść urządzenie</div><div className="small muted">Np. na cudzym komputerze.</div></div>
              <button className="btn sm danger" type="button" onClick={() => logout(true)}>Wyloguj i usuń</button>
            </div>
          </div>
        )}

        {cfg && (
          <div className="card small muted stack-sm">
            <div className="row"><ShieldCheck size={18} className="pos" /><b style={{ color: 'var(--text)' }}>Bezpieczeństwo</b></div>
            <div>Serwer: {new URL(cfg.url).host} ({cfg.source === 'env' ? 'konfiguracja z wdrożenia' : 'ustawione na tym urządzeniu'})</div>
            <div>Dostęp chroniony logowaniem i Row Level Security – każde konto widzi wyłącznie własne rekordy. Aplikacja używa tylko klucza publicznego.</div>
            {cfg.source === 'local' && (
              <button className="btn sm" type="button" style={{ alignSelf: 'flex-start' }} onClick={async () => {
                if (await confirm({ title: 'Usunąć konfigurację serwera?', message: 'Dane lokalne pozostaną. Synchronizacja zostanie wyłączona.', confirmLabel: 'Usuń' })) {
                  await signOut().catch(() => {})
                  clearSupabaseConfig()
                  void syncNow()
                }
              }}>Zmień / usuń konfigurację serwera</button>
            )}
          </div>
        )}

        <div className="card small muted">
          Synchronizacja działa, gdy aplikacja jest otwarta: przy starcie, po każdej zmianie, po odzyskaniu internetu i co 2 minuty.
          Zmiany wprowadzone offline są zapisywane lokalnie i wysyłane automatycznie później. Konflikty (ten sam rekord zmieniony na dwóch urządzeniach)
          rozstrzyga czas zmiany – zachowywana jest nowsza wersja.
          <div className="tiny faint" style={{ marginTop: 8 }} data-testid="app-build">
            Wersja aplikacji: {__APP_VERSION__} ({__APP_BUILD__})
          </div>
        </div>
      </div>
    </>
  )
}

function ConfigForm({ onSaved }: { onSaved: () => void }) {
  const [url, setUrl] = useState('')
  const [key, setKey] = useState('')
  const [err, setErr] = useState<string | null>(null)
  function submit(e: FormEvent) {
    e.preventDefault()
    const v = validateSupabaseConfig(url.trim(), key.trim())
    if (v) return setErr(v)
    saveSupabaseConfig(url, key)
    onSaved()
  }
  return (
    <form className="stack" onSubmit={submit}>
      <Field label="Adres projektu (Project URL)">
        <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://xxxx.supabase.co" autoComplete="off" />
      </Field>
      <Field label="Klucz publiczny (anon / publishable)">
        <input className="input" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
      </Field>
      {err && <div className="error-box">{err}</div>}
      <button className="btn primary" type="submit">Zapisz konfigurację</button>
    </form>
  )
}

function AuthForm() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      const r = mode === 'in' ? await signIn(email, password) : await signUp(email, password)
      setMsg(r)
    } catch (err) {
      setMsg(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="card stack" onSubmit={submit}>
      <b>{mode === 'in' ? 'Zaloguj się, aby synchronizować' : 'Utwórz konto synchronizacji'}</b>
      <Field label="E-mail">
        <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </Field>
      <Field label="Hasło" hint={mode === 'up' ? 'Co najmniej 10 znaków.' : undefined}>
        <input className="input" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} required />
      </Field>
      {msg && <div className={msg.startsWith('Konto utworzone') ? 'info-box' : 'error-box'}>{msg}</div>}
      <button className="btn primary" type="submit" disabled={busy}>{mode === 'in' ? 'Zaloguj' : 'Utwórz konto'}</button>
      <button className="btn ghost sm" type="button" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setMsg(null) }}>
        {mode === 'in' ? 'Nie masz konta? Utwórz je' : 'Masz już konto? Zaloguj się'}
      </button>
      <p className="tiny faint" style={{ margin: 0 }}>Po utworzeniu własnego konta wyłącz rejestrację nowych użytkowników w panelu Supabase (Authentication → Sign In / Providers).</p>
    </form>
  )
}
