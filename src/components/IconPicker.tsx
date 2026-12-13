import { ICON_NAMES, getIcon } from '../lib/icons'

export function IconPicker({ value, onChange, color }: { value: string; onChange: (v: string) => void; color: string }) {
  return (
    <div className="icon-grid" role="radiogroup" aria-label="Ikona">
      {ICON_NAMES.map((name) => {
        const Icon = getIcon(name)
        const on = value === name
        return (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={name}
            className={on ? 'on' : ''}
            style={on ? { background: color, color: '#fff', borderColor: color } : undefined}
            onClick={() => onChange(name)}
          >
            <Icon size={19} />
          </button>
        )
      })}
    </div>
  )
}
