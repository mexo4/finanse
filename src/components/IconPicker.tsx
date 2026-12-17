import { useId, useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import { COLORS, ICON_GROUPS, emojiOf, getIcon, isEmojiIcon, searchIcons, toEmojiIcon } from '../lib/icons'

/** Wybór ikony: kilkaset ikon w grupach, wyszukiwarka po polsku oraz dowolne emoji. */
export function IconPicker({ value, onChange, color }: { value: string; onChange: (v: string) => void; color: string }) {
  const [q, setQ] = useState('')
  const [emoji, setEmoji] = useState(isEmojiIcon(value) ? emojiOf(value) : '')
  const [emojiErr, setEmojiErr] = useState(false)
  const found = useMemo(() => (q.trim() ? searchIcons(q) : null), [q])
  const emojiId = useId()

  const tile = (name: string) => {
    const Icon = getIcon(name)
    const on = value === name
    return (
      <button
        key={name}
        type="button"
        role="radio"
        aria-checked={on}
        aria-label={name}
        title={name}
        className={on ? 'on' : ''}
        style={on ? { background: color, color: '#fff', borderColor: color } : undefined}
        onClick={() => onChange(name)}
      >
        <Icon size={19} />
      </button>
    )
  }

  function applyEmoji(text: string) {
    setEmoji(text)
    if (!text.trim()) {
      setEmojiErr(false)
      return
    }
    const v = toEmojiIcon(text)
    setEmojiErr(!v)
    if (v) onChange(v)
  }

  return (
    <div className="icon-picker stack-sm">
      <div className="row" style={{ gap: 8 }}>
        <label className="input-icon grow">
          <Search size={16} className="faint" />
          <input
            className="input"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Szukaj ikony, np. bus, kawa, prezent"
            aria-label="Szukaj ikony"
            data-testid="icon-search"
          />
          {q && (
            <button type="button" className="icon-btn" aria-label="Wyczyść wyszukiwanie" onClick={() => setQ('')}>
              <X size={16} />
            </button>
          )}
        </label>
        <label className="emoji-field" htmlFor={emojiId} title="Własne emoji">
          <span
            className={`emoji-preview ${isEmojiIcon(value) ? 'on' : ''}`}
            style={isEmojiIcon(value) ? { background: color } : undefined}
            aria-hidden
          >
            {isEmojiIcon(value) ? emojiOf(value) : '🙂'}
          </span>
          <input
            id={emojiId}
            className="input"
            value={emoji}
            onChange={(e) => applyEmoji(e.target.value)}
            placeholder="Emoji"
            aria-label="Własne emoji (wklej lub wpisz)"
            maxLength={16}
            data-testid="icon-emoji"
          />
        </label>
      </div>
      {emojiErr && <span className="tiny neg">Wpisz lub wklej emoji, np. 🚌 ☕ 🎁.</span>}
      <div className="icon-scroll" role="radiogroup" aria-label="Ikona">
        {found ? (
          found.length ? (
            <div className="icon-grid">{found.map(tile)}</div>
          ) : (
            <p className="small muted" style={{ margin: 8 }}>Brak ikon dla „{q}”. Możesz użyć emoji obok.</p>
          )
        ) : (
          ICON_GROUPS.map((g) => (
            <div key={g.label} className="icon-group">
              <div className="tiny muted icon-group-label">{g.label}</div>
              <div className="icon-grid">{g.icons.map(([name]) => tile(name))}</div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

/** Wybór koloru: paleta oraz dowolny kolor z próbnika. */
export function ColorPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const custom = !COLORS.includes(value.toLowerCase())
  return (
    <div className="swatches" role="radiogroup" aria-label="Kolor">
      {COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value.toLowerCase() === c}
          className={value.toLowerCase() === c ? 'on' : ''}
          style={{ background: c }}
          onClick={() => onChange(c)}
          aria-label={`Kolor ${c}`}
        />
      ))}
      <label className={`swatch-custom ${custom ? 'on' : ''}`} style={custom ? { background: value } : undefined} title="Własny kolor">
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#338ced'}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
          aria-label="Własny kolor"
          data-testid="color-custom"
        />
      </label>
    </div>
  )
}
