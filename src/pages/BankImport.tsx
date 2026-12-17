import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { FileUp } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { categoryLabel } from '../components/CategoryPicker'
import { errorMessage, Field, Switch, useConfirm, useToast } from '../components/ui'
import { useData } from '../state/data'
import { getLastAccount } from '../state/prefs'
import type { Transaction } from '../db/types'
import { putMany } from '../db/repo'
import { createSnapshot } from '../db/backup'
import { buildImportRows, guessMapping, parseDelimited, type ColumnMapping } from '../lib/bankCsv'
import { validateRecord } from '../lib/validation'
import { formatDate } from '../lib/dates'
import { formatMoney } from '../lib/money'

const MAX_FILE = 5 * 1024 * 1024

export default function BankImport() {
  const { accounts, transactions, rules, categoriesById, settings } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const fileRef = useRef<HTMLInputElement>(null)
  const active = accounts.filter((a) => !a.archived)
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState('')
  const [accountId, setAccountId] = useState(getLastAccount() && active.some((a) => a.id === getLastAccount()) ? getLastAccount()! : active[0]?.id ?? '')
  const [hasHeader, setHasHeader] = useState(true)
  const [invert, setInvert] = useState(false)
  const [skipDuplicates, setSkipDuplicates] = useState(true)
  const [mapping, setMapping] = useState<ColumnMapping | null>(null)
  const [busy, setBusy] = useState(false)

  const rows = useMemo(() => (text ? parseDelimited(text) : []), [text])
  // Banki często dodają kilka wierszy informacyjnych przed tabelą – pomijamy wiersze z mniejszą liczbą kolumn.
  const table = useMemo(() => {
    if (!rows.length) return []
    const counts = new Map<number, number>()
    for (const r of rows) counts.set(r.length, (counts.get(r.length) ?? 0) + 1)
    const width = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0]
    const first = rows.findIndex((r) => r.length === width)
    return rows.slice(first).filter((r) => r.length >= Math.min(width, 2))
  }, [rows])
  const header = table[0] ?? []
  const effMapping = mapping ?? (header.length ? guessMapping(header) : null)
  const acc = accounts.find((a) => a.id === accountId)

  const built = useMemo(() => {
    if (!effMapping || !accountId) return []
    return buildImportRows(table, effMapping, { accountId, hasHeader, invert, rules, history: transactions, existing: transactions })
  }, [table, effMapping, accountId, hasHeader, invert, rules, transactions])
  const valid = built.filter((r) => !r.error)
  const toImport = valid.filter((r) => !(skipDuplicates && r.duplicate))
  const errors = built.filter((r) => r.error)
  const dups = valid.filter((r) => r.duplicate)

  async function onFile(f: File | undefined) {
    if (!f) return
    if (f.size > MAX_FILE) return toast('Plik jest za duży (maks. 5 MB).', { kind: 'error' })
    const buf = await f.arrayBuffer()
    // Część banków eksportuje w Windows-1250 – jeśli UTF-8 daje znaki zastępcze, próbujemy cp1250.
    let s = new TextDecoder('utf-8').decode(buf)
    if (s.includes('�')) {
      try {
        s = new TextDecoder('windows-1250').decode(buf)
      } catch {
        /* zostaje UTF-8 */
      }
    }
    setText(s)
    setFileName(f.name)
    setMapping(null)
  }

  function setCol(key: 'date' | 'amount', v: number) {
    if (!effMapping) return
    setMapping({ ...effMapping, [key]: v, ...(key === 'amount' ? { debit: undefined, credit: undefined } : {}) })
  }

  async function doImport() {
    if (!toImport.length) return
    const ok = await confirm({
      title: `Zaimportować ${toImport.length} operacji?`,
      message: `Konto: ${acc?.name}. Przed importem tworzona jest kopia zapasowa. Operacje dostaną oznaczenie #import.`,
      confirmLabel: 'Importuj',
    })
    if (!ok) return
    setBusy(true)
    try {
      await createSnapshot('Przed importem wyciągu bankowego')
      const now = Date.now()
      const records: Transaction[] = []
      for (const r of toImport) {
        const rec = {
          id: r.id,
          createdAt: now,
          updatedAt: now,
          deleted: 0 as const,
          type: r.type,
          amount: r.amount,
          accountId,
          toAccountId: null,
          toAmount: null,
          categoryId: r.categoryId && categoriesById.has(r.categoryId) ? r.categoryId : null,
          date: r.date!,
          time: null,
          title: r.title,
          note: '',
          tags: [...new Set(['import', ...r.tags])].slice(0, 20),
          recurringId: null,
        }
        const res = validateRecord('transactions', rec)
        if (res.ok) records.push(res.value)
      }
      await putMany('transactions', records, { source: 'import' })
      toast(`Zaimportowano ${records.length} operacji`)
      setText('')
      setFileName('')
      setMapping(null)
    } catch (e) {
      toast(errorMessage(e), { kind: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const colOptions = header.map((h, i) => (
    <option key={i} value={i}>
      {i + 1}. {hasHeader ? h || '(bez nazwy)' : `kolumna ${i + 1}`}
    </option>
  ))

  return (
    <>
      <PageHeader title="Import wyciągu z banku" />
      <div className="card stack">
        <p className="small muted" style={{ margin: 0 }}>
          Pobierz w bankowości internetowej historię rachunku w formacie <b>CSV</b> i wskaż plik. Plik jest przetwarzany
          wyłącznie na tym urządzeniu. Kategorie są dobierane automatycznie według <Link to="/reguly">reguł</Link> i
          wcześniejszych operacji. Ponowny import tego samego pliku nie tworzy kopii.
        </p>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="btn" type="button" onClick={() => fileRef.current?.click()}>
            <FileUp size={17} /> Wybierz plik CSV
          </button>
          {fileName && <span className="small muted ellipsis">{fileName}</span>}
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            hidden
            onChange={(e) => {
              void onFile(e.target.files?.[0])
              e.target.value = ''
            }}
            data-testid="bank-file"
          />
        </div>
        <Field label="Konto, na które trafią operacje">
          <select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)} data-testid="bank-account">
            {active.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
        </Field>
      </div>

      {table.length > 0 && effMapping && (
        <div className="card stack" style={{ marginTop: 14 }}>
          <div className="card-head"><h2>Kolumny</h2></div>
          <div className="form-grid">
            <Field label="Data">
              <select className="input" value={effMapping.date} onChange={(e) => setCol('date', +e.target.value)}>{colOptions}</select>
            </Field>
            <Field label="Kwota (ze znakiem)">
              <select className="input" value={effMapping.amount} onChange={(e) => setCol('amount', +e.target.value)}>
                {effMapping.amount < 0 && <option value={-1}>Osobne kolumny obciążeń i uznań</option>}
                {colOptions}
              </select>
            </Field>
          </div>
          <div className="field">
            <span>Opis (można wybrać kilka – zostaną połączone)</span>
            <div className="chips">
              {header.map((h, i) => {
                const on = effMapping.title.includes(i)
                return (
                  <button
                    key={i}
                    type="button"
                    className={`chip ${on ? 'on' : ''}`}
                    onClick={() =>
                      setMapping({
                        ...effMapping,
                        title: on ? effMapping.title.filter((x) => x !== i) : [...effMapping.title, i],
                      })
                    }
                  >
                    {hasHeader ? h || `kolumna ${i + 1}` : `kolumna ${i + 1}`}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="row between">
            <span className="small">Pierwszy wiersz to nagłówki</span>
            <Switch checked={hasHeader} onChange={setHasHeader} label="Pierwszy wiersz to nagłówki" />
          </div>
          <div className="row between">
            <span className="small">Odwróć znak kwot (gdy wydatki są dodatnie)</span>
            <Switch checked={invert} onChange={setInvert} label="Odwróć znak kwot (gdy wydatki są dodatnie)" />
          </div>
          <div className="row between">
            <span className="small">Pomiń operacje, które już są w aplikacji</span>
            <Switch checked={skipDuplicates} onChange={setSkipDuplicates} label="Pomiń operacje, które już są w aplikacji" />
          </div>
        </div>
      )}

      {built.length > 0 && (
        <div className="card stack" style={{ marginTop: 14 }}>
          <div className="card-head">
            <h2>Podgląd</h2>
          </div>
          <div className="small">
            Do importu: <b data-testid="bank-count">{toImport.length}</b> · możliwe duplikaty: {dups.length} · błędne wiersze: {errors.length}
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Data</th><th>Opis</th><th>Kategoria</th><th style={{ textAlign: 'right' }}>Kwota</th></tr>
              </thead>
              <tbody>
                {built.slice(0, 100).map((r) => (
                  <tr key={r.line} style={r.error || (skipDuplicates && r.duplicate) ? { opacity: 0.5 } : undefined}>
                    <td>{r.date ? formatDate(r.date, settings.dateFormat) : '—'}</td>
                    <td className="ellipsis" style={{ maxWidth: 260 }}>
                      {r.error ? <span className="neg">wiersz {r.line}: {r.error}</span> : r.title || <span className="faint">(brak opisu)</span>}
                      {r.duplicate && !r.error && <span className="tiny faint"> · już istnieje</span>}
                    </td>
                    <td className="small muted">{r.error ? '' : categoryLabel(r.categoryId, categoriesById)}</td>
                    <td style={{ textAlign: 'right' }} className={r.type === 'income' ? 'pos' : 'neg'}>
                      {r.signed != null ? formatMoney(r.signed, acc?.currency ?? 'PLN', { sign: 'always' }) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {built.length > 100 && <span className="tiny muted">Pokazano 100 z {built.length} wierszy.</span>}
          <button className="btn primary" type="button" disabled={!toImport.length || busy} onClick={() => void doImport()} data-testid="bank-import">
            Importuj {toImport.length} operacji
          </button>
        </div>
      )}
    </>
  )
}
