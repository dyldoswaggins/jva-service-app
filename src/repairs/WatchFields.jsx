import { useEffect, useState } from 'react'
import { braceletLine, dialLine, fmtTime, watchLine } from '../rules.js'

// One Watch section (Richard, 2026-11-28), the same on the Service Manager's job sheet (SAV Intake tab) and at the top of the
// watchmaker's Overview step. Both save to the same job record, so a change on one shows on the other (live updates).
// save(field, value): saves one field when the box is left; disabled: read only.
const FIELDS = [
  // Rows of 7. Model Description (Richard, 2026-12-03, migration 053) after Model name: screen only, not printed on documents
  ['watch_ref', 'Model number', { mono: true, ph: '116333' }], ['watch_name', 'Model name', { ph: 'Datejust II' }], ['model_description', 'Model description', { ph: '40 mm, Oystersteel and yellow gold' }],
  ['serial', 'Serial #', { mono: true }], ['classification', 'Era / CTR', { select: ['Modern', 'Classic', 'Vintage'] }], ['calibre', 'Calibre', { mono: true, ph: '3235' }], ['movement_serial', 'Movement serial', { mono: true }],
  ['accessories', 'Accessories received', { ph: 'Box, papers, extra links, strap' }], ['dial_ref', 'Dial ref #', { mono: true, ph: '13/116338-15' }], ['dial', 'Dial description', { ph: 'Black, index' }], ['dial_serial', 'Dial serial #', { mono: true }],
  ['bracelet_ref', 'Bracelet reference', { mono: true, ph: '20-72213-21' }], ['bracelet', 'Bracelet description', { ph: 'Oyster, Oystersteel' }], ['bracelet_links', 'Bracelet links', { ph: '6H: 7, 12H: 11' }],
  ['clasp_code', 'Clasp / bracelet code', { mono: true }], ['rolex_service_no', 'WSC #', { mono: true }], ['mrws_ref', 'MRWS #', { mono: true }], ['rolex_service_ref', 'Rolex service # (Toronto)', { mono: true }], null,
  // Warranty dates from the intake (Richard, 2026-12-02), editable here too
  ['purchase_date', 'Date of purchase', { date: true }], ['last_service_date', 'Date of last service (Service Guarantee)', { date: true }],
]

// Model number always shows a fixed "M" (Richard, 2026-12-02); the job stores what follows it, as the intake does
const stripM = s => String(s || '').trim().toUpperCase().replace(/^M(?=[0-9])/, '')

export default function WatchFields({ job, save, disabled = false, className = 'panel' }) {
  const v = k => (k === 'watch_ref' ? stripM(job[k]) : job[k] ?? '')
  // The summary box follows what is typed, before the box is left and saved (Richard, 2026-12-03)
  const [draft, setDraft] = useState({})
  useEffect(() => setDraft({}), [job])
  const typed = k => e => setDraft(d => ({ ...d, [k]: k === 'watch_ref' ? stripM(e.target.value) : e.target.value }))
  const shown = { ...job, ...draft }
  // WATCH line on screen: M + model number, Rolex, model name, then the model description (screen only, not printed)
  const watchShown = [watchLine(shown), String(shown.model_description || '').trim()].filter(Boolean).join(' ')
  return (
    <section className={`${className} watchfields`}>
      <h3>Watch</h3>
      <div className="grid">
        {FIELDS.map((f, i) => {
          if (!f) return <span key={i} />
          const [k, label, o] = f
          return (
            <label key={k}>{label}
              {o.select
                ? <select value={v(k)} disabled={disabled} onChange={e => save(k, e.target.value)}>
                  <option value="" />{v(k) && !o.select.includes(v(k)) && <option>{v(k)}</option>}{o.select.map(x => <option key={x}>{x}</option>)}
                </select>
                : k === 'watch_ref'
                  ? <span className="mprefix"><span aria-hidden="true">M</span>
                    <input key={`${k}:${v(k)}`} defaultValue={v(k)} className="mono" placeholder={o.ph} disabled={disabled} aria-label="Model number, after M" onChange={typed(k)}
                      onBlur={e => { const n = stripM(e.target.value); if (n !== String(job[k] ?? '')) save(k, n) }} /></span>
                  : <input key={`${k}:${v(k)}`} type={o.date ? 'date' : undefined} defaultValue={v(k)} className={o.mono ? 'mono' : undefined} placeholder={o.ph} disabled={disabled} onChange={typed(k)}
                  onBlur={e => e.target.value.trim() !== String(v(k)) && save(k, e.target.value.trim())} />}
            </label>
          )
        })}
      </div>
      <div className="watchdesc">
        <div><span>Watch</span>{watchShown || '—'}</div>
        <div><span>Serial #</span>{shown.serial || '—'}</div>
        <div><span>Bracelet</span>{braceletLine(shown) || '—'}</div>
        <div><span>Dial</span>{dialLine(shown) || '—'}</div>
      </div>
      <p className="msg">Service: {job.service_type} · taken in {fmtTime(job.intake_at)}{job.intake_staff_name ? ` by ${job.intake_staff_name}` : ''}
        {job.wsr_checked_at ? ` · WSR checked ${fmtTime(job.wsr_checked_at)}` : ' · WSR not checked yet'}</p>
    </section>
  )
}
