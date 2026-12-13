/**
 * Szybkie dodawanie z szablonów: dotknięcie kafelka dodaje operację od razu (z możliwością cofnięcia),
 * ołówek otwiera formularz z wypełnionymi danymi (np. aby zmienić kwotę).
 */
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeftRight, Pencil, Plus, Zap } from 'lucide-react'
import type { Template } from '../db/types'
import { deleteRecord, saveRecord, saveTransaction } from '../db/repo'
import { useData } from '../state/data'
import { getLastAccount, setLastAccount } from '../state/prefs'
import { nowTime, todayISO } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { sortTemplatesByUsage, suggestTemplates, templateUsage } from '../lib/automation'
import { templateToDraft, templateToInitial } from '../lib/templates'
import { useTxEditor } from './TxEditor'
import { CatIcon, errorMessage, useToast } from './ui'

export function useTemplateActions() {
  const { accounts } = useData()
  const { openNew } = useTxEditor()
  const toast = useToast()

  function openForm(tpl: Template) {
    openNew(templateToInitial(tpl, accounts, getLastAccount()))
  }

  async function addNow(tpl: Template) {
    const draft = templateToDraft(tpl, accounts, getLastAccount(), todayISO(), nowTime())
    if (!draft) return openForm(tpl)
    try {
      const saved = await saveTransaction(draft)
      setLastAccount(saved.accountId)
      toast(`Dodano: ${tpl.name}`, {
        action: { label: 'Cofnij', onClick: () => void deleteRecord('transactions', saved.id) },
      })
    } catch (e) {
      toast(errorMessage(e))
      openForm(tpl)
    }
  }

  return { openForm, addNow }
}

export function TemplateIcon({ tpl, size = 40 }: { tpl: Template; size?: number }) {
  const { categoriesById } = useData()
  if (tpl.type === 'transfer')
    return (
      <span className="cat-icon" style={{ width: size, height: size, background: 'var(--accent)' }}>
        <ArrowLeftRight size={Math.round(size * 0.48)} />
      </span>
    )
  const c = tpl.categoryId ? categoriesById.get(tpl.categoryId) : undefined
  return <CatIcon icon={c?.icon ?? 'circle-help'} color={c?.color ?? '#64748b'} size={size} />
}

export function QuickAddCard({ className = '' }: { className?: string }) {
  const { templates, transactions, accountsById, fx } = useData()
  const { openForm, addNow } = useTemplateActions()
  const toast = useToast()
  const today = todayISO()
  const sorted = useMemo(
    () => sortTemplatesByUsage(templates, templateUsage(templates, transactions, today)).slice(0, 12),
    [templates, transactions, today],
  )
  const suggestions = useMemo(
    () => (templates.length < 4 ? suggestTemplates(transactions, templates, today).slice(0, 4) : []),
    [templates, transactions, today],
  )

  if (!sorted.length && !suggestions.length) return null

  return (
    <div className={`card ${className}`} data-testid="quick-add">
      <div className="card-head">
        <h2>
          <Zap size={16} className="accent" style={{ verticalAlign: -2 }} /> Szybkie dodawanie
        </h2>
        <Link className="link" to="/szablony">{sorted.length ? 'Zarządzaj' : 'Szablony'}</Link>
      </div>
      {sorted.length > 0 && (
        <div className="tpl-grid">
          {sorted.map((tpl) => {
            const cur = accountsById.get(tpl.accountId ?? '')?.currency ?? fx.baseCurrency
            return (
              <div key={tpl.id} className="tpl-tile">
                <button
                  type="button"
                  className="tpl-main"
                  onClick={() => void addNow(tpl)}
                  title={tpl.amount ? `Dodaj od razu: ${tpl.name}` : `Dodaj: ${tpl.name}`}
                  data-testid="tpl-tile"
                >
                  <TemplateIcon tpl={tpl} size={36} />
                  <span className="tpl-text">
                    <span className="ellipsis tpl-name">{tpl.name}</span>
                    <span className={`tiny ${tpl.type === 'income' ? 'pos' : tpl.type === 'expense' ? 'neg' : 'muted'}`}>
                      {tpl.amount != null ? formatMoney(tpl.amount, cur) : 'podaj kwotę'}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-btn tpl-edit"
                  onClick={() => openForm(tpl)}
                  aria-label={`Zmień kwotę i dodaj: ${tpl.name}`}
                  title="Zmień kwotę i dodaj"
                >
                  <Pencil size={15} />
                </button>
              </div>
            )
          })}
        </div>
      )}
      {suggestions.length > 0 && (
        <div className="stack-sm" style={{ marginTop: sorted.length ? 12 : 0 }}>
          <span className="small muted">Często wpisujesz te operacje – zrób z nich szablony:</span>
          <div className="chips">
            {suggestions.map((sg) => (
              <button
                key={`${sg.type}|${sg.title}`}
                type="button"
                className="chip ghost-chip"
                onClick={async () => {
                  await saveRecord('templates', {
                    name: sg.title.slice(0, 60),
                    type: sg.type,
                    amount: sg.amount,
                    accountId: sg.accountId,
                    toAccountId: sg.toAccountId,
                    categoryId: sg.type === 'transfer' ? null : sg.categoryId,
                    title: sg.title,
                    note: '',
                    tags: [],
                    sortOrder: templates.length,
                  })
                  toast(`Dodano szablon „${sg.title.slice(0, 40)}”`)
                }}
              >
                <Plus size={14} /> {sg.title} · {formatMoney(sg.amount, accountsById.get(sg.accountId)?.currency ?? fx.baseCurrency)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
