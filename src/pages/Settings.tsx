import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowDown, ArrowUp, Check, ChevronRight, Download, FileJson, FileSpreadsheet, RotateCcw, Trash2, Upload } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { errorMessage, Modal, Segmented, Switch, useConfirm, useToast } from '../components/ui'
import { IOSInstallSteps, isIOS, isStandalone } from '../components/InstallHint'
import { useData } from '../state/data'
import {
  ACCENTS, DASHBOARD_SECTIONS, accentColor, resolveTheme, useAccent, useDashboardDefaultPeriod, useDashboardLayout, useThemeMode,
  type AccentKey, type DashboardSection, type ThemeMode,
} from '../state/prefs'
import { db } from '../db/db'
import { saveRecord } from '../db/repo'
import { createSnapshot, exportAll, importBackup, parseBackup, wipeAllData, type ImportMode, type ImportPreview } from '../db/backup'
import { createDemoData, hasDemoData, removeDemoData } from '../db/demo'
import { transactionsToCsv } from '../lib/csv'
import { downloadText, stamp } from '../lib/download'
import { CURRENCIES, minorToInput, parseAmount } from '../lib/money'
import { formatDate, type DateFormat } from '../lib/dates'
import { ENTITY_NAMES } from '../db/types'

const ENTITY_LABELS: Record<string, string> = {
  accounts: 'Konta', categories: 'Kategorie', transactions: 'Transakcje', recurring: 'Płatności cykliczne', budgets: 'Budżety', settings: 'Ustawienia', templates: 'Szablony', rules: 'Reguły', goals: 'Cele', debts: 'Długi i pożyczki',
  reports: 'Własne raporty',
  history: 'Historia zmian',
  words: 'Słownik szybkiego wpisu',
  notes: 'Notatki w kalendarzu',
  scenarios: 'Scenariusze prognozy',
}

export default function SettingsPage() {
  const { settings, accounts, categories, transactions } = useData()
  const [theme, setTheme] = useThemeMode()
  const toast = useToast()
  const confirm = useConfirm()
  const fileRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const snapshots = useLiveQuery(() => db.backups.orderBy('createdAt').reverse().toArray(), []) ?? []

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null))
  }, [])

  async function update(patch: Partial<typeof settings>) {
    try {
      await saveRecord('settings', { ...settings, ...patch })
    } catch (e) {
      toast(errorMessage(e), { kind: 'error' })
    }
  }

  async function changeBase(code: string) {
    if (code === settings.baseCurrency) return
    const ok = await confirm({
      title: `Zmienić walutę domyślną na ${code}?`,
      message: 'Podsumowania i budżety będą liczone w nowej walucie. Kursy walut zostaną wyczyszczone – wpisz je ponownie względem nowej waluty. Kwoty limitów budżetów nie są przeliczane.',
      confirmLabel: 'Zmień',
    })
    if (ok) await update({ baseCurrency: code, rates: {} })
  }

  const foreign = [...new Set(accounts.map((a) => a.currency))].filter((c) => c !== settings.baseCurrency)
  const extra = Object.keys(settings.rates).filter((c) => !foreign.includes(c) && c !== settings.baseCurrency)

  async function exportJson() {
    const file = await exportAll()
    downloadText(`finanse_kopia_${stamp()}.json`, JSON.stringify(file, null, 2), 'application/json')
  }
  function exportCsv() {
    downloadText(`transakcje_${stamp()}.csv`, transactionsToCsv(transactions, accounts, categories), 'text/csv;charset=utf-8')
  }
  async function onFile(f: File | undefined) {
    if (!f) return
    if (f.size > 50 * 1024 * 1024) return toast('Plik jest zbyt duży.', { kind: 'error' })
    const text = await f.text()
    setPreview(parseBackup(text, new Set(accounts.map((a) => a.id)), new Set(categories.map((c) => c.id))))
    if (fileRef.current) fileRef.current.value = ''
  }
  async function doImport(mode: ImportMode) {
    if (!preview?.file) return
    if (mode === 'replace') {
      const ok = await confirm({
        title: 'Zastąpić wszystkie dane?',
        message: 'Obecne dane zostaną zastąpione zawartością kopii (również na innych urządzeniach po synchronizacji). Przed importem zostanie utworzona lokalna migawka.',
        confirmLabel: 'Zastąp',
        danger: true,
        typeToConfirm: 'ZASTĄP',
      })
      if (!ok) return
    }
    try {
      const r = await importBackup(preview.file, mode)
      toast(`Zaimportowano ${r.written} rekordów`)
      setPreview(null)
    } catch (e) {
      toast(errorMessage(e), { kind: 'error' })
    }
  }
  async function restoreSnapshot(id: number) {
    const snap = await db.backups.get(id)
    if (!snap) return
    const p = parseBackup(snap.json)
    if (!p.ok) return toast('Migawka jest uszkodzona.', { kind: 'error' })
    const ok = await confirm({ title: 'Przywrócić tę migawkę?', message: 'Obecne dane zostaną zastąpione stanem z migawki.', confirmLabel: 'Przywróć', danger: true })
    if (!ok) return
    await importBackup(p.file!, 'replace')
    toast('Przywrócono dane z migawki')
  }
  async function wipe() {
    const ok = await confirm({
      title: 'Usunąć wszystkie dane?',
      message: 'Zostaną usunięte wszystkie konta, transakcje, kategorie, budżety i płatności – na tym urządzeniu i (po synchronizacji) na pozostałych. Treść danych zostanie usunięta także z serwera. Lokalna migawka zostanie zachowana na wszelki wypadek.',
      confirmLabel: 'Usuń wszystko',
      danger: true,
      typeToConfirm: 'USUŃ',
    })
    if (!ok) return
    await wipeAllData()
    toast('Usunięto wszystkie dane')
  }
  async function requestPersist() {
    const r = await navigator.storage?.persist?.()
    setPersisted(!!r)
    toast(r ? 'Przeglądarka zachowa dane trwale.' : 'Przeglądarka odrzuciła prośbę – zainstaluj aplikację na ekranie początkowym.')
  }

  return (
    <>
      <PageHeader title="Ustawienia" />
      <div className="settings-section" style={{ maxWidth: 760 }}>
        <h2>Wygląd</h2>
        <div className="card flush">
          <div className="setting-row">
            <div className="grow"><div>Motyw</div></div>
            <Segmented<ThemeMode>
              value={theme}
              onChange={setTheme}
              options={[{ value: 'system', label: 'Auto' }, { value: 'light', label: 'Jasny' }, { value: 'dark', label: 'Ciemny' }]}
            />
          </div>
          <div className="setting-row">
            <div className="grow"><div>Format daty</div><div className="small muted">Przykład: {formatDate('2026-12-13', settings.dateFormat)}</div></div>
            <select className="input" style={{ width: 'auto' }} value={settings.dateFormat} onChange={(e) => update({ dateFormat: e.target.value as DateFormat })}>
              <option value="dd.MM.yyyy">13.12.2026</option>
              <option value="yyyy-MM-dd">2026-12-13</option>
              <option value="d MMM yyyy">13 gru 2026</option>
            </select>
          </div>
          <AccentRow />
          <Link className="setting-row link-row" to="/wyglad" data-testid="link-appearance">
            <div className="grow"><div>Więcej opcji wyglądu</div><div className="small muted">Tło, wzory, zaokrąglenia, gęstość, skala, czcionka, karty, ikony, kolory kwot, menu i dolny pasek, własne motywy.</div></div>
            <ChevronRight size={18} className="faint" />
          </Link>
        </div>

        <h2>Pulpit</h2>
        <DashboardSettings />

        <h2>Waluty</h2>
        <div className="card flush">
          <div className="setting-row">
            <div className="grow"><div>Waluta domyślna</div><div className="small muted">Waluta podsumowań, raportów i budżetów.</div></div>
            <select className="input" style={{ width: 'auto' }} value={settings.baseCurrency} onChange={(e) => changeBase(e.target.value)} data-testid="base-currency">
              {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
            </select>
          </div>
          {[...foreign, ...extra].map((code) => (
            <RateRow key={code} code={code} base={settings.baseCurrency} value={settings.rates[code]} onSave={(v) => {
              const rates = { ...settings.rates }
              if (v == null) delete rates[code]
              else rates[code] = v
              return update({ rates })
            }} />
          ))}
          {foreign.length === 0 && extra.length === 0 && (
            <div className="setting-row small muted">Wszystkie konta są w walucie {settings.baseCurrency}. Kursy pojawią się tu po dodaniu konta w innej walucie.</div>
          )}
        </div>

        <h2>Zarządzanie</h2>
        <div className="card flush list">
          <Link to="/konta" className="list-item"><span className="grow title">Konta</span><span className="muted small">{accounts.length}</span><ChevronRight size={18} className="faint" /></Link>
          <Link to="/kategorie" className="list-item"><span className="grow title">Kategorie</span><span className="muted small">{categories.length}</span><ChevronRight size={18} className="faint" /></Link>
          <Link to="/synchronizacja" className="list-item"><span className="grow title">Synchronizacja i konto</span><ChevronRight size={18} className="faint" /></Link>
        </div>

        <h2>Dane i kopie zapasowe</h2>
        <div className="card flush">
          <div className="setting-row">
            <FileJson size={20} className="faint" />
            <div className="grow"><div>Pełna kopia (JSON)</div><div className="small muted">Wszystkie dane – do przywrócenia w aplikacji.</div></div>
            <button className="btn sm" type="button" onClick={exportJson} data-testid="export-json"><Download size={16} /> Eksportuj</button>
          </div>
          <div className="setting-row">
            <FileSpreadsheet size={20} className="faint" />
            <div className="grow"><div>Transakcje (CSV)</div><div className="small muted">Do Excela / arkusza. Separator „;”.</div></div>
            <button className="btn sm" type="button" onClick={exportCsv}><Download size={16} /> Eksportuj</button>
          </div>
          <div className="setting-row">
            <Upload size={20} className="faint" />
            <div className="grow"><div>Import kopii</div><div className="small muted">Plik jest sprawdzany przed zapisem.</div></div>
            <button className="btn sm" type="button" onClick={() => fileRef.current?.click()}>Wybierz plik</button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => onFile(e.target.files?.[0])} data-testid="import-file" />
          </div>
          <div className="setting-row">
            <RotateCcw size={20} className="faint" />
            <div className="grow">
              <div>Migawki lokalne</div>
              <div className="small muted">Tworzone automatycznie raz dziennie oraz przed importem i usuwaniem (ostatnie 10, tylko na tym urządzeniu).</div>
            </div>
            <button className="btn sm" type="button" onClick={async () => { await createSnapshot('Ręczna migawka'); toast('Utworzono migawkę') }}>Utwórz</button>
          </div>
          {snapshots.map((s) => (
            <div key={s.id} className="setting-row small">
              <div className="grow"><div>{new Date(s.createdAt).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' })}</div><div className="muted">{s.reason} · {(s.size / 1024).toFixed(0)} KB</div></div>
              <button className="btn sm ghost" type="button" onClick={() => downloadText(`finanse_migawka_${s.createdAt}.json`, s.json, 'application/json')} aria-label="Pobierz migawkę"><Download size={16} /></button>
              <button className="btn sm" type="button" onClick={() => restoreSnapshot(s.id!)}>Przywróć</button>
            </div>
          ))}
          <div className="setting-row">
            <div className="grow"><div>Dane demonstracyjne</div><div className="small muted">Oznaczone #demo, na osobnych kontach „demo”.</div></div>
            {hasDemoData(accounts) ? (
              <button className="btn sm" type="button" onClick={async () => { const n = await removeDemoData(); toast(`Usunięto dane demonstracyjne (${n} operacji)`) }}>Usuń demo</button>
            ) : (
              <button className="btn sm" type="button" onClick={async () => { const n = await createDemoData(); toast(`Dodano ${n} operacji demonstracyjnych`) }}>Dodaj demo</button>
            )}
          </div>
          <div className="setting-row">
            <Trash2 size={20} className="neg" />
            <div className="grow"><div>Usuń wszystkie dane</div><div className="small muted">Wymaga potwierdzenia.</div></div>
            <button className="btn sm danger" type="button" onClick={wipe} data-testid="wipe-all">Usuń</button>
          </div>
        </div>

        <h2>Urządzenie</h2>
        <div className="card flush">
          <div className="setting-row">
            <div className="grow">
              <div>Trwałe przechowywanie</div>
              <div className="small muted">
                {persisted ? 'Włączone – przeglądarka nie usunie danych automatycznie.' : 'Przeglądarka może usunąć dane przy braku miejsca lub (Safari) po długiej nieaktywności. Zainstaluj aplikację i włącz synchronizację.'}
              </div>
            </div>
            {!persisted && <button className="btn sm" type="button" onClick={requestPersist}>Poproś</button>}
          </div>
          {isIOS() && !isStandalone() && (
            <div className="setting-row"><div className="grow"><div>Instalacja na iPhonie</div><IOSInstallSteps /></div></div>
          )}
          <div className="setting-row small muted">
            Wersja {__APP_VERSION__} · dane finansowe przechowywane lokalnie w IndexedDB, bez usług analitycznych.
          </div>
        </div>
      </div>

      {preview && (
        <Modal
          title="Import kopii zapasowej"
          onClose={() => setPreview(null)}
          footer={
            preview.ok ? (
              <>
                <button className="btn" type="button" onClick={() => doImport('merge')} data-testid="import-merge">Scal</button>
                <button className="btn danger" type="button" onClick={() => doImport('replace')} data-testid="import-replace">Zastąp wszystko</button>
              </>
            ) : (
              <button className="btn" type="button" onClick={() => setPreview(null)}>Zamknij</button>
            )
          }
        >
          {preview.ok ? (
            <div className="stack">
              <div className="info-box small">Plik jest poprawny. Kopia z: {preview.file?.exportedAt ? new Date(preview.file.exportedAt).toLocaleString('pl-PL') : 'nieznana data'}</div>
              <table className="table">
                <tbody>
                  {ENTITY_NAMES.map((n) => (
                    <tr key={n}><td>{ENTITY_LABELS[n]}</td><td className="r">{preview.counts[n]}</td></tr>
                  ))}
                </tbody>
              </table>
              <p className="small muted" style={{ margin: 0 }}>
                <b>Scal</b> – dodaje brakujące rekordy i aktualizuje starsze; nowsze dane lokalne pozostają bez zmian.<br />
                <b>Zastąp wszystko</b> – dane zostaną zastąpione zawartością kopii.
              </p>
            </div>
          ) : (
            <div className="stack">
              <div className="error-box">Nie można zaimportować pliku. Żadne dane nie zostały zmienione.</div>
              <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                {preview.errors.map((e) => <li key={e}>{e}</li>)}
              </ul>
            </div>
          )}
        </Modal>
      )}
    </>
  )
}

function RateRow({ code, base, value, onSave }: { code: string; base: string; value?: number; onSave: (v: number | null) => Promise<void> }) {
  const [text, setText] = useState(value ? minorToInput(value, 6).replace(/0+$/, '').replace(/,$/, '') : '')
  const [err, setErr] = useState(false)
  return (
    <div className="setting-row">
      <div className="grow"><div>Kurs {code}</div><div className="small muted">1 {code} = ? {base}</div></div>
        <input
          className="input"
          style={{ width: 130, borderColor: err ? 'var(--neg)' : undefined }}
          inputMode="decimal"
          value={text}
          placeholder="np. 4,2512"
          aria-label={`Kurs ${code} w ${base}`}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (!text.trim()) {
              setErr(false)
              void onSave(null)
              return
            }
            const v = parseAmount(text, 6)
            if (v == null || v <= 0) return setErr(true)
            setErr(false)
            void onSave(v)
          }}
        />
    </div>
  )
}

/** Kolor akcentu: gotowe zestawy i dowolny kolor z próbnika (ustawienie tego urządzenia). */
export function AccentRow() {
  const [accent, setAccent] = useAccent()
  const [theme] = useThemeMode()
  const t = resolveTheme(theme)
  const custom = !(accent in ACCENTS)
  return (
    <div className="setting-row wrap-row">
      <div className="grow"><div>Kolor akcentu</div><div className="small muted">Przyciski, zaznaczenia i wyróżnienia.</div></div>
      <div className="swatches" role="radiogroup" aria-label="Kolor akcentu">
        {(Object.keys(ACCENTS) as AccentKey[]).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={accent === k}
            aria-label={ACCENTS[k].label}
            title={ACCENTS[k].label}
            className={accent === k ? 'on' : ''}
            style={{ background: accentColor(k, t), display: 'grid', placeItems: 'center' }}
            onClick={() => setAccent(k)}
            data-testid={`accent-${k}`}
          >
            {accent === k && <Check size={16} color="#fff" />}
          </button>
        ))}
        <label className={`swatch-custom ${custom ? 'on' : ''}`} style={custom ? { background: accent } : undefined} title="Własny kolor">
          <input
            type="color"
            value={custom ? accent : '#3459d1'}
            onChange={(e) => setAccent(e.target.value.toLowerCase() as `#${string}`)}
            aria-label="Własny kolor akcentu"
            data-testid="accent-custom"
          />
        </label>
      </div>
    </div>
  )
}

/** Układ pulpitu: widoczność i kolejność sekcji, domyślny okres (ustawienia tego urządzenia). */
function DashboardSettings() {
  const [layout, setLayout] = useDashboardLayout()
  const [defaultKind, setDefaultKind] = useDashboardDefaultPeriod()
  const move = (id: DashboardSection, dir: -1 | 1) => {
    const order = [...layout.order]
    const i = order.indexOf(id)
    const j = i + dir
    if (j < 0 || j >= order.length) return
    ;[order[i], order[j]] = [order[j], order[i]]
    setLayout({ ...layout, order })
  }
  const toggle = (id: DashboardSection, on: boolean) =>
    setLayout({ ...layout, hidden: on ? layout.hidden.filter((h) => h !== id) : [...layout.hidden, id] })
  return (
    <div className="card flush" data-testid="dashboard-settings">
      <div className="setting-row">
        <div className="grow"><div>Domyślny okres</div><div className="small muted">Okres pokazywany po otwarciu aplikacji.</div></div>
        <select
          className="input"
          style={{ width: 'auto' }}
          value={defaultKind}
          onChange={(e) => {
            setDefaultKind(e.target.value as typeof defaultKind)
            // Pulpit od razu pokaże nowy domyślny okres.
            try {
              sessionStorage.removeItem('finanse.period.dashboard')
            } catch {
              /* ignoruj */
            }
          }}
          aria-label="Domyślny okres pulpitu"
          data-testid="dashboard-default-period"
        >
          <option value="day">Dzień</option>
          <option value="week">Tydzień</option>
          <option value="month">Miesiąc</option>
          <option value="year">Rok</option>
        </select>
      </div>
      {layout.order.map((id, i) => {
        const on = !layout.hidden.includes(id)
        return (
          <div key={id} className="setting-row" data-testid="dashboard-section">
            <div className="grow" style={{ opacity: on ? 1 : 0.55 }}><div>{DASHBOARD_SECTIONS[id]}</div></div>
            <button className="icon-btn" type="button" aria-label={`Przesuń wyżej: ${DASHBOARD_SECTIONS[id]}`} disabled={i === 0} onClick={() => move(id, -1)}>
              <ArrowUp size={17} />
            </button>
            <button className="icon-btn" type="button" aria-label={`Przesuń niżej: ${DASHBOARD_SECTIONS[id]}`} disabled={i === layout.order.length - 1} onClick={() => move(id, 1)}>
              <ArrowDown size={17} />
            </button>
            <Switch checked={on} onChange={(v) => toggle(id, v)} label={`Pokaż: ${DASHBOARD_SECTIONS[id]}`} />
          </div>
        )
      })}
      <div className="setting-row">
        <div className="grow small muted">Ustawienia wyglądu dotyczą tego urządzenia.</div>
        <button className="btn sm" type="button" onClick={() => { setLayout(null); setDefaultKind('week') }} data-testid="dashboard-reset">
          <RotateCcw size={15} /> Przywróć domyślne
        </button>
      </div>
    </div>
  )
}
