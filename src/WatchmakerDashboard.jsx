import { useEffect, useMemo, useState } from 'react'
import { api } from './data.js'
import { jobStage, fmtDate, inStoreService, openPrompts, timingPassed, watchLine } from './rules.js'
import { dueFrom } from './repairs/TodoPanel.jsx'
import { WmScope } from './repairs/Assign.jsx'
import JobCard from './repairs/JobCard.jsx'
import { RCL, useWatchmakerScope, useWatchmakers, wmClass } from './watchmakers.js'

// Watchmaker dashboard ("Bench", the watchmaker's home): what to assess, what's next on the bench and what each watch still needs.
// No client details and no costs (watchmakers see retail only).
const HOUR = 3600e3, DAY = 24 * HOUR
const monday = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x }
const dayStart = s => (s ? new Date(String(s).length === 10 ? s + 'T12:00:00' : s) : null)
const short = j => (j.job_parts || []).filter(l => l.state === 'active' && l.short_qty > 0).length
const etaOf = j => j.eta_override || j.eta_quoted || null
const mins = s => (s == null ? '—' : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')}`)
// What the watch needs next, in workflow order
const nextStep = j => short(j) ? { t: `Parts short (${short(j)})`, warn: true } : !timingPassed(j)
  ? { t: j.status === 'Timekeeping' ? 'Timing analysis' : j.status === 'Polishing' ? 'Polishing' : 'Service' }
  : !j.qc_at ? { t: 'Final QC', warn: false } : { t: 'Ready to finish' }

export default function WatchmakerDashboard({ onOpenJob }) {
  const [jobs, setJobs] = useState(null)
  const [statuses, setStatuses] = useState([])
  const [settings, setSettings] = useState({})
  const [time, setTime] = useState({}) // job id → seconds on the job
  const [q, setQ] = useState('') // search: client name, job #, serial, model (Richard, 2026-11-28)
  const [err, setErr] = useState('')
  const names = useWatchmakers()
  const [scope0, setScope] = useWatchmakerScope()
  const scope = scope0 === RCL ? 'all' : scope0 // Sent to RCL jobs are not on the Bench // All / one watchmaker / Unassigned, kept on this device
  const ownerOf = j => (j.assigned_to && names.includes(j.assigned_to) ? j.assigned_to : null)
  const load = () => api.loadJobs({ names: true }).then(setJobs).catch(e => setErr(e.message))
  useEffect(() => {
    load()
    api.loadStatuses().then(setStatuses).catch(() => {})
    api.loadSettings().then(setSettings).catch(() => {})
    return api.subscribe({ onJob: () => load() })
  }, [])
  const kindOf = s => statuses.find(x => x.name === s)?.kind || 'open'

  const m = useMemo(() => {
    if (!jobs) return null
    const now = new Date(), wk = monday(now)
    const mineAll = jobs.filter(j => scope === 'all' || (scope === 'none' ? !ownerOf(j) : ownerOf(j) === scope))
    const open = mineAll.filter(j => ['open', 'away'].includes(kindOf(j.status)))
    // Chain of service: only jobs the service manager has assigned, until the watchmaker sends the assessment
    const assess = open.filter(j => jobStage(j).step === 'assess')
      .map(j => ({ j, due: dueFrom(j.intake_at) })).sort((a, b) => a.due - b.due)
    const bench = open.filter(j => jobStage(j).step === 'service' && inStoreService(j))
      .sort((a, b) => ((etaOf(a) || '9999') < (etaOf(b) || '9999') ? -1 : (etaOf(a) || '9999') > (etaOf(b) || '9999') ? 1 : a.intake_at < b.intake_at ? -1 : 1))
    // Every other open job still shows (Richard, 2026-12-02): assessed and with the service manager / client, at Rolex, etc.
    const waiting = open.filter(j => !assess.some(x => x.j === j) && !bench.includes(j) && jobStage(j).step !== 'assign' && j.assigned_to !== RCL)
      .sort((a, b) => (a.intake_at < b.intake_at ? -1 : 1))
    const qc = bench.filter(j => timingPassed(j) && !j.qc_at)
    const timing = bench.filter(j => !timingPassed(j) && j.status === 'Timekeeping')
    const parts = open.filter(j => short(j))
    const doneWeek = mineAll.filter(j => dayStart(j.completed_at) >= wk && inStoreService(j)).length
    const wpw = Math.max(Number(settings.bench?.watches_per_week) || 6, 0.5)
    return { now, assess, waiting, overdue: assess.filter(x => x.due < now).length, bench, qc, timing, parts, doneWeek, wpw }
  }, [jobs, statuses, settings, scope, names])

  // Time on each job on the bench (the same quiet counter as the job page)
  useEffect(() => {
    if (!m) return
    for (const j of [...m.bench, ...m.assess.map(x => x.j)].slice(0, 16))
      if (!(j.id in time)) api.jobTime(j.id).then(r => setTime(t => ({ ...t, [j.id]: r?.seconds ?? null }))).catch(() => {})
  }, [m])

  if (err) return <p className="msg warn">{err}</p>
  if (!m) return <p className="msg">Loading your bench…</p>
  const left = d => { const h = Math.round((d - m.now) / HOUR); return h < 0 ? { t: `${-h} h overdue`, late: true } : { t: h < 1 ? 'due now' : `due in ${h} h`, late: false } }
  const daysTo = e => Math.round((dayStart(e) - m.now) / DAY)

  return (
    <div className="dash">
      <div className="actions">
        <h2 className="grow">{scope === 'all' ? 'Bench' : scope === 'none' ? 'Unassigned work' : scope + '’s bench'}</h2>
        <span className="msg">{m.now.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })}</span>
        <input type="search" className="benchsearch" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, job #, serial, model" aria-label="Search jobs" />
      </div>

      <WmScope names={names} scope={scope} setScope={setScope} />

      <div className="kpis">
        <Tile label="1 · To assess" value={m.assess.length} alert={m.overdue ? `${m.overdue} estimate${m.overdue === 1 ? '' : 's'} overdue` : null} sub="before the estimate (24 h)" />
        <Tile label="2 · Approved on the bench" value={m.bench.length} sub={`≈ ${Math.round((m.bench.length / m.wpw) * 10) / 10} weeks at ${m.wpw} a week`} />
        <Tile label="3 · Timing due" value={m.timing.length} sub="in Timekeeping, no pass yet" />
        <Tile label="4 · Final QC" value={m.qc.length} sub="timing passed, second check needed" alert={m.qc.length ? 'sign-off needed' : null} />
        <Tile label="5 · Done this week" value={`${m.doneWeek} / ${m.wpw}`} sub="services completed vs target" />
      </div>

      {/* Watchmakers side by side (Richard, 2026-11-28): one column each in their colour, job cards with the client name */}
      {q.trim() ? (() => {
        // Search every job (any stage, any watchmaker): client name, job #, serial (any part), model number or name
        const words = q.trim().toLowerCase().split(/\s+/)
        const hay = j => [j.edge_no, j.client_name, j.serial, j.watch_ref, j.watch_name, j.assigned_to, j.status].filter(Boolean).join(' ').toLowerCase()
        const found = jobs.filter(j => words.every(w => hay(j).includes(w))).slice(0, 40)
        return (
          <section className="panel">
            <h3>Search <span className="msg">· {found.length} job{found.length === 1 ? '' : 's'} for “{q.trim()}”</span></h3>
            {found.length ? <div className="searchcards">{found.map(j => <div key={j.id} className={wmClass(ownerOf(j), names)}><JobCard j={j} onOpen={onOpenJob} right={{ text: (ownerOf(j) || 'Unassigned') }} /></div>)}</div>
              : <p className="msg">No job matches.</p>}
          </section>
        )
      })() : <>
      <div className="wmcols">
      {(scope === 'all' ? [...names, ...(m.assess.some(x => !ownerOf(x.j)) || m.bench.some(j => !ownerOf(j)) || m.waiting.some(j => !ownerOf(j)) ? [null] : [])] : [scope === 'none' ? null : scope]).map(o => {
        const assess = m.assess.filter(x => ownerOf(x.j) === o), bench = m.bench.filter(j => ownerOf(j) === o), waiting = m.waiting.filter(j => ownerOf(j) === o)
        return (
          <section key={o || 'none'} className={'wmcol ' + wmClass(o, names)}>
            <div className="wmcol-h"><b>{o || 'Unassigned'}</b> <span className="msg">{assess.length} to assess · {bench.length} on the bench{waiting.length ? ` · ${waiting.length} waiting` : ''}</span></div>
            <div className="wmcol-stage">
              <div className="stage-h" title="Assigned by the service manager: prompts, parts and work, then Send to service manager"><b>To assess</b> <span className="msg">{assess.length}</span></div>
              {assess.length ? assess.map(({ j, due }) => { const l = left(due); return <JobCard key={j.id} j={j} onOpen={onOpenJob} time={mins(time[j.id])} right={{ text: 'estimate ' + l.t, warn: l.late }} /> })
                : <p className="msg">Nothing to assess. ✓</p>}
            </div>
            <div className="wmcol-stage">
              <div className="stage-h" title="Approved work, by ETA"><b>Next up on the bench</b> <span className="msg">{bench.length}</span></div>
              {bench.length ? bench.map(j => { const n = nextStep(j), e = etaOf(j), d = e ? daysTo(e) : null
                const when = e ? (d < 0 ? -d + ' day' + (d === -1 ? '' : 's') + ' late' : 'ETA ' + fmtDate(e)) : ''
                return <JobCard key={j.id} j={j} onOpen={onOpenJob} time={mins(time[j.id])} right={{ text: n.t + (when ? ' · ' + when : ''), warn: n.warn || (d != null && d < 0) }} /> })
                : <p className="msg">No approved work waiting. ✓</p>}
            </div>
            {waiting.length > 0 && (
              <div className="wmcol-stage">
                <div className="stage-h" title="Assessed: with the service manager or the client (estimate, decision, confirmation), or at Rolex"><b>Waiting: service manager / client</b> <span className="msg">{waiting.length}</span></div>
                {waiting.map(j => <JobCard key={j.id} j={j} onOpen={onOpenJob} time={mins(time[j.id])} right={{ text: jobStage(j).label }} />)}
              </div>
            )}
          </section>
        )
      })}
      </div>

      {m.parts.length > 0 && (
        <section className="panel">
          <h3>Parts short <span className="msg">· ordered in MRWS by the Service Manager</span></h3>
          <ul className="plain">{m.parts.map(j => (
            <li key={j.id}><button type="button" className="link" onClick={() => onOpenJob(j.id)}><b className="mono">{j.edge_no}</b>{j.client_name ? ' · ' + j.client_name : ''} {watchLine(j)}</button>
              <span className="msg"> · {short(j)} part{short(j) === 1 ? '' : 's'} short · {j.status}</span></li>
          ))}</ul>
        </section>
      )}
      </>}
    </div>
  )
}

function Tile({ label, value, sub, alert }) {
  return (
    <div className="kpi">
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}</span>
      {alert ? <span className="kpi-alert">⚠ {alert}</span> : sub ? <span className="msg">{sub}</span> : null}
    </div>
  )
}
