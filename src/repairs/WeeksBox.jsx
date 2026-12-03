import { useState } from 'react'
import { LEAD_TIMES } from '../savCatalog.js'

// Estimated weeks / service lead time: type anything, or tap ▾ for Approximately 2 … 18 weeks.
// Same box at Sales intake and on the Service Manager's SAV sheet (Richard, 2026-11-27).
// onChange: every keystroke / pick; onCommit: when the box is left or a week is picked (to save).
// options: the list behind ▾ (default the weeks); the SAV sheet also uses it for a line's part / detail choices.
export default function WeeksBox({ value, onChange, onCommit, placeholder = 'Approximately 2 weeks', options = LEAD_TIMES, className, title, label = 'Show the weeks' }) {
  const [open, setOpen] = useState(false)
  const pick = v => { onChange?.(v); onCommit?.(v); setOpen(false) }
  return (
    <span className="weeksbox">
      <span className="combo">
        <input className={className} title={title} value={value || ''} onChange={e => onChange?.(e.target.value)} onFocus={() => setOpen(true)}
          onBlur={e => { setOpen(false); onCommit?.(e.target.value.trim()) }} placeholder={placeholder} autoComplete="off" />
        <button type="button" className="combo-btn" aria-label={label} onPointerDown={e => { e.preventDefault(); setOpen(o => !o) }}>▾</button>
      </span>
      {open && (
        <ul className="suggest" role="listbox">
          {options.map(v => (
            <li key={v} role="option" aria-selected={value === v} onPointerDown={e => { e.preventDefault(); pick(v) }}><span>{v}</span></li>
          ))}
        </ul>
      )}
    </span>
  )
}

// Same box keeping its own text, saved when left or picked (SAV sheet: jobs.lead_time)
export function WeeksField({ initial, onSave, ...rest }) {
  const [v, setV] = useState(initial || '')
  return <WeeksBox value={v} onChange={setV} onCommit={x => x !== (initial || '') && onSave(x)} {...rest} />
}
