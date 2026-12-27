import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Check } from 'lucide-react'
import { colorNames, colors, type MarkColor } from '../reader/annotations.ts'

export function IconButton({ label, children, className = '', ...attributes }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string, children: ReactNode }) {
  return <button type="button" aria-label={label} title={label} className={'icon-button ' + className} {...attributes}>{children}</button>
}

export function Switch({ label, checked, onChange }: { label: string, checked: boolean, onChange: (value: boolean) => void }) {
  return <button type="button" className="switch" role="switch" aria-label={label} aria-checked={checked} onClick={() => onChange(!checked)}><span /></button>
}

export function Palette({ value, onChange }: { value: MarkColor, onChange: (color: MarkColor) => void }) {
  return <div role="group" className="palette" aria-label="Highlight color">
    {colorNames.map(color => (
      <button type="button" key={color} data-color={color} aria-label={colors[color] + ' highlighter'} title={colors[color]}
        aria-pressed={value === color} onClick={() => onChange(color)}>
        <span>{value === color && <Check size={12} strokeWidth={2.35}/>}</span>
      </button>
    ))}
  </div>
}
