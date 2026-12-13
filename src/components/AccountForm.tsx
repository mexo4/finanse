import { useState, type FormEvent } from 'react'
import type { Account, AccountType } from '../db/types'
import { ACCOUNT_TYPE_LABELS } from '../db/types'
import { deleteAccount, saveRecord } from '../db/repo'
import { useData } from '../state/data'
import { CURRENCIES, currencyDecimals, minorToInput, parseAmount } from '../lib/money'
import { COLORS } from '../lib/icons'
import { errorMessage, Field, Modal, Switch, useConfirm, useToast } from './ui'
import { IconPicker } from './IconPicker'

const TYPE_ICON: Record<AccountType, string> = {
  bank: 'landmark', savings: 'piggy-bank', cash: 'banknote', investment: 'chart-line', spending: 'wallet', custom: 'credit-card',
}

export function AccountForm({ account, onClose, onDeleted }: { account?: Account; onClose: () => void; onDeleted?: () => void }) {
  const { accounts, settings } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const [name, setName] = useState(account?.name ?? '')
  const [type, setType] = useState<AccountType>(account?.type ?? 'bank')
  const [currency, setCurrency] = useState(account?.currency ?? settings.baseCurrency)
  const [opening, setOpening] = useState(account ? minorToInput(account.openingBalance, currencyDecimals(account.currency)) : '')
  const [description, setDescription] = useState(account?.description ?? '')
  const [color, setColor] = useState(account?.color ?? COLORS[accounts.length % 8])
  const [icon, setIcon] = useState(account?.icon ?? TYPE_ICON.bank)
  const [includeInTotal, setInclude] = useState(account?.includeInTotal ?? true)
  const [archived, setArchived] = useState(account?.archived ?? false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const openingBalance = opening.trim() === '' ? 0 : parseAmount(opening, currencyDecimals(currency), true)
    if (openingBalance == null) return setError('Nieprawidłowe saldo początkowe (np. 1 250,00 lub -300).')
    try {
      await saveRecord('accounts', {
        id: account?.id,
        name: name.trim(),
        type,
        currency,
        openingBalance,
        description: description.trim(),
        color,
        icon,
        archived,
        includeInTotal,
        sortOrder: account?.sortOrder ?? accounts.length,
      })
      toast(account ? 'Zapisano konto' : 'Utworzono konto')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function remove() {
    if (!account) return
    const ok = await confirm({ title: `Usunąć konto „${account.name}”?`, message: 'Można usunąć tylko konto bez operacji.', confirmLabel: 'Usuń', danger: true })
    if (!ok) return
    try {
      await deleteAccount(account.id)
      toast('Usunięto konto')
      onDeleted?.()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <Modal
      title={account ? 'Edytuj konto' : 'Nowe konto'}
      onClose={onClose}
      footer={
        <>
          {account && <button className="btn danger" type="button" onClick={remove}>Usuń</button>}
          <button className="btn primary" type="submit" form="account-form" data-testid="account-save">Zapisz</button>
        </>
      }
    >
      <form id="account-form" className="stack" onSubmit={submit} noValidate>
        <Field label="Nazwa">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required data-autofocus data-testid="account-name" />
        </Field>
        <div className="form-grid">
          <Field label="Typ">
            <select
              className="input"
              value={type}
              onChange={(e) => {
                const t = e.target.value as AccountType
                if (icon === TYPE_ICON[type]) setIcon(TYPE_ICON[t])
                setType(t)
              }}
            >
              {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Waluta">
            <select className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} – {c.name}</option>)}
            </select>
          </Field>
          <Field label="Saldo początkowe" className="full" hint="Saldo bieżące jest zawsze liczone: saldo początkowe + operacje.">
            <input className="input" inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0,00" data-testid="account-opening" />
          </Field>
        </div>
        <Field label="Opis (opcjonalnie)">
          <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
        </Field>
        <div className="stack-sm">
          <span className="small muted">Kolor i ikona</span>
          <div className="swatches">
            {COLORS.map((c) => (
              <button key={c} type="button" className={color === c ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} aria-label={`Kolor ${c}`} />
            ))}
          </div>
          <IconPicker value={icon} onChange={setIcon} color={color} />
        </div>
        <div className="card flush">
          <div className="setting-row">
            <div className="grow"><div>Wliczaj do salda</div><div className="small muted">Np. wyłącz dla konta maklerskiego lub oszczędności.</div></div>
            <Switch checked={includeInTotal} onChange={setInclude} label="Wliczaj do salda" />
          </div>
          {account && (
            <div className="setting-row">
              <div className="grow"><div>Archiwalne</div><div className="small muted">Ukrywa konto z list wyboru, zachowując historię.</div></div>
              <Switch checked={archived} onChange={setArchived} label="Archiwalne" />
            </div>
          )}
        </div>
        {account && account.currency !== currency && (
          <div className="warn-box">Zmiana waluty nie przelicza istniejących operacji – kwoty zostaną zinterpretowane w nowej walucie.</div>
        )}
        {error && <div className="error-box" role="alert">{error}</div>}
      </form>
    </Modal>
  )
}
