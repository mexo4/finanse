/**
 * Podgląd własnego raportu. Zasady wykresów jak w Charts.tsx: jedna oś wartości, cienkie słupki
 * z zaokrąglonym końcem, linie 2 px, legenda przy dwóch seriach, podpowiedź po najechaniu.
 * Okres A – kolor raportu (lub kolor kategorii/konta), okres B – neutralny szary.
 */
import { useNavigate } from 'react-router-dom'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import type { ReportResult, ReportRow, ReportDef } from '../lib/reportBuilder'
import { isTimeGroup } from '../lib/reportBuilder'
import { formatDate, monthRange, rangeFor, type DateFormat } from '../lib/dates'
import { formatMoney, formatPercent } from '../lib/money'
import { txLink } from '../lib/links'
import { axisProps, compactTick } from './Charts'
import { formatIndicator } from '../lib/formula'
import type { IndicatorResult } from '../lib/reportBuilder'

/** Karty własnych wskaźników (formuł) z porównaniem okresów i przebiegiem w czasie. */
export function IndicatorCards({ items, hasB, currency, compact, color }: { items: IndicatorResult[]; hasB: boolean; currency: string; compact?: boolean; color: string }) {
  if (!items.length) return null
  return (
    <div className="ind-grid" data-testid="indicators">
      {items.map((ind, i) => {
        const fmt = (v: number | null) => formatIndicator(v, ind.format, currency)
        const ch = ind.a !== null && ind.b !== null ? ind.a - ind.b : null
        const series = !compact && ind.series && ind.series.length > 1 && ind.series.some((p) => p.a !== null) ? ind.series : null
        return (
          <div key={i} className="ind-card" data-testid="indicator">
            <div className="tiny muted ellipsis" title={ind.expr}>{ind.name}</div>
            {ind.error ? (
              <div className="tiny neg" role="alert">{ind.error}</div>
            ) : (
              <>
                <div className="kpi" data-testid="indicator-value">{fmt(ind.a)}</div>
                {hasB && (
                  <div className="tiny muted">
                    Okres B: {fmt(ind.b)}
                    {ch !== null && ch !== 0 && (
                      <> · {ch > 0 ? '▲' : '▼'} {ind.format === 'percent' ? `${new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 }).format(Math.abs(ch) * 100)} pp` : fmt(Math.abs(ch))}</>
                    )}
                  </div>
                )}
                <div className="tiny faint ellipsis">= {ind.expr}</div>
                {series && (
                  <div style={{ width: '100%', height: 70 }} role="img" aria-label={`Przebieg wskaźnika ${ind.name}`}>
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={series} margin={{ top: 6, right: 4, bottom: 0, left: 4 }}>
                        <XAxis dataKey="label" hide />
                        <YAxis hide domain={['auto', 'auto']} />
                        <Tooltip
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null
                            const p = payload[0].payload as { label: string; a: number | null; b: number | null }
                            return (
                              <div className="chart-tooltip">
                                <div className="t">{p.label}</div>
                                <div>{fmt(p.a)}{hasB ? ` · B: ${fmt(p.b)}` : ''}</div>
                              </div>
                            )
                          }}
                        />
                        {hasB && <Line type="monotone" dataKey="b" stroke={B_COLOR} strokeWidth={2} strokeDasharray="4 3" dot={false} connectNulls isAnimationActive={false} />}
                        <Line type="monotone" dataKey="a" stroke={color} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** Stała kolejność barw kategorycznych dla grup bez własnego koloru (tagi, opisy, dni). */
const PALETTE = Array.from({ length: 8 }, (_, i) => `var(--series-${i + 1})`)
const B_COLOR = 'var(--text-3)'

export function rowColor(r: ReportRow, i: number, def: Pick<ReportDef, 'groupBy' | 'color'>): string {
  if (r.key === '__rest') return '#8a94a6'
  if (isTimeGroup(def.groupBy) || def.groupBy === 'none' || def.groupBy === 'weekday' || def.groupBy === 'dayOfMonth') return def.color
  if (r.color && r.color !== def.color) return r.color
  // Dziewiąta i kolejne grupy nie dostają wygenerowanej barwy – powtórzenie byłoby mylące, więc szary.
  return i < PALETTE.length ? PALETTE[i] : '#8a94a6'
}

export function fmtValue(v: number, isMoney: boolean, currency: string) {
  return isMoney ? formatMoney(v, currency) : new Intl.NumberFormat('pl-PL').format(v)
}

function changePct(a: number, b: number | null): number | null {
  if (b === null || b === 0) return null
  return ((a - b) / Math.abs(b)) * 100
}

export function ReportView({
  def, res, currency, dateFormat, compact, onRowClick,
}: {
  def: ReportDef
  res: ReportResult
  currency: string
  dateFormat: DateFormat
  compact?: boolean
  onRowClick?: (r: ReportRow) => void
}) {
  const nav = useNavigate()
  const hasB = res.rangeB !== null
  const tick = res.isMoney ? compactTick(currency) : (v: number) => String(v)
  const data = res.rows.map((r, i) => ({ ...r, fill: rowColor(r, i, def) }))
  const fmt = (v: number) => fmtValue(v, res.isMoney, currency)
  const labelA = `${formatDate(res.rangeA.from, dateFormat)} – ${formatDate(res.rangeA.to, dateFormat)}`
  const labelB = res.rangeB ? `${formatDate(res.rangeB.from, dateFormat)} – ${formatDate(res.rangeB.to, dateFormat)}` : ''
  const height = compact ? 180 : def.chart === 'hbar' ? Math.max(200, Math.min(900, data.length * (hasB ? 34 : 26) + 40)) : 280
  const showLabels = def.showValues && data.length <= (compact ? 8 : 14)
  const interval = data.length > 16 ? Math.ceil(data.length / 10) - 1 : 0

  function open(r: ReportRow) {
    if (onRowClick) return onRowClick(r)
    if (r.key === '__rest' || r.key === '__none') return
    const g = def.groupBy
    const range = res.rangeA
    if (g === 'category' || g === 'rootCategory') nav(txLink({ range, cat: r.key, type: def.metric === 'income' ? 'income' : def.metric === 'expense' || def.metric === 'avgExpense' ? 'expense' : undefined }))
    else if (g === 'account') nav(txLink({ range, acc: r.key }))
    else if (g === 'title') nav(txLink({ range, q: r.label }))
    else if (g === 'month') nav(txLink({ range: monthRange(r.key) }))
    else if (g === 'day') nav(txLink({ range: { from: r.key, to: r.key } }))
    else if (g === 'week') nav(txLink({ range: rangeFor('week', r.key) }))
  }

  const tooltip = (
    <Tooltip
      cursor={def.chart === 'line' || def.chart === 'area' ? { stroke: 'var(--text-3)', strokeWidth: 1 } : { fill: 'var(--surface-2)', opacity: 0.6 }}
      content={({ active, payload }) => {
        if (!active || !payload?.length) return null
        const p = payload[0].payload as ReportRow
        const ch = changePct(p.a, p.b)
        return (
          <div className="chart-tooltip">
            <div className="t">{p.label}</div>
            <div className="row between" style={{ gap: 16 }}>
              <span>{hasB ? 'Okres A' : 'Wartość'}</span>
              <b className="amount">{fmt(p.a)}</b>
            </div>
            {hasB && p.b !== null && (
              <div className="row between" style={{ gap: 16 }}>
                <span>Okres B{p.labelB ? ` (${p.labelB})` : ''}</span>
                <b className="amount">{fmt(p.b)}</b>
              </div>
            )}
            {ch !== null && <div className="tiny muted">Zmiana: {ch > 0 ? '+' : ''}{formatPercent(ch, 1)}</div>}
            <div className="tiny muted">Operacji: {p.countA}{hasB ? ` / ${p.countB}` : ''}</div>
          </div>
        )
      }}
    />
  )

  const avgLine = def.showAverage && res.rows.length > 1 && def.chart !== 'pie' && def.chart !== 'table' && !def.cumulative
    ? <ReferenceLine {...(def.chart === 'hbar' ? { x: res.avgA } : { y: res.avgA })} stroke="var(--text-2)" strokeDasharray="4 4" label={compact ? undefined : { value: `średnio ${fmt(res.avgA)}`, fill: 'var(--text-2)', fontSize: 11, position: def.chart === 'hbar' ? 'top' : 'insideTopRight' }} />
    : null

  let chart: React.ReactNode = null
  if (data.length === 0) {
    chart = <p className="muted small" style={{ margin: '12px 0' }}>Brak danych w wybranym okresie i filtrach.</p>
  } else if (def.chart === 'bar') {
    chart = (
      <BarChart data={data} margin={{ top: showLabels ? 18 : 6, right: 4, bottom: 0, left: 0 }} barGap={2} barCategoryGap="22%">
        <CartesianGrid vertical={false} stroke="var(--grid)" />
        <XAxis dataKey="label" {...axisProps} interval={interval} minTickGap={4} />
        <YAxis {...axisProps} width={48} tickFormatter={tick} />
        {tooltip}
        {avgLine}
        <Bar dataKey="a" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} cursor="pointer" onClick={(d: unknown) => open((d as { payload: ReportRow }).payload)}>
          {data.map((r) => <Cell key={r.key} fill={r.fill} />)}
          {showLabels && !hasB && <LabelList dataKey="a" position="top" formatter={(v: unknown) => tick(Number(v))} style={{ fill: 'var(--text-2)', fontSize: 10.5 }} />}
        </Bar>
        {hasB && (
          <Bar dataKey="b" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false}>
            {data.map((r) => <Cell key={r.key} fill={r.fill} fillOpacity={0.45} />)}
          </Bar>
        )}
      </BarChart>
    )
  } else if (def.chart === 'hbar') {
    chart = (
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: showLabels ? 56 : 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="20%">
        <CartesianGrid horizontal={false} stroke="var(--grid)" />
        <XAxis type="number" {...axisProps} tickFormatter={tick} />
        <YAxis type="category" dataKey="label" {...axisProps} width={compact ? 90 : 130} interval={0} tickFormatter={(v: string) => (v.length > 20 ? `${v.slice(0, 19)}…` : v)} />
        {tooltip}
        {avgLine}
        <Bar dataKey="a" radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false} cursor="pointer" onClick={(d: unknown) => open((d as { payload: ReportRow }).payload)}>
          {data.map((r) => <Cell key={r.key} fill={r.fill} />)}
          {showLabels && <LabelList dataKey="a" position="right" formatter={(v: unknown) => tick(Number(v))} style={{ fill: 'var(--text-2)', fontSize: 10.5 }} />}
        </Bar>
        {hasB && (
          <Bar dataKey="b" radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}>
            {data.map((r) => <Cell key={r.key} fill={r.fill} fillOpacity={0.45} />)}
          </Bar>
        )}
      </BarChart>
    )
  } else if (def.chart === 'line' || def.chart === 'area') {
    const Chart = def.chart === 'line' ? LineChart : AreaChart
    chart = (
      <Chart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--grid)" />
        <XAxis dataKey="label" {...axisProps} interval={interval} minTickGap={4} />
        <YAxis {...axisProps} width={48} tickFormatter={tick} />
        {tooltip}
        {avgLine}
        {def.chart === 'line' ? (
          <>
            <Line type="monotone" dataKey="a" stroke={def.color} strokeWidth={2} dot={data.length <= 31 ? { r: 3, fill: def.color, stroke: 'var(--surface)', strokeWidth: 2 } : false} isAnimationActive={false} activeDot={{ r: 5, stroke: 'var(--surface)', strokeWidth: 2 }} />
            {hasB && <Line type="monotone" dataKey="b" stroke={B_COLOR} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
          </>
        ) : (
          <>
            {hasB && <Area type="monotone" dataKey="b" stroke={B_COLOR} strokeWidth={2} strokeDasharray="5 4" fill={B_COLOR} fillOpacity={0.06} isAnimationActive={false} />}
            <Area type="monotone" dataKey="a" stroke={def.color} strokeWidth={2} fill={def.color} fillOpacity={0.12} isAnimationActive={false} activeDot={{ r: 5, stroke: 'var(--surface)', strokeWidth: 2 }} />
          </>
        )}
      </Chart>
    )
  } else if (def.chart === 'pie') {
    const positive = data.filter((r) => r.a > 0)
    chart = positive.length ? (
      <PieChart>
        {tooltip}
        <Pie data={positive} dataKey="a" nameKey="label" innerRadius="55%" outerRadius="88%" paddingAngle={1} stroke="var(--surface)" strokeWidth={2} isAnimationActive={false} onClick={(d: unknown) => open(d as ReportRow)}>
          {positive.map((r) => <Cell key={r.key} fill={r.fill} cursor="pointer" />)}
        </Pie>
      </PieChart>
    ) : <p className="muted small">Wykres kołowy wymaga wartości dodatnich.</p>
  }

  const change = res.totalB !== null ? changePct(res.totalA, res.totalB) : null
  const total = Math.abs(res.rows.reduce((s, r) => s + (r.key === '__rest' && def.metric === 'avgExpense' ? 0 : r.a), 0)) || 1

  return (
    <div className="stack-sm report-view" data-testid="report-view">
      <div className="report-kpis">
        <div>
          <div className="tiny muted">{hasB ? 'Okres A' : 'Razem'} · {labelA}</div>
          <div className="kpi" data-testid="report-total">{fmt(res.totalA)}</div>
        </div>
        {hasB && (
          <div>
            <div className="tiny muted">Okres B · {labelB}</div>
            <div className="kpi muted">{fmt(res.totalB ?? 0)}</div>
          </div>
        )}
        {change !== null && (
          <div>
            <div className="tiny muted">Zmiana</div>
            <div className={`kpi ${change === 0 ? '' : (def.metric === 'income' || def.metric === 'net') === change > 0 ? 'pos' : 'neg'}`}>
              {change > 0 ? '▲' : change < 0 ? '▼' : ''} {formatPercent(Math.abs(change), 1)}
            </div>
          </div>
        )}
        {!compact && (
          <div>
            <div className="tiny muted">Średnio na {isTimeGroup(def.groupBy) ? 'okres' : 'grupę'}</div>
            <div className="kpi muted">{fmt(res.avgA)}</div>
          </div>
        )}
      </div>
      <IndicatorCards items={res.indicators} hasB={hasB} currency={currency} compact={compact} color={def.color} />
      {hasB && def.chart !== 'pie' && def.chart !== 'table' && data.length > 0 && (
        <div className="legend">
          {def.chart === 'line' || def.chart === 'area' ? (
            <>
              <span><i style={{ background: def.color }} />Okres A</span>
              <span><i style={{ background: B_COLOR }} />Okres B (przerywana)</span>
            </>
          ) : (
            <>
              <span><i style={{ background: isTimeGroup(def.groupBy) || def.groupBy === 'none' ? def.color : 'var(--text-2)' }} />Okres A (pełny kolor)</span>
              <span><i style={{ background: isTimeGroup(def.groupBy) || def.groupBy === 'none' ? def.color : 'var(--text-2)', opacity: 0.45 }} />Okres B (jaśniejszy)</span>
            </>
          )}
        </div>
      )}
      {def.chart !== 'table' && chart && (
        <div style={{ width: '100%', height }} role="img" aria-label={`Wykres: ${def.name}`}>
          {data.length ? <ResponsiveContainer width="100%" height="100%">{chart as React.ReactElement}</ResponsiveContainer> : chart}
        </div>
      )}
      {(!compact || def.chart === 'table') && data.length > 0 && (
        <details open={def.chart === 'table' || data.length <= 12}>
          <summary className="small muted" style={{ cursor: 'pointer' }}>Tabela ({data.length})</summary>
          <div style={{ overflowX: 'auto' }}>
            <table className="rtable" data-testid="report-table">
              <thead>
                <tr>
                  <th>Grupa</th>
                  <th>{hasB ? 'Okres A' : 'Wartość'}</th>
                  {!res.timeBased && def.metric !== 'avgExpense' && def.metric !== 'net' && <th>Udział</th>}
                  {hasB && <th>Okres B</th>}
                  {hasB && <th>Zmiana</th>}
                  <th>Operacji</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r) => {
                  const ch = changePct(r.a, r.b)
                  return (
                    <tr key={r.key} onClick={() => open(r)} style={{ cursor: 'pointer' }}>
                      <th><span className="dot" style={{ background: r.fill }} /> {r.label}{r.labelB && hasB ? <span className="tiny faint"> / {r.labelB}</span> : null}</th>
                      <td>{fmt(r.a)}</td>
                      {!res.timeBased && def.metric !== 'avgExpense' && def.metric !== 'net' && <td className="muted">{formatPercent((Math.abs(r.a) / total) * 100, 1)}</td>}
                      {hasB && <td className="muted">{r.b === null ? '—' : fmt(r.b)}</td>}
                      {hasB && (
                        <td className={`chg ${ch === null || ch === 0 ? '' : (def.metric === 'income' || def.metric === 'net') === ch > 0 ? 'pos' : 'neg'}`}>
                          {ch === null ? '—' : `${ch > 0 ? '+' : ''}${formatPercent(ch, 0)}`}
                        </td>
                      )}
                      <td className="muted">{r.countA}{hasB ? ` / ${r.countB}` : ''}</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th>Razem</th>
                  <td>{fmt(res.totalA)}</td>
                  {!res.timeBased && def.metric !== 'avgExpense' && def.metric !== 'net' && <td />}
                  {hasB && <td>{fmt(res.totalB ?? 0)}</td>}
                  {hasB && <td />}
                  <td>{res.countA}{hasB ? ` / ${res.countB}` : ''}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </details>
      )}
    </div>
  )
}
