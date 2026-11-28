// Rolex Service Overview (Richard, 2026-11-28): the watchmaker's assessment as one report for the service manager,
// laid out like JVA's sample ("Rolex Service Overview — JVA #…"): Intake, Watch details, Service required, Watch analysis,
// Parts, Service checklist (service advisor), After service. Made when the watchmaker taps "Send to service manager",
// filed on the job's Documents (client data: Admin / Sales only) and emailed to the service manager (send-doc).
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { CONDITIONS, money, watchLine } from '../rules.js'

const W = 612, H = 792, L = 34, R = 578
const INK = rgb(0.08, 0.1, 0.12), MUTED = rgb(0.38, 0.42, 0.44), RULE = rgb(0.55, 0.6, 0.62), BAND = rgb(0.93, 0.94, 0.95), LINE = rgb(0.85, 0.87, 0.88)
const ymd = d => (d ? String(d).slice(0, 10) : '')
const one = x => (Array.isArray(x) ? x[0] : x) || null

// Service required rows, left and right columns, as on the sample
const LEFT = ['Crown & Tube', 'Crystal', 'Bezel', 'Barrel Bridge', 'Auto Upper Bridge', 'Winding Bridge', 'Train Wheel Bridge']
const RIGHT = ['Oscillating Weight', 'Dial', 'Hands', 'Caseback', 'Bracelet', 'Clasp', 'Rate Adjustment']
// Which row a part or service line belongs to (analysis component first, then words in its name)
function rowFor(component, text) {
  const c = String(component || ''), t = String(text || '').toLowerCase()
  if (/crown/i.test(c) || /crown|tube/.test(t)) return 'Crown & Tube'
  if (/crystal/i.test(c) || /crystal/.test(t)) return 'Crystal'
  if (/bezel/i.test(c) || /bezel|insert/.test(t)) return 'Bezel'
  if (/barrel bridge/.test(t)) return 'Barrel Bridge'
  if (/automatic bridge|auto.*bridge|upper bridge|reversing.*bridge/.test(t)) return 'Auto Upper Bridge'
  if (/winding/.test(t)) return 'Winding Bridge'
  if (/train.*bridge|going train/.test(t)) return 'Train Wheel Bridge'
  if (/oscillating|rotor/.test(t)) return 'Oscillating Weight'
  if (/dial/i.test(c) || /dial/.test(t)) return 'Dial'
  if (/hands/i.test(c) || /hand/.test(t)) return 'Hands'
  if (/case back/i.test(c) || /case ?back/.test(t)) return 'Caseback'
  if (/clasp/i.test(c) || /clasp/.test(t)) return 'Clasp'
  if (/bracelet|springbar|link/i.test(c) || /bracelet|link|spring ?bar|strap/.test(t)) return 'Bracelet'
  if (/timing|rate|amplitude|regulat/.test(t)) return 'Rate Adjustment'
  return 'Other'
}

export async function makeServiceOverview({ job, clientName, submittedBy, partNames = new Map(), date = new Date() }) {
  const pdf = await PDFDocument.create()
  const reg = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold), ital = await pdf.embedFont(StandardFonts.HelveticaOblique)
  let page, y
  const newPage = () => { page = pdf.addPage([W, H]); y = H - 40 }
  const need = h => { if (y - h < 50) newPage() }
  const wrap = (text, font, size, width) => {
    const out = []; let line = ''
    for (const w of String(text ?? '').split(/\s+/).filter(Boolean)) {
      const t = line ? line + ' ' + w : w
      if (font.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = w } else line = t
    }
    if (line) out.push(line)
    return out
  }
  const text = (s, x, yy, size = 9, font = reg, color = INK) => page.drawText(String(s ?? ''), { x, y: yy, size, font, color })
  const section = title => {
    need(40); y -= 14
    text(title.toUpperCase(), L, y, 9.5, bold); y -= 6
    page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.8, color: RULE }); y -= 16
  }
  // Three label / value columns per row
  const grid = rows => {
    const cw = (R - L) / 3
    for (const row of rows) {
      const cells = row.map(([label, value]) => ({ label, lines: wrap(value || '', reg, 9, cw - 12) }))
      const h = 12 + Math.max(1, ...cells.map(c => c.lines.length)) * 12 + 8
      need(h)
      cells.forEach((c, i) => {
        const x = L + i * cw
        text(c.label.toUpperCase(), x, y, 7, bold, MUTED)
        c.lines.forEach((ln, k) => text(ln, x, y - 13 - k * 12, 9))
      })
      y -= h
    }
  }
  const table = (cols, rows, opts = {}) => {
    const head = () => {
      need(18 + 16)
      page.drawRectangle({ x: L, y: y - 5, width: R - L, height: 16, color: BAND })
      cols.forEach(c => text(c.label.toUpperCase(), c.x, y, 7, bold, MUTED)); y -= 18
    }
    head()
    for (const r of rows) {
      const cells = cols.map((c, i) => wrap(r[i] ?? '', i === 0 && opts.boldFirst ? bold : reg, 8.5, c.w - 6))
      const notes = r.note ? wrap(r.note, ital, 8, R - (opts.noteX || L) - 6) : []
      const h = Math.max(1, ...cells.map(c => c.length)) * 11 + notes.length * 10 + 8
      if (y - h < 50) { newPage(); head() }
      cols.forEach((c, i) => cells[i].forEach((ln, k) => text(ln, c.x, y - k * 11, 8.5, i === 0 && opts.boldFirst ? bold : reg)))
      notes.forEach((ln, k) => text(ln, opts.noteX || L, y - Math.max(1, ...cells.map(c => c.length)) * 11 - k * 10 + 1, 8, ital, MUTED))
      y -= h
      page.drawLine({ start: { x: L, y: y + 4 }, end: { x: R, y: y + 4 }, thickness: 0.4, color: LINE })
    }
  }
  const box = (x, yy, on) => {
    page.drawRectangle({ x, y: yy - 1, width: 7.5, height: 7.5, borderWidth: 0.7, borderColor: INK })
    if (on) text('x', x + 1.6, yy, 7.5, bold)
  }

  newPage()
  text(`Rolex Service Overview — JVA #${job.edge_no || ''}`, L, y, 16, bold); y -= 10

  // ---- Intake ----
  const reqs = (job.job_requests || []).filter(r => r.state !== 'declined').map(r => r.request).filter(Boolean)
  const toronto = job.classification === 'Vintage' || job.service_type === 'Engraving' || job.status === 'Sent to Toronto'
  section('Intake')
  grid([
    [['Client', clientName || ''], ['Date of intake', ymd(job.intake_at)], ['Submitted by', submittedBy || job.assigned_to || '']],
    [['JVA #', job.edge_no], ['WSC #', job.rolex_service_no], ['Service type', job.service_type]],
    [['Requests', reqs.join('; ')], ['Work location', toronto ? 'Rolex Toronto' : 'In house'], ['MRWS #', job.mrws_ref]],
  ])

  // ---- Watch details ----
  section('Watch details')
  const bracelet = [job.bracelet_ref, job.bracelet].filter(Boolean).join(' / ')
  const braceletInfo = [job.bracelet_links && `Links: ${job.bracelet_links}`, job.clasp_code && `Clasp: ${job.clasp_code}`].filter(Boolean).join(', ')
  grid([
    [['Ref # / model / description', watchLine(job)], ['Serial #', job.serial], ['Calibre', job.calibre]],
    [['Movement #', job.movement_no || job.movement_serial], ['Dial ref # & description', [job.dial_ref, job.dial].filter(Boolean).join(' / ')], ['Dial serial #', job.dial_serial || 'N/A']],
    [['Bracelet # & description', bracelet], ['Bracelet info', braceletInfo], ['', '']],
  ])

  // ---- Service required: billable / added parts and the work lines, by component ----
  const items = []
  for (const l of (job.job_parts || []).filter(x => x.state === 'active' && x.kind !== 'ctr_kit')) {
    const name = partNames.get(l.part_id) || ''
    items.push({ row: rowFor(l.component, `${name} ${l.reason || ''}`), status: l.kind === 'billable' ? (l.required === 'optional' ? 'Optional' : 'Required') : 'In CTR',
      detail: [l.rmc, name, l.retail != null ? money(l.retail * l.qty) : null, l.reason].filter(Boolean).join(' · ') })
  }
  for (const x of job.extra_lines || []) {
    if (/overhaul/i.test(x.label || '')) continue
    items.push({ row: rowFor(x.component, `${x.label || ''} ${x.details || ''}`), status: x.kind === 'optional' ? 'Optional' : 'Required',
      detail: [x.label, x.details, Number(x.price) ? money(x.price) : null].filter(Boolean).join(' · ') })
  }
  section('Service required')
  const byRow = r => items.filter(i => i.row === r)
  const others = byRow('Other')
  const half = (R - L) / 2
  const colsSR = [{ x: L + 6, label: 'Component' }, { x: L + 100, label: 'Status' }, { x: L + 150, label: 'Part # & retail cost' }]
  need(18); page.drawRectangle({ x: L, y: y - 5, width: R - L, height: 16, color: BAND })
  ;[0, half].forEach(dx => colsSR.forEach(c => text(c.label.toUpperCase(), c.x + dx, y, 7, bold, MUTED))); y -= 18
  const leftRows = [...LEFT, ...others.slice(0, Math.ceil(others.length / 2)).map(() => 'Other'), 'Other']
  const rightRows = [...RIGHT, ...others.slice(Math.ceil(others.length / 2)).map(() => 'Other'), 'Other']
  let oi = 0
  const cellFor = r => (r === 'Other' ? (others[oi] ? [others[oi++]] : []) : byRow(r))
  const n = Math.max(leftRows.length, rightRows.length)
  for (let i = 0; i < n; i++) {
    const sides = [leftRows[i], rightRows[i]].map(r => (r ? { r, its: cellFor(r) } : null))
    const blocks = sides.map(sd => sd ? { name: wrap(sd.r, reg, 8.5, 88), st: sd.its.map(x => x.status).join(', '), det: wrap(sd.its.map(x => x.detail).join('; '), reg, 8, half - 160) } : null)
    const h = Math.max(1, ...blocks.filter(Boolean).flatMap(b => [b.name.length, b.det.length])) * 11 + 8
    if (y - h < 50) newPage()
    blocks.forEach((b, k) => {
      if (!b) return
      const dx = k * half
      b.name.forEach((ln, j) => text(ln, colsSR[0].x + dx, y - j * 11, 8.5))
      if (b.st) text(b.st, colsSR[1].x + dx, y, 8.5, bold)
      b.det.forEach((ln, j) => text(ln, colsSR[2].x + dx, y - j * 11, 8))
    })
    y -= h
    page.drawLine({ start: { x: L, y: y + 4 }, end: { x: R, y: y + 4 }, thickness: 0.4, color: LINE })
  }

  // ---- Watch analysis: every analysis item, confirmed conditions + notes ----
  const confirmed = (job.job_conditions || []).filter(c => c.state === 'confirmed')
  section('Watch analysis')
  table([{ x: L + 6, w: 150, label: 'Item' }, { x: L + 158, w: R - L - 160, label: 'Condition' }],
    CONDITIONS.map(({ c }) => {
      const mine = confirmed.filter(x => x.component === c)
      const row = [c, mine.map(x => x.term).join(', ')]
      const notes = mine.map(x => x.note).filter(Boolean).join(' ')
      if (notes) row.note = notes
      return row
    }), { boldFirst: true, noteX: L + 158 })

  // ---- Parts: everything beyond the CTR kit, then the kit in one line ----
  const extra = (job.job_parts || []).filter(x => x.state === 'active' && x.kind !== 'ctr_kit')
  const kit = (job.job_parts || []).filter(x => x.state === 'active' && x.kind === 'ctr_kit')
  section('Parts')
  const partRows = extra.map((l, i) => [String(i + 1), l.rmc, '', String(l.qty), [partNames.get(l.part_id), l.reason, l.short_qty ? `${l.short_qty} short · order` : null].filter(Boolean).join(' · '), l.short_qty ? '[x]' : '[ ]'])
  if (kit.length) partRows.push([String(partRows.length + 1), `CTR kit (${kit.length} parts)`, '', String(kit.reduce((s, l) => s + l.qty, 0)), 'Automatic, not printed on client documents', ''])
  if (!partRows.length) partRows.push(['', 'No parts', '', '', '', ''])
  table([{ x: L + 6, w: 30, label: '#' }, { x: L + 44, w: 130, label: 'Rolex #' }, { x: L + 179, w: 80, label: 'JVA #' }, { x: L + 262, w: 60, label: 'Qty' },
    { x: L + 329, w: 180, label: 'Remarks' }, { x: L + 520, w: 30, label: 'MRWS' }], partRows)

  // ---- Service checklist (service advisor) ----
  const docs = new Set((job.job_docs || []).map(d => d.kind))
  const vintageFee = Number(job.vintage_fee) > 0
  section('Service checklist (service advisor)')
  const leftC = [['Receipt', true], ['Legal Notices', true, 1], ['Immediate proceed', job.service_type !== 'Engraving'], ['Rolex Vintage Analysis Fee', vintageFee],
    ['Estimate', docs.has('estimate')], ['Legal Notices', docs.has('estimate'), 1], ['Estimate signed (accepted / not)', !!job.estimate_decision], ['Estimate digital copy', docs.has('estimate')]]
  const lastTiming = (job.timing || []).slice(-1)[0]
  const rightC = [['Confirmation', docs.has('confirmation')], ['Legal Notices', docs.has('confirmation'), 1], ['Confirmation digital copy', docs.has('confirmation')], ['Invoice', docs.has('invoice')],
    ['Invoice digital copy', docs.has('invoice')], ['Timing analysis', lastTiming?.result === 'pass'], ['Chronoscope service analysis', false], ['Complete paperwork digital copy', true]]
  need(leftC.length * 15 + 6)
  for (let i = 0; i < leftC.length; i++) {
    ;[[leftC[i], L], [rightC[i], L + 280]].forEach(([it, x]) => { if (!it) return; const dx = it[2] ? 12 : 0; box(x + dx, y, it[1]); text(it[0], x + dx + 13, y, 8.5) })
    y -= 15
  }

  // ---- After service ----
  section('After service')
  grid([
    [['Bracelet MFG code out', ''], ['Case serial number', job.serial], ['Dial serial number', job.dial_serial || '']],
    [['Movement serial number', job.movement_serial || job.movement_no || ''], ['Service end date / completion', ymd(job.completed_at)], ['', '']],
  ])
  y -= 4
  text('REMARKS & OBSERVATIONS', L, y, 7, bold, MUTED); y -= 14
  for (const ln of wrap(job.remarks || '—', reg, 9, R - L - 10)) { need(14); text(ln, L + 6, y, 9); y -= 12 }

  // Footer on every page
  const pages = pdf.getPages()
  pages.forEach((p, i) => p.drawText(`JVA #${job.edge_no || ''} · Rolex Service Overview · ${ymd(date.toISOString())} · page ${i + 1} of ${pages.length}`, { x: L, y: 24, size: 7, font: reg, color: MUTED }))
  return new Blob([await pdf.save()], { type: 'application/pdf' })
}
export const serviceOverviewFileName = job => `JVA-${job.edge_no}-Rolex-Service-Overview.pdf`
