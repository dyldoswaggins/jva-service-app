import { useState } from 'react'
import { api } from '../data.js'
import { benchPrompts, finishBlockers, fmtTime } from '../rules.js'
import { makeServiceOverview, serviceOverviewFileName } from '../docs/serviceOverview.js'

// Chain of service (Richard, 2026-11-28): the watchmaker hands the job back to the service manager twice.
// 1. after the assessment ("Send to service manager": jobs.assessed_at), 2. after the repair ("Service done": completed_at + Done).
export function SendAssessment({ job, userId, who, actions, onChange, allParts }) {
  const [busy, setBusy] = useState(false)
  const pending = benchPrompts(job) // the WSR check is the service manager's
  const work = (job.job_parts || []).filter(l => l.state === 'active' && l.kind !== 'ctr_kit').length + (job.extra_lines || []).length
  const run = async (fields, text, undo) => {
    try { await api.updateJob(job.id, fields); await onChange(); actions.say(text, undo && (async () => { await api.updateJob(job.id, undo); await onChange() })) } catch (e) { actions.say(e.message) }
  }
  // Send: the Rolex Service Overview is made, filed on the job and emailed to the service manager, then the job is marked sent
  const send = async () => {
    setBusy(true)
    let note = ''
    try {
      const submittedBy = job.assigned_to || (userId ? who(userId) : '') || ''
      const partNames = new Map([...(allParts?.values?.() || [])].map(p => [p.id, p.name]))
      const pdf = await makeServiceOverview({ job, clientName: job.client_name || '', submittedBy, partNames })
      const r = await api.sendServiceOverview(job.id, pdf, serviceOverviewFileName(job), submittedBy)
      note = r?.emailed ? ' · Rolex Service Overview emailed and filed' : ` · Rolex Service Overview filed${r?.error ? ` (${r.error})` : ''}`
    } catch (e) { note = ` · Rolex Service Overview not sent: ${e.message}` }
    await run({ assessed_at: new Date().toISOString(), assessed_by: userId || null }, `${job.edge_no} sent to the service manager${note}`, { assessed_at: null, assessed_by: null })
    setBusy(false)
  }
  if (job.assessed_at) return (
    <section className="panel handoff done">
      <p><b>✓ Sent to the service manager</b> <span className="msg">{fmtTime(job.assessed_at)}{job.assessed_by ? ` · ${who(job.assessed_by)}` : ''} · the service manager prepares the estimate.</span></p>
      {!job.estimate_decision && <div className="actions"><button type="button" className="btn" onClick={() => run({ assessed_at: null, assessed_by: null }, `${job.edge_no}: taken back to change the assessment`)}>Take back to change</button></div>}
    </section>
  )
  return (
    <section className="panel handoff">
      <h3>Send to the service manager</h3>
      <ul className="checklist">
        <li>{pending ? '•' : '✓'} Intake conditions and client requests answered{pending ? <b className="tag warn">{pending} left</b> : ''}</li>
        <li>{work ? '✓' : '•'} Parts and work chosen <span className="msg">({work ? `${work} line${work === 1 ? '' : 's'} beyond the CTR kit` : 'none beyond the CTR kit; fine if nothing else is needed'})</span></li>
      </ul>
      <div className="actions">
        <button type="button" className="btn solid handoff-btn" disabled={pending > 0 || busy} onClick={send}>
          {busy ? 'Sending…' : 'Send to service manager →'}</button>
        {pending > 0 && <span className="msg">Answer the prompts above first.</span>}
      </div>
      <p className="msg">Sends the Rolex Service Overview to the service manager by email and files it under the job's Documents.</p>
    </section>
  )
}

export function ServiceDone({ job, actions, onChange }) {
  const blockers = finishBlockers(job)
  const run = async (fields, text, undo) => {
    try { await api.updateJob(job.id, fields); await onChange(); actions.say(text, undo && (async () => { await api.updateJob(job.id, undo); await onChange() })) } catch (e) { actions.say(e.message) }
  }
  if (job.completed_at) return (
    <section className="panel handoff done">
      <p><b>✓ Service done</b> <span className="msg">{fmtTime(job.completed_at)} · back with the service manager: call the client, pickup and invoice.</span></p>
    </section>
  )
  return (
    <section className="panel handoff">
      <h3>Service done</h3>
      <p className="msg">When the repair is finished. The service manager then calls the client, arranges pickup and invoices.</p>
      <ul className="checklist">
        <li>{blockers.includes('timing analysis passed') ? '•' : '✓'} Timing analysis passed</li>
        <li>{blockers.includes('final QC signed off') ? '•' : '✓'} Final QC signed off (second watchmaker)</li>
      </ul>
      <div className="actions">
        <button type="button" className="btn solid handoff-btn" disabled={blockers.length > 0}
          onClick={() => run({ completed_at: new Date().toISOString(), status: 'Completed' }, `${job.edge_no}: service done, back to the service manager`, { completed_at: null, status: job.status })}>
          ✓ Service done → service manager</button>
        {blockers.length > 0 && <span className="msg">First: {blockers.join(' and ')} (step Timing &amp; QC).</span>}
      </div>
    </section>
  )
}

// Service Manager only (Richard, 2026-11-28): Delete intake at the top of every job, same warning as the SAV sheet's
// "Delete this intake". Hides the job (jobs.deleted_at); nothing is erased; Restore from the "Deleted" filter.
export function DeleteIntake({ job, userId, actions, onDeleted }) {
  const [ask, setAsk] = useState(false)
  if (job.deleted_at) return null
  const del = async () => {
    try { await api.updateJob(job.id, { deleted_at: new Date().toISOString(), deleted_by: userId || null }); setAsk(false); actions.say(`Intake ${job.edge_no} deleted`); onDeleted?.() } catch (e) { actions.say(e.message) }
  }
  return ask ? (
    <div className="confirmbar delbar" role="alertdialog" aria-label="Delete this intake?">
      <b>Delete intake {job.edge_no}?</b>
      <span>It disappears from the job list, dashboards and to-do lists. Nothing is erased: it can be restored from the "Deleted" filter.</span>
      <div className="actions"><button type="button" className="btn danger solid" onClick={del}>Delete</button><button type="button" className="btn" onClick={() => setAsk(false)}>Keep it</button></div>
    </div>
  ) : <button type="button" className="btn danger" onClick={() => setAsk(true)}>Delete intake</button>
}
