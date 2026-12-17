/**
 * Wykresy. Zasady: jedna oś wartości, cienkie słupki (≤ 24 px) z zaokrąglonym końcem,
 * linie 2 px, wypełnienie obszaru ~10%, siatka 1 px, podpowiedź po najechaniu/dotknięciu,
 * legenda dla ≥ 2 serii. Kolory kategorii pochodzą z danych (kolor podąża za kategorią).
 */
import { useState } from 'react'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import type { CategorySlice, SeriesPoint } from '../lib/finance'
import { currencyDecimals, formatMoney, formatPercent } from '../lib/money'
import { CatIcon, Money } from './ui'

export function compactTick(currency: string) {
  const d = currencyDecimals(currency)
  const f = new Intl.NumberFormat('pl-PL', { notation: 'compact', maximumFractionDigits: 1 })
  return (v: number) => f.format(v / 10 ** d)
}

export const axisProps = {
  tickLine: false,
  axisLine: false,
  tick: { fill: 'var(--text-3)', fontSize: 11.5 },
} as const

interface TipProps {
  active?: boolean
  payload?: { dataKey?: string | number; value?: number; color?: string; payload?: SeriesPoint }[]
  currency: string
  names: Record<string, string>
}

function SeriesTooltip({ active, payload, currency, names }: TipProps) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload!
  return (
    <div className="chart-tooltip">
      <div className="t">{p.from === p.to ? p.label : `${p.label} – ${p.to.slice(8)}.${p.to.slice(5, 7)}`}</div>
      {payload.map((s) => (
        <div key={String(s.dataKey)} className="row between" style={{ gap: 16 }}>
          <span>
            <i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 3, background: s.color, marginRight: 6 }} />
            {names[String(s.dataKey)] ?? s.dataKey}
          </span>
          <b className="amount">{formatMoney(Number(s.value ?? 0), currency)}</b>
        </div>
      ))}
    </div>
  )
}

const SERIES_COLORS: Record<string, string> = { income: 'var(--pos)', expense: 'var(--neg)', net: 'var(--accent)' }
const SERIES_NAMES: Record<string, string> = { income: 'Przychody', expense: 'Wydatki', net: 'Bilans' }

/** Słupki w czasie (wydatki lub przychody i wydatki obok siebie). */
export function TimeBars({
  data, series, currency, onSelect, tall, ariaLabel,
}: {
  data: SeriesPoint[]
  series: ('income' | 'expense')[]
  currency: string
  onSelect?: (p: SeriesPoint) => void
  tall?: boolean
  ariaLabel: string
}) {
  const tick = compactTick(currency)
  const interval = data.length > 16 ? Math.ceil(data.length / 8) - 1 : 0
  return (
    <div>
      {series.length > 1 && (
        <div className="legend" style={{ marginBottom: 8 }}>
          {series.map((s) => (
            <span key={s}>
              <i style={{ background: SERIES_COLORS[s] }} />
              {SERIES_NAMES[s]}
            </span>
          ))}
        </div>
      )}
      <div className={`chart ${tall ? 'tall' : ''}`} role="img" aria-label={ariaLabel}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: 0 }} barGap={2} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="var(--grid)" strokeWidth={1} />
            <XAxis dataKey="label" {...axisProps} interval={interval} minTickGap={4} />
            <YAxis {...axisProps} width={44} tickFormatter={tick} allowDecimals={false} />
            <Tooltip
              cursor={{ fill: 'var(--surface-2)', opacity: 0.6 }}
              content={<SeriesTooltip currency={currency} names={SERIES_NAMES} />}
            />
            {series.map((s) => (
              <Bar
                key={s}
                dataKey={s}
                fill={SERIES_COLORS[s]}
                radius={[4, 4, 0, 0]}
                maxBarSize={24}
                isAnimationActive={false}
                cursor={onSelect ? 'pointer' : undefined}
                onClick={(d: unknown) => {
                  const p = (d as { payload?: SeriesPoint })?.payload
                  if (p && onSelect) onSelect(p)
                }}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

/** Obszar narastający (bilans skumulowany lub saldo w czasie). */
export function CumulativeArea({
  data, dataKey, currency, ariaLabel, name,
}: {
  data: Record<string, unknown>[]
  dataKey: string
  currency: string
  ariaLabel: string
  name: string
}) {
  const tick = compactTick(currency)
  const interval = data.length > 16 ? Math.ceil(data.length / 8) - 1 : 0
  return (
    <div className="chart" role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" strokeWidth={1} />
          <XAxis dataKey="label" {...axisProps} interval={interval} minTickGap={4} />
          <YAxis {...axisProps} width={44} tickFormatter={tick} />
          <Tooltip
            cursor={{ stroke: 'var(--text-3)', strokeWidth: 1 }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <div className="chart-tooltip">
                  <div className="t">{String((payload[0].payload as { label: string }).label)}</div>
                  <div className="row between" style={{ gap: 16 }}>
                    <span>{name}</span>
                    <b className="amount">{formatMoney(Number(payload[0].value ?? 0), currency)}</b>
                  </div>
                </div>
              ) : null
            }
          />
          <Area
            type="monotone"
            dataKey={dataKey}
            stroke="var(--accent)"
            strokeWidth={2}
            fill="var(--accent)"
            fillOpacity={0.1}
            isAnimationActive={false}
            activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Wykres pierścieniowy + lista kategorii (legenda z wartościami). */
export function CategoryDonut({
  slices, currency, onSelect, total, maxRows = 8, centerLabel,
}: {
  slices: CategorySlice[]
  currency: string
  onSelect?: (s: CategorySlice) => void
  total: number
  maxRows?: number
  centerLabel: string
}) {
  const [hover, setHover] = useState<number | null>(null)
  // Powyżej 8 kategorii pozostałe łączymy w „Pozostałe” (bez generowania nowych kolorów).
  let shown = slices
  if (slices.length > maxRows) {
    const rest = slices.slice(maxRows - 1)
    shown = [
      ...slices.slice(0, maxRows - 1),
      {
        categoryId: '__rest',
        name: `Pozostałe (${rest.length})`,
        color: '#7c8799',
        icon: 'circle-help',
        amount: rest.reduce((s, x) => s + x.amount, 0),
        percent: rest.reduce((s, x) => s + x.percent, 0),
        count: rest.reduce((s, x) => s + x.count, 0),
      },
    ]
  }
  const active = hover != null ? shown[hover] : null
  return (
    <div className="donut-wrap">
      <div style={{ position: 'relative', height: 200 }} role="img" aria-label={`${centerLabel}: podział według kategorii`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={shown}
              dataKey="amount"
              nameKey="name"
              innerRadius="64%"
              outerRadius="96%"
              paddingAngle={shown.length > 1 ? 1 : 0}
              stroke="var(--surface)"
              strokeWidth={2}
              isAnimationActive={false}
              onMouseEnter={(_, i) => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onClick={(_, i) => {
                const s = shown[i]
                if (s && s.categoryId !== '__rest') onSelect?.(s)
              }}
              cursor={onSelect ? 'pointer' : undefined}
            >
              {shown.map((s, i) => (
                <Cell key={s.categoryId} fill={s.color} opacity={hover == null || hover === i ? 1 : 0.45} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          <div>
            <div className="tiny muted">{active ? active.name : centerLabel}</div>
            <div style={{ fontWeight: 700, fontSize: 17 }}>
              <Money value={active ? active.amount : total} currency={currency} />
            </div>
            {active && <div className="tiny muted">{formatPercent(active.percent)}</div>}
          </div>
        </div>
      </div>
      <div>
        {shown.map((s, i) => (
          <button
            key={s.categoryId}
            type="button"
            className="slice-row"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onClick={() => s.categoryId !== '__rest' && onSelect?.(s)}
            disabled={s.categoryId === '__rest'}
          >
            <CatIcon icon={s.icon} color={s.color} size={30} />
            <div style={{ minWidth: 0 }}>
              <div className="ellipsis small" style={{ fontWeight: 550 }}>{s.name}</div>
              <div className="bar" style={{ width: `${Math.max(2, s.percent)}%`, background: s.color }} />
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="small" style={{ fontWeight: 600 }}><Money value={s.amount} currency={currency} /></div>
              <div className="tiny faint">{formatPercent(s.percent)}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

/** Saldo dzień po dniu: linia ciągła = rzeczywiste, przerywana = prognoza. */
export function ForecastChart({
  data, currency, ariaLabel, scenarioLabel = 'Scenariusz „co jeśli”',
}: {
  data: { label: string; actual: number | null; forecast: number | null; scenario?: number | null }[]
  currency: string
  ariaLabel: string
  scenarioLabel?: string
}) {
  const tick = compactTick(currency)
  const interval = data.length > 16 ? Math.ceil(data.length / 8) - 1 : 0
  const hasForecast = data.some((d) => d.forecast !== null)
  const hasScenario = data.some((d) => d.scenario != null)
  const hasNeg = data.some((d) => (d.actual ?? 0) < 0 || (d.forecast ?? 0) < 0 || (d.scenario ?? 0) < 0)
  return (
    <div>
      {hasForecast && (
        <div className="legend" style={{ marginBottom: 8 }}>
          <span><i style={{ background: 'var(--accent)' }} />Saldo rzeczywiste</span>
          <span><i style={{ background: 'repeating-linear-gradient(90deg, var(--accent) 0 4px, transparent 4px 7px)' }} />Prognoza{hasScenario ? ' bez zmian' : ''}</span>
          {hasScenario && <span data-testid="legend-scenario"><i style={{ background: 'repeating-linear-gradient(90deg, var(--series-2) 0 4px, transparent 4px 7px)' }} />{scenarioLabel}</span>}
        </div>
      )}
      <div className="chart" role="img" aria-label={ariaLabel} data-testid="forecast-chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" strokeWidth={1} />
            <XAxis dataKey="label" {...axisProps} interval={interval} minTickGap={4} />
            <YAxis {...axisProps} width={48} tickFormatter={tick} />
            {hasNeg && <ReferenceLine y={0} stroke="var(--neg)" strokeDasharray="3 3" />}
            <Tooltip
              cursor={{ stroke: 'var(--text-3)', strokeWidth: 1 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null
                const p = payload[0].payload as { label: string; actual: number | null; forecast: number | null; scenario?: number | null }
                const v = p.actual ?? p.forecast
                return (
                  <div className="chart-tooltip">
                    <div className="t">{p.label}</div>
                    <div className="row between" style={{ gap: 16 }}>
                      <span>{p.actual !== null ? 'Saldo' : hasScenario ? 'Bez zmian' : 'Prognoza'}</span>
                      <b className="amount">{formatMoney(Number(v ?? 0), currency)}</b>
                    </div>
                    {p.scenario != null && p.actual === null && (
                      <>
                        <div className="row between" style={{ gap: 16 }}>
                          <span>Ze scenariuszem</span>
                          <b className="amount">{formatMoney(p.scenario, currency)}</b>
                        </div>
                        <div className="tiny muted">Różnica: {formatMoney(p.scenario - Number(v ?? 0), currency)}</div>
                      </>
                    )}
                  </div>
                )
              }}
            />
            <Line type="stepAfter" dataKey="actual" stroke="var(--accent)" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false} activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }} />
            <Line type="stepAfter" dataKey="forecast" stroke="var(--accent)" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} connectNulls={false} activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }} />
            {hasScenario && <Line type="stepAfter" dataKey="scenario" stroke="var(--series-2)" strokeWidth={2} strokeDasharray="2 3" dot={false} isAnimationActive={false} connectNulls={false} activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }} />}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
