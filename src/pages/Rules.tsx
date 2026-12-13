import { useMemo, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, Wand2 } from 'lucide-react'
import { PageHeader } from '../components/Layout'
import { CategoryPicker, categoryLabel } from '../components/CategoryPicker'
import { Empty, errorMessage, Field, Modal, Segmented, Switch, useConfirm, useToast } from '../components/ui'
import { useData } from '../state/data'
import type { CategoryKind, Rule, RuleMatch, Transaction } from '../db/types'
import { db } from '../db/db'
import { deleteRecord, putMany, saveRecord } from '../db/repo'
import { createSnapshot } from '../db/backup'
import { findRule, ruleMatches } from '../lib/automation'

export const MATCH_LABELS: Record<RuleMatch, string> = {
  contains: 'zawiera',
  startsWith: 'zaczyna się od',
  equals: 'jest równy',
}

/** Operacje bez kategorii, którym reguły mogą przypisać kategorię. */
export function uncategorizedMatches(txs: Transaction[], rules: Rule[]): { tx: Transaction; rule: Rule }[] {
  const out: { tx: Transaction; rule: Rule }[] = []
  for (const t of txs) {
    if (t.type === 'transfer' || t.categoryId || !t.title.trim()) continue
    const rule = findRule(rules, t.title, t.type)
    if (rule) out.push({ tx: t, rule })
  }
  return out
}

export default function RulesPage() {
  const { rules, transactions, categoriesById } = useData()
  const [form, setForm] = useState<{ rule?: Rule } | null>(null)
  const confirm = useConfirm()
  const toast = useToast()
  const pending = useMemo(() => uncategorizedMatches(transactions, rules), [transactions, rules])

  function strip(r: Rule) {
    const { createdAt: _c, updatedAt: _u, deleted: _d, dirty: _x, ...rest } = r
    return rest
  }

  async function move(r: Rule, dir: -1 | 1) {
    const list = [...rules]
    const i = list.findIndex((x) => x.id === r.id)
    const j = i + dir
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    for (let k = 0; k < list.length; k++) if (list[k].sortOrder !== k) await saveRecord('rules', { ...strip(list[k]), sortOrder: k })
  }

  async function applyToExisting() {
    const ok = await confirm({
      title: `Przypisać kategorie ${pending.length} operacjom?`,
      message: 'Dotyczy tylko operacji bez kategorii, których tytuł pasuje do reguły. Przed zmianą tworzona jest kopia zapasowa.',
      confirmLabel: 'Przypisz',
    })
    if (!ok) return
    await createSnapshot('Przed zastosowaniem reguł')
    const now = Date.now()
    const updated: Transaction[] = []
    for (const { tx, rule } of pending) {
      const cur = await db.transactions.get(tx.id)
      if (!cur || cur.deleted === 1 || cur.categoryId) continue
      updated.push({
        ...cur,
        categoryId: rule.categoryId,
        tags: [...new Set([...cur.tags, ...rule.tags])].slice(0, 20),
        updatedAt: Math.max(now, cur.updatedAt + 1),
      })
    }
    await putMany('transactions', updated)
    toast(`Przypisano kategorie: ${updated.length}`)
  }

  return (
    <>
      <PageHeader
        title="Reguły kategoryzacji"
        actions={
          <button className="btn primary sm" type="button" onClick={() => setForm({})} data-testid="rule-new">
            <Plus size={16} /> Nowa
          </button>
        }
      />
      <p className="muted small" style={{ marginTop: 0 }}>
        Gdy wpisujesz tytuł operacji, aplikacja sama dobiera kategorię: najpierw według reguł (kolejność = priorytet),
        a jeśli żadna nie pasuje – według kategorii, którą miała wcześniej operacja o takim samym tytule. Reguły działają
        też przy imporcie wyciągu z banku. Wielkość liter i polskie znaki nie mają znaczenia.
      </p>

      {pending.length > 0 && (
        <div className="banner row between" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span className="small">
            <b>{pending.length}</b> operacji bez kategorii pasuje do Twoich reguł.
          </span>
          <button className="btn sm primary" type="button" onClick={() => void applyToExisting()}>
            <Wand2 size={15} /> Przypisz kategorie
          </button>
        </div>
      )}

      {rules.length === 0 ? (
        <div className="card">
          <Empty icon={<Wand2 size={28} />} title="Brak reguł">
            <span className="small">Np. „tytuł zawiera <b>bus</b> → Transport”, „zawiera <b>biedronka</b> → Artykuły spożywcze”.</span>
            <button className="btn sm primary" type="button" onClick={() => setForm({})}>Dodaj regułę</button>
          </Empty>
        </div>
      ) : (
        <div className="card flush list">
          {rules.map((r, i) => (
            <div key={r.id} className="list-item" data-testid="rule-row" style={r.enabled ? undefined : { opacity: 0.55 }}>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="title ellipsis">
                  Tytuł {MATCH_LABELS[r.match]} „{r.pattern}”
                </div>
                <div className="tiny muted ellipsis">
                  {r.kind === 'expense' ? 'Wydatek' : 'Przychód'} → {categoryLabel(r.categoryId, categoriesById)}
                  {r.tags.length ? ` · ${r.tags.map((t) => `#${t}`).join(' ')}` : ''}
                </div>
              </div>
              <Switch
                checked={r.enabled}
                label={r.enabled ? 'Wyłącz regułę' : 'Włącz regułę'}
                onChange={(v) => void saveRecord('rules', { ...strip(r), enabled: v })}
              />
              <div className="row" style={{ gap: 2 }}>
                <button className="icon-btn" type="button" onClick={() => void move(r, -1)} disabled={i === 0} aria-label="Wyższy priorytet">
                  <ArrowUp size={16} />
                </button>
                <button className="icon-btn" type="button" onClick={() => void move(r, 1)} disabled={i === rules.length - 1} aria-label="Niższy priorytet">
                  <ArrowDown size={16} />
                </button>
                <button className="icon-btn" type="button" onClick={() => setForm({ rule: r })} aria-label="Edytuj regułę">
                  <Pencil size={16} />
                </button>
                <button
                  className="icon-btn"
                  type="button"
                  aria-label="Usuń regułę"
                  onClick={async () => {
                    if (await confirm({ title: 'Usunąć regułę?', message: 'Kategorie już przypisanych operacji się nie zmienią.', confirmLabel: 'Usuń', danger: true })) {
                      await deleteRecord('rules', r.id)
                    }
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {form && <RuleForm rule={form.rule} onClose={() => setForm(null)} />}
    </>
  )
}

export function RuleForm({ rule, preset, onClose }: { rule?: Rule; preset?: Partial<Rule>; onClose: () => void }) {
  const { rules, categories, transactions } = useData()
  const toast = useToast()
  const src = rule ?? preset ?? {}
  const [pattern, setPattern] = useState(src.pattern ?? '')
  const [match, setMatch] = useState<RuleMatch>(src.match ?? 'contains')
  const [kind, setKind] = useState<CategoryKind>(src.kind ?? 'expense')
  const [categoryId, setCategoryId] = useState<string | null>(src.categoryId ?? null)
  const [tagsText, setTagsText] = useState((src.tags ?? []).join(', '))
  const [error, setError] = useState<string | null>(null)
  const preview = useMemo(() => {
    if (pattern.trim().length < 2) return []
    return transactions.filter((t) => t.type === kind && ruleMatches({ pattern, match }, t.title))
  }, [pattern, match, kind, transactions])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!categoryId) return setError('Wybierz kategorię.')
    try {
      await saveRecord('rules', {
        id: rule?.id,
        pattern: pattern.trim(),
        match,
        kind,
        categoryId,
        tags: tagsText.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10),
        enabled: rule?.enabled ?? true,
        sortOrder: rule?.sortOrder ?? rules.length,
      })
      toast(rule ? 'Zapisano regułę' : 'Dodano regułę')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <Modal
      title={rule ? 'Edytuj regułę' : 'Nowa reguła'}
      onClose={onClose}
      footer={<button className="btn primary" type="submit" form="rule-form" data-testid="rule-save">Zapisz</button>}
    >
      <form id="rule-form" className="stack" onSubmit={submit} noValidate>
        <Segmented
          value={kind}
          onChange={(k) => {
            setKind(k)
            setCategoryId(null)
          }}
          options={[
            { value: 'expense', label: 'Wydatek' },
            { value: 'income', label: 'Przychód' },
          ]}
        />
        <div className="form-grid">
          <Field label="Tytuł operacji">
            <select className="input" value={match} onChange={(e) => setMatch(e.target.value as RuleMatch)}>
              {(Object.keys(MATCH_LABELS) as RuleMatch[]).map((m) => <option key={m} value={m}>{MATCH_LABELS[m]}</option>)}
            </select>
          </Field>
          <Field label="Tekst">
            <input className="input" value={pattern} maxLength={80} onChange={(e) => setPattern(e.target.value)} placeholder="np. bus" data-autofocus data-testid="rule-pattern" />
          </Field>
        </div>
        <span className="small muted">Kategoria</span>
        <CategoryPicker kind={kind} value={categoryId} onChange={setCategoryId} categories={categories} />
        <Field label="Dopisz oznaczenia (opcjonalnie, oddzielone przecinkami)">
          <input className="input" value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="np. dojazdy" />
        </Field>
        {pattern.trim().length >= 2 && (
          <div className="tiny muted">
            Pasuje do {preview.length} istniejących operacji
            {preview.length > 0 && `, np.: ${[...new Set(preview.map((t) => t.title.trim()))].slice(0, 3).join(', ')}`}.
          </div>
        )}
        {error && <div className="error-box" role="alert">{error}</div>}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
