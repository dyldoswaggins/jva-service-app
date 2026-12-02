import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../data.js'
import { benchPrompts, fmtDate, jobStage, maskSerial, openPrompts, isPre } from '../rules.js'
import IntakeView from './IntakeView.jsx'
import JobView from './JobView.jsx'
import TodoPanel from './TodoPanel.jsx'
import JobCard from './JobCard.jsx'
import { WmScope, WmTag } from './Assign.jsx'
import { RCL, useWatchmakerScope, useWatchmakers, wmClass } from '../watchmakers.js'

const one = x => (Array.isArray(x) ? x[0] : x) || null

// All repair jobs. Sales start an intake here; anyone opens a job.
// Service Manager (Admin): laid out like JVA's "Rolex SAV" intake sheet (Richard, 2026-11-26) — job list on the left,
// the open job on the right with Intake / Estimate / Confirmation / Invoice tabs.
export default function JobsView({ models, allParts, can, actions, userId, who, jump }) {
  const sav = !!can.edit
  const [jobs, setJobs] = useState(null)
  const [statuses, setStatuses] = useState([])
  // Service Manager: All statuses by default and again every time the Jobs tab is clicked (Richard, 2026-12-01)
  const [filter, setFilter] = useState(sav ? 'all' : 'open')
  const [q, setQ] = useState('')
  const [mode, setMode] = useState({ view: 'list' }) // list | intake | job
  const [err, setErr] = useState('')
  const wmNames = useWatchmakers()
  const [scope, setScope] = useWatchmakerScope() // watchmaker screens: All / one watchmaker / Unassigned

  // "Deleted" filter: the intakes hidden with Delete this intake (Service Manager), loaded on their own
  const deletedView = useRef(false)
  deletedView.current = filter === 'deleted'
  const load = () => api.loadJobs({ clients: sav, names: !sav, deleted: deletedView.current }).then(setJobs).catch(e => setErr(e.message))
  useEffect(() => { api.loadStatuses().then(setStatuses).catch(() => {}) }, [])
  useEffect(() => { setJobs(null); load() }, [filter === 'deleted'])
  useEffect(() => api.subscribe({ onJob: () => load() }), [])
  // From the dashboard: open a job, or show a status
  useEffect(() => { if (jump?.reset) { if (sav) setFilter('all'); setMode({ view: 'list' }) } else if (jump?.id) setMode({ view: 'job', id: jump.id }); else if (jump?.filter) { setFilter(jump.filter); setMode({ view: 'list' }) } }, [jump?.n])

  const kind = s => statuses.find(x => x.name === s)?.kind || 'open'
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (jobs || []).filter(j =>
      (filter === 'all' || filter === 'deleted' || (filter === 'open' && ['open', 'away'].includes(kind(j.status))) || (filter === 'finished' && kind(j.status) === 'done') || j.status === filter) &&
      (!s || j.edge_no.toLowerCase().includes(s) || String(j.serial || '').toLowerCase().endsWith(s) || String(j.watch_ref || '').toLowerCase().includes(s) ||
        String(j.watch_name || '').toLowerCase().includes(s) || String(j.rolex_service_no || '').toLowerCase().includes(s) || String(j.mrws_ref || '').includes(s) ||
        (sav && String(one(j.job_clients)?.name || '').toLowerCase().includes(s))))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs, filter, q, statuses])
  const count = s => (jobs || []).filter(j => j.status === s).length

  if (mode.view === 'intake' && !sav)
    return <IntakeView models={models} actions={actions} userId={userId} staffName={who?.(userId)}
      onDone={(id, receipt) => { load(); setMode(id ? { view: 'job', id, receipt } : { view: 'list' }) }} />
  if (mode.view === 'job' && !sav)
    return <JobView id={mode.id} receipt={mode.receipt} statuses={statuses} can={can} actions={actions} userId={userId} who={who}
      allParts={allParts} models={models}
      onBack={() => { load(); setMode({ view: 'list' }) }} />

  // ---- Service Manager: job list rail + working sheet ----
  if (sav) {
    const open = id => setMode({ view: 'job', id })
    return (
      <div className="sav">
        <div className="sav-top">
          <span className="sav-title">Rolex Service</span>
          <span className="grow" />
          {err && <span className="msg warn">{err}</span>}
          {can.intake && <button type="button" className="btn solid" onClick={() => setMode({ view: 'intake' })}>+ Take in a watch</button>}
        </div>
        <div className="sav-wrap">
          <aside className="sav-rail">
            <input type="search" placeholder="Search job #, client, serial, model" value={q} onChange={e => setQ(e.target.value)} aria-label="Search jobs" />
            <select value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter by status">
              <option value="open">In progress</option>
              {statuses.map(s => <option key={s.name} value={s.name}>{s.name} ({count(s.name)})</option>)}
              <option value="all">All statuses</option>
              <option value="deleted">Deleted</option>
            </select>
            <ul className="sav-jobs">
              {!jobs ? <li className="msg">Loading…</li> : shown.length ? shown.map(j => {
                const n = benchPrompts(j)
                const client = one(j.job_clients)?.name
                const model = [j.watch_ref && `M${String(j.watch_ref).replace(/^M/i, '')}`, j.watch_name].filter(Boolean).join(' ')
                return (
                  <li key={j.id}>
                    <button type="button" aria-current={mode.view === 'job' && mode.id === j.id} onClick={() => open(j.id)}>
                      <span className="jref">{j.edge_no}</span>
                      <span className={`pill k-${isPre(j) ? 'estimate' : kind(j.status)}`}>{j.status}</span>
                      <span className="nm">{[client, model || maskSerial(j.serial)].filter(Boolean).join(' · ') || j.service_type}</span>
                      <span className="nm"><WmTag name={j.assigned_to} names={wmNames} small /></span>
                      {(() => { const st = jobStage(j); return st.who === 'manager' ? <span className="nm todo">{st.label.replace(/^Service manager: /, '')}</span> : st.who === 'watchmaker' ? <span className="nm">{st.label}{n > 0 ? ` · ${n} to confirm` : ''}</span> : null })()}
                    </button>
                  </li>
                )
              }) : <li className="msg">No jobs here.</li>}
            </ul>
          </aside>
          <main className="sav-main">
            {mode.view === 'intake' ? (
              <IntakeView models={models} actions={actions} userId={userId} staffName={who?.(userId)}
                onDone={(id, receipt) => { load(); setMode(id ? { view: 'job', id, receipt } : { view: 'list' }) }} />
            ) : mode.view === 'job' ? (
              <JobView key={mode.id} id={mode.id} receipt={mode.receipt} statuses={statuses} can={can} actions={actions} userId={userId} who={who}
                allParts={allParts} models={models} tabs onListChange={load}
                onBack={() => { load(); setMode({ view: 'list' }) }} />
            ) : (
              <>
                <p className="msg">Pick a job from the list, or start with what needs doing:</p>
                {jobs && statuses.length > 0 && <TodoPanel jobs={jobs} kindOf={kind} can={can} onOpen={open} />}
              </>
            )}
          </main>
        </div>
      </div>
    )
  }

  return (
    <div className="panel">
      <div className="actions">
        <h2 className="grow">Rolex Service Overview</h2>
        <input type="search" placeholder="Job #, serial (last 4), ref, Rolex #, MRWS #" value={q} onChange={e => setQ(e.target.value)} style={{ width: 300 }} aria-label="Find job" />
        {can.intake && <button type="button" className="btn solid" onClick={() => setMode({ view: 'intake' })}>Take in a watch</button>}
      </div>
      <div className="chips small jobfilter">
        {[['open', 'In progress'], ['finished', 'Finished'], ['all', 'All']].map(([k, l]) => (
          <button key={k} type="button" className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      <WmScope names={wmNames} scope={scope} setScope={setScope} />
      {err && <p className="msg warn">{err}</p>}
      {!jobs ? <p className="msg">Loading…</p> : shown.length ? (() => {
        // One block per watchmaker in their colour (Richard, 2026-11-27), then grouped by stage in workshop order
        // Jobs given to "Sent to RCL" get their own column labelled Sent to RCL (Richard, 2026-12-02), not Unassigned
        const owners = scope === 'all' ? [...wmNames, RCL, null] : [scope === 'none' ? null : scope]
        const mine = o => shown.filter(j => (o ? j.assigned_to === o : !j.assigned_to || (!wmNames.includes(j.assigned_to) && j.assigned_to !== RCL)))
        const blocks = owners.map(o => [o, mine(o)]).filter(([o, l]) => l.length || (o && o !== RCL))
        // Watchmakers side by side (Richard, 2026-11-28): one column each in their colour, stages in workshop order, job cards
        return (
          <div className="wmcols">
            {blocks.map(([o, jl]) => (
              <section key={o || 'none'} className={'wmcol ' + wmClass(o, wmNames)}>
                <div className="wmcol-h"><b>{o || 'Unassigned'}</b> <span className="msg">{jl.length} job{jl.length === 1 ? '' : 's'}</span></div>
                {!jl.length && <p className="msg">No jobs assigned.</p>}
                {STAGES.map(([key, label, hint]) => [label, hint, jl.filter(j => stageOf(j, kind) === key)]).filter(g => g[2].length).map(([label, hint, list]) => (
                  <div key={label} className="wmcol-stage">
                    <div className="stage-h" title={hint}><b>{label}</b> <span className="msg">{list.length}</span></div>
                    {list.map(j => <JobCard key={j.id} j={j} onOpen={id => setMode({ view: 'job', id })} />)}
                  </div>
                ))}
              </section>
            ))}
          </div>
        )
      })() : <p className="msg">No jobs here yet.</p>}
    </div>
  )
}

// Watchmaker list: stages in workshop order
const STAGES = [
  ['assess', 'To assess', 'WSR check, conditions, requests, necessary and optional work'],
  ['client', 'With the service manager', 'assigning, estimate, client decision, confirmation'],
  ['parts', 'Waiting for parts', 'in service, parts ordered'],
  ['ready', 'Ready for the bench', 'approved / in service, next up'],
  ['bench', 'On the bench', 'polishing, timekeeping, final checks'],
  ['away', 'Sent to Rolex', 'at Rolex Toronto'],
  ['finished', 'Finished', 'completed, ready for pickup, picked up'],
  ['other', 'Other', 'declined service, cancelled'],
]
function stageOf(j, kind) {
  if (j.assigned_to === RCL) return 'away'
  if (isPre(j)) return jobStage(j).step === 'assess' ? 'assess' : 'client'
  if (j.status === 'In Service - Waiting for Parts') return 'parts'
  if (['Approved', 'In Service'].includes(j.status)) return 'ready'
  if (j.status === 'Declined Service') return 'other'
  if (['Polishing', 'Timekeeping', 'Final Checks'].includes(j.status)) return 'bench'
  if (j.status === 'Sent to Rolex' || kind(j.status) === 'away') return 'away'
  if (['Completed', 'Ready for Pickup', 'Picked up'].includes(j.status)) return 'finished'
  if (kind(j.status) === 'done') return 'finished'
  if (kind(j.status) === 'cancelled') return 'other'
  return 'bench'
}
