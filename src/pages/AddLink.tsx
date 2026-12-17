/**
 * Głębokie linki do szybkiego dodawania – używane przez skróty aplikacji (Android / Windows),
 * zakładki i aplikację Skróty: #/dodaj?typ=wydatek|przychod|przelew, #/dodaj?szablon=ID, #/dodaj?szybki=1.
 */
import { useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTxEditor } from '../components/TxEditor'
import { openPalette } from '../components/CommandPalette'
import { useData } from '../state/data'
import { getLastAccount } from '../state/prefs'
import { templateToInitial } from '../lib/templates'
import { todayISO } from '../lib/dates'

const TYPES = { wydatek: 'expense', przychod: 'income', 'przychód': 'income', przelew: 'transfer' } as const

export default function AddLink() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const { openNew } = useTxEditor()
  const { templates, accounts } = useData()
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    done.current = true
    const tplId = params.get('szablon')
    const typ = (params.get('typ') ?? 'wydatek').toLowerCase() as keyof typeof TYPES
    const date = params.get('data')
    nav('/', { replace: true })
    if (params.get('szybki')) {
      // Paleta nasłuchuje w układzie strony – otwieramy ją po zamontowaniu.
      setTimeout(openPalette, 0)
      return
    }
    const tpl = tplId ? templates.find((t) => t.id === tplId) : undefined
    if (tpl) {
      openNew(templateToInitial(tpl, accounts, getLastAccount()))
      return
    }
    openNew({ type: TYPES[typ] ?? 'expense', date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayISO() })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}
