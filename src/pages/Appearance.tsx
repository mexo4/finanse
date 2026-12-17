/**
 * Ekran „Wygląd”: wszystko, co zmienia wygląd i układ aplikacji na tym urządzeniu.
 * Zmiany działają od razu (cała aplikacja jest podglądem). Zapis w localStorage, bez wysyłania gdziekolwiek.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { ArrowDown, ArrowUp, Check, Download, Eye, EyeOff, RotateCcw, Save, Trash2, Upload } from 'lucide-react'
import { PageHeader, NavIcon } from '../components/Layout'
import { CatIcon, errorMessage, Modal, Money, Segmented, ToggleRow, useConfirm, useToast } from '../components/ui'
import { IconPicker } from '../components/IconPicker'
import { AccentRow } from './Settings'
import { useData } from '../state/data'
import { getAccent, isAccentValue, setAccent, setThemeMode, useThemeMode, resolveTheme, type ThemeMode } from '../state/prefs'
import {
  AMOUNT_COLORS, BG_DARK, BG_LIGHT, CARD_STYLES, DENSITIES, FONTS, ICON_SHAPES, ICON_STYLES, PATTERNS, THEME_PRESETS, WIDTHS,
  getAppearance, parseAppearanceFile, patchAppearance, resetAppearance, resolveMenu, setAppearance, setSavedThemes, useAppearance,
  useSavedThemes, visualOf, type Appearance, type AppearanceFile, type MenuPrefs, type ResolvedNavItem,
} from '../state/appearance'
import { NAV_ITEMS } from '../lib/navItems'
import { downloadText, stamp } from '../lib/download'

function Section({ id, title, hint, children, onReset }: { id?: string; title: string; hint?: ReactNode; children: ReactNode; onReset?: () => void }) {
  return (
    <section className="settings-section ap-section" id={id}>
      <div className="row between" style={{ alignItems: 'baseline' }}>
        <h2>{title}</h2>
        {onReset && <button className="btn ghost sm" type="button" onClick={onReset}><RotateCcw size={14} /> Domyślne</button>}
      </div>
      {hint && <p className="small muted" style={{ margin: '-4px 0 10px' }}>{hint}</p>}
      {children}
    </section>
  )
}

function Row({ label, hint, children, wrap }: { label: string; hint?: ReactNode; children: ReactNode; wrap?: boolean }) {
  return (
    <div className={`setting-row ${wrap ? 'wrap-row' : ''}`}>
      <div className="grow"><div>{label}</div>{hint && <div className="small muted">{hint}</div>}</div>
      {children}
    </div>
  )
}

function Slider({ value, min, max, step = 1, onChange, unit, testid, label }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit: string; testid?: string; label: string }) {
  return (
    <div className="row ap-slider">
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} data-testid={testid} />
      <span className="small num" style={{ minWidth: 48, textAlign: 'right' }}>{value}{unit}</span>
    </div>
  )
}

/** Kafelki wyboru (opcje z podglądem). */
function Tiles<T extends string>({ value, options, onChange, testid, render }: {
  value: T
  options: Record<T, string>
  onChange: (v: T) => void
  testid?: string
  render?: (k: T) => ReactNode
}) {
  return (
    <div className="ap-tiles" role="radiogroup">
      {(Object.keys(options) as T[]).map((k) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} className={`ap-tile ${value === k ? 'on' : ''}`} onClick={() => onChange(k)} data-testid={testid ? `${testid}-${k}` : undefined}>
          {render?.(k)}
          <span className="small">{options[k]}</span>
        </button>
      ))}
    </div>
  )
}

function BgPicker({ which }: { which: 'bgDark' | 'bgLight' }) {
  const a = useAppearance()
  const presets = which === 'bgDark' ? BG_DARK : BG_LIGHT
  const value = a[which]
  const custom = !(value in presets)
  return (
    <div className="swatches" role="radiogroup" aria-label={which === 'bgDark' ? 'Tło motywu ciemnego' : 'Tło motywu jasnego'}>
      {Object.entries(presets).map(([k, p]) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={value === k}
          aria-label={p.label}
          title={p.label}
          className={`ap-bg ${value === k ? 'on' : ''}`}
          style={{ background: p.color, display: 'grid', placeItems: 'center' }}
          onClick={() => patchAppearance({ [which]: k })}
          data-testid={`${which}-${k}`}
        >
          {value === k && <Check size={16} color={which === 'bgDark' ? '#fff' : '#0f172a'} />}
        </button>
      ))}
      <label className={`swatch-custom ${custom ? 'on' : ''}`} style={custom ? { background: value } : undefined} title="Własny kolor tła">
        <input type="color" value={custom ? value : presets.default.color} onChange={(e) => patchAppearance({ [which]: e.target.value.toLowerCase() })} aria-label="Własny kolor tła" data-testid={`${which}-custom`} />
      </label>
    </div>
  )
}

export default function AppearancePage() {
  const a = useAppearance()
  const [theme, setTheme] = useThemeMode()
  const t = resolveTheme(theme)
  const toast = useToast()
  const confirm = useConfirm()
  const loc = useLocation()
  const { categories, settings } = useData()
  const sampleCats = categories.filter((c) => !c.parentId).slice(0, 5)

  useEffect(() => {
    if (loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [loc.hash])

  return (
    <>
      <PageHeader title="Wygląd" />
      <div className="ap-page">
        <section className="card ap-preview" aria-label="Podgląd" data-testid="ap-preview">
          <div className="row between">
            <b>Podgląd</b>
            <span className="tiny muted">zmiany działają od razu w całej aplikacji</span>
          </div>
          <div className="row wrap" style={{ gap: 8, margin: '10px 0' }}>
            {sampleCats.map((c) => <CatIcon key={c.id} icon={c.icon} color={c.color} size={36} />)}
          </div>
          <div className="card flush list" style={{ marginBottom: 10 }}>
            <div className="list-item">
              {sampleCats[0] && <CatIcon icon={sampleCats[0].icon} color={sampleCats[0].color} size={38} />}
              <span className="grow"><span className="title" style={{ display: 'block' }}>Zakupy spożywcze</span><span className="sub small muted">dziś · Konto główne</span></span>
              <Money value={-4520} currency={settings.baseCurrency} color="auto" sign="always" />
            </div>
            <div className="list-item">
              {sampleCats[1] && <CatIcon icon={sampleCats[1].icon} color={sampleCats[1].color} size={38} />}
              <span className="grow"><span className="title" style={{ display: 'block' }}>Wynagrodzenie</span><span className="sub small muted">wczoraj</span></span>
              <Money value={650000} currency={settings.baseCurrency} color="auto" sign="always" />
            </div>
          </div>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn primary sm" type="button">Główny</button>
            <button className="btn sm" type="button">Zwykły</button>
            <button className="btn ghost sm" type="button">Przezroczysty</button>
            <span className="chip on">Zaznaczony</span>
            <span className="chip">Filtr</span>
          </div>
        </section>

        <Section title="Gotowe motywy" hint="Motyw zmienia tylko wygląd — menu, dolny pasek i ekran startowy zostają bez zmian.">
          <div className="chips" data-testid="ap-presets">
            {THEME_PRESETS.map((p) => (
              <button key={p.key} type="button" className="chip" onClick={() => {
                resetAppearance('visual')
                patchAppearance(p.v)
                toast(`Zastosowano motyw „${p.label}”`)
              }} data-testid={`ap-preset-${p.key}`}>{p.label}</button>
            ))}
          </div>
          <SavedThemes />
        </Section>

        <Section title="Motyw i kolor akcentu">
          <div className="card flush">
            <Row label="Tryb">
              <Segmented<ThemeMode> value={theme} onChange={setTheme} options={[{ value: 'system', label: 'Auto' }, { value: 'light', label: 'Jasny' }, { value: 'dark', label: 'Ciemny' }]} ariaLabel="Tryb kolorów" />
            </Row>
            <AccentRow />
          </div>
        </Section>

        <Section title="Tło" onReset={() => patchAppearance({ bgDark: 'default', bgLight: 'default', pattern: 'none', patternStrength: 50 })}
          hint={`Teraz widzisz motyw ${t === 'dark' ? 'ciemny' : 'jasny'}. Karty i pola dopasowują się do koloru tła; zbyt jasne tło w motywie ciemnym (i odwrotnie) jest korygowane, aby tekst był czytelny.`}>
          <div className="card flush">
            <Row label="Tło motywu ciemnego" wrap><BgPicker which="bgDark" /></Row>
            <Row label="Tło motywu jasnego" wrap><BgPicker which="bgLight" /></Row>
            <div className="setting-row wrap-row">
              <div className="grow"><div>Wzór tła</div><div className="small muted">Kolorowe wzory używają koloru akcentu.</div></div>
              <Tiles value={a.pattern} options={PATTERNS} onChange={(pattern) => patchAppearance({ pattern })} testid="ap-pattern" render={(k) => <span className={`ap-swatch-pattern p-${k}`} />} />
            </div>
            {a.pattern !== 'none' && (
              <Row label="Siła wzoru"><Slider value={a.patternStrength} min={5} max={100} step={5} unit="%" onChange={(patternStrength) => patchAppearance({ patternStrength })} label="Siła wzoru" /></Row>
            )}
          </div>
        </Section>

        <Section title="Kształty" onReset={() => patchAppearance({ radius: 14, buttons: 'auto', iconShape: 'round', iconStyle: 'filled' })}>
          <div className="card flush">
            <Row label="Zaokrąglenie rogów" hint="Karty, okna, pola i przyciski."><Slider value={a.radius} min={0} max={28} unit=" px" onChange={(radius) => patchAppearance({ radius })} testid="ap-radius" label="Zaokrąglenie rogów" /></Row>
            <Row label="Przyciski">
              <Segmented value={a.buttons} onChange={(buttons) => patchAppearance({ buttons })} options={[{ value: 'auto', label: 'Jak karty' }, { value: 'pill', label: 'Pigułki' }, { value: 'square', label: 'Kanciaste' }]} ariaLabel="Kształt przycisków" />
            </Row>
            <div className="setting-row wrap-row">
              <div className="grow"><div>Kształt ikon kategorii i kont</div></div>
              <Tiles value={a.iconShape} options={ICON_SHAPES} onChange={(iconShape) => patchAppearance({ iconShape })} testid="ap-ishape" render={(k) => <span className={`ap-ishape s-${k}`} />} />
            </div>
            <div className="setting-row wrap-row">
              <div className="grow"><div>Styl ikon</div></div>
              <Tiles value={a.iconStyle} options={ICON_STYLES} onChange={(iconStyle) => patchAppearance({ iconStyle })} testid="ap-istyle"
                render={(k) => <span className={`ap-istyle-demo i-${k}`} style={{ '--c': '#e5862e' } as CSSProperties}>A</span>} />
            </div>
          </div>
        </Section>

        <Section title="Gęstość i rozmiar" onReset={() => patchAppearance({ density: 'normal', scale: 100, baseFont: 15, width: 'normal', sidebarWidth: 248 })}>
          <div className="card flush">
            <div className="setting-row wrap-row">
              <div className="grow"><div>Gęstość</div><div className="small muted">Odstępy w kartach, listach i formularzach.</div></div>
              <Segmented value={a.density} onChange={(density) => patchAppearance({ density })} options={(Object.keys(DENSITIES) as (keyof typeof DENSITIES)[]).map((k) => ({ value: k, label: DENSITIES[k] }))} ariaLabel="Gęstość" />
            </div>
            <Row label="Skala całego interfejsu" hint="Powiększa tekst, ikony i przyciski jednocześnie."><Slider value={a.scale} min={80} max={150} step={5} unit="%" onChange={(scale) => patchAppearance({ scale })} testid="ap-scale" label="Skala interfejsu" /></Row>
            <Row label="Rozmiar tekstu podstawowego" hint="Treść, opisy i pola (nagłówki i etykiety mają stały rozmiar)."><Slider value={a.baseFont} min={13} max={19} unit=" px" onChange={(baseFont) => patchAppearance({ baseFont })} testid="ap-font-size" label="Rozmiar tekstu" /></Row>
            <Row label="Szerokość treści (komputer)">
              <select className="input" style={{ width: 'auto' }} value={a.width} onChange={(e) => patchAppearance({ width: e.target.value as Appearance['width'] })}>
                {(Object.keys(WIDTHS) as Appearance['width'][]).map((k) => <option key={k} value={k}>{WIDTHS[k].label}</option>)}
              </select>
            </Row>
            <Row label="Szerokość menu bocznego (komputer)"><Slider value={a.sidebarWidth} min={200} max={340} step={4} unit=" px" onChange={(sidebarWidth) => patchAppearance({ sidebarWidth })} label="Szerokość menu bocznego" /></Row>
          </div>
        </Section>

        <Section title="Czcionka" onReset={() => patchAppearance({ font: 'system', headWeight: 'normal' })} hint="Tylko czcionki zainstalowane w systemie — nic nie jest pobierane z internetu. Jeśli danej czcionki brak, użyta zostanie podobna.">
          <div className="ap-tiles ap-fonts" role="radiogroup" aria-label="Czcionka">
            {(Object.keys(FONTS) as (keyof typeof FONTS)[]).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={a.font === k} className={`ap-tile ${a.font === k ? 'on' : ''}`} style={{ fontFamily: FONTS[k].stack }} onClick={() => patchAppearance({ font: k })} data-testid={`ap-font-${k}`}>
                <span className="ap-font-sample">Aa 1 234,56</span>
                <span className="small">{FONTS[k].label}</span>
              </button>
            ))}
          </div>
          <div className="card flush" style={{ marginTop: 10 }}>
            <Row label="Grubość nagłówków">
              <Segmented value={a.headWeight} onChange={(headWeight) => patchAppearance({ headWeight })} options={[{ value: 'light', label: 'Cienkie' }, { value: 'normal', label: 'Normalne' }, { value: 'bold', label: 'Grube' }]} ariaLabel="Grubość nagłówków" />
            </Row>
            <ToggleRow className="setting-row" checked={a.boldAmounts} onChange={(boldAmounts) => patchAppearance({ boldAmounts })} label="Pogrubione kwoty" />
          </div>
        </Section>

        <Section title="Karty" onReset={() => patchAppearance({ cards: 'border' })}>
          <Tiles value={a.cards} options={CARD_STYLES} onChange={(cards) => patchAppearance({ cards })} testid="ap-cards" render={(k) => <span className={`ap-card-demo c-${k}`} />} />
          {a.cards === 'glass' && a.pattern === 'none' && <p className="tiny muted">Szkło najlepiej wygląda z wzorem tła (np. „Zorza”).</p>}
        </Section>

        <Section title="Kolory kwot" onReset={() => patchAppearance({ amounts: 'classic', boldAmounts: false })} hint="Przychody / wydatki — także w wykresach, budżetach i saldach.">
          <div className="card flush">
            {(Object.keys(AMOUNT_COLORS) as Appearance['amounts'][]).map((k) => {
              const pair = AMOUNT_COLORS[k][t]
              return (
                <label key={k} className="setting-row" style={{ cursor: 'pointer' }}>
                  <input type="radio" name="amounts" checked={a.amounts === k} onChange={() => patchAppearance({ amounts: k })} data-testid={`ap-amounts-${k}`} />
                  <span className="grow">{AMOUNT_COLORS[k].label}</span>
                  {pair && <span className="row" style={{ gap: 6 }}><span className="dot" style={{ background: pair[0] }} /><span className="dot" style={{ background: pair[1] }} /></span>}
                </label>
              )
            })}
            {a.amounts === 'custom' && (
              <div className="setting-row">
                <span className="grow small muted">Własne kolory (w motywie ciemnym są lekko rozjaśniane)</span>
                <label className="row small" style={{ gap: 6 }}>Przychody <input type="color" value={a.posColor} onChange={(e) => patchAppearance({ posColor: e.target.value })} aria-label="Kolor przychodów" /></label>
                <label className="row small" style={{ gap: 6 }}>Wydatki <input type="color" value={a.negColor} onChange={(e) => patchAppearance({ negColor: e.target.value })} aria-label="Kolor wydatków" /></label>
              </div>
            )}
          </div>
        </Section>

        <Section title="Dostępność" onReset={() => patchAppearance({ highContrast: false, reduceMotion: false })}>
          <div className="card flush">
            <ToggleRow className="setting-row" checked={a.highContrast} onChange={(highContrast) => patchAppearance({ highContrast })} label="Wyższy kontrast" hint="Jaśniejsze opisy i wyraźniejsze obramowania." />
            <ToggleRow className="setting-row" checked={a.reduceMotion} onChange={(reduceMotion) => patchAppearance({ reduceMotion })} label="Bez animacji" hint="Wyłącza przejścia i animacje." />
          </div>
        </Section>

        <BottomNavSection />
        <MenuSection />
        <BackupSection onImported={(f) => toast(`Wczytano wygląd${f.saved?.length ? ` i ${f.saved.length} zapisanych motywów` : ''}`)} />

        <div className="row wrap" style={{ gap: 8, margin: '18px 0 6px' }}>
          <button className="btn danger" type="button" data-testid="ap-reset-all" onClick={async () => {
            if (!(await confirm({ title: 'Przywrócić domyślny wygląd?', message: 'Tło, kształty, czcionka, menu i dolny pasek wrócą do ustawień domyślnych. Zapisane motywy zostaną.', confirmLabel: 'Przywróć', danger: true }))) return
            resetAppearance('all')
            toast('Przywrócono domyślny wygląd')
          }}><RotateCcw size={16} /> Przywróć wszystko domyślne</button>
        </div>
        <p className="tiny faint">Wygląd jest zapisywany na tym urządzeniu (nie jest synchronizowany). Aby przenieść go na inne urządzenie, użyj eksportu i importu powyżej.</p>
      </div>
    </>
  )
}

function SavedThemes() {
  const saved = useSavedThemes()
  const [name, setName] = useState('')
  const toast = useToast()
  const confirm = useConfirm()
  function save() {
    const n = name.trim().slice(0, 40)
    if (!n) return
    const item = { name: n, v: visualOf(getAppearance()), accent: getAccent() }
    const i = saved.findIndex((s) => s.name.toLowerCase() === n.toLowerCase())
    setSavedThemes(i >= 0 ? saved.map((s, j) => (j === i ? item : s)) : [...saved, item])
    setName('')
    toast(i >= 0 ? `Zaktualizowano motyw „${n}”` : `Zapisano motyw „${n}”`)
  }
  return (
    <div className="card" style={{ marginTop: 10 }}>
      <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Moje motywy</div>
      {saved.length === 0 && <p className="tiny muted" style={{ marginTop: 0 }}>Ustaw wygląd po swojemu i zapisz go pod nazwą — możesz mieć kilka i przełączać się jednym dotknięciem.</p>}
      {saved.length > 0 && (
        <div className="stack-sm" style={{ marginBottom: 10 }}>
          {saved.map((s, i) => (
            <div key={`${s.name}-${i}`} className="row" data-testid="ap-saved">
              <button type="button" className="chip grow" style={{ justifyContent: 'flex-start' }} onClick={() => {
                patchAppearance(s.v)
                if (s.accent && isAccentValue(s.accent)) setAccent(s.accent)
                toast(`Zastosowano „${s.name}”`)
              }}>{s.name}</button>
              <button className="icon-btn" type="button" aria-label={`Usuń motyw ${s.name}`} onClick={async () => {
                if (!(await confirm({ title: `Usunąć motyw „${s.name}”?`, confirmLabel: 'Usuń', danger: true }))) return
                setSavedThemes(saved.filter((_, j) => j !== i))
              }}><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
      )}
      <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); save() }}>
        <input className="input grow" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Nazwa, np. Wieczorny" aria-label="Nazwa motywu" data-testid="ap-save-name" />
        <button className="btn" type="submit" disabled={!name.trim()} data-testid="ap-save"><Save size={16} /> Zapisz</button>
      </form>
    </div>
  )
}

function BottomNavSection() {
  const a = useAppearance()
  const menu = resolveMenu(a.menu)
  const setSlot = (i: number, k: string) => {
    const next = [...a.bottom]
    const j = next.indexOf(k)
    if (j >= 0) next[j] = next[i] // zamiana miejscami, gdy pozycja jest już na pasku
    next[i] = k
    patchAppearance({ bottom: next })
  }
  const names = ['1. (lewa skrajna)', '2. (obok „+”)', '3. (obok „+”)', '4. (prawa skrajna)']
  return (
    <Section title="Dolny pasek (telefon)" onReset={() => patchAppearance({ bottom: ['dashboard', 'transactions', 'accounts', 'more'], navLabels: 'all' })}
      hint="Cztery miejsca wokół przycisku „+”. „Więcej” zawsze zostaje na pasku — otwiera pozostałe ekrany.">
      <div className="card flush">
        {a.bottom.map((k, i) => (
          <Row key={i} label={`Miejsce ${names[i]}`}>
            <select className="input" style={{ width: 'auto', maxWidth: 200 }} value={k} onChange={(e) => setSlot(i, e.target.value)} data-testid={`ap-bottom-${i}`}>
              <option value="more">Więcej (menu)</option>
              {menu.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </Row>
        ))}
        <Row label="Podpisy pod ikonami">
          <Segmented value={a.navLabels} onChange={(navLabels) => patchAppearance({ navLabels })} options={[{ value: 'all', label: 'Wszystkie' }, { value: 'active', label: 'Aktywny' }, { value: 'none', label: 'Brak' }]} ariaLabel="Podpisy dolnego paska" />
        </Row>
      </div>
    </Section>
  )
}

function MenuSection() {
  const a = useAppearance()
  const menu = resolveMenu(a.menu)
  const [iconFor, setIconFor] = useState<ResolvedNavItem | null>(null)
  const setMenu = (fn: (m: MenuPrefs) => MenuPrefs) => setAppearance((x) => ({ ...x, menu: fn(x.menu) }))
  const move = (key: string, dir: -1 | 1) => {
    const order = menu.map((m) => m.key)
    const i = order.indexOf(key)
    const j = i + dir
    if (j < 0 || j >= order.length) return
    ;[order[i], order[j]] = [order[j], order[i]]
    setMenu((m) => ({ ...m, order }))
  }
  return (
    <Section id="menu" title="Menu" onReset={() => resetAppearance('menu')}
      hint="Własne nazwy, ikony, kolejność i widoczność pozycji menu bocznego (komputer) i listy „Więcej” (telefon). Ukryte ekrany nadal działają — np. z wyszukiwarki Ctrl+K.">
      <div className="card flush">
        <Row label="Ekran po uruchomieniu aplikacji">
          <select className="input" style={{ width: 'auto', maxWidth: 220 }} value={a.startPage} onChange={(e) => patchAppearance({ startPage: e.target.value })} data-testid="ap-start">
            {menu.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
        </Row>
        <ToggleRow className="setting-row" checked={a.titles} onChange={(titles) => patchAppearance({ titles })} label="Własne nazwy także w nagłówkach ekranów" />
      </div>
      <div className="card flush list ap-menu" style={{ marginTop: 10 }} data-testid="ap-menu">
        {menu.map((m, i) => (
          <div key={m.key} className={`ap-menu-row ${m.visible ? '' : 'off'}`} data-testid="ap-menu-row">
            <button type="button" className="icon-btn bordered" onClick={() => setIconFor(m)} aria-label={`Zmień ikonę: ${m.label}`} title="Zmień ikonę">
              <NavIcon item={m} size={19} />
            </button>
            <input
              className="input grow"
              value={a.menu.names[m.key] ?? ''}
              placeholder={m.defaultLabel}
              maxLength={40}
              aria-label={`Nazwa pozycji ${m.defaultLabel}`}
              onChange={(e) => {
                const v = e.target.value
                setMenu((x) => {
                  const names = { ...x.names }
                  if (v.trim()) names[m.key] = v
                  else delete names[m.key]
                  return { ...x, names }
                })
              }}
              data-testid={`ap-name-${m.key}`}
            />
            <button type="button" className="icon-btn" onClick={() => setMenu((x) => ({ ...x, vis: { ...x.vis, [m.key]: !m.visible } }))} aria-label={m.visible ? `Ukryj: ${m.label}` : `Pokaż: ${m.label}`} title={m.visible ? 'Widoczna — kliknij, aby ukryć' : 'Ukryta — kliknij, aby pokazać'} data-testid={`ap-vis-${m.key}`}>
              {m.visible ? <Eye size={17} /> : <EyeOff size={17} />}
            </button>
            <button type="button" className="icon-btn" onClick={() => move(m.key, -1)} disabled={i === 0} aria-label={`Przesuń wyżej: ${m.label}`}><ArrowUp size={17} /></button>
            <button type="button" className="icon-btn" onClick={() => move(m.key, 1)} disabled={i === menu.length - 1} aria-label={`Przesuń niżej: ${m.label}`}><ArrowDown size={17} /></button>
          </div>
        ))}
      </div>
      {iconFor && (
        <Modal title={`Ikona: ${iconFor.label}`} onClose={() => setIconFor(null)} wide
          footer={
            <>
              <button className="btn ghost" type="button" onClick={() => {
                setMenu((x) => {
                  const icons = { ...x.icons }
                  delete icons[iconFor.key]
                  return { ...x, icons }
                })
                setIconFor(null)
              }}>Domyślna ikona</button>
              <button className="btn primary" type="button" onClick={() => setIconFor(null)}>Gotowe</button>
            </>
          }>
          <IconPicker
            value={a.menu.icons[iconFor.key] ?? ''}
            color="var(--accent)"
            onChange={(v) => setMenu((x) => ({ ...x, icons: { ...x.icons, [iconFor.key]: v } }))}
          />
        </Modal>
      )}
      <p className="tiny faint">Dostępne ekrany: {NAV_ITEMS.length}. Domyślnie ukryte: Słownik, Reguły, Import, Przepływy (są też w „Zaawansowane”).</p>
    </Section>
  )
}

function BackupSection({ onImported }: { onImported: (f: AppearanceFile) => void }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const saved = useSavedThemes()
  const [theme] = useThemeMode()
  const toast = useToast()
  function exportFile() {
    const f: AppearanceFile = { app: 'finanse', kind: 'appearance', version: 1, appearance: getAppearance(), accent: getAccent(), theme, saved }
    downloadText(`finanse-wyglad-${stamp()}.json`, JSON.stringify(f, null, 2), 'application/json')
  }
  async function importFile(file: File) {
    try {
      if (file.size > 200_000) throw new Error('Plik jest za duży.')
      const f = parseAppearanceFile(await file.text())
      setAppearance(f.appearance)
      if (f.accent && isAccentValue(f.accent)) setAccent(f.accent)
      if (f.theme) setThemeMode(f.theme as ThemeMode)
      if (f.saved?.length) {
        const names = new Set(saved.map((s) => s.name.toLowerCase()))
        setSavedThemes([...saved, ...f.saved.filter((s) => !names.has(s.name.toLowerCase()))])
      }
      onImported(f)
    } catch (e) {
      toast(errorMessage(e), { kind: 'error' })
    }
  }
  return (
    <Section title="Kopia wyglądu" hint="Plik JSON z całym wyglądem, menu i zapisanymi motywami — bez żadnych danych finansowych.">
      <div className="row wrap" style={{ gap: 8 }}>
        <button className="btn" type="button" onClick={exportFile} data-testid="ap-export"><Download size={16} /> Eksportuj wygląd</button>
        <button className="btn" type="button" onClick={() => fileRef.current?.click()}><Upload size={16} /> Importuj z pliku</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void importFile(f)
        }} data-testid="ap-import" />
      </div>
    </Section>
  )
}
