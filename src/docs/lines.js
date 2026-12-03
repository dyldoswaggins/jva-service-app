import { conditionText } from '../rules.js'
// The one place that decides what goes on the Estimate, Confirmation and Invoice.
// Rolex: Necessary and Optional work separated; every service and every charged part listed with MSRP CAD (tax excl.).
// CTR kit / In-CTR / upgrade parts are inside the CTR set price and are never printed.

const lc = s => String(s || '').toLowerCase()
// Template capitalisation: "Complete Overhaul", "Replace Crystal", "Clean Case and Bracelet"
export const tc = s => String(s || '').replace(/\S+/g, (w, i) => (i && /^(and|or|of|the|a|an|to|in|on|with|for)$/i.test(w) ? w.toLowerCase() : /^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w))

export function documentLines(job, allParts) {
  const necessary = [], optional = [], removed = []
  // Service Manager overrides (Richard, 2026-12-01, migration 050): delete a line from the estimate, or move it between
  // Necessary works and Options. Parts stay on the job (stock unchanged). Typed (extra) lines move the same way; deleting one removes it.
  const ov = job.line_overrides || {}
  const place = (line, kind) => {
    const o = ov[line.key] || {}
    if (o.hidden) return removed.push({ ...line, defaultKind: kind })
    if (o.kind && o.kind !== kind) { line.moved = true; kind = o.kind }
    if (o.decision && !line.decision) line.decision = o.decision
    // Renamed part / detail (Richard, 2026-12-01): only the wording on the sheet and documents; the part stays on the job
    line.autoDetail = [...(line.subs || []), ...(line.parts || [])].join('. ')
    if (o.detail != null) { line.subs = o.detail ? [o.detail] : []; line.parts = []; line.detailEdited = true }
    ;(kind === 'optional' ? optional : necessary).push(line)
  }
  const rolex = job.estimate_source === 'rolex' // converted from Rolex Toronto's estimate: only those lines
  if (!rolex) {
  // Vintage: the analysis fee is charged whatever the client decides on the Rolex estimate
  // (no line on a service-warranty-only Vintage repair: vintage_fee 0, Richard 2026-11-27)
  if (job.classification === 'Vintage' && Number(job.vintage_fee ?? NaN) !== 0) place({ key: 'vintage_fee', label: 'Rolex Vintage Analysis Fee', price: job.vintage_fee ?? null, source: 'vintage' }, 'necessary')
  if (job.service_type === 'CTR') {
    place({ key: 'ctr', label: 'Complete Overhaul', price: job.ctr_price ?? null, subs: ['Clean Case and Bracelet', ...(job.polish && !(Number(job.polish_price) > 0) ? ['Refinish Case and Bracelet'] : [])], source: 'ctr' }, 'necessary')
  }
  if (job.polish && (Number(job.polish_price) > 0 || job.service_type !== 'CTR')) place({ key: 'polish', label: 'Refinish Case and Bracelet', price: job.polish_price ?? null, source: 'polish' }, 'necessary')
  for (const l of job.job_parts || []) {
    if (l.kind !== 'billable') continue
    if (l.state !== 'active' && l.decision !== 'declined') continue      // removed before the client saw it
    const p = allParts?.get?.(l.part_id) || {}
    const line = {
      key: 'part:' + l.id, id: l.id, source: 'part', decision: l.decision || null, component: l.component, term: l.condition_term,
      label: `Replace ${tc(lc(l.component))}${l.qty > 1 ? ` (×${l.qty})` : ''}`,
      parts: [`${l.rmc} ${lc(p.name)}`.trim()],
      price: l.retail != null ? Math.round(l.retail * l.qty * 100) / 100 : null,
      retailUnit: l.retail, qty: l.qty,
    }
    place(line, l.required === 'optional' ? 'optional' : 'necessary')
  }
  }
  for (const x of job.extra_lines || []) {
    if (rolex !== (x.source === 'rolex')) continue
    const line = { key: 'extra:' + x.id, id: x.id, source: 'extra', label: tc(x.label) + (x.footnote ? ' (1)' : ''), price: x.price ?? null,
      subs: x.subs || (x.details ? [x.details] : []), parts: x.parts || [], decision: x.decision || null, included: !!x.included, rolex: x.source === 'rolex',
      component: x.component || null, term: x.term || null }
    place(line, x.kind === 'optional' ? 'optional' : 'necessary')
  }
  // OK ticks on Options, saved as soon as they are ticked (Richard, 2026-12-01): the Confirmation and Invoice include them
  for (const l of optional) if (ov[l.key]?.ok) l.ok = true
  return { necessary, optional, removed }
}

// Reasons given for separately charged (billable) parts (Dylan, 2026-11-12): printed under "Watch analysis" after the conditions
export function partReasons(job, conditionsText = '') {
  const seen = new Set(), have = String(conditionsText).toLowerCase()
  return (job.job_parts || []).filter(l => l.kind === 'billable' && l.reason && (l.state === 'active' || l.decision === 'accepted'))
    .map(l => l.reason.trim().replace(/[.\s]+$/, '')).filter(r => { const k = r.toLowerCase(); if (seen.has(k) || have.includes(k)) return false; seen.add(k); return true })
    .map(r => r[0].toUpperCase() + r.slice(1))
}
// Watch analysis as printed: the confirmed conditions only, as on the job sheet (Richard, 2026-12-01: the reasons for added
// parts are no longer printed after them; replaces Dylan's 2026-11-12 rule)
export function analysisText(job, conditionText) {
  const cond = conditionText((job.job_conditions || []).filter(c => c.state === 'confirmed'))
  return cond ? cond + '.' : ''
}

// Automatic wording for Customer Requests and Watch Analysis on the documents (the job sheet shows it, editable)
const capF = s => String(s || '').replace(/^./, c => c.toUpperCase())
const lowF = s => String(s || '').replace(/^./, c => c.toLowerCase())
const requestList = job => (job.estimate_source === 'rolex' && job.rolex_estimate?.requests
  ? job.rolex_estimate.requests.split(/,\s*/) : (job.job_requests || []).map(r => r.request))
// SAV: one line, "Perform complete overhaul, repair bracelet, replace crystal"
export const autoRequests = job => requestList(job).map((r, i) => (i ? lowF(r) : capF(r))).join(', ')
// The Service Manager's own wording (migration 051), or null when it is only the automatic wording, possibly with a
// repeated word from before 2026-12-03 ("crystal chipped, chipped"): then the automatic wording is used again
const normW = s => String(s ?? '').replace(/\b(\w+), \1\b/gi, '$1').trim()
export const ownWording = (text, auto) => (text != null && String(text).trim() && normW(text) !== normW(auto) ? text : null)
export const autoAnalysis = job => (job.estimate_source === 'rolex' && job.rolex_estimate?.analysis) || analysisText(job, conditionText) || 'No marks found.'

// Optional work must be backed by a confirmed finding in the watch analysis (Dylan, 2026-11-09)
export const findings = job => (job.job_conditions || []).filter(c => c.state === 'confirmed')
export const isBacked = (job, component, term) =>
  !!component && !!term && findings(job).some(c => lc(c.component) === lc(component) && lc(c.term) === lc(term))
export const unbackedOptional = (job, allParts) => documentLines(job, allParts).optional.filter(l => !l.decision && !l.rolex && !l.moved && !isBacked(job, l.component, l.term))

export const sumLines = lines => Math.round(lines.reduce((s, l) => s + (Number(l.price) || 0), 0) * 100) / 100
export const unpriced = lines => lines.filter(l => l.price == null && !l.included)

// Accepted / declined after the client's decision
export function decidedLines(job, allParts) {
  const { necessary, optional: opt0 } = documentLines(job, allParts)
  const optional = opt0.map(l => ({ ...l, isOption: true })) // accepted options print under an "Options" heading (Richard, 2026-12-01)
  const refused = job.estimate_decision === 'refused'
  // Before "Record decision": the ticked (OK) options count as accepted, the others as declined
  if (!job.estimate_decision) return { accepted: [...necessary, ...optional.filter(l => l.ok)], declined: optional.filter(l => !l.ok), refused: false }
  return {
    accepted: refused ? [] : [...necessary, ...optional.filter(l => l.decision === 'accepted')],
    declined: optional.filter(l => l.decision === 'declined' || refused),
    refused,
  }
}

export const EXCHANGE_NOTE = 'This estimate is intended to inform the Client on the price of a service. It does not attest to or guarantee the ' +
  'authenticity of a watch. All component prices are calculated on an exchange basis, including any potential return of precious material, and ' +
  'therefore any replaced components will not be returned. All replacement components will be of the current generation available.'

// "While examining your watch, our watchmakers found that the crystal is chipped. …" — one per priced finding
export function autoNotes(job, allParts) {
  if (job.estimate_source === 'rolex') return (job.rolex_estimate?.notes || []).filter(n => !/^This estimate is intended to inform/i.test(n)).join('\n')
  const { necessary, optional } = documentLines(job, allParts)
  const out = []
  for (const l of [...necessary, ...optional].filter(x => (x.source === 'part' || x.source === 'extra') && x.component && x.term)) {
    const nec = necessary.includes(l)
    out.push(`While examining your watch, our watchmakers found that the ${lc(l.component)} is ${lc(l.term)}. ` +
      (nec ? 'Its replacement is necessary and is included in the necessary work.' : 'Therefore its replacement is proposed in the optional work.'))
  }
  for (const r of job.job_requests || []) {
    if (r.state === 'declined') out.push(`Regarding your request "${r.request}": ${r.reason || 'it is not included in this estimate'}.`)
  }
  return out.join('\n')
}
