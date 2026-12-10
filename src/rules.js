// Business rules — the ONE place for parts maths, order limits, matching and formatting.
// Pages import from here; never repeat these rules elsewhere (CLAUDE.md §2).

export const CATS = {
  Case: ['Crown', 'Crystals', 'Gaskets', 'Bezels', 'Case backs', 'Pushers', 'Screws', 'TBD'],
  Bracelet: ['Spring bars', 'Links', 'Clasps', 'Screws', 'Bracelets', 'Straps', 'TBD'],
  Movement: ['15xx', '20xx', '21xx', '22xx', '30xx', '31xx', '32xx', '41xx', 'Interchangeable', 'TBD'],
  Display: ['Hands', 'Dials', 'Screws'],
}
export const CAT_ORDER = Object.keys(CATS)
export const PACKS = [1, 5, 10, 20, 25, 50, 100]

// Rolex order limits per job
export const ORDER_LIMIT = { A: 25, B: 5, C: 1 }
export const orderClassText = abc =>
  abc === 'A' ? 'up to 25 per job' : abc === 'B' ? 'up to 5 per job' : abc === 'C' ? '1 only per job' : ''

// EDGE usage window Jan 2025 – Oct 2026
export const USAGE_MONTHS = 22

// ---------- ids ----------
export const partId = rmc => 'p_' + String(rmc).replace(/[^A-Za-z0-9_\-.~:@+]/g, '_')
export const modelId = ref => 'm_' + String(ref).toUpperCase().replace(/[^A-Z0-9]/g, '')

// ---------- repairs ----------
// Strict condition terms, from the Rolex Service Overview Worksheet. `intake: false` = watchmaker only.
// Every part offers Scratched (Richard, 2026-12-03)
export const CONDITIONS = [
  { c: 'Case', t: ['Discoloured', 'Scratched', 'Dented', 'Chipped', 'Worn', 'Damaged'] },
  { c: 'Bezel', t: ['Discoloured', 'Scratched', 'Dented', 'Chipped', 'Worn', 'Damaged'] },
  { c: 'Disc for bezel', t: ['Discoloured', 'Scratched', 'Dented', 'Chipped', 'Damaged'] },
  { c: 'Crystal', t: ['Chipped', 'Cracked', 'Damaged', 'Scratched', 'Missing'] },
  { c: 'Case middle part', t: ['Dented', 'Scratched', 'Damaged', 'Worn'] },
  { c: 'Case back', t: ['Scratched', 'Engraved', 'Damaged', 'Worn'] },
  { c: 'Crown', t: ['Damaged', 'Dented', 'Scratched', 'Worn', 'Corroded', 'Missing', 'Deformed'] },
  { c: 'Crown tube', t: ['Damaged', 'Corroded', 'Not water resistant', 'Missing', 'Worn', 'Scratched'] },
  { c: 'Dial', t: ['Discoloured', 'Scratched', 'Stained', 'Spotted', 'Corroded', 'Chipped', 'Cracked'] },
  { c: 'Hands', t: ['Discoloured', 'Scratched', 'Stained', 'Missing'] },
  { c: 'Bracelet', t: ['Dented', 'Scratched', 'Stretched', 'Worn', 'Modified', 'Broken', 'Damaged'] },
  { c: 'Clasp', t: ['Dented', 'Damaged', 'Not intended', 'Deformed', 'Missing', 'Corroded', 'Scratched'] },
  { c: 'Lugs', t: ['Damaged', 'Missing', 'Worn', 'Broken', 'Cracked', 'Dented', 'Scratched'] },
  { c: 'Springbars', t: ['Damaged', 'Missing', 'Worn', 'Broken', 'Cracked', 'Scratched'] },
  { c: "Mov't bridges", t: ['No issues', 'Barrel', 'Train', 'Winding', 'Auto upper', 'Scratched'], intake: false },
  { c: 'Balance wheel', t: ['Within spec', 'Requires replacement', 'Scratched'], intake: false, single: true },
  { c: 'Oscillating weight', t: ['Within spec', 'Worn', 'Damaged', 'Requires replacement', 'Scratched'], intake: false },
]
export const termsFor = component => CONDITIONS.find(x => x.c === component)?.t || []
export const SERVICE_TYPES = ['CTR', 'Partial', 'Warranty', 'Quick Service', 'Engraving']
// Engraving requests go straight to Rolex Toronto: no watchmaker assessment, estimate or bench queue (Dylan, 2026-11-12)
export const ROLEX_DIRECT = j => j?.service_type === 'Engraving'
// Serviced in our workshop (not Vintage / engraving / sent to Toronto / Rolex's own estimate)
// Estimate stage (Richard, 2026-11-28, migration 047): before the client approves. Stock comes off when a job leaves it
// (except to Declined Service or Cancelled); the watchmaker's prompts must be answered first.
export const PRE = ['Intake', 'Estimate Sent to Client']
export const isPre = j => PRE.includes(j?.status)
export const inStoreService = j => !(j?.classification === 'Vintage' || ROLEX_DIRECT(j) || j?.status === 'Sent to Rolex' || j?.estimate_source === 'rolex')
// jobs.timing holds the service timing tests and, marked intake: true, the optional Intake Timing Analysis (Richard, 2026-12-03).
// Only service tests count for pass / QC / invoice.
export const serviceTimings = j => (j?.timing || []).filter(s => !s.intake)
export const intakeTimings = j => (j?.timing || []).filter(s => s.intake)
export const timingPassed = j => serviceTimings(j).slice(-1)[0]?.result === 'pass'
// Invoice, Done and Ready for pickup wait for a passed timing analysis and the final QC sign-off (Dylan, 2026-11-12)
export const finishBlockers = j => inStoreService(j) ? [!timingPassed(j) && 'timing analysis passed', !j?.qc_at && 'final QC signed off'].filter(Boolean) : []
export const ENGRAVING_REQUEST = 'Engraving by Rolex'
// Customer requests in Rolex wording (Rolex Harmonized documents)
export const REQ = {
  overhaul: 'Perform complete overhaul',
  refinish: 'Refinish case and bracelet',
  noCase: 'Do not refinish case',
  noBracelet: 'Do not refinish bracelet',
}
export const REQUEST_OPTIONS = ['Replace crystal', 'Adjust bracelet', 'Timekeeping check', 'Water resistance test', 'Repair crown', 'Replace bracelet']
// Classification at intake (Rolex Service Workflow v2.1): decides the forms, where it is serviced and who handles parts
export const CLASSES = [
  { name: 'Modern', hint: 'Serviced in-store · Receipt' },
  { name: 'Classic', hint: 'Serviced in-store or at Rolex Toronto (Model/Reference depending) · Receipt' }, // Richard, 2026-11-26
  { name: 'Vintage', hint: 'Rolex Toronto · Vintage Analysis Fee' },
]
export const VINTAGE_REQUEST = 'Perform vintage analysis and estimate'
// Vintage repair covered by the Rolex service warranty (Richard, 2026-11-27): no analysis fee unless that box is ticked too
export const VINTAGE_WARRANTY_REQUEST = 'Vintage repair under Rolex service warranty'
// Requests that are part of a complete overhaul anyway (no extra work)
export const CTR_INCLUDED = ['Adjust bracelet', 'Timekeeping check', 'Water resistance test']
// Workflow golden rule 3 (Dylan, 2026-11-09): give the client a timeframe at intake only for a plain CTR,
// i.e. no optional service (polishing) and no requested work beyond the overhaul. Otherwise timing comes with the estimate.
export const timeframeAtIntake = ({ isCTR, polish, requests }) =>
  !!isCTR && !polish && (requests || []).every(r => CTR_INCLUDED.includes(r.request || r))
// JVA Number: plain digits as JVA writes it (114486) or Edge format (124595-001) (Richard, 2026-11-27; migration 037)
export const JOB_NO = /^\d{4,7}(-\d{3})?$/
// Provisional job # given at intake until the Service Manager enters the Edge job # (watch validation): P<yymmdd>-<nn>
export const isProvisional = j => /^P\d{6}-\d{2,3}$/.test(j?.edge_no || '')
export const needsValidation = j => isProvisional(j) || !j?.rolex_service_no || !j?.bracelet_ref

// ---------- Rolex watch description (mandatory on Receipt, Estimate, Confirmation, Invoice) ----------
// 1. Model number + description: "M126710BLNR Rolex GMT-Master II"
export const watchLine = j => {
  const ref = String(j.watch_ref || '').trim().toUpperCase()
  const name = String(j.watch_name || '').trim().replace(/^rolex\s+/i, '')
  return [ref && (ref.startsWith('M') ? ref : 'M' + ref), 'Rolex', name].filter(Boolean).join(' ')
}
// 3. Bracelet reference + description: "20-93150-20 Rolex Oyster Fliplock Steel"
export const braceletLine = j => [j.bracelet_ref, j.bracelet].filter(Boolean).join(' ')
// 4. Dial ref # first, then the description, on every form (Richard, 2026-12-01); no "Dial" word added (Richard, 2026-12-02):
// "13/179178-34 Rose, pink markers P LGN"
export const dialLine = j => [String(j.dial_ref || '').trim(), String(j.dial || '').trim()].filter(Boolean).join(' ')
// Rolex standard service lead times on documents
export const LEAD_TIMES = [10, 15, 20] // business days
export const weeksUntil = iso => (iso ? Math.max(1, Math.round((new Date(iso + 'T12:00:00') - new Date()) / (7 * 864e5))) : null)
export const maskSerial = s => (s ? '•••' + String(s).slice(-4) : '')
// "Crystal scratched, Bezel dented (at 2)"
// One finding at a time, each with its part and its note
// The same finding twice (intake + bench) is written once (Richard, 2026-12-03: "crystal chipped, chipped")
// Watch analysis always in alphabetical order: part, then condition (Richard, 2026-12-03)
const abc = (a, b) => String(a || '').localeCompare(String(b || ''), 'en', { sensitivity: 'base' })
export const byPart = list => [...(list || [])].sort((a, b) => abc(a.component, b.component) || abc(a.term, b.term))
export const conditionText = list => {
  // Each finding names its part, with its own note right after it (Richard, 2026-12-03):
  // "Case dented (Medium dings throughout), case scratched (Light scratches on lugs), crown scratched"
  const by = new Map()
  for (const x of byPart(list)) {
    const t = String(x.term).toLowerCase(), k = `${x.component}|${t}`
    const g = by.get(k) || { c: x.component, t, notes: new Set() }
    if (x.note) g.notes.add(x.note); by.set(k, g)
  }
  // Sentence case (Richard, 2026-12-01): only the first word keeps its capital ("Case scratched, bezel worn, train wheel bridge
  // scratched"); words in capitals (e.g. GMT) stay as they are
  const low = s => String(s).replace(/\b([A-Z])([a-z'’]*)\b/g, (_, a, b) => a.toLowerCase() + b)
  return [...by.values()].map((g, i) => `${i ? low(g.c) : g.c} ${g.t}${g.notes.size ? ` (${[...g.notes].join('; ')})` : ''}`).join(', ')
}
// Prompts the watchmaker must answer before the estimate goes out
// (+1 until the WSR serial number check is done — Rolex: before any intervention / the estimate)
// The watchmaker's prompts only: intake conditions to confirm + client requests to answer (Richard, 2026-11-28).
// The WSR serial check is the Service Manager's; openPrompts() adds it and still gates leaving Estimate.
export const benchPrompts = job =>
  (job.job_conditions || []).filter(c => c.state === 'to_confirm').length +
  (job.job_requests || []).filter(r => r.state === 'to_review').length
export const openPrompts = job =>
  (job.job_conditions || []).filter(c => c.state === 'to_confirm').length +
  (job.job_requests || []).filter(r => r.state === 'to_review').length +
  (job.wsr_checked_at ? 0 : 1)

// ---------- invoices ----------
// The 11.5 stock confirmation already counts everything received up to this date:
// invoices dated on or before it update cost only, never stock.
export const STOCK_BASELINE_DATE = '2026-11-05'
export const invoiceCanAddStock = isoDate => !!isoDate && isoDate > STOCK_BASELINE_DATE

// Strip packaging codes: B3135-5100-G100 → 3135-5100 ×100 units; V14-601 → 14-601 ×1
export function splitRef(ref) {
  let s = String(ref || '').replace(/\s+/g, '').toUpperCase(), pack = 1
  if (/^B(?=\d)/.test(s)) {
    s = s.slice(1)
    const m = s.match(/^(.*)-([A-Z])(\d+)$/)
    if (m) { s = m[1]; pack = Number(m[3]) || 1 }
  } else if (/^V(?=\d)/.test(s)) s = s.slice(1)
  return { rmc: s, pack }
}
// Not parts: M = watches, E = tools / service cards, RP / IMR = promo
export const isSkippedRef = ref => /^(M\d|E\d|E-|RP[-\d]|IMR[-\d])/i.test(String(ref || '').trim())

// Best guess for a part that isn't in the list yet (staff check it afterwards)
export function guessCat(rmc, desc) {
  const t = String(desc || '').toUpperCase()
  if (rmc.startsWith('13/') || /\bDIAL\b/.test(t)) return ['Display', 'Dials', '']
  if (/^(14|15|410|41S)-/.test(rmc) || /\bHAND/.test(t)) return ['Display', 'Hands', '']
  if (/^20-/.test(rmc)) return ['Bracelet', 'Bracelets', '']
  if (/^21\d-/.test(rmc) || /\bSTRAP\b|\bSTR\b/.test(t)) return ['Bracelet', 'Straps', '']
  if (/^(23|32)-/.test(rmc))
    return ['Bracelet', /CLASP/.test(t) ? 'Clasps' : /\bSCREW|\bSCR\b/.test(t) ? 'Screws' : /SPRING ?BAR|\bBAR\b/.test(t) ? 'Spring bars' : /LINK/.test(t) ? 'Links' : 'TBD', '']
  if (/\bSCREW|\bSCR\b/.test(t) && /^(24|25|29|31\d)-/.test(rmc)) return ['Case', 'Screws', '']
  if (rmc.startsWith('29-') || (rmc.startsWith('316-') && /GASKET|GSK/.test(t))) return ['Case', 'Gaskets', '']
  if (rmc.startsWith('25')) return ['Case', 'Crystals', '']
  if (/^24-P/.test(rmc) || /PUSHER/.test(t)) return ['Case', 'Pushers', '']
  if (rmc.startsWith('24-')) return ['Case', 'Crown', '']
  if (rmc.startsWith('311-') || /CASE BACK/.test(t)) return ['Case', 'Case backs', '']
  if (/^(313|315|317)-/.test(rmc) || /BEZEL|INSERT/.test(t)) return ['Case', 'Bezels', '']
  if (/^(316|319)-/.test(rmc)) return ['Case', 'Gaskets', '']
  const MV = ['15xx', '20xx', '21xx', '22xx', '30xx', '31xx', '32xx', '41xx']
  const m = rmc.match(/^(\d{4})-/)
  if (m && MV.includes(m[1].slice(0, 2) + 'xx')) return ['Movement', m[1].slice(0, 2) + 'xx', m[1]]
  const c = t.match(/\b(15|20|21|22|30|31|32|41)\d\d\b/)
  if (c) return ['Movement', c[1] + 'xx', c[0]]
  return ['Movement', 'Interchangeable', '']
}
export function guessAbc(desc) {
  const t = String(desc || '').toUpperCase()
  if (/SCREW|GASKET|GSK|SPRING ?BAR|\bBAR\b/.test(t)) return 'A'
  if (/\bDIAL\b|BRACELET|CASE BACK|BEZEL|CERAMIC|\b18 ?[YWP]G?\b|RL18/.test(t)) return 'C'
  return 'B'
}

// ---------- stock ----------
export const isCounted = p => typeof p.qty === 'number'

// Units per pack: stored `pack`, else from a B…-XY ref (Y = units)
export function packOf(p) {
  if (typeof p.pack === 'number' && p.pack > 0) return p.pack
  for (const r of String(p.edge_refs || '').split(/,\s*/)) {
    const m = r.trim().toUpperCase().match(/^B.*-([A-Z])(\d+)$/)
    if (m) return Number(m[2]) || 1
  }
  return 1
}
// Packs of 5+ are reordered in whole packs
export const bigPack = p => { const k = packOf(p); return k >= 5 ? k : 0 }

// About two months' cover from past use, at least 1 if used
export const suggestedMin = p => (p.used ? Math.max(1, Math.ceil((p.used / USAGE_MONTHS) * 2)) : 0)
export const minIsSet = p => typeof p.min === 'number'
export function minOf(p) {
  const m = minIsSet(p) ? p.min : suggestedMin(p)
  const k = bigPack(p)
  return k && m > 0 ? Math.ceil(m / k) * k : m
}
export const isLow = p => isCounted(p) && minOf(p) > 0 && p.qty <= minOf(p)

export function reorderList(parts) {
  return parts
    .filter(p => !p.archived && (isLow(p) || p.reorder_req))   // reorder_req = ticked after a CTR ("Always Order")
    .map(p => {
      const k = bigPack(p)
      const short = Math.max(1, minOf(p) - (p.qty ?? 0))
      return { p, need: k ? Math.ceil(short / k) * k : short, packs: k ? Math.ceil(short / k) : 0 }
    })
    .sort((a, b) => 'ABC'.indexOf(a.p.abc || 'B') - 'ABC'.indexOf(b.p.abc || 'B') || (b.p.used || 0) - (a.p.used || 0))
}

export const locStr = p =>
  [p.lcab && 'C' + p.lcab, p.ldrw && 'D' + p.ldrw, p.ltab && 'T' + p.ltab].filter(Boolean).join('·')

export function sortParts(list) {
  return list.sort(
    (a, b) =>
      CAT_ORDER.indexOf(a.cat) - CAT_ORDER.indexOf(b.cat) ||
      (CATS[a.cat] || []).indexOf(a.sub) - (CATS[b.cat] || []).indexOf(b.sub) ||
      String(a.cal || '').localeCompare(String(b.cal || '')) ||
      String(a.rmc).localeCompare(String(b.rmc), undefined, { numeric: true })
  )
}

// ---------- models ----------
const digits = x => String(x || '').replace(/\D/g, '')
export const fitsOf = p => String(p.fits || '').split(/[,;\s]+/).map(x => x.trim()).filter(Boolean)
export const calsOf = m => String(m.cal || '').split(/[,;/\s]+/).map(x => x.trim()).filter(Boolean)

// A part fits a model when its `fits` contains the ref (digits match) OR its calibre is one of the model's
export function fitsModel(p, m) {
  const d = digits(m.ref)
  return (d.length >= 4 && fitsOf(p).some(f => digits(f) === d)) || (!!p.cal && calsOf(m).includes(p.cal))
}
export function modelsMatching(models, q) {
  q = String(q || '').trim().toLowerCase()
  if (q.length < 3) return []
  const qd = digits(q)
  return models.filter(
    m =>
      (qd.length >= 4 && qd === q.replace(/[^0-9]/g, '') && digits(m.ref).startsWith(qd)) ||
      String(m.ref).toLowerCase() === q ||
      (/[a-z]/.test(q) && String(m.name || '').toLowerCase().includes(q))
  )
}
export const addFit = (p, ref) => {
  ref = String(ref || '').trim().toUpperCase()
  if (!ref || fitsOf(p).some(f => digits(f) && digits(f) === digits(ref))) return null
  return fitsOf(p).concat(ref).join(', ')
}

// ---------- formatting ----------
export const money = n =>
  '$' + (Number(n) || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const num = n => (Number(n) || 0).toLocaleString('en-CA')
export const fmtTime = t =>
  t ? new Date(t).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''
export const fmtDate = d =>
  d ? new Date(d + 'T12:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' }) : ''

// CSV that opens cleanly in Excel
export function toCsv(rows) {
  if (!rows.length) return ''
  const cols = Object.keys(rows[0])
  const cell = v => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
  }
  return '﻿' + [cols.join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n')
}
export function download(name, text, type = 'text/csv') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

// ---- Chain of service (Richard, 2026-11-28) ----
// Sales intake → Service Manager assigns → watchmaker assesses (prompts, parts, work) and sends it → Service Manager:
// estimate, client decision, confirmation → watchmaker: repair, timing, QC, "Service done" → Service Manager: call, pickup, invoice.
// Returns who has the job now and the step: { who: 'manager' | 'watchmaker' | 'rolex' | null, step, label }.
const hasDoc = (j, k) => (j.job_docs || []).some(d => d.kind === k)
export function jobStage(j) {
  const wm = j.assigned_to || 'the watchmaker'
  if (['Picked up', 'Cancelled'].includes(j.status)) return { who: null, step: 'closed', label: j.status }
  if (j.status === 'Sent to Rolex') return { who: 'rolex', step: 'toronto', label: 'At Rolex Toronto' }
  // "Sent to RCL" picked in the Watchmaker box (Richard, 2026-12-02): the job is at Rolex Canada, not with a watchmaker
  if (j.assigned_to === 'Sent to RCL') return { who: 'rolex', step: 'toronto', label: 'Sent to RCL (Rolex Toronto)' }
  if (ROLEX_DIRECT(j) || j.classification === 'Vintage') return { who: 'manager', step: 'toronto', label: 'Service manager: send to Rolex Toronto' }
  if (j.completed_at || ['Completed', 'Ready for Pickup'].includes(j.status)) return { who: 'manager', step: 'finish', label: 'Service manager: call the client, pickup, invoice' }
  if (isPre(j) && !j.estimate_decision) {
    if (!j.assigned_to) return { who: 'manager', step: 'assign', label: 'Service manager: assign a watchmaker' }
    if (!j.assessed_at) return { who: 'watchmaker', step: 'assess', label: `With ${wm}: assessment` }
    return { who: 'manager', step: 'estimate', label: hasDoc(j, 'estimate') ? 'Service manager: waiting for the client' : 'Service manager: estimate to prepare' }
  }
  if (j.estimate_decision === 'refused') return { who: 'manager', step: 'refused', label: 'Service manager: client refused, arrange return' }
  if (j.estimate_decision && !hasDoc(j, 'confirmation')) return { who: 'manager', step: 'confirm', label: 'Service manager: confirmation to send' }
  return { who: 'watchmaker', step: 'service', label: `With ${wm}: repair` }
}

// Bracelets, links, straps and clasps on a Rolex delivery also go into The Edge (retail inventory) (Richard, 2026-12-10).
// Returns 'Bracelet' | 'Link' | 'Strap' | 'Clasp' or null. Screws, tubes, axles, pins and spring bars are workshop parts only.
export function edgeKind(rmc, desc, part) {
  const t = `${desc || ''} ${part?.name || ''}`.toUpperCase().trim(), r = String(rmc || '')
  if (/SCREW|SPRING ?BAR|\bTUBE\b|\bAXLE|\bPIN\b|GASKET|^RIVET/.test(t)) return null
  if (/^20-\d/.test(r)) return 'Bracelet'
  if (/^21\d-/.test(r)) return 'Strap'
  const sub = part?.cat === 'Bracelet' ? { Bracelets: 'Bracelet', Links: 'Link', Straps: 'Strap', Clasps: 'Clasp' }[part.sub] : null
  if (sub) return sub // the part list knows best
  if (/\bCLASP|SAFETY CATCH/.test(t)) return 'Clasp'
  if (/STRAP|OYSTERFLEX|ALLIGATOR|CALFSKIN|LEATHER|ELASTOMER/.test(t)) return 'Strap'
  if (/\bLINK/.test(t)) return 'Link'
  if (/BRACELET|^BRA\b/.test(t)) return 'Bracelet'
  return null
}

// ---- Consignment overview (Richard, 2026-12-10, migration 056) ----
// Words from the CONSIGNMENT sheet of JVA's "Consignment Overview Template.xlsx"
export const CONSIGN_PICKUP_NOTE = '*Completion of this section confirms that the client has picked up their item and it is no longer at J. Vair. Additionally, completion indicates that the client has inspected his item and has no concerns.*'
export const CONSIGN_STATUSES = ['Active', 'Sold', 'Returned']
const cnum = v => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v))
// J. Vair commission = sale amount × rate %; consignor's cheque = sale amount − commission. A typed amount wins over the calculation.
export function consignmentTotals(d = {}) {
  const sale = cnum(d.sale_amount), rate = cnum(d.commission_rate)
  const calcCom = sale != null && rate != null ? Math.round(sale * rate) / 100 : null
  const commission = cnum(d.commission_total) ?? calcCom
  const calcCons = sale != null && commission != null ? Math.round((sale - commission) * 100) / 100 : null
  const consignor = cnum(d.consignor_total) ?? calcCons
  return { commission: commission ?? '', consignor: consignor ?? '', calcCom, calcCons }
}
// Status follows the sheet: returned once the client has picked the item up, sold once a sale is recorded
export const consignmentStatus = d => (d.pickup_date || d.received_on ? 'Returned' : d.sale_date || cnum(d.sale_amount) != null || d.sold_to ? 'Sold' : 'Active')

// ---- Consignment agreement (Richard, 2026-12-10): JVA's paper "Consignment Agreement" + "Consignment List", word for word.
// Signed first; its details are the same fields as the Consignment Overview (one record), so they fill the overview by themselves.
export const CONSIGN_AGREEMENT = {
  intro: 'On the following terms and conditions, I hereby appoint J Vair Anderson Jewellers Ltd. ("JVA") as my agent and authorize JVA to sell the item (the "item") described on the attached consignment list. This appointment and authorization shall remain in force until the item sells or I retrieve the item.',
  clauses: rate => [
    '1. JVA will offer the item for sale at the list price provided and is authorized to accept offers at or above the minimum acceptable price.',
    '2. I understand that the item may be displayed for sale after these terms and conditions have been signed and any necessary repair work has been paid for in full.',
    '3. I may retrieve the item at any time before its sale, provided that all repair and professional fees have been paid in full and I agree that I will retrieve the item within thirty (30) days of a request from JVA.',
    '4. To retrieve the item, I must present government-issued photo identification.',
    `5. I agree to pay JVA a ${rate || '____'}% commission fee which will be deducted from the sale price of the item. The shipping charges and any charges associated with the payment method used by the buyer (credit card, paypal) will be deducted from my proceeds of the sale.`,
    '6. The liability of JVA in respect of the item, including any loss or damage to the item, howsoever caused, will in no event exceed 75% of the list sale price.',
  ],
  confirm: 'I confirm that I have read and that I understand the above, and the agreement meets with my approval.',
  retrievalTitle: 'Retrieval Acknowledgment:',
  retrieval: 'I acknowledge that I have retrieved the Item in good order and that this consignment agreement has been terminated.',
  footer: ['409 – 3rd Street SW, Calgary AB T2P 4Z2', '(403) 266-1669 – info@jvairanderson.com'],
  listRows: 7, // rows on the paper Consignment List
  defaultRate: '25',
}
// The overview's Item description and Initial pricing follow the consignment list until typed over on the overview
export function consignAuto(d = {}) {
  const items = (d.items || []).filter(i => i && (i.desc || i.list))
  const prices = items.map(i => cnum(i.list)).filter(v => v != null)
  return { item: items.map(i => i.desc).filter(Boolean).join('\n'), initial_price: prices.length ? String(prices.reduce((a, b) => a + b, 0)) : '' }
}
export const withConsignAuto = d => { const a = consignAuto(d); return { ...d, item: d.item ?? a.item, initial_price: d.initial_price ?? a.initial_price } }
