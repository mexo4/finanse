/**
 * Własne raporty: lista zapisanych raportów i kreator (miara, grupowanie, wykres, okres A/B, filtry, wygląd)
 * z podglądem na żywo oraz eksportem do Excela (.xlsx) i CSV.
 */
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowDown, ArrowUp, ChartArea, ChartBar, ChartColumn, ChartLine, ChartPie, ChevronLeft, Copy, FileSpreadsheet, FileText, Pencil, Pin, PinOff, Plus,
  Save, Sheet as SheetIcon, Table, Trash2,
} from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { Empty, errorMessage, Field, ToggleRow, useConfirm, useToast } from '../components/ui'
import { ColorPicker } from '../components/IconPicker'
import { ReportView } from '../components/ReportView'
import { useData } from '../state/data'
import { useToday } from '../state/prefs'
import type { ReportGroup, ReportPeriod, SavedReport } from '../db/types'
import { deleteRecord, saveRecord } from '../db/repo'
import {
  computeReport, DEFAULT_REPORT, GROUP_LABELS, isTimeGroup, METRIC_LABELS, PERIOD_LABELS, resolvePeriod, type ReportDef, type ReportResult,
} from '../lib/reportBuilder'
import { customReportSheets, safeFileName } from '../lib/reportExport'
import { downloadSheets } from '../lib/sheet'
import { formatDate, type DateFormat } from '../lib/dates'
import { FORMULA_VARIABLES, formatIndicator, formulaError, guessFormat, type IndicatorFormat } from '../lib/formula'
import { Calculator } from 'lucide-react'

/* ---------------- Gotowe wzory ---------------- */

export const REPORT_PRESETS: { key: string; label: string; def: Partial<ReportDef> }[] = [
  { key: 'miesiace-rr', label: 'Wydatki miesiąc po miesiącu vs rok wcześniej', def: { metric: 'expense', groupBy: 'month', chart: 'bar', period: { preset: 'last12m', from: null, to: null }, compare: 'lastYear', showValues: false } },
  { key: 'kategorie-mm', label: 'Kategorie: ten miesiąc vs poprzedni', def: { metric: 'expense', groupBy: 'rootCategory', chart: 'hbar', period: { preset: 'thisMonth', from: null, to: null }, compare: 'previous' } },
  { key: 'sklepy', label: 'Gdzie wydaję najwięcej (sklepy, odbiorcy)', def: { metric: 'expense', groupBy: 'title', chart: 'hbar', period: { preset: 'last90', from: null, to: null }, topN: 15 } },
  { key: 'dni-tygodnia', label: 'Wydatki według dnia tygodnia', def: { metric: 'expense', groupBy: 'weekday', chart: 'bar', period: { preset: 'last90', from: null, to: null }, sort: 'label', showAverage: true } },
  { key: 'dzien-po-dniu', label: 'Ten miesiąc dzień po dniu (narastająco) vs poprzedni', def: { metric: 'expense', groupBy: 'day', chart: 'line', period: { preset: 'thisMonth', from: null, to: null }, compare: 'previous', cumulative: true, showValues: false } },
  { key: 'bilans-rok', label: 'Bilans narastająco w tym roku vs poprzedni rok', def: { metric: 'net', groupBy: 'month', chart: 'area', period: { preset: 'thisYear', from: null, to: null }, compare: 'lastYear', cumulative: true, showValues: false } },
  { key: 'przychody', label: 'Źródła przychodów w tym roku', def: { metric: 'income', groupBy: 'category', chart: 'pie', period: { preset: 'thisYear', from: null, to: null }, topN: 8 } },
  { key: 'tagi', label: 'Wydatki według tagów', def: { metric: 'expense', groupBy: 'tag', chart: 'hbar', period: { preset: 'last90', from: null, to: null }, topN: 12 } },
  { key: 'konta', label: 'Wydatki według kont', def: { metric: 'expense', groupBy: 'account', chart: 'pie', period: { preset: 'thisMonth', from: null, to: null } } },
  { key: 'sredni', label: 'Średni wydatek miesiąc po miesiącu', def: { metric: 'avgExpense', groupBy: 'month', chart: 'line', period: { preset: 'last12m', from: null, to: null }, showAverage: true } },
  { key: 'liczba', label: 'Liczba operacji tygodniowo', def: { metric: 'count', groupBy: 'week', chart: 'bar', period: { preset: 'last90', from: null, to: null }, showAverage: true, showValues: false } },
  {
    key: 'wskazniki', label: 'Wskaźniki: stopa oszczędności i udział jedzenia',
    def: {
      metric: 'net', groupBy: 'month', chart: 'bar', period: { preset: 'last12m', from: null, to: null }, showValues: false,
      indicators: [
        { name: 'Stopa oszczędności', expr: 'bilans ÷ przychody', format: 'percent' },
        { name: 'Wydatki ÷ przychody', expr: 'wydatki ÷ przychody', format: 'percent' },
        { name: 'Średnio dziennie', expr: 'wydatki ÷ dni', format: 'money' },
      ],
    },
  },
  { key: 'dzien-miesiaca', label: 'W które dni miesiąca wydaję najwięcej', def: { metric: 'expense', groupBy: 'dayOfMonth', chart: 'bar', period: { preset: 'last365', from: null, to: null }, sort: 'label', showValues: false } },
]

export function presetDef(key: string | null): ReportDef {
  const p = REPORT_PRESETS.find((x) => x.key === key)
  return p ? { ...DEFAULT_REPORT, ...p.def, name: p.label } : { ...DEFAULT_REPORT }
}

export function toDef(r: SavedReport): ReportDef {
  const { id: _i, createdAt: _c, updatedAt: _u, deleted: _d, dirty: _y, sortOrder: _s, ...def } = r
  return { ...def, indicators: def.indicators ?? [] }
}

export function useReportResult(def: ReportDef): ReportResult {
  const { transactions, accounts, categories, fx } = useData()
  const today = useToday()
  return useMemo(() => computeReport(def, { transactions, accounts, categories, fx }, today), [def, transactions, accounts, categories, fx, today])
}

function useExport() {
  const { transactions, accounts, categories, fx, settings } = useData()
  const toast = useToast()
  return (def: ReportDef, res: ReportResult, format: 'xlsx' | 'csv', withTransactions: boolean) => {
    try {
      const sheets = customReportSheets(def, res, { transactions, accounts, categories, fx }, { withTransactions, dateLabel: (d) => formatDate(d, settings.dateFormat) })
      downloadSheets(`${safeFileName(def.name)}-${res.rangeA.from}`, sheets, format)
      toast(format === 'xlsx' ? 'Pobrano plik Excela' : 'Pobrano plik CSV')
    } catch (e) {
      toast(errorMessage(e), { kind: 'error' })
    }
  }
}

/* ---------------- Lista ---------------- */

export default function CustomReportsPage() {
  const { reports } = useData()
  const nav = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()

  async function move(r: SavedReport, dir: -1 | 1) {
    const list = [...reports]
    const i = list.findIndex((x) => x.id === r.id)
    const j = i + dir
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    for (let k = 0; k < list.length; k++) if (list[k].sortOrder !== k) await saveRecord('reports', { ...toDef(list[k]), id: list[k].id, sortOrder: k })
  }

  async function duplicate(r: SavedReport) {
    try {
      const copy = await saveRecord('reports', { ...toDef(r), name: `${r.name} (kopia)`.slice(0, 80), pinned: false, sortOrder: reports.length })
      toast('Utworzono kopię')
      nav(`/moje-raporty/${copy.id}`)
    } catch (e) {
      toast(errorMessage(e), { kind: 'error' })
    }
  }

  async function remove(r: SavedReport) {
    if (!(await confirm({ title: `Usunąć raport „${r.name}”?`, message: 'Usuwana jest tylko definicja raportu — operacje zostają.', confirmLabel: 'Usuń', danger: true }))) return
    await deleteRecord('reports', r.id)
    toast('Usunięto raport')
  }

  async function togglePin(r: SavedReport) {
    await saveRecord('reports', { ...toDef(r), id: r.id, sortOrder: r.sortOrder, pinned: !r.pinned })
    toast(r.pinned ? 'Odpięto z pulpitu' : 'Przypięto do pulpitu')
  }

  return (
    <>
      <PageHeader
        title="Moje raporty"
        actions={<Link className="btn primary sm" to="/moje-raporty/nowy" data-testid="new-report"><Plus size={17} /> Raport</Link>}
      />
      {reports.length === 0 ? (
        <div className="card" style={{ marginBottom: 14 }}>
          <Empty icon={<ChartColumn size={28} />} title="Nie masz jeszcze własnych raportów">
            <span className="small">Zbuduj wykres od zera albo zacznij od jednego z gotowych wzorów poniżej — każdy możesz potem dowolnie zmienić.</span>
          </Empty>
        </div>
      ) : (
        <div className="grid-2" style={{ marginBottom: 18 }}>
          {reports.map((r, i) => (
            <ReportCard
              key={r.id}
              r={r}
              first={i === 0}
              last={i === reports.length - 1}
              onMove={(d) => void move(r, d)}
              onDuplicate={() => void duplicate(r)}
              onDelete={() => void remove(r)}
              onPin={() => void togglePin(r)}
            />
          ))}
        </div>
      )}
      <section className="card">
        <h2 className="card-title">Gotowe wzory</h2>
        <p className="tiny muted" style={{ marginTop: 0 }}>Dotknij, aby otworzyć wzór w kreatorze. Zapisuje się dopiero po kliknięciu „Zapisz”.</p>
        <div className="chips" data-testid="report-presets">
          {REPORT_PRESETS.map((p) => (
            <Link key={p.key} className="chip chip-wrap" to={`/moje-raporty/nowy?wzor=${p.key}`}>{p.label}</Link>
          ))}
        </div>
      </section>
    </>
  )
}

function ReportCard({
  r, first, last, onMove, onDuplicate, onDelete, onPin,
}: {
  r: SavedReport
  first: boolean
  last: boolean
  onMove: (d: -1 | 1) => void
  onDuplicate: () => void
  onDelete: () => void
  onPin: () => void
}) {
  const { settings } = useData()
  const def = useMemo(() => toDef(r), [r])
  const res = useReportResult(def)
  const exp = useExport()
  return (
    <article className="card report-card" data-testid="report-card">
      <div className="row between" style={{ gap: 8, alignItems: 'flex-start', marginBottom: 6 }}>
        <div style={{ minWidth: 0 }}>
          <Link to={`/moje-raporty/${r.id}`} className="report-card-title">{r.name}</Link>
          <div className="tiny muted">{METRIC_LABELS[r.metric]} · {GROUP_LABELS[r.groupBy]} · {PERIOD_LABELS[r.period.preset]}</div>
          {r.note && <div className="tiny faint">{r.note}</div>}
        </div>
        <button className={`icon-btn ${r.pinned ? 'on' : ''}`} type="button" onClick={onPin} aria-label={r.pinned ? 'Odepnij z pulpitu' : 'Przypnij do pulpitu'} title={r.pinned ? 'Przypięty do pulpitu' : 'Przypnij do pulpitu'} data-testid="report-pin">
          {r.pinned ? <Pin size={18} /> : <PinOff size={18} />}
        </button>
      </div>
      <ReportView def={def} res={res} currency={settings.baseCurrency} dateFormat={settings.dateFormat} compact />
      <div className="row wrap report-actions">
        <Link className="btn sm" to={`/moje-raporty/${r.id}`} data-testid="report-edit"><Pencil size={15} /> Edytuj</Link>
        <button className="btn sm ghost" type="button" onClick={() => exp(def, res, 'xlsx', true)} title="Pobierz Excel"><FileSpreadsheet size={15} /> Excel</button>
        <button className="btn sm ghost" type="button" onClick={() => exp(def, res, 'csv', true)} title="Pobierz CSV"><FileText size={15} /> CSV</button>
        <span className="grow" />
        <button className="icon-btn" type="button" onClick={onDuplicate} aria-label="Duplikuj" title="Duplikuj"><Copy size={17} /></button>
        <button className="icon-btn" type="button" onClick={() => onMove(-1)} disabled={first} aria-label="Przesuń wyżej" title="Wyżej"><ArrowUp size={17} /></button>
        <button className="icon-btn" type="button" onClick={() => onMove(1)} disabled={last} aria-label="Przesuń niżej" title="Niżej"><ArrowDown size={17} /></button>
        <button className="icon-btn" type="button" onClick={onDelete} aria-label="Usuń" title="Usuń" data-testid="report-delete"><Trash2 size={17} /></button>
      </div>
    </article>
  )
}

/** Przypięte raporty na pulpicie. */
export function PinnedReports() {
  const { reports, settings } = useData()
  const pinned = reports.filter((r) => r.pinned)
  if (!pinned.length) return null
  return (
    <>
      {pinned.map((r) => <PinnedReport key={r.id} r={r} currency={settings.baseCurrency} dateFormat={settings.dateFormat} />)}
    </>
  )
}

function PinnedReport({ r, currency, dateFormat }: { r: SavedReport; currency: string; dateFormat: DateFormat }) {
  const def = useMemo(() => toDef(r), [r])
  const res = useReportResult(def)
  return (
    <section className="card" data-testid="pinned-report">
      <div className="row between" style={{ marginBottom: 6 }}>
        <h2 className="card-title" style={{ margin: 0 }}>{r.name}</h2>
        <Link className="btn ghost sm" to={`/moje-raporty/${r.id}`}>Otwórz</Link>
      </div>
      <ReportView def={def} res={res} currency={currency} dateFormat={dateFormat} compact />
    </section>
  )
}

/* ---------------- Kreator ---------------- */

export function ReportBuilderPage() {
  const { id } = useParams()
  const [sp] = useSearchParams()
  const { reports, loaded } = useData()
  const isNew = !id || id === 'nowy'
  const existing = isNew ? undefined : reports.find((r) => r.id === id)
  if (!loaded) return null
  if (!isNew && !existing) {
    return (
      <>
        <PageHeader title="Raport" back={<BackLink />} />
        <div className="card"><Empty title="Nie znaleziono raportu">Mógł zostać usunięty na innym urządzeniu.</Empty></div>
      </>
    )
  }
  const wzor = sp.get('wzor')
  return <Builder key={existing?.id ?? `new-${wzor ?? ''}`} existing={existing} initial={existing ? toDef(existing) : presetDef(wzor)} />
}

function BackLink() {
  return (
    <Link className="icon-btn" to="/moje-raporty" aria-label="Wróć do listy raportów" title="Moje raporty">
      <ChevronLeft size={22} />
    </Link>
  )
}

const CHARTS: { value: ReportDef['chart']; label: string; icon: typeof ChartBar }[] = [
  { value: 'bar', label: 'Słupki', icon: ChartColumn },
  { value: 'hbar', label: 'Poziome', icon: ChartBar },
  { value: 'line', label: 'Linia', icon: ChartLine },
  { value: 'area', label: 'Obszar', icon: ChartArea },
  { value: 'pie', label: 'Kołowy', icon: ChartPie },
  { value: 'table', label: 'Tabela', icon: Table },
]

const GROUP_ORDER: ReportGroup[] = ['rootCategory', 'category', 'title', 'account', 'tag', 'type', 'day', 'week', 'month', 'quarter', 'year', 'weekday', 'dayOfMonth', 'none']
const PRESETS = Object.keys(PERIOD_LABELS) as ReportPeriod['preset'][]

function Builder({ existing, initial }: { existing?: SavedReport; initial: ReportDef }) {
  const { reports, accounts, categories, transactions, settings } = useData()
  const today = useToday()
  const nav = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const [def, setDef] = useState<ReportDef>(initial)
  const [withTx, setWithTx] = useState(true)
  const [busy, setBusy] = useState(false)
  const res = useReportResult(def)
  const exp = useExport()
  const set = <K extends keyof ReportDef>(k: K, v: ReportDef[K]) => setDef((d) => ({ ...d, [k]: v }))
  const time = isTimeGroup(def.groupBy)
  const changed = JSON.stringify(def) !== JSON.stringify(initial)

  const allTags = useMemo(() => {
    const m = new Map<string, string>()
    for (const t of transactions) for (const tg of t.tags) if (!m.has(tg.toLowerCase())) m.set(tg.toLowerCase(), tg)
    return [...m.values()].sort((a, b) => a.localeCompare(b, 'pl'))
  }, [transactions])
  const roots = categories.filter((c) => !c.parentId)
  const kids = (id: string) => categories.filter((c) => c.parentId === id)
  const toggleIn = (k: 'accountIds' | 'categoryIds' | 'tags', v: string) =>
    setDef((d) => ({ ...d, [k]: d[k].includes(v) ? d[k].filter((x) => x !== v) : [...d[k], v] }))

  async function save(asNew: boolean) {
    setBusy(true)
    try {
      const rec = await saveRecord('reports', {
        ...def,
        id: asNew ? undefined : existing?.id,
        name: asNew && existing && def.name === existing.name ? `${def.name} (kopia)`.slice(0, 80) : def.name,
        sortOrder: !asNew && existing ? existing.sortOrder : reports.length,
      })
      toast('Zapisano raport')
      if (!existing || asNew) nav(`/moje-raporty/${rec.id}`, { replace: true })
    } catch (e) {
      toast(errorMessage(e), { kind: 'error' })
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!existing) return
    if (!(await confirm({ title: `Usunąć raport „${existing.name}”?`, confirmLabel: 'Usuń', danger: true }))) return
    await deleteRecord('reports', existing.id)
    toast('Usunięto raport')
    nav('/moje-raporty', { replace: true })
  }

  const periodFields = (k: 'period' | 'periodB', label: string) => {
    const p = def[k]
    const r = resolvePeriod(p, today, transactions)
    return (
      <>
        <Field label={label} hint={p.preset !== 'custom' ? `${formatDate(r.from, settings.dateFormat)} – ${formatDate(r.to, settings.dateFormat)}` : undefined}>
          <select className="input" value={p.preset} onChange={(e) => {
            const preset = e.target.value as ReportPeriod['preset']
            // Przejście na własny zakres: zaczynamy od dat dotychczasowego okresu
            set(k, preset === 'custom' ? { preset, from: r.from, to: r.to } : { preset, from: null, to: null })
          }} data-testid={k === 'period' ? 'rb-period' : 'rb-period-b'}>
            {PRESETS.map((x) => <option key={x} value={x}>{PERIOD_LABELS[x]}</option>)}
          </select>
        </Field>
        {p.preset === 'custom' && (
          <div className="grid-2 tight">
            <Field label="Od"><input className="input" type="date" value={p.from ?? ''} max={p.to ?? undefined} onChange={(e) => set(k, { ...p, from: e.target.value || null })} data-testid={k === 'period' ? 'rb-from' : 'rb-from-b'} /></Field>
            <Field label="Do"><input className="input" type="date" value={p.to ?? ''} min={p.from ?? undefined} onChange={(e) => set(k, { ...p, to: e.target.value || null })} data-testid={k === 'period' ? 'rb-to' : 'rb-to-b'} /></Field>
          </div>
        )}
      </>
    )
  }

  return (
    <>
      <PageHeader
        title={existing ? 'Edycja raportu' : 'Nowy raport'}
        back={<BackLink />}
        actions={
          <button className="btn primary sm" type="button" onClick={() => void save(false)} disabled={busy || (!!existing && !changed)} data-testid="rb-save">
            <Save size={16} /> <span className="hide-xs">Zapisz</span>
          </button>
        }
      />
      <div className="builder">
        <div className="builder-preview">
          <section className="card">
            <h2 className="card-title" style={{ marginTop: 0 }}>{def.name || 'Bez nazwy'}</h2>
            <ReportView def={def} res={res} currency={settings.baseCurrency} dateFormat={settings.dateFormat} />
            <div className="row wrap report-actions" style={{ marginTop: 10 }}>
              <button className="btn sm" type="button" onClick={() => exp(def, res, 'xlsx', withTx)} data-testid="rb-xlsx"><SheetIcon size={15} /> Excel (.xlsx)</button>
              <button className="btn sm" type="button" onClick={() => exp(def, res, 'csv', withTx)} data-testid="rb-csv"><FileText size={15} /> CSV</button>
              <label className="row small muted" style={{ gap: 6 }}>
                <input type="checkbox" checked={withTx} onChange={(e) => setWithTx(e.target.checked)} /> z listą operacji
              </label>
            </div>
          </section>
        </div>

        <div className="builder-form stack">
          <section className="card stack-sm">
            <h2 className="card-title" style={{ marginTop: 0 }}>Co i jak liczyć</h2>
            <Field label="Nazwa"><input className="input" value={def.name} maxLength={80} onChange={(e) => set('name', e.target.value)} data-testid="rb-name" /></Field>
            <div className="grid-2 tight">
              <Field label="Miara">
                <select className="input" value={def.metric} onChange={(e) => set('metric', e.target.value as ReportDef['metric'])} data-testid="rb-metric">
                  {(Object.keys(METRIC_LABELS) as ReportDef['metric'][]).map((m) => <option key={m} value={m}>{METRIC_LABELS[m]}</option>)}
                </select>
              </Field>
              <Field label="Grupuj według">
                <select className="input" value={def.groupBy} onChange={(e) => set('groupBy', e.target.value as ReportGroup)} data-testid="rb-group">
                  {GROUP_ORDER.map((g) => <option key={g} value={g}>{GROUP_LABELS[g]}</option>)}
                </select>
              </Field>
            </div>
            <div className="field">
              <span>Wykres</span>
              <div className="chart-picker" role="radiogroup" aria-label="Rodzaj wykresu">
                {CHARTS.map(({ value, label, icon: Icon }) => (
                  <button key={value} type="button" role="radio" aria-checked={def.chart === value} className={def.chart === value ? 'on' : ''} onClick={() => set('chart', value)} data-testid={`rb-chart-${value}`}>
                    <Icon size={20} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          <IndicatorEditor def={def} setDef={setDef} res={res} currency={settings.baseCurrency} />

          <section className="card stack-sm">
            <h2 className="card-title" style={{ marginTop: 0 }}>Okresy</h2>
            {periodFields('period', def.compare === 'none' ? 'Okres' : 'Okres A')}
            <Field label="Porównaj z">
              <select className="input" value={def.compare} onChange={(e) => set('compare', e.target.value as ReportDef['compare'])} data-testid="rb-compare">
                <option value="none">Bez porównania</option>
                <option value="previous">Poprzedni okres tej samej długości</option>
                <option value="lastYear">Ten sam okres rok wcześniej</option>
                <option value="custom">Dowolny okres B…</option>
              </select>
            </Field>
            {def.compare === 'custom' && periodFields('periodB', 'Okres B')}
            {def.compare !== 'none' && time && (
              <p className="tiny muted" style={{ margin: 0 }}>Przy grupowaniu po czasie okresy są zestawiane kolejno: 1. {GROUP_LABELS[def.groupBy].toLowerCase()} A z 1. okresu B itd.</p>
            )}
          </section>

          <section className="card stack-sm">
            <h2 className="card-title" style={{ marginTop: 0 }}>Filtry</h2>
            <div className="field">
              <span>Konta {def.accountIds.length ? `(${def.accountIds.length})` : '(wszystkie)'}</span>
              <div className="chips">
                {accounts.filter((a) => !a.archived || def.accountIds.includes(a.id)).map((a) => (
                  <button key={a.id} type="button" className={`chip ${def.accountIds.includes(a.id) ? 'on' : ''}`} onClick={() => toggleIn('accountIds', a.id)}>
                    <span className="dot" style={{ background: a.color }} /> {a.name}
                  </button>
                ))}
              </div>
            </div>
            <details className="field" open={def.categoryIds.length > 0}>
              <summary className="small" style={{ cursor: 'pointer' }}>Kategorie {def.categoryIds.length ? `(${def.categoryIds.length})` : '(wszystkie)'}</summary>
              <div className="stack-sm" style={{ marginTop: 8 }}>
                {roots.map((c) => (
                  <div key={c.id} className="chips">
                    <button type="button" className={`chip ${def.categoryIds.includes(c.id) ? 'on' : ''}`} onClick={() => toggleIn('categoryIds', c.id)} data-testid="rb-cat">
                      <span className="dot" style={{ background: c.color }} /> <b>{c.name}</b>
                    </button>
                    {kids(c.id).map((k) => (
                      <button key={k.id} type="button" className={`chip ${def.categoryIds.includes(k.id) ? 'on' : ''}`} onClick={() => toggleIn('categoryIds', k.id)}>{k.name}</button>
                    ))}
                  </div>
                ))}
                <p className="tiny faint" style={{ margin: 0 }}>Kategoria główna obejmuje wszystkie swoje podkategorie.</p>
              </div>
            </details>
            {allTags.length > 0 && (
              <details className="field" open={def.tags.length > 0}>
                <summary className="small" style={{ cursor: 'pointer' }}>Tagi {def.tags.length ? `(${def.tags.length})` : '(wszystkie)'}</summary>
                <div className="chips" style={{ marginTop: 8 }}>
                  {allTags.map((t) => (
                    <button key={t} type="button" className={`chip ${def.tags.some((x) => x.toLowerCase() === t.toLowerCase()) ? 'on' : ''}`} onClick={() => {
                      const has = def.tags.find((x) => x.toLowerCase() === t.toLowerCase())
                      set('tags', has ? def.tags.filter((x) => x !== has) : [...def.tags, t])
                    }}>#{t}</button>
                  ))}
                </div>
              </details>
            )}
            <Field label="Opis zawiera" hint="Wszystkie słowa muszą wystąpić w opisie, notatce lub tagach (bez znaczenia wielkość liter i polskie znaki).">
              <input className="input" value={def.text} maxLength={100} placeholder="np. biedronka" onChange={(e) => set('text', e.target.value)} data-testid="rb-text" />
            </Field>
          </section>

          <section className="card stack-sm">
            <h2 className="card-title" style={{ marginTop: 0 }}>Wygląd</h2>
            {!time && (
              <div className="grid-2 tight">
                <Field label="Pokaż najwięcej grup" hint="0 = wszystkie, reszta trafia do „Pozostałe”">
                  <input className="input" type="number" inputMode="numeric" min={0} max={100} value={def.topN} onChange={(e) => set('topN', Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))))} data-testid="rb-topn" />
                </Field>
                <Field label="Kolejność">
                  <select className="input" value={def.sort} onChange={(e) => set('sort', e.target.value as ReportDef['sort'])}>
                    <option value="value-desc">Od największej</option>
                    <option value="value-asc">Od najmniejszej</option>
                    <option value="label">Według nazwy / naturalna</option>
                  </select>
                </Field>
              </div>
            )}
            {time && <ToggleRow checked={def.cumulative} onChange={(v) => set('cumulative', v)} label="Narastająco (suma od początku okresu)" />}
            <ToggleRow checked={def.showAverage} onChange={(v) => set('showAverage', v)} label="Linia średniej" />
            <ToggleRow checked={def.showValues} onChange={(v) => set('showValues', v)} label="Wartości na wykresie" />
            <ToggleRow checked={def.pinned} onChange={(v) => set('pinned', v)} label="Pokaż na pulpicie" hint="Sekcję „Przypięte raporty” można przestawiać w Ustawieniach pulpitu." />
            <div className="field">
              <span>Kolor (okres A przy grupowaniu po czasie)</span>
              <ColorPicker value={def.color} onChange={(c) => set('color', c)} />
            </div>
            <Field label="Notatka"><input className="input" value={def.note} maxLength={300} onChange={(e) => set('note', e.target.value)} placeholder="np. do porównania z budżetem" /></Field>
          </section>

          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn primary" type="button" onClick={() => void save(false)} disabled={busy || (!!existing && !changed)}><Save size={16} /> Zapisz</button>
            {existing && <button className="btn" type="button" onClick={() => void save(true)} disabled={busy}><Copy size={16} /> Zapisz jako nowy</button>}
            {changed && <button className="btn ghost" type="button" onClick={() => setDef(initial)}>Cofnij zmiany</button>}
            <span className="grow" />
            {existing && <button className="btn ghost danger" type="button" onClick={() => void remove()}><Trash2 size={16} /> Usuń</button>}
          </div>
        </div>
      </div>
    </>
  )
}

/* ---------------- Wskaźniki (formuły) ---------------- */

const FORMAT_LABELS: Record<IndicatorFormat, string> = { percent: 'Procent', money: 'Kwota', number: 'Liczba' }

function IndicatorEditor({ def, setDef, res, currency }: { def: ReportDef; setDef: React.Dispatch<React.SetStateAction<ReportDef>>; res: ReportResult; currency: string }) {
  const { categories } = useData()
  const list = def.indicators ?? []
  const [focus, setFocus] = useState(0)
  const update = (i: number, patch: Partial<NonNullable<ReportDef['indicators']>[number]>) =>
    setDef((d) => ({ ...d, indicators: (d.indicators ?? []).map((x, j) => (j === i ? { ...x, ...patch } : x)) }))
  const add = (name = 'Nowy wskaźnik', expr = '') => {
    setDef((d) => ({ ...d, indicators: [...(d.indicators ?? []), { name, expr, format: expr ? guessFormat(expr) : 'percent' }].slice(0, 12) }))
    setFocus(list.length)
  }
  const insert = (v: string) => {
    if (!list.length) return add('Nowy wskaźnik', v)
    const i = Math.min(focus, list.length - 1)
    const cur = list[i].expr
    update(i, { expr: `${cur}${cur && !/[\s(+\-*/×÷]$/.test(cur) ? ' ' : ''}${v}`.slice(0, 300) })
  }
  const rootNames = categories.filter((c) => !c.parentId && !c.archived && c.deleted !== 1).slice(0, 14)
  const catToken = (name: string) => (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(name) ? name.toLowerCase() : `[${name}]`)
  return (
    <section className="card stack-sm" data-testid="rb-indicators">
      <h2 className="card-title" style={{ marginTop: 0 }}><Calculator size={16} /> Wskaźniki (własne formuły)</h2>
      <p className="tiny muted" style={{ margin: 0 }}>
        Np. <code>jedzenie ÷ przychody</code>, <code>bilans / przychody</code>, <code>[Dom i rachunki] + transport</code>, <code>wydatki ÷ dni</code>.
        Działania: + − × ÷ ( ). Kategoria obejmuje podkategorie i części podzielonych operacji. Wskaźniki uwzględniają filtr kont; pozostałe filtry dotyczą tylko wykresu.
      </p>
      {list.map((ind, i) => {
        const err = ind.expr.trim() ? formulaError(ind.expr, categories) : null
        const r = res.indicators[i]
        return (
          <div key={i} className="ind-edit" data-testid="rb-indicator">
            <input className="input" value={ind.name} maxLength={60} onChange={(e) => update(i, { name: e.target.value })} aria-label="Nazwa wskaźnika" placeholder="Nazwa" data-testid="rb-ind-name" />
            <input
              className={`input ind-expr ${err ? 'invalid' : ''}`}
              value={ind.expr}
              maxLength={300}
              onFocus={() => setFocus(i)}
              onChange={(e) => update(i, { expr: e.target.value })}
              aria-label="Formuła"
              aria-invalid={!!err}
              placeholder="np. jedzenie ÷ przychody"
              spellCheck={false}
              autoCapitalize="off"
              data-testid="rb-ind-expr"
            />
            <select className="input" value={ind.format} onChange={(e) => update(i, { format: e.target.value as IndicatorFormat })} aria-label="Format wyniku">
              {(Object.keys(FORMAT_LABELS) as IndicatorFormat[]).map((f) => <option key={f} value={f}>{FORMAT_LABELS[f]}</option>)}
            </select>
            <div className="row" style={{ gap: 2 }}>
              <button type="button" className="icon-btn" aria-label="W górę" disabled={i === 0} onClick={() => setDef((d) => {
                const a = [...(d.indicators ?? [])]
                ;[a[i - 1], a[i]] = [a[i], a[i - 1]]
                return { ...d, indicators: a }
              })}><ArrowUp size={15} /></button>
              <button type="button" className="icon-btn" aria-label="Usuń wskaźnik" onClick={() => setDef((d) => ({ ...d, indicators: (d.indicators ?? []).filter((_, j) => j !== i) }))}><Trash2 size={15} /></button>
            </div>
            <div className="tiny">
              {err ? <span className="neg">{err}</span> : r && !r.error && ind.expr.trim() ? (
                <span className="muted">Wynik: <b data-testid="rb-ind-result">{formatIndicator(r.a, ind.format, currency)}</b>{r.b !== null || res.rangeB ? ` · okres B: ${formatIndicator(r.b, ind.format, currency)}` : ''}</span>
              ) : null}
            </div>
          </div>
        )
      })}
      <div className="field">
        <span className="tiny muted">Wstaw do formuły{list.length ? ` nr ${Math.min(focus, list.length - 1) + 1}` : ''}:</span>
        <div className="var-list">
          {FORMULA_VARIABLES.filter((v) => !v.name.startsWith('[') && !v.name.startsWith('#') && v.name !== 'jedzenie').map((v) => (
            <button key={v.name} type="button" title={v.desc} onClick={() => insert(v.name)}>{v.name}</button>
          ))}
          {['+', '−', '×', '÷', '(', ')'].map((o) => <button key={o} type="button" onClick={() => insert(o === '−' ? '-' : o)}>{o}</button>)}
          {rootNames.map((c) => <button key={c.id} type="button" title="Kategoria (z podkategoriami)" onClick={() => insert(catToken(c.name))}>{catToken(c.name)}</button>)}
        </div>
      </div>
      <div className="row wrap" style={{ gap: 6 }}>
        <button type="button" className="btn sm" onClick={() => add()} disabled={list.length >= 12} data-testid="rb-ind-add"><Plus size={14} /> Dodaj wskaźnik</button>
        <button type="button" className="btn sm ghost" onClick={() => add('Stopa oszczędności', 'bilans ÷ przychody')} disabled={list.length >= 12}>+ Stopa oszczędności</button>
        <button type="button" className="btn sm ghost" onClick={() => add('Średnio dziennie', 'wydatki ÷ dni')} disabled={list.length >= 12}>+ Średnio dziennie</button>
      </div>
    </section>
  )
}
