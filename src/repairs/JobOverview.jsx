import { useState } from 'react'
import { api } from '../data.js'
import { fmtTime } from '../rules.js'

// From JVA's "Rolex Service Overview" (Service Advisor / watchmaker sheet): special handling, guarantee exclusions,
// pre-cleaning and remarks. The client's requests are shown alongside so the watchmaker always has them in front of them.
export const HANDLING = ['Return old parts to client', 'Return old crown to client', 'Keep original parts', 'Keep original crown', 'Do not refinish case',
  'Do not refinish bracelet', 'Do not refinish case back', 'Do not open dial side', 'Change gaskets only']
// Services the watchmaker adds by hand (Richard, 2026-12-05): kept in jobs.handling as "Service — note"
export const SEP = ' — '
export const addedServices = job => (job.handling || []).filter(h => !HANDLING.includes(h)).map(h => { const i = h.indexOf(SEP); return i < 0 ? { raw: h, label: h, note: '' } : { raw: h, label: h.slice(0, i), note: h.slice(i + SEP.length) } })
// The Service Manager's answer once the assessment is sent (Richard, 2026-12-05): added = an estimate line made from it
// (extra_lines[].from_wm), declined = line_overrides['wmsvc:' + raw].declined, else waiting
export const wmKey = a => 'wmsvc:' + a.raw
export const serviceState = (job, a) => (job.extra_lines || []).some(x => x.from_wm === a.raw) ? 'added'
  : (job.line_overrides || {})[wmKey(a)]?.declined ? 'declined' : 'waiting'
export const EXCLUSIONS = ['Water resistance', 'Bracelet', 'Movement', 'Dial and hands', 'Case']

export default function JobOverview({ job, can, userId, who, actions, onChange }) {
  const [msg, setMsg] = useState('')
  const edit = can.bench
  const run = async (fields, done) => { setMsg(''); try { await api.updateJob(job.id, fields); if (done) actions.say(done); onChange() } catch (e) { setMsg(e.message) } }
  const toggle = (k, v) => run({ [k]: (job[k] || []).includes(v) ? (job[k] || []).filter(x => x !== v) : [...(job[k] || []), v] })
  const reqs = job.job_requests || []
  const [add, setAdd] = useState(null)
  const added = addedServices(job)
  const saveAdd = () => {
    const label = add.label.trim(), note = add.note.trim()
    if (!label) return setMsg('Type the service first.')
    const raw = note ? label + SEP + note : label
    if ((job.handling || []).includes(raw)) return setMsg('Already in the list.')
    const list = add.raw ? (job.handling || []).map(h => h === add.raw ? raw : h) : [...(job.handling || []), raw]
    setAdd(null); run({ handling: list }, add.raw ? 'Service changed' : `Service added: ${label}`)
  }

  return (
    <section className="panel">
      <h3>Service overview</h3>
      <div>
        <span className="msg">Client requests: </span>
        {reqs.length ? reqs.map(r => <span key={r.id} className={`tag${r.state === 'declined' ? ' warn' : ''}`}>{r.request}{r.note ? ` (${r.note})` : ''}{r.state === 'declined' ? ' · not included' : ''}</span>) : <span className="msg">none recorded</span>}
      </div>
      <div className="chips small"><span className="msg">Special handling</span>
        {HANDLING.map(h => <button key={h} type="button" className="chip" aria-pressed={(job.handling || []).includes(h)} disabled={!edit} onClick={() => toggle('handling', h)}>{h}</button>)}
      </div>
      <div className="svcadded">
        <div className="actions"><span className="msg grow">Services added by the watchmaker</span>
          {edit && !add && <button type="button" className="btn solid" onClick={() => setAdd({ label: '', note: '' })}>+ Service</button>}</div>
        {added.map(a => add?.raw === a.raw ? null : (
          <div key={a.raw} className="svcaddedrow"><span><b>{a.label}</b>{a.note && <span className="msg"> · {a.note}</span>}
            {job.assessed_at && <span className={`tag${serviceState(job, a) === 'waiting' ? ' warn' : ''}`}>{{ added: '✓ Added to the estimate', declined: 'Not added by the service manager', waiting: 'Service manager to review' }[serviceState(job, a)]}</span>}</span>
            {edit && <span className="condnotebtns">
              <button type="button" className="btn" onClick={() => setAdd({ raw: a.raw, label: a.label, note: a.note })}>Change</button>
              <button type="button" className="btn" onClick={() => run({ handling: (job.handling || []).filter(h => h !== a.raw) }, `Service removed: ${a.label}`)}>Remove</button>
            </span>}
          </div>))}
        {!added.length && !add && <p className="msg">None yet.</p>}
        {add && (
          <div className="subpanel">
            <div className="actions">
              <input autoFocus value={add.label} onChange={e => setAdd({ ...add, label: e.target.value })} placeholder="Service, e.g. Clean and lubricate clasp" style={{ flex: 2, minWidth: 200 }} />
              <input value={add.note} onChange={e => setAdd({ ...add, note: e.target.value })} onKeyDown={e => e.key === 'Enter' && saveAdd()} placeholder="Notes (optional)" style={{ flex: 3, minWidth: 200 }} />
            </div>
            <div className="actions">
              <button type="button" className="btn solid" onClick={saveAdd}>{add.raw ? 'Save' : 'Add'}</button>
              <button type="button" className="btn" onClick={() => setAdd(null)}>Cancel</button>
              <span className="msg">The service manager sees it once you send the assessment and decides whether it goes on the estimate.</span>
            </div>
          </div>
        )}
      </div>
      <div className="chips small"><span className="msg">Guarantee exclusions</span>
        {EXCLUSIONS.map(x => <button key={x} type="button" className="chip" aria-pressed={(job.exclusions || []).includes(x)} disabled={!edit} onClick={() => toggle('exclusions', x)}>{x}</button>)}
      </div>
      <div className="actions">
        {job.precleaned_at ? <span className="msg">Pre-cleaning done by {who(job.precleaned_by)} · {fmtTime(job.precleaned_at)}</span>
          : <span className="msg">Pre-cleaning not done yet</span>}
        {edit && (job.precleaned_at
          ? <button type="button" className="btn" onClick={() => run({ precleaned_at: null, precleaned_by: null })}>Undo</button>
          : <button type="button" className="btn" onClick={() => run({ precleaned_at: new Date().toISOString(), precleaned_by: userId }, 'Pre-cleaning recorded')}>Pre-cleaning done</button>)}
      </div>
      <label className="stackfield">Remarks & observations
        <textarea rows={3} defaultValue={job.remarks || ''} key={job.remarks || ''} disabled={!edit}
          onBlur={e => e.target.value.trim() !== (job.remarks || '') && run({ remarks: e.target.value.trim() || null })} placeholder="e.g. Broken axle; movement pre-cleaned and clasp fixed" />
      </label>
      {msg && <p className="msg warn">{msg}</p>}
    </section>
  )
}
