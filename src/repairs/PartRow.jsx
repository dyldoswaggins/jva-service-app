import { useState } from 'react'
import { SERVICES } from '../savCatalog.js'
import { money } from '../rules.js'

// Intake "Parts and costs" (Richard, 2026-11-28): while typing a part, suggestions from
// 1. the SAV services with JVA's customer prices (part replacements and repairs, each with its part details), and
// 2. stock parts that fit the watch (model number / calibre from Timepiece Information), with their customer price when known.
// Tapping one fills the part and the price; both stay editable. Never shows what JVA pays.
const NOT_PARTS = /overhaul|analysis|polish|refinish|check|adjust|test|guarantee/i
export const SERVICE_OPTIONS = SERVICES.filter(s => !NOT_PARTS.test(s.name)).flatMap(s =>
  (s.details.length ? s.details.map(d => ({ label: `${s.name} – ${d}`, price: s.price || null, src: 'service' })) : [{ label: s.name, price: s.price || null, src: 'service' }]))

export const stockOptions = list => (list || []).map(p => ({ label: `${p.name || p.rmc} (${p.rmc})`, price: p.retail != null ? Number(p.retail) : null, src: 'stock' }))

export default function PartRow({ r, i, onChange, options, modelKnown }) {
  const [open, setOpen] = useState(false)
  const words = r.p.toLowerCase().split(/\s+/).filter(Boolean)
  const match = o => words.every(w => o.label.toLowerCase().includes(w))
  const stock = options.filter(o => o.src === 'stock' && match(o)).slice(0, 12)
  const svc = options.filter(o => o.src === 'service' && match(o)).slice(0, words.length ? 12 : 8)
  const pick = o => { onChange({ p: o.label, c: o.price != null ? String(o.price) : r.c }); setOpen(false) }
  return (
    <div className="part-row suggest-field">
      <input value={r.p} onChange={e => { onChange({ ...r, p: e.target.value }); setOpen(true) }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        placeholder="Part, e.g. Sapphire crystal" aria-label={`Part ${i + 1}`} autoComplete="off" />
      <span className="cost"><span aria-hidden="true">$</span><input value={r.c} onChange={e => onChange({ ...r, c: e.target.value })} placeholder="0.00" inputMode="decimal" aria-label={`Cost ${i + 1}`} autoComplete="off" /></span>
      {open && (svc.length > 0 || stock.length > 0 || !modelKnown) && (
        <ul className="suggest" role="listbox">
          {svc.length > 0 && <li className="suggest-h" aria-hidden="true">JVA services</li>}
          {svc.map(o => <Opt key={'s' + o.label} o={o} pick={pick} />)}
          {stock.length > 0 && <li className="suggest-h" aria-hidden="true">Parts for this watch</li>}
          {stock.map(o => <Opt key={'p' + o.label} o={o} pick={pick} />)}
          {!modelKnown && <li className="suggest-h" aria-hidden="true">Add the model number under Timepiece Information to see parts for this watch</li>}
        </ul>
      )}
    </div>
  )
}

function Opt({ o, pick }) {
  return (
    <li role="option" onPointerDown={e => { e.preventDefault(); pick(o) }}>
      <span className="grow">{o.label}</span><b>{o.price != null ? money(o.price) : 'price to add'}</b>
    </li>
  )
}
