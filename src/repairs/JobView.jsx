import { useEffect, useState } from 'react'
import { api } from '../data.js'
import { CONDITIONS, ROLEX_DIRECT, byPart, finishBlockers, jobStage, benchPrompts, isProvisional, braceletLine, conditionText, dialLine, fmtDate, fmtTime, openPrompts, termsFor, watchLine, isPre, PRE } from '../rules.js'
import JobParts from './JobParts.jsx'
import JobServiceInfo from './JobServiceInfo.jsx'
import JobDocuments from './JobDocuments.jsx'
import JobTimer from './JobTimer.jsx'
import JobAssessment from './JobAssessment.jsx'
import { makeBagLabel } from '../docs/label.js'
import JobUploads from './JobUploads.jsx'
import JobOverview from './JobOverview.jsx'
import JobTiming, { IntakeTiming } from './JobTiming.jsx'
import JobCompletion from './JobCompletion.jsx'
import JobContacts from './JobContacts.jsx'
import JobValidation from './JobValidation.jsx'
import SavSheet from './SavSheet.jsx'
import DocPreview from './DocPreview.jsx'
import { WmTag } from './Assign.jsx'
import WatchFields from './WatchFields.jsx'
import { DeleteIntake, SendAssessment, ServiceDone } from './Handoff.jsx'
import { RCL, useWatchmakers } from '../watchmakers.js'

// Print a PDF straight from the page (hidden frame); iPad/Safari falls back to opening it to print or share
// name: suggested file name for "Save as PDF" (the page title is set to it while the print dialog is open)
function printPdf(blob, name) {
  const url = URL.createObjectURL(blob)
  const title = document.title
  if (/iPad|iPhone|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) return window.open(url, '_blank')
  if (name) document.title = name.replace(/\.pdf$/, '')
  const restore = () => { document.title = title }
  const f = document.createElement('iframe')
  f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'
  f.src = url
  f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print() } catch { window.open(url, '_blank') } setTimeout(() => { f.remove(); restore() }, 60000); window.addEventListener('focus', restore, { once: true }) }
  document.body.appendChild(f)
}

// One job. The watchmaker answers every intake prompt (condition + client request) before the estimate.
export default function JobView({ id, receipt, statuses, can, actions, userId, who, onBack, allParts, models, tabs = false, onListChange }) {
  const [ticks, setTicks] = useState({}) // Options' OK ticks on the SAV sheet, until the decision is recorded
  const [tab, setTab] = useState('intake') // Service Manager layout (tabs): intake | estimate | confirmation | invoice
  const [job, setJob] = useState(null)
  const [msg, setMsg] = useState('')
  const [changing, setChanging] = useState(null)   // condition id being changed
  const [declining, setDeclining] = useState(null) // request id being declined
  const [reason, setReason] = useState('')
  const [addComp, setAddComp] = useState(null)
  const [other, setOther] = useState({ item: '', term: '' }) // Watch analysis "Other" (Richard, 2026-12-01)
  const wmNames = useWatchmakers()

  const load = () => api.loadJob(id).then(setJob).catch(e => setMsg(e.message))
  useEffect(() => { load() }, [id])
  useEffect(() => api.subscribe({ onJob: r => (!r?.id || r.id === id) && load() }), [id])
  const run = async (fn, done) => { setMsg(''); try { await fn(); await load(); if (done) actions.say(done) } catch (e) { setMsg(e.message) } }
  const now = () => new Date().toISOString()

  if (!job) return <div className="panel"><button className="btn backbtn" onClick={onBack}>← Jobs</button><p className="msg">{msg || 'Loading…'}</p></div>

  const conds = job.job_conditions || []
  const reqs = job.job_requests || []
  const pending = openPrompts(job)
  const toConfirm = conds.filter(c => c.state === 'to_confirm')
  const toReview = reqs.filter(r => r.state === 'to_review')
  const current = byPart(conds.filter(c => c.state === 'confirmed'))
  const canBench = can.bench
  const direct = ROLEX_DIRECT(job) // engraving: straight to Rolex Toronto, no assessment / estimate / bench
  const engrDoc = (job.job_docs || []).filter(d => d.kind === 'engraving_request').sort((a, b) => (a.at < b.at ? 1 : -1))[0]

  const confirm = c => run(() => api.updateCondition(c.id, { state: 'confirmed', confirmed_by: userId, confirmed_at: now() }), `${c.component} ${c.term.toLowerCase()} confirmed`)
  const notPresent = c => run(() => api.updateCondition(c.id, { state: 'not_present', confirmed_by: userId, confirmed_at: now() }), `${c.component}: not present`)
  const changeTo = (c, term) => run(async () => {
    await api.addCondition({ job_id: id, component: c.component, term, note: c.note, source: 'bench', state: 'confirmed', replaces: c.id, by_user: userId, confirmed_by: userId, confirmed_at: now() })
    await api.updateCondition(c.id, { state: 'not_present', confirmed_by: userId, confirmed_at: now() })
    setChanging(null)
  }, `${c.component} changed to ${term.toLowerCase()}`)
  const include = r => run(() => api.updateRequest(r.id, { state: 'included', reviewed_by: userId, reviewed_at: now() }), `"${r.request}" included`)
  const decline = r => run(async () => {
    await api.updateRequest(r.id, { state: 'declined', reason: reason.trim() || null, reviewed_by: userId, reviewed_at: now() })
    setDeclining(null); setReason('')
  }, `"${r.request}" not included`)
  const addFound = (component, term) => current.some(c => c.component === component && c.term === term) ? setMsg(`${component} ${term.toLowerCase()} is already in the analysis.`) : run(() =>
    api.addCondition({ job_id: id, component, term, source: 'bench', state: 'confirmed', by_user: userId, confirmed_by: userId, confirmed_at: now() }),
  `${component} ${term.toLowerCase()} added`)

  // Notes list (Richard, 2026-12-05): the watchmaker can remove a finding or change its condition; every copy of it goes
  const copiesOf = c => current.filter(x => x.component === c.component && x.term === c.term)
  const dropFinding = c => run(() => Promise.all(copiesOf(c).map(x => api.updateCondition(x.id, { state: 'not_present', confirmed_by: userId, confirmed_at: now() }))),
    `${c.component} ${c.term.toLowerCase()} removed`)
  const changeFinding = (c, term) => current.some(x => x.component === c.component && x.term === term) ? setMsg(`${c.component} ${term.toLowerCase()} is already in the analysis.`) : run(async () => {
    await api.addCondition({ job_id: id, component: c.component, term, note: c.note, source: 'bench', state: 'confirmed', replaces: c.id, by_user: userId, confirmed_by: userId, confirmed_at: now() })
    await Promise.all(copiesOf(c).map(x => api.updateCondition(x.id, { state: 'not_present', confirmed_by: userId, confirmed_at: now() })))
    setChanging(null)
  }, `${c.component} changed to ${term.toLowerCase()}`)

  const setStatus = async s => {
    if (['Completed', 'Ready for Pickup', 'Picked up'].includes(s) && finishBlockers(job).length)
      return setMsg(`Not yet: ${finishBlockers(job).join(' and ')} first (Timing analysis panel).`)
    if (!direct && isPre(job) && !PRE.includes(s) && s !== 'Declined Service' && s !== 'Cancelled' && pending)
      return setMsg(`Answer the ${pending} prompt${pending === 1 ? '' : 's'} first (WSR check, condition and client requests).`)
    const prev = job.status
    await run(() => api.updateJob(id, { status: s }))
    await actions.reload() // stock may have come off (leaving Estimate)
    actions.say(`${job.edge_no}: ${s}`, () => run(() => api.updateJob(id, { status: prev }), `${job.edge_no}: back to ${prev}`))
  }
  const saveField = (k, v) => v !== (job[k] ?? '') && run(() => api.updateJob(id, { [k]: v || null }))
  const openDoc = async d => { try { window.open(URL.createObjectURL(await api.jobDocFile(d)), '_blank') } catch (e) { setMsg(e.message) } }
  const printDoc = async blobOrDoc => {
    try { printPdf(blobOrDoc instanceof Blob ? blobOrDoc : await api.jobDocFile(blobOrDoc)) } catch (e) { setMsg(e.message) }
  }
  const emailDoc = d => run(async () => { const r = await api.emailJobDoc(d.id); actions.say(`${d.file_name} emailed to ${r.to}`) })

  // ---- the page in blocks: watchmakers see them one after another; the Service Manager (tabs) in JVA's Rolex SAV order ----
  const top = (
    <>
      {receipt && (
        <div className="flagline good">{job.classification === 'Vintage' ? 'Vintage Analysis Fee form' : 'Receipt'} signed and filed.
          <button type="button" className="btn solid" onClick={() => printDoc(receipt)}>Print receipt</button>
          <button type="button" className="btn" onClick={() => window.open(URL.createObjectURL(receipt), '_blank')}>Open</button>
        </div>
      )}
      {direct && (
        <div className="flagline"><b>Engraving: goes straight to Rolex Toronto.</b>{' '}
          {job.engraving?.text ? <>“{job.engraving.text}” · {[job.engraving.font, job.engraving.case, job.engraving.position].filter(Boolean).join(' · ')}. </> : ''}
          Ship with the Rolex Engraving Request Form, then set the status to Sent to Toronto. No watchmaker assessment or estimate.
          {engrDoc && <><button type="button" className="btn solid" onClick={() => printDoc(engrDoc)}>Print engraving form</button>
            <button type="button" className="btn" onClick={() => openDoc(engrDoc)}>Open</button></>}
        </div>
      )}
      {msg && <p className="msg warn">{msg}</p>}
      {(() => { // documents made before the serial / model / bracelet / dial were changed
        const latest = Object.values((job.job_docs || []).filter(d => !['signed_estimate', 'receipt', 'vintage_fee', 'immediate_proceed', 'engraving_request', 'upload'].includes(d.kind)) /* signed at intake or uploaded: can't be remade */.reduce((m, d) => (!m[d.kind] || m[d.kind].at < d.at ? { ...m, [d.kind]: d } : m), {}))
        const stale = job.ident_changed_at ? latest.filter(d => d.at < job.ident_changed_at) : []
        return stale.length > 0 && <p className="flagline">Watch details changed on {fmtTime(job.ident_changed_at)}, after {stale.map(d => d.file_name).join(', ')}. Create {stale.length === 1 ? 'that document' : 'those documents'} again so the client's copy shows the corrected details.</p>
      })()}
    </>
  )

  const validation = can.edit && <JobValidation key={`${job.edge_no}|${job.rolex_service_no}|${job.bracelet_ref}`} job={job} actions={actions} onChange={load} />
  const serviceInfo = <JobServiceInfo job={job} can={can} userId={userId} actions={actions} onChange={load} />

  // ---- prompts (Richard, 2026-11-28): the WSR serial check is the Service Manager's; intake conditions and client requests are
  // the watchmaker's (on their job page). The Service Manager sees only a summary line for those.
  const mgr = can.edit, bp = benchPrompts(job), wsrDue = !job.wsr_checked_at
  const prompts = !direct && (mgr ? (wsrDue || bp > 0) : bp > 0) && (
    <section className="panel prompts">
      <h3>{mgr ? (wsrDue ? 'WSR serial number check' : 'Before the estimate') : `To confirm before the estimate (${bp})`}</h3>
      {!canBench && <p className="msg">The watchmaker confirms these.</p>}
      {mgr && bp > 0 && <p className="msg">Watchmaker to confirm: <b>{bp}</b> intake condition{bp === 1 ? '' : 's'} / client request{bp === 1 ? '' : 's'}{job.assigned_to ? ` (${job.assigned_to})` : ' (assign a watchmaker)'}.</p>}
      {mgr && !bp && <p className="msg">✓ Intake conditions and client requests answered by the watchmaker.</p>}
      {!mgr && canBench && wsrDue && <p className="msg">WSR serial number check: done by the service manager.</p>}
      {mgr && wsrDue && (
        <div className="prompt">
          <div className="grow"><b>WSR serial number check</b> <span className="msg">· Rolex: before any intervention or estimate (serial {job.serial || 'not entered'})</span></div>
          {canBench && <button type="button" className="btn solid" onClick={() => run(() => api.updateJob(id, { wsr_checked_at: now(), wsr_checked_by: userId }), 'WSR check recorded')}>✓ Checked on WSR</button>}
        </div>
      )}
      {!mgr && toConfirm.map(c => (
        <div key={c.id} className="prompt">
          <div className="grow"><span className="msg">Sales noted</span> <b>{c.component}: {c.term}</b>{c.note ? <span className="msg"> · {c.note}</span> : ''}</div>
          {canBench && (changing === c.id ? (
            <div className="chips">
              {termsFor(c.component).filter(t => t !== c.term).map(t => <button key={t} type="button" className="chip" onClick={() => changeTo(c, t)}>{t}</button>)}
              <button type="button" className="btn" onClick={() => setChanging(null)}>Back</button>
            </div>
          ) : (
            <div className="actions">
              <button type="button" className="btn solid" onClick={() => confirm(c)}>✓ Confirm</button>
              <button type="button" className="btn" onClick={() => setChanging(c.id)}>Change</button>
              <button type="button" className="btn" onClick={() => notPresent(c)}>Not present</button>
            </div>
          ))}
        </div>
      ))}
      {!mgr && toReview.map(r => (
        <div key={r.id} className="prompt">
          <div className="grow"><span className="msg">Client asked</span> <b>{r.request}</b>{r.note ? <span className="msg"> · {r.note}</span> : ''}</div>
          {canBench && (declining === r.id ? (
            <div className="actions">
              <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Why not (shown to Sales)" autoFocus />
              <button type="button" className="btn solid" onClick={() => decline(r)}>Not included</button>
              <button type="button" className="btn" onClick={() => setDeclining(null)}>Back</button>
            </div>
          ) : (
            <div className="actions">
              <button type="button" className="btn solid" onClick={() => include(r)}>✓ Include in estimate</button>
              <button type="button" className="btn" onClick={() => { setDeclining(r.id); setReason('') }}>Not included</button>
            </div>
          ))}
        </div>
      ))}
    </section>
  )

  // ---- watch analysis ----
  const analysis = (
    <section className="panel">
      <h3>Watch analysis</h3>
      <p>{current.length ? conditionText(current) : <span className="msg">Nothing confirmed yet.</span>}</p>
      {canBench && (
        <>
          <div className="chips small">
            {CONDITIONS.map(({ c }) => <button key={c} type="button" className="chip" aria-pressed={addComp === c} onClick={() => { setAddComp(addComp === c ? null : c); setOther({ item: '', term: '' }) }}>{c}</button>)}
            <button type="button" className="chip" aria-pressed={addComp === '__other'} onClick={() => { setAddComp(addComp === '__other' ? null : '__other'); setOther({ item: '', term: '' }) }}>Other</button>
          </div>
          {addComp === '__other' && (
            <form className="actions otherfind" onSubmit={e => { e.preventDefault(); const it = other.item.trim(), t = other.term.trim(); if (!it || !t) return; addFound(it, t); setOther({ item: '', term: '' }) }}>
              <span className="msg">Other:</span>
              <input value={other.item} onChange={e => setOther({ ...other, item: e.target.value })} placeholder="Part of the watch (e.g. Rotor, Strap)" aria-label="Part of the watch" />
              <input value={other.term} onChange={e => setOther({ ...other, term: e.target.value })} placeholder="Condition (e.g. Loose, Corroded)" aria-label="Condition" />
              <button type="submit" className="btn solid" disabled={!other.item.trim() || !other.term.trim()}>Add</button>
            </form>
          )}
          {addComp && addComp !== '__other' && (
            <div className="chips">
              <span className="msg">Add for {addComp}:</span>
              {termsFor(addComp).map(t => (
                <button key={t} type="button" className="chip" disabled={current.some(x => x.component === addComp && x.term === t)} onClick={() => addFound(addComp, t)}>{t}</button>
              ))}
              <form className="otherterm" onSubmit={e => { e.preventDefault(); const t = other.term.trim(); if (!t) return; addFound(addComp, t); setOther({ item: '', term: '' }) }}>
                <input value={other.term} onChange={e => setOther({ ...other, term: e.target.value })} placeholder="Other condition" aria-label={'Other condition for ' + addComp} />
                <button type="submit" className="btn" disabled={!other.term.trim()}>Add</button>
              </form>
            </div>
          )}
        </>
      )}
      {current.length > 0 && (
        <div className="condnotes">
          <h4>Notes</h4>
          {current.filter((c, i) => current.findIndex(x => x.component === c.component && x.term === c.term) === i).map(c => (
            <div key={c.id} className="condnoterow">
              <label className="condnote"><span><b>{c.component}</b> {c.term}</span>
                {canBench
                  ? <input key={`${c.id}:${c.note || ''}`} defaultValue={c.note || ''} placeholder="Note (where, how much…)"
                    onBlur={e => { const v = e.target.value.trim(); if (v !== (c.note || '')) run(() => api.updateCondition(c.id, { note: v || null }), `Note saved: ${c.component} ${c.term.toLowerCase()}`) }} />
                  : <span className="msg">{c.note || '—'}</span>}
              </label>
              {canBench && (
                <span className="condnotebtns">
                  <button type="button" className="btn" onClick={() => setChanging(changing === 'n:' + c.id ? null : 'n:' + c.id)}>Change</button>
                  <button type="button" className="btn" aria-label={`Remove ${c.component} ${c.term}`} onClick={() => dropFinding(c)}>Remove</button>
                </span>
              )}
              {canBench && changing === 'n:' + c.id && (
                <div className="chips condnotechange">
                  <span className="msg">{c.component}: change to</span>
                  {termsFor(c.component).filter(t => !current.some(x => x.component === c.component && x.term === t)).map(t =>
                    <button key={t} type="button" className="chip" onClick={() => changeFinding(c, t)}>{t}</button>)}
                  <input placeholder="Other condition" onKeyDown={e => { const v = e.target.value.trim(); if (e.key === 'Enter' && v) changeFinding(c, v) }} />
                  <button type="button" className="btn" onClick={() => setChanging(null)}>Back</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <details>
        <summary className="msg">Condition history</summary>
        <ul className="msg">
          {conds.map(c => (
            <li key={c.id}>{c.component}: {c.term} · {c.source === 'intake' ? 'noted at intake' : 'found at bench'} by {who(c.by_user)}
              {c.state === 'confirmed' && c.source === 'intake' ? ` · confirmed by ${who(c.confirmed_by)}` : ''}
              {c.state === 'not_present' ? ` · ${conds.some(x => x.replaces === c.id) ? 'changed' : 'not present'} (${who(c.confirmed_by)})` : ''}</li>
          ))}
        </ul>
      </details>
    </section>
  )

  // ---- client requests; on the Service Manager's Intake tab every request is listed (answered or not) ----
  const shownReqs = tabs ? reqs : reqs.filter(r => r.state !== 'to_review')
  const requests = shownReqs.length > 0 && (
    <section className="panel">
      <h3>{tabs ? 'Customer requests' : 'Client requests'}</h3>
      <ul>
        {shownReqs.map(r => (
          <li key={r.id}>{r.request}: <b>{r.state === 'to_review' ? 'to review' : r.state === 'included' ? 'included' : 'not included'}</b>{r.reason ? ` (${r.reason})` : ''}</li>
        ))}
      </ul>
    </section>
  )

  // ---- Service Overview: client requests in front of the watchmaker, handling, exclusions, pre-cleaning, remarks ----
  const overview = <JobOverview job={job} can={can} userId={userId} who={who} actions={actions} onChange={load} />
  // ---- the watchmaker's assessment: necessary vs optional ----
  // Vintage: Rolex Toronto assesses, estimates and supplies parts; the office enters RCL's lines for the invoice
  const assessment = !direct && (job.classification !== 'Vintage' || can.edit) &&
    <JobAssessment job={job} allParts={allParts} can={can} actions={actions} onChange={load} />
  // ---- parts: CTR kit + added ----
  const parts = job.classification !== 'Vintage' && !direct && (
    <JobParts job={job} allParts={allParts} models={models} can={mgr ? { ...can, bench: false } : can} userId={userId} actions={actions}
      onChange={async () => { await load(); await actions.reload() }} />
  )
  // ---- Rolex Timing Analysis (in-house services) ----
  const timing = job.classification !== 'Vintage' && !direct && <JobTiming job={job} can={mgr ? { ...can, bench: false } : can} userId={userId} who={who} actions={actions} onChange={load} />
  // Optional Intake Timing Analysis, watchmaker's Assess step only (Richard, 2026-12-03)
  const intakeTiming = job.classification !== 'Vintage' && !direct && <IntakeTiming job={job} can={can} userId={userId} who={who} actions={actions} onChange={load} />
  // ---- client details, estimate, decision, confirmation, invoice (Admin); part = all | client | estimate | confirmation | invoice ----
  const documents = (part, stepsOnly = false) => can.edit && (
    <JobDocuments key={part} part={part} stepsOnly={stepsOnly} job={job} allParts={allParts} userId={userId} actions={actions}
      onChange={async () => { await load(); await actions.reload() }} printPdf={printPdf} />
  )
  // ---- completion → ready for pickup (Workflow 9–11), contact log ----
  const completion = !isPre(job) && <JobCompletion job={job} can={can} userId={userId} who={who} actions={actions} onChange={load} />
  const contacts = can.edit && <JobContacts job={job} who={who} actions={actions} onChange={load} />

  // ---- watch details (declaration) ----
  const watchDetails = (
    <section className="panel">
      <h3>{tabs ? 'Watch' : 'Watch details'}</h3>
      <div className="grid">
        {[['watch_ref', 'Model number'], ['watch_name', 'Model name'], ['serial', 'Serial #'], ['calibre', 'Calibre'], ['movement_no', 'Movement #'],
          ['dial_ref', 'Dial ref #'], ['dial_serial', 'Dial serial #'], ['dial', 'Dial description'], ['bracelet_ref', 'Bracelet reference'], ['bracelet', 'Bracelet description'],
          ['movement_serial', 'Movement serial'], ['bracelet_links', 'Bracelet links'], ['clasp_code', 'Clasp / bracelet code'],
          ['rolex_service_no', 'WSC #'], ['mrws_ref', 'MRWS #'], ['rolex_service_ref', 'Rolex service # (Toronto)']].map(([k, label]) => (
          <label key={k}>{label}
            <input key={job[k] ?? ''} defaultValue={job[k] ?? ''} disabled={!can.status} onBlur={e => saveField(k, e.target.value.trim())} />
          </label>
        ))}
      </div>
      <div className="watchdesc">
        <div><span>Watch</span>{watchLine(job) || '—'}</div>
        <div><span>Serial #</span>{job.serial || '—'}</div>
        <div><span>Bracelet</span>{braceletLine(job) || '—'}</div>
        <div><span>Dial</span>{dialLine(job) || '—'}</div>
      </div>
      <p className="msg">Service: {job.service_type} · taken in {fmtTime(job.intake_at)} by {who(job.intake_by)}
        {job.wsr_checked_at ? ` · WSR checked ${fmtTime(job.wsr_checked_at)} by ${who(job.wsr_checked_by)}` : ' · WSR not checked yet'}</p>
    </section>
  )

  // ---- documents + history ----
  const filed = (
    <section className="panel">
      <div className="actions"><h3 className="grow">Documents</h3>
        {can.intake && <button type="button" className="btn" onClick={async () => printDoc(await makeBagLabel({ job, clientName: (Array.isArray(job.job_clients) ? job.job_clients[0] : job.job_clients)?.name }))}>Print bag label</button>}
      </div>
      {(job.job_docs || []).length ? (job.job_docs || []).map(d => (
        <div key={d.id} className="actions">
          <span className="grow">{d.label ? <b>{d.label}: </b> : ''}{d.file_name} · {fmtTime(d.at)}{d.note ? <span className="msg"> · {d.note}</span> : ''}{d.emailed_at ? <span className="msg"> · emailed {fmtTime(d.emailed_at)}</span> : ''}</span>
          {can.edit && d.label === 'Rolex estimate' && /pdf/i.test(d.content_type || d.file_name) && <button type="button" className="btn" onClick={() => JobUploads.convert?.(d)}>Convert to JVA estimate</button>}
          <button type="button" className="btn" onClick={() => printDoc(d)}>Print</button>
          <button type="button" className="btn" onClick={() => openDoc(d)}>Open</button>
          <button type="button" className="btn" onClick={() => emailDoc(d)}>Email to service manager</button>
        </div>
      )) : <p className="msg">{can.intake ? 'No documents yet.' : 'Signed documents are visible to the office only.'}</p>}
      {can.edit && <JobUploads job={job} userId={userId} actions={actions} onChange={load} />}
      <details>
        <summary className="msg">Status history</summary>
        <ul className="msg">{(job.job_status_log || []).sort((a, b) => (a.at < b.at ? -1 : 1)).map(s => <li key={s.id}>{fmtTime(s.at)} · {s.status} · {who(s.by_user)}</li>)}</ul>
      </details>
    </section>
  )

  const statusSelect = (
    <select value={job.status} onChange={e => setStatus(e.target.value)} disabled={!can.status} aria-label="Status">
      {statuses.map(s => <option key={s.name}>{s.name}</option>)}
    </select>
  )
  const timer = <JobTimer jobId={id} who={who} isAdmin={can.edit} live={canBench && statuses.find(s => s.name === job.status)?.kind === 'open'} />

  // ---- Service Manager: JVA's Rolex SAV layout, Intake / Estimate / Confirmation / Invoice tabs (Richard, 2026-11-26) ----
  if (tabs) {
    const TABS = [['intake', 'Intake'], ['estimate', 'Estimate'], ['confirmation', 'Confirmation'], ['invoice', 'Invoice']]
    const restore = () => run(() => api.updateJob(id, { deleted_at: null, deleted_by: null }), `Intake ${job.edge_no} restored`)
    return (
      <div className="job sheet">
        <div className="actions sav-head">
          <h2 className="grow"><span className="mono">{job.edge_no}</span> · {watchLine(job)}</h2>
          {timer}
          <DeleteIntake job={job} userId={userId} actions={actions} onDeleted={() => { onListChange?.(); onBack() }} />
        </div>
        {!job.deleted_at && (() => { const st = jobStage(job); return <p className={'stageline' + (st.who === 'manager' ? ' mine' : '')}><span className="msg">Now:</span> <b>{st.label}</b></p> })()}
        {job.deleted_at && <p className="flagline">This intake was deleted on {fmtTime(job.deleted_at)}{job.deleted_by ? ` by ${who(job.deleted_by)}` : ''}. It is hidden from every list. <button type="button" className="btn solid" onClick={restore}>Restore</button></p>}
        <div className="sav-tabs" role="tablist">
          {TABS.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>)}
        </div>
        {top}
        {tab === 'intake' && <>
          <SavSheet key={job.id} job={job} allParts={allParts} userId={userId} who={who} actions={actions} onChange={async () => { await load(); onListChange?.() }} statusSelect={statusSelect} onDeleted={onBack} ticks={ticks} setTicks={setTicks}
            afterWatch={<>{prompts}{isProvisional(job) && validation}</>} />
          <h3 className="sav-band">Workshop and records</h3>
          {documents('client', true)}
          {overview}
          {serviceInfo}
          {parts}
          {timing}
          {completion}
          {contacts}
          {filed}

        </>}
        {tab !== 'intake' && <>
          <DocPreview kind={tab} job={job} allParts={allParts} printPdf={printPdf} />
          {documents(tab, true)}
        </>}
      </div>
    )
  }

  // ---- Watchmaker: the job in workshop order, one step at a time (Richard, 2026-11-27) ----
  // Overview → Assess → Parts → Timing & QC → Finish, plus Records. Always opens on Overview (Richard, 2026-12-02); ✓ = step done.
  if (canBench && !can.edit) {
    // Sent to Rolex / Sent to RCL (Richard, 2026-12-02): no Parts, Timing & QC or Finish for the watchmaker
    const away = job.status === 'Sent to Rolex' || job.assigned_to === RCL
    const inHouse = !direct && job.classification !== 'Vintage' && !away
    const finished = ['Completed', 'Ready for Pickup', 'Picked up'].includes(job.status)
    const steps = [
      ['overview', 'Overview', false],
      ...(!direct ? [['assess', 'Assess', !!job.assessed_at || (bp === 0 && !isPre(job))]] : []),
      ...(inHouse ? [['parts', 'Parts', !!job.stock_taken_at], ['timing', 'Timing & QC', finishBlockers(job).length === 0 && !!job.qc_at]] : []),
      ...(!isPre(job) && !away ? [['finish', 'Finish', !!job.completed_at || finished]] : []),
      ['records', 'Records', false],
    ]
    // The step the job is at (marked on its tab); the page itself always opens on Overview
    const at = direct ? 'overview' : isPre(job) ? (inHouse && bp === 0 ? 'parts' : 'assess') : finished || job.completed_at ? 'finish'
      : inHouse ? (!job.stock_taken_at ? 'parts' : finishBlockers(job).length || !job.qc_at ? 'timing' : 'finish') : 'finish'
    const step = steps.some(s => s[0] === tab) ? tab : 'overview'
    const idx = steps.findIndex(s => s[0] === step)
    const next = steps[idx + 1]
    const stage = jobStage(job)
    // Next step button, big and solid, at the top (Now line) and the bottom of each step (Richard, 2026-11-28)
    // Timing & QC opens only once the assessment is sent to the service manager (Richard, 2026-11-28)
    // except Partial and Quick Service: timing can be filled in any time, before parts are picked or the job is sent (Richard, 2026-12-03)
    const timingAnytime = ['Partial', 'Quick Service'].includes(job.service_type)
    const locked = k => k === 'timing' && !timingAnytime && isPre(job) && !job.assessed_at
    const nextBtn = next && next[0] !== 'records' ? (locked(next[0])
      ? <button type="button" className="btn solid wm-nextbtn" disabled title="Send to service manager first (step Parts)">Send to service manager first</button>
      : <button type="button" className="btn solid wm-nextbtn" onClick={() => { setTab(next[0]); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>Next: {next[1]} →</button>) : null
    const sendIt = <SendAssessment job={job} userId={userId} who={who} actions={actions} onChange={load} allParts={allParts} />
    return (
      <div className="job wm">
        <div className="actions wm-head">
          <button type="button" className="btn backbtn" onClick={onBack}>← Jobs</button>
          <h2 className="grow"><span className="mono">{job.edge_no}</span>{job.client_name ? <> · {job.client_name}</> : null} · {watchLine(job)}</h2>
          {timer}
          <label className="wm-status">Status {statusSelect}</label>
        </div>
        <p className="msg wm-sub"><WmTag name={job.assigned_to} names={wmNames} /> {[job.service_type, job.classification].filter(Boolean).join(' · ')} · serial {job.serial || '—'} · taken in {fmtDate(String(job.intake_at).slice(0, 10))}
          {bp > 0 && !direct ? <> · <b className="tag warn">{bp} to confirm</b></> : ''}</p>
        <div className={'stageline wm-stagebar' + (stage.who === 'watchmaker' ? ' mine' : '')}><span className="grow"><span className="msg">Now:</span> <b>{stage.label}</b></span>{nextBtn}</div>
        <div className="wm-steps" role="tablist">
          {steps.map(([k, label, done], i) => (
            <button key={k} type="button" role="tab" aria-selected={step === k} data-done={done || undefined} data-now={k === at || undefined} disabled={locked(k)} title={locked(k) ? 'Send to service manager first (step Parts)' : undefined} onClick={() => setTab(k)}>
              <span className="n">{done ? '✓' : k === 'records' ? '•' : i + 1}</span>{label}
            </button>
          ))}
        </div>
        {top}
        {/* Watch section first, the same as the Service Manager's job sheet (Richard, 2026-11-28) */}
        {step === 'overview' && <><WatchFields job={job} save={saveField} disabled={!can.status} />{serviceInfo}</>}
        {step === 'assess' && <>
          {prompts || <p className="flagline good">WSR check, intake conditions and client requests: all answered.</p>}
          {analysis}
          {/* Service overview (handling, exclusions, pre-cleaning, remarks) above the work, in Assess (Richard, 2026-11-28) */}
          {overview}
          {assessment}
          {intakeTiming}
          {/* Send to service manager right under Necessary and optional work (Richard, 2026-12-02); also kept on the Parts step */}
          {(isPre(job) || away) && sendIt}
        </>}
        {step === 'parts' && <>{parts}{isPre(job) && sendIt}</>}
        {step === 'timing' && timing}
        {step === 'finish' && <ServiceDone job={job} actions={actions} onChange={load} />}
        {step === 'records' && filed}
        {next && next[0] !== 'records' && (
          <div className="actions wm-next"><span className="grow" />
            {nextBtn}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="job">
      <div className="actions">
        <button type="button" className="btn backbtn" onClick={onBack}>← Jobs</button>
        <h2 className="grow">Job {job.edge_no} · {watchLine(job)}</h2>
        {timer}
        {statusSelect}
      </div>
      {top}
      {validation}
      {serviceInfo}
      {prompts}
      {analysis}
      {requests}
      {overview}
      {assessment}
      {parts}
      {timing}
      {documents('all')}
      {completion}
      {contacts}
      {watchDetails}
      {filed}
    </div>
  )
}
