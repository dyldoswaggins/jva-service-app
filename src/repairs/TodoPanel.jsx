import { ROLEX_DIRECT, jobStage, finishBlockers, inStoreService, timingPassed, fmtDate, isProvisional, needsValidation, openPrompts, benchPrompts, watchLine, isPre } from '../rules.js'

// Rolex / Workflow v2.1 targets: estimate within 24 h of intake, confirmation within 24 h of the signed estimate —
// 3 days when it falls on a weekend (store closures / holidays: judge by eye).
const HOUR = 3600e3
export const dueFrom = at => {
  if (!at) return null
  const d = new Date(at), day = d.getDay()           // 0 Sun … 6 Sat
  return new Date(d.getTime() + (day === 0 || day === 6 || day === 5 ? 72 : 24) * HOUR)
}
const left = (due, now) => {
  const h = Math.round((due - now) / HOUR)
  return h < 0 ? { text: `${-h} h overdue`, late: true } : { text: h < 1 ? 'due now' : `due in ${h} h`, late: false }
}
const daysSince = (at, now) => Math.max(0, Math.floor((now - new Date(at)) / (24 * HOUR)))
const docs = (j, k) => (j.job_docs || []).some(d => d.kind === k)

// What needs doing, by role. Admin (service manager) gets the office queue; watchmakers get their bench queue.
export function todoBuckets(jobs, kindOf, can, now = new Date()) {
  const open = jobs.filter(j => kindOf(j.status) === 'open')
  const vintage = j => j.classification === 'Vintage'
  const toronto = j => vintage(j) || ROLEX_DIRECT(j) // Rolex Toronto handles it (Vintage; engraving goes straight there)
  const b = []
  if (can.edit) {
    // Chain of service (Richard, 2026-11-28): assign → watchmaker assesses → estimate → client → confirmation → repair → finish
    b.push({ key: 'assign', title: 'To assign', hint: 'New intakes: pick the watchmaker on the job (Watchmaker box)',
      rows: open.filter(j => jobStage(j).step === 'assign').map(j => { const l = left(dueFrom(j.intake_at), now); return { j, note: `taken in ${fmtDate(String(j.intake_at).slice(0, 10))} · estimate ${l.text}`, late: l.late } }) })
    b.push({ key: 'wsr', title: 'WSR serial check', hint: 'Service Manager: check the serial on WSR before the estimate',
      rows: open.filter(j => isPre(j) && !ROLEX_DIRECT(j) && !j.wsr_checked_at).map(j => ({ j, note: `serial ${j.serial || 'not entered'}` })) })
    b.push({ key: 'assessing', title: 'With the watchmakers', hint: 'Assessment in progress; comes back to you when sent',
      rows: open.filter(j => jobStage(j).step === 'assess').map(j => { const l = left(dueFrom(j.intake_at), now); const p = benchPrompts(j); return { j, note: `${j.assigned_to}${p ? ` · ${p} to confirm` : ''} · estimate ${l.text}`, late: l.late } }) })
    b.push({ key: 'validate', title: 'Watch validation', hint: 'Edge job #, WSC #, bracelet reference (not asked at the counter)',
      rows: open.filter(needsValidation).map(j => ({ j, note: [isProvisional(j) && 'Edge #', !j.rolex_service_no && 'WSC #', !j.bracelet_ref && 'bracelet ref'].filter(Boolean).join(', ') + ' needed' })) })
    b.push({ key: 'estimate', title: 'Estimates to prepare', hint: 'Assessment sent by the watchmaker · within 24 h of intake (3 days on weekends)',
      rows: open.filter(j => jobStage(j).step === 'estimate' && !docs(j, 'estimate'))
        .map(j => { const l = left(dueFrom(j.intake_at), now); return { j, note: `${l.text} · from ${j.assigned_to || 'watchmaker'}`, late: l.late } })
        .sort((a, b) => dueFrom(a.j.intake_at) - dueFrom(b.j.intake_at)) })
    b.push({ key: 'decision', title: 'Waiting for the client', hint: 'Estimate sent, no decision yet',
      rows: open.filter(j => docs(j, 'estimate') && !j.estimate_decision)
        .map(j => { const d = (j.job_docs || []).filter(x => x.kind === 'estimate').map(x => x.at).sort().pop(); const n = daysSince(d, now); return { j, note: `estimate ${n} day${n === 1 ? '' : 's'} ago`, late: n >= 7 } }) })
    b.push({ key: 'confirm', title: 'Confirmations to send', hint: 'Within 24 h of the signed estimate',
      rows: open.filter(j => j.estimate_decision && !docs(j, 'confirmation'))
        .map(j => { const l = left(dueFrom(j.decision_at), now); return { j, note: j.estimate_decision === 'refused' ? 'refused: acknowledge and arrange return' : l.text, late: l.late } }) })
    b.push({ key: 'ship', title: 'Send to Rolex Toronto', hint: 'Vintage: WSC Declaration and photos · Engraving: Rolex Engraving Request Form',
      rows: open.filter(j => toronto(j) && j.status !== 'Sent to Rolex').map(j => ({ j, note: `${ROLEX_DIRECT(j) ? 'engraving · ' : ''}in ${daysSince(j.intake_at, now)} day${daysSince(j.intake_at, now) === 1 ? '' : 's'}` })) })
    b.push({ key: 'notify', title: 'Call the client: ready', hint: 'Service complete, client not yet called or emailed',
      rows: jobs.filter(j => j.completed_at && !j.client_called_at && !j.client_emailed_at && !['Picked up', 'Cancelled'].includes(j.status)).map(j => ({ j, note: `completed ${fmtDate(j.completed_at)}` })) })
    b.push({ key: 'pickup', title: 'Waiting for pickup', hint: 'In the pickup cabinet',
      rows: jobs.filter(j => j.status === 'Ready for Pickup').map(j => { const n = daysSince(j.cabinet_at || j.completed_at, now); return { j, note: `${n} day${n === 1 ? '' : 's'}`, late: n > 30 } }) })
    b.push({ key: 'pick', title: 'Parts to pick', hint: 'Arrived and handed to the job automatically · tick in Inventory → To pick',
      rows: jobs.filter(j => (j.job_parts || []).some(l => l.state === 'active' && l.received_at && !l.picked_at))
        .map(j => { const n = (j.job_parts || []).filter(l => l.state === 'active' && l.received_at && !l.picked_at).length; return { j, note: `${n} part${n === 1 ? '' : 's'} received · to pick` } }) })
    b.push({ key: 'partsin', title: 'Requested parts received', hint: 'Parts the watchmaker asked for (not in the list) are in stock now · press Noted on the job',
      rows: jobs.filter(j => (j.job_part_requests || []).some(r => r.state === 'open' && r.received_at))
        .map(j => { const rs = (j.job_part_requests || []).filter(r => r.state === 'open' && r.received_at); return { j, note: rs.map(r => r.rmc).join(', ') + ' received' } }) })
    b.push({ key: 'invoice', title: 'Ready to invoice', hint: 'Done, no invoice yet',
      rows: jobs.filter(j => j.status === 'Completed' && j.estimate_decision === 'accepted' && !docs(j, 'invoice') && !finishBlockers(j).length).map(j => ({ j, note: 'service complete' })) })
  }
  b.push({ key: 'parts', title: 'Parts short', hint: 'Order in MRWS (Service Manager approves)',
    rows: open.filter(j => (j.job_parts || []).some(l => l.state === 'active' && l.short_qty > 0))
      .map(j => { const n = (j.job_parts || []).filter(l => l.state === 'active' && l.short_qty > 0).length; return { j, note: `${n} part${n === 1 ? '' : 's'} short` } }) })
  if (can.bench) {
    if (!can.edit) b.push({ key: 'prompts', title: 'To assess', hint: 'Assigned to you: prompts, parts and work, then Send to service manager',
      rows: open.filter(j => jobStage(j).step === 'assess').map(j => { const l = left(dueFrom(j.intake_at), now); return { j, note: `${openPrompts(j)} to confirm · estimate ${l.text}`, late: l.late } })
        .sort((a, b) => dueFrom(a.j.intake_at) - dueFrom(b.j.intake_at)) })
    b.push({ key: 'qc', title: 'Final QC', hint: 'Timing passed: a second watchmaker checks and signs off',
      rows: open.filter(j => inStoreService(j) && timingPassed(j) && !j.qc_at).map(j => ({ j, note: 'timing passed · QC sign-off needed' })) })
    const eta = j => j.eta_override || j.eta_quoted || '9999'
    b.push({ key: 'bench', title: 'Bench queue', hint: 'Approved work, by ETA',
      rows: open.filter(j => jobStage(j).step === 'service').sort((a, b) => (eta(a) < eta(b) ? -1 : eta(a) > eta(b) ? 1 : a.intake_at < b.intake_at ? -1 : 1))
        .map(j => ({ j, note: `${j.status}${j.eta_override || j.eta_quoted ? ` · ETA ${fmtDate(j.eta_override || j.eta_quoted)}` : ''}` })) })
  }
  return b
}

export default function TodoPanel({ jobs, kindOf, can, onOpen }) {
  const buckets = todoBuckets(jobs, kindOf, can).filter(x => x.rows.length)
  if (!buckets.length) return <div className="todo empty"><span className="msg">Nothing waiting. ✓</span></div>
  return (
    <div className="todo">
      {buckets.map(x => (
        <section key={x.key} className={`todo-card${x.rows.some(r => r.late) ? ' late' : ''}`}>
          <h3>{x.title} <span className="count">{x.rows.length}</span></h3>
          <p className="msg">{x.hint}</p>
          <ul>
            {x.rows.slice(0, 6).map(({ j, note, late }) => (
              <li key={j.id}>
                <button type="button" className="link" onClick={() => onOpen(j.id)}><b className="mono">{j.edge_no}</b> {watchLine(j)}</button>
                <span className={`msg${late ? ' warn' : ''}`}>{note}</span>
              </li>
            ))}
            {x.rows.length > 6 && <li className="msg">+ {x.rows.length - 6} more</li>}
          </ul>
        </section>
      ))}
    </div>
  )
}

// Service Manager dashboard (Richard, 2026-11-28): the same to-dos, one column per watchmaker (their colour), one card per job
// with every task on it; urgent first (overdue: warn colour), then needs attention (due within 12 h, parts short, parts
// received: gold), then the rest. Never red / green (§8).
const LEVEL = { urgent: 0, attention: 1, normal: 2 }
const LEVEL_TEXT = { urgent: 'Urgent', attention: 'Needs attention' }
function levelOf(key, j, late, now) {
  if (late) return 'urgent'
  if (key === 'parts' || key === 'partsin' || key === 'pick') return 'attention'
  const due = ['assign', 'assessing', 'estimate', 'wsr'].includes(key) ? dueFrom(j.intake_at) : key === 'confirm' ? dueFrom(j.decision_at) : null
  return due && due - now <= 12 * HOUR ? 'attention' : 'normal'
}
export function TodoByWatchmaker({ jobs, kindOf, can, onOpen, names, wmClass }) {
  const now = new Date()
  const byJob = new Map()
  for (const x of todoBuckets(jobs, kindOf, can, now)) for (const r of x.rows) {
    const e = byJob.get(r.j.id) || { j: r.j, tasks: [] }
    e.tasks.push({ key: x.key, title: x.title, note: r.note, level: levelOf(x.key, r.j, r.late, now) })
    byJob.set(r.j.id, e)
  }
  if (!byJob.size) return <div className="todo empty"><span className="msg">Nothing waiting. ✓</span></div>
  for (const e of byJob.values()) { e.tasks.sort((a, b) => LEVEL[a.level] - LEVEL[b.level]); e.level = e.tasks[0].level }
  const cols = [...names, null].map(n => ({ n, items: [...byJob.values()].filter(e => (names.includes(e.j.assigned_to) ? e.j.assigned_to : null) === n)
    .sort((a, b) => LEVEL[a.level] - LEVEL[b.level] || (dueFrom(a.j.intake_at) - dueFrom(b.j.intake_at))) })).filter(c => c.items.length)
  const count = l => [...byJob.values()].filter(e => e.level === l).length
  return (
    <>
      <p className="todo-legend msg">
        <span className="lvl urgent">Urgent {count('urgent')}</span> overdue · <span className="lvl attention">Needs attention {count('attention')}</span> due within 12 h, parts short or received · then the rest
      </p>
      <div className="todo-wm">
        {cols.map(c => (
          <section key={c.n || 'none'} className={`todo-wmcol ${wmClass(c.n, names)}`}>
            <h4>{c.n || 'Unassigned'} <span className="count">{c.items.length} job{c.items.length === 1 ? '' : 's'}</span></h4>
            {c.items.map(({ j, tasks, level }) => (
              <article key={j.id} className={`todo-job lvl-${level}`}>
                <button type="button" className="link" onClick={() => onOpen(j.id)}>
                  <b className="mono">{j.edge_no}</b>{j.client_name ? ` · ${j.client_name}` : ''} <span className="msg">{watchLine(j)}</span>
                </button>
                {LEVEL_TEXT[level] && <span className={`lvl ${level}`}>{LEVEL_TEXT[level]}</span>}
                <ul>
                  {tasks.map(t => (
                    <li key={t.key} className={`lvl-${t.level}`}><b>{t.title}</b> <span className="msg">{t.note}</span></li>
                  ))}
                </ul>
              </article>
            ))}
          </section>
        ))}
      </div>
    </>
  )
}
