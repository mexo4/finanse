import {
  createContext, useCallback, useContext, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { formatMoney } from '../lib/money'
import { emojiOf, getIcon, isEmojiIcon } from '../lib/icons'

/* ---------------- Kwota ---------------- */

export function Money({
  value, currency = 'PLN', sign, color, className = '', compact,
}: {
  value: number
  currency?: string
  /** 'always' – zawsze ze znakiem; 'auto' – tylko minus */
  sign?: 'always' | 'auto'
  /** auto – zielony dla dodatnich, czerwony dla ujemnych */
  color?: 'auto' | 'pos' | 'neg' | 'none'
  className?: string
  compact?: boolean
}) {
  const cls =
    color === 'pos' ? 'pos' : color === 'neg' ? 'neg' : color === 'auto' ? (value > 0 ? 'pos' : value < 0 ? 'neg' : '') : ''
  return (
    <span className={`amount ${cls} ${className}`}>
      {formatMoney(value, currency, { sign: sign === 'always' ? 'exceptZero' : 'auto', compact })}
    </span>
  )
}

/* ---------------- Ikona kategorii / konta ---------------- */

export function CatIcon({ icon, color, size = 40 }: { icon: string; color: string; size?: number }) {
  if (isEmojiIcon(icon)) {
    return (
      <span className="cat-icon emoji tinted" style={{ width: size, height: size, '--c': color, fontSize: Math.round(size * 0.52) } as CSSProperties} aria-hidden>
        {emojiOf(icon)}
      </span>
    )
  }
  const Icon = getIcon(icon)
  return (
    <span className="cat-icon tinted" style={{ width: size, height: size, '--c': color } as CSSProperties} aria-hidden>
      <Icon size={Math.round(size * 0.5)} strokeWidth={1.9} />
    </span>
  )
}

/* ---------------- Przełączniki ---------------- */

export function Segmented<T extends string>({
  value, options, onChange, className = '', ariaLabel,
}: {
  value: T
  options: { value: T; label: ReactNode; className?: string }[]
  onChange: (v: T) => void
  className?: string
  ariaLabel?: string
}) {
  return (
    <div className={`segmented ${className}`} role="tablist" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          className={`${value === o.value ? 'on' : ''} ${o.className ?? ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <span className="switch">
      <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" />
    </span>
  )
}

/** Przełącznik z widoczną etykietą (kliknięcie w tekst też przełącza). */
export function ToggleRow({ checked, onChange, label, hint, className = '' }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode; className?: string }) {
  return (
    <label className={`toggle-row ${className}`}>
      <span className="grow">
        <span className="small">{label}</span>
        {hint && <span className="tiny muted" style={{ display: 'block' }}>{hint}</span>}
      </span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </label>
  )
}

export function Field({ label, children, className = '', hint }: { label: string; children: ReactNode; className?: string; hint?: ReactNode }) {
  return (
    <label className={`field ${className}`}>
      <span>{label}</span>
      {children}
      {hint && <small className="faint">{hint}</small>}
    </label>
  )
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <div style={{ fontWeight: 600, color: 'var(--text)' }}>{title}</div>
      {children}
    </div>
  )
}

/* ---------------- Okno modalne ---------------- */

/** Stos otwartych okien – Escape zamyka tylko okno na wierzchu (np. kategoria nad formularzem). */
const modalStack: number[] = []
let modalSeq = 0

export function Modal({
  title, onClose, children, footer, wide, labelledBy,
}: {
  title: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  labelledBy?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const myId = ++modalSeq
    modalStack.push(myId)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modalStack[modalStack.length - 1] === myId) {
        e.stopPropagation()
        closeRef.current()
      }
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // Fokus na pierwsze pole (na komputerze); na iOS klawiatura otworzy się po dotknięciu.
    const first = ref.current?.querySelector<HTMLElement>('[data-autofocus]')
    if (first && window.matchMedia('(pointer: fine)').matches) first.focus()
    else ref.current?.focus()
    return () => {
      const i = modalStack.indexOf(myId)
      if (i >= 0) modalStack.splice(i, 1)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      prev?.focus?.()
    }
  }, [])
  const autoId = useId()
  const id = labelledBy ?? `modal-${autoId}`
  // Portal do <body>: okno nie dziedziczy przewijania ani transformacji rodzica (okna zagnieżdżone).
  return createPortal(
    <div
      className="backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className={`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} ref={ref} tabIndex={-1}>
        <div className="sheet-head">
          <h2 id={id}>{title}</h2>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Zamknij">
            <X size={20} />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/* ---------------- Potwierdzenia ---------------- */

interface ConfirmOptions {
  title: string
  message?: ReactNode
  confirmLabel?: string
  danger?: boolean
  /** Wymagany tekst do wpisania (np. "USUŃ") */
  typeToConfirm?: string
}

const ConfirmCtx = createContext<(o: ConfirmOptions) => Promise<boolean>>(async () => false)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null)
  const [typed, setTyped] = useState('')
  const confirm = useCallback(
    (o: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setTyped('')
        setState({ ...o, resolve })
      }),
    [],
  )
  const close = (v: boolean) => {
    state?.resolve(v)
    setState(null)
  }
  const blocked = !!state?.typeToConfirm && typed.trim() !== state.typeToConfirm
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {state && (
        <Modal
          title={state.title}
          labelledBy="confirm-title"
          onClose={() => close(false)}
          footer={
            <>
              <button className="btn" type="button" onClick={() => close(false)}>
                Anuluj
              </button>
              <button
                className={`btn ${state.danger ? 'danger' : 'primary'}`}
                type="button"
                disabled={blocked}
                onClick={() => close(true)}
                data-testid="confirm-ok"
              >
                {state.confirmLabel ?? 'Potwierdź'}
              </button>
            </>
          }
        >
          <div className="stack">
            {state.message && <div className="muted">{state.message}</div>}
            {state.typeToConfirm && (
              <Field label={`Wpisz „${state.typeToConfirm}”, aby potwierdzić`}>
                <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} data-autofocus autoComplete="off" />
              </Field>
            )}
          </div>
        </Modal>
      )}
    </ConfirmCtx.Provider>
  )
}

export function useConfirm() {
  return useContext(ConfirmCtx)
}

/* ---------------- Powiadomienia (toast) ---------------- */

interface ToastItem {
  id: number
  message: ReactNode
  kind: 'info' | 'error'
  action?: { label: string; onClick: () => void }
}

const ToastCtx = createContext<(m: ReactNode, o?: { kind?: 'info' | 'error'; action?: ToastItem['action']; duration?: number }) => void>(
  () => {},
)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const seq = useRef(0)
  const toast = useCallback(
    (message: ReactNode, o: { kind?: 'info' | 'error'; action?: ToastItem['action']; duration?: number } = {}) => {
      const id = ++seq.current
      setItems((list) => [...list.slice(-2), { id, message, kind: o.kind ?? 'info', action: o.action }])
      setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), o.duration ?? (o.action ? 7000 : 3500))
    },
    [],
  )
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div className="toast-wrap" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <div className="grow">{t.message}</div>
            {t.action && (
              <button
                className="btn sm"
                type="button"
                onClick={() => {
                  t.action!.onClick()
                  setItems((list) => list.filter((x) => x.id !== t.id))
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export function useToast() {
  return useContext(ToastCtx)
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
