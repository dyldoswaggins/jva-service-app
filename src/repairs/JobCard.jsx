import { benchPrompts, fmtDate, maskSerial, watchLine, isPre } from '../rules.js'

// One job as a compact card for the watchmaker screens (Richard, 2026-11-28):
// job # · client name, then the watch, then service and the one thing that matters now (right).
// right: optional { text, warn } shown on the right of the last line (e.g. "due in 5 h", "Timing analysis").
export default function JobCard({ j, onOpen, right, time }) {
  const n = benchPrompts(j)
  return (
    <button type="button" className="jcard" onClick={() => onOpen(j.id)}>
      <span className="jcard-top">
        <b className="mono">{j.edge_no}</b>
        {j.client_name && <span className="jcard-client">{j.client_name}</span>}
        <span className="grow" />
        <span className="jcard-status">{j.status}</span>
      </span>
      <span className="jcard-watch">{watchLine(j)}{j.serial ? <span className="msg"> · {maskSerial(j.serial)}</span> : ''}</span>
      <span className="jcard-foot">
        <span className="msg">{[j.service_type, j.classification].filter(Boolean).join(' · ')}</span>
        {isPre(j) && n > 0 && <b className="tag warn">{n} to confirm</b>}
        {(() => { const ls = (j.job_parts || []).filter(l => l.state === 'active'), pick = ls.filter(l => l.received_at && !l.picked_at).length, short = ls.filter(l => l.short_qty > 0).length
          return short ? <b className="tag warn">{short} part{short === 1 ? '' : 's'} short</b> : pick ? <b className="tag warn">{pick} received · to pick</b> : ls.some(l => l.received_at) ? <span className="gold-ok">✓ Parts received</span> : null })()}
        <span className="grow" />
        {time != null && <span className="msg">{time}</span>}
        {right ? <span className={right.warn ? 'tag warn' : 'jcard-right'}>{right.warn ? '⚠ ' : ''}{right.text}</span>
          : (j.eta_override || j.eta_quoted) ? <span className="msg">ETA {fmtDate(j.eta_override || j.eta_quoted)}</span> : null}
      </span>
    </button>
  )
}
