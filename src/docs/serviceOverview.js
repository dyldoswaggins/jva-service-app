// Rolex Service Overview (Richard, 2026-11-28): the watchmaker's assessment as one report for the service manager.
// Copies JVA's sample "Rolex Service Overview — JVA #…" (Downloads/Rolex Service Overview.pdf), measured from that PDF:
// margins 33.7 / 578.2, title 17.25 pt, green section headings (#0f5132) with a 0.75 pt green rule, field grid of 3 columns
// (x 33.7 / 219.7 / 405.7, 172.5 wide) with dark letter-spaced labels and #e6e2da underlines, tables with #d9d5cc grid lines and
// #f4f2ee header rows (grey #6b6f6c headings), Service required as two tables side by side, item names bold, notes italic.
// Made when the watchmaker taps "Send to service manager", filed on the job's Documents and emailed to the service manager.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { CONDITIONS, byPart, money, serviceTimings } from '../rules.js'
import { addedServices } from '../repairs/JobOverview.jsx'

const W = 612, H = 792, L = 33.7, R = 578.2
const hex = h => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255)
const DIM = hex('#565656'), INK = hex('#1d1f1e'), LABEL = hex('#191a1a'), HEAD = hex('#6b6f6c'), GREEN = hex('#0f5132')
const GRID = hex('#d9d5cc'), BAND = hex('#f4f2ee'), UNDER = hex('#e6e2da')
const SZ = 9.37, LINE = 13.5
const COLS3 = [33.7, 219.7, 405.7], CW3 = 172.5
// Dates MM/DD/YYYY (Richard, 2026-12-04), in local time (a plain date stays as it is)
const ymd = v => {
  if (!v) return ''
  const s = String(v), d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T12:00:00') : new Date(s)
  if (isNaN(d)) return s
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`
}

// Service required rows, as on the sample
const LEFT = ['Crown & Tube', 'Crystal', 'Bezel', 'Barrel Bridge', 'Auto Upper Bridge', 'Winding Bridge', 'Train Wheel Bridge']
const RIGHT = ['Oscillating Weight', 'Dial', 'Hands', 'Caseback', 'Bracelet', 'Clasp', 'Rate Adjustment']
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

export async function makeServiceOverview({ job, clientName, submittedBy, partNames = new Map() }) {
  const pdf = await PDFDocument.create()
  const reg = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold), ital = await pdf.embedFont(StandardFonts.HelveticaOblique)
  let page, y
  const newPage = () => { page = pdf.addPage([W, H]); y = 758.3 }
  const wrap = (text, font, size, width) => {
    const out = []
    for (const para of String(text ?? '').split('\n')) {
      let line = ''
      for (const w of para.split(/\s+/).filter(Boolean)) {
        const t = line ? line + ' ' + w : w
        if (font.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = w } else line = t
      }
      if (line) out.push(line)
    }
    return out
  }
  const text = (s, x, yy, { size = SZ, font = reg, color = INK } = {}) => page.drawText(String(s ?? ''), { x, y: yy, size, font, color })
  // Letter-spaced uppercase (labels, headings), as the sample's CSS letter-spacing
  const spaced = (s, x, yy, size, font, color, track) => {
    let cx = x
    for (const ch of String(s).toUpperCase()) { page.drawText(ch, { x: cx, y: yy, size, font, color }); cx += font.widthOfTextAtSize(ch, size) + track }
  }
  const hline = (x0, x1, yy, color, t = 0.75) => page.drawRectangle({ x: x0, y: yy - t, width: x1 - x0, height: t, color })
  const vline = (x, y0, y1, color, t = 0.75) => page.drawRectangle({ x: x - t / 2, y: y1, width: t, height: y0 - y1, color })
  const need = h => { if (y - h < 40) newPage() }

  // keep: space the section needs below its heading, so a heading is never left alone at the foot of a page
  const section = (title, keep = 60) => {
    need(keep + 30); y -= 23.5
    spaced(title, L, y, 10.5, bold, GREEN, 0.55)
    hline(L, R, y - 6.5, GREEN)
    y -= 25
  }
  // Rows of three labelled fields with underlines (label 9 pt, value 9.37 pt 13.5 below, underline 6 pt under the last line)
  const fields = rows => {
    for (const row of rows) {
      const cells = row.map(([label, value]) => ({ label, lines: wrap(value || '', reg, SZ, CW3 - 4) }))
      const n = Math.max(1, ...cells.map(c => c.lines.length))
      need(LINE + n * LINE + 20)
      cells.forEach((c, i) => {
        if (!c.label) return
        const x = COLS3[i]
        spaced(c.label, x, y, 9, bold, LABEL, 0.35)
        c.lines.forEach((ln, k) => text(ln, x, y - LINE - k * 13))
        hline(x, x + CW3, y - LINE - (n - 1) * 13 - 5.7, UNDER)
      })
      y -= LINE + (n - 1) * 13 + 5.7 + 17.3
    }
    y += 17.3 // the next section adds its own space
  }
  // A table with a cream header row and a light grid (cols: [{ x, label }], last edge = right)
  // rows: [{ cells: [{ text, font }], note }]; returns the bottom y
  const table = (cols, right, rows, { top = y, repeatHead = true } = {}) => {
    let yy = top
    const head = () => {
      page.drawRectangle({ x: cols[0].x, y: yy - 20.3, width: right - cols[0].x, height: 20.3, color: BAND })
      cols.forEach(c => spaced(c.label, c.x + 6.3, yy - 13.3, 9, bold, HEAD, 0.3))
      grid(yy, yy - 20.3)
      yy -= 20.3
    }
    const grid = (t, b) => {
      hline(cols[0].x, right, t + 0.375, GRID); hline(cols[0].x, right, b + 0.375, GRID)
      ;[...cols.map(c => c.x), right].forEach(x => vline(x, t, b, GRID))
    }
    head()
    for (const r of rows) {
      const lines = r.cells.map((c, i) => wrap(c.text ?? '', c.font || reg, SZ, (i + 1 < cols.length ? cols[i + 1].x : right) - cols[i].x - 12))
      const noteCol = r.noteCol ?? 1
      const noteLines = r.note ? wrap(r.note, ital, SZ, (noteCol + 1 < cols.length ? cols[noteCol + 1].x : right) - cols[noteCol].x - 12) : []
      const n = Math.max(1, ...lines.map((l, i) => l.length + (i === noteCol ? noteLines.length : 0)))
      const h = 13.8 + (n - 1) * 13.5 + 6.5
      if (yy - h < 40) { newPage(); yy = y; if (repeatHead) head() }
      lines.forEach((ls, i) => ls.forEach((ln, k) => text(ln, cols[i].x + 6.3, yy - 13.8 - k * 13.5, { font: r.cells[i].font || reg, color: r.cells[i].color || INK })))
      r.cells.forEach((c, i) => { if (c.box !== undefined) box((cols[i].x + (i + 1 < cols.length ? cols[i + 1].x : right)) / 2 - 4, yy - 13.8, c.box) })
      noteLines.forEach((ln, k) => text(ln, cols[noteCol].x + 6.3, yy - 13.8 - (lines[noteCol].length + k) * 13.5, { font: ital }))
      grid(yy, yy - h)
      yy -= h
    }
    return yy
  }
  const box = (x, yy, on) => {
    page.drawRectangle({ x, y: yy - 1.2, width: 8, height: 8, borderWidth: 0.75, borderColor: INK })
    if (on) { page.drawLine({ start: { x: x + 1.6, y: yy + 3 }, end: { x: x + 3.4, y: yy + 0.6 }, thickness: 1.1, color: INK }); page.drawLine({ start: { x: x + 3.4, y: yy + 0.6 }, end: { x: x + 6.6, y: yy + 5.6 }, thickness: 1.1, color: INK }) }
  }

  // ---- Title ----
  newPage(); y = 739
  text(`Rolex Service Overview — JVA #${job.edge_no || ''}`, L, y, { size: 17.25, font: bold })

  // ---- Intake ----
  const reqs = (job.job_requests || []).filter(r => r.state !== 'declined').map(r => r.request).filter(Boolean)
  const toronto = job.classification === 'Vintage' || job.service_type === 'Engraving' || job.status === 'Sent to Rolex'
  y -= 5.5; section('Intake')
  fields([
    [['Client', clientName || ''], ['Date of intake', ymd(job.intake_at)], ['Submitted by', submittedBy || job.assigned_to || '']],
    [['JVA #', job.edge_no], ['WSC #', job.rolex_service_no], ['Service type', job.service_type]],
    [['Requests', reqs.join('; ')], ['Work location', toronto ? 'Rolex Toronto' : 'In house'], ['MRWS #', job.mrws_ref]],
  ])

  // ---- Watch details ----
  section('Watch details')
  const ref = String(job.watch_ref || '').toUpperCase()
  const braceletInfo = [job.bracelet_links, job.clasp_code && `Clasp: ${job.clasp_code}`].filter(Boolean).join(', ')
  fields([
    [['Ref # / model / description', [ref && (ref.startsWith('M') ? ref : 'M' + ref), String(job.watch_name || '').replace(/^rolex\s+/i, '')].filter(Boolean).join(' / ')], ['Serial #', job.serial], ['Calibre', job.calibre]],
    [['Movement #', job.movement_no || job.movement_serial], ['Dial ref # & description', [job.dial_ref, job.dial].filter(Boolean).join(' / ')], ['Dial serial #', job.dial_serial || 'N/A']],
    [['Bracelet # & description', [job.bracelet_ref, job.bracelet].filter(Boolean).join(' / ')], ['Bracelet info', braceletInfo], ['', '']],
  ])

  // ---- Service required: two tables side by side, as on the sample ----
  const items = []
  for (const l of (job.job_parts || []).filter(x => x.state === 'active' && x.kind !== 'ctr_kit')) {
    const name = partNames.get(l.part_id) || ''
    items.push({ row: rowFor(l.component, `${name} ${l.reason || ''}`), status: l.kind === 'billable' ? (l.required === 'optional' ? 'Optional' : 'Required') : 'In CTR',
      detail: [l.rmc, l.retail != null ? money(l.retail * l.qty) : null, name].filter(Boolean).join(' · ') })
  }
  for (const x of job.extra_lines || []) {
    if (/overhaul/i.test(x.label || '')) continue
    items.push({ row: rowFor(x.component, `${x.label || ''} ${x.details || ''}`), status: x.kind === 'optional' ? 'Optional' : 'Required',
      detail: [x.details || x.label, Number(x.price) ? money(x.price) : null].filter(Boolean).join(' · ') })
  }
  const others = items.filter(i => i.row === 'Other'), half = Math.ceil(others.length / 2)
  const srRows = (names, extra) => [...names.map(n => ({ n, its: items.filter(i => i.row === n) })), ...(extra.length ? extra.map(o => ({ n: 'Other', its: [o] })) : [{ n: 'Other', its: [] }]), { n: 'Other', its: [] }]
    .map(({ n, its }) => ({ cells: [{ text: n }, { text: its.map(i => i.status).join(', ') }, { text: its.map(i => i.detail).join('; ') }] }))
  section('Service required'); y += 11.3 // tables start 12.7 under the heading
  need(200)
  const srTop = y
  const b1 = table([{ x: 33.7, label: 'Component' }, { x: 129.7, label: 'Status' }, { x: 177.7, label: 'Part # & retail cost' }], 300.7, srRows(LEFT, others.slice(0, half)), { top: srTop, repeatHead: false })
  const b2 = table([{ x: 311.2, label: 'Component' }, { x: 390, label: 'Status' }, { x: 438.7, label: 'Part # & retail cost' }], 578.2, srRows(RIGHT, others.slice(half)), { top: srTop, repeatHead: false })
  y = Math.min(b1, b2)

  // ---- Watch analysis: every item, condition terms, notes in italics ----
  const confirmed = byPart((job.job_conditions || []).filter(c => c.state === 'confirmed'))
  section('Watch analysis'); y += 11.3
  y = table([{ x: 33.7, label: 'Item' }, { x: 186.7, label: 'Condition' }], 578.2,
    CONDITIONS.map(({ c }) => {
      const mine = confirmed.filter(x => x.component === c)
      return { cells: [{ text: c, font: bold, color: mine.length ? INK : DIM }, { text: mine.map(x => x.term).join(', ') }], note: mine.map(x => x.note).filter(Boolean).join(' ') }
    }).concat([...new Set(confirmed.map(x => x.component).filter(c => !CONDITIONS.some(k => k.c === c)))].map(c => {
      // Items typed with "Other" in Watch analysis (Richard, 2026-12-01)
      const mine = confirmed.filter(x => x.component === c)
      return { cells: [{ text: c, font: bold, color: INK }, { text: mine.map(x => x.term).join(', ') }], note: mine.map(x => x.note).filter(Boolean).join(' ') }
    })))

  // ---- Parts ----
  // Every part on the job, one row each (Richard, 2026-11-28): the CTR kit lines first, then the parts the watchmaker added
  const KINDS = { ctr_kit: 'CTR kit', in_ctr: 'In CTR', upgrade: 'Upgrade', billable: 'Billable' }
  const all = (job.job_parts || []).filter(x => x.state === 'active').sort((p, q) => (p.kind === 'ctr_kit' ? 0 : 1) - (q.kind === 'ctr_kit' ? 0 : 1))
  // Columns (Richard, 2026-12-01): #, Rolex part #, Qty, Remarks (everything), Requests (left blank, Richard), MRWS
  const partRows = all.map((l, i) => ({ cells: [{ text: String(i + 1) }, { text: l.rmc }, { text: String(l.qty) },
    { text: [partNames.get(l.part_id), KINDS[l.kind], l.kind === 'billable' ? [l.component, l.condition_term, l.required === 'optional' ? 'Optional' : 'Required'].filter(Boolean).join(' ') : null, l.reason, l.short_qty ? `${l.short_qty} short · order` : null].filter(Boolean).join(' · ') }, { text: '' },
    { text: '', box: false }] }))
  // Parts not in the list, requested by the watchmaker (migration 045)
  for (const r of (job.job_part_requests || []).filter(x => x.state !== 'cancelled'))
    partRows.push({ cells: [{ text: String(partRows.length + 1) }, { text: r.rmc }, { text: String(r.qty) }, { text: [r.name, r.received_at ? 'Not in parts list · received' : 'Not in parts list: to order'].filter(Boolean).join(' · ') },
      { text: '' }, { text: '', box: false }] })
  section('Parts'); y += 11.3
  const pcols = [{ x: 33.7, label: '#' }, { x: 58.7, label: 'Rolex part #' }, { x: 168.7, label: 'Qty.' }, { x: 203.7, label: 'Remarks' }, { x: 368.7, label: 'Requests' }, { x: 528.2, label: 'MRWS' }]
  y = table(pcols, 578.2, partRows.length ? partRows : [{ cells: pcols.map(() => ({ text: '' })) }])

  // ---- Service checklist (service advisor) ----
  const docs = new Set((job.job_docs || []).map(d => d.kind))
  const lastTiming = serviceTimings(job).slice(-1)[0]
  section('Service checklist (service advisor)', 8 * 15.2 + 10); y += 1
  const leftC = [['Receipt', true], ['Legal Notices', true, 1], ['Immediate proceed', job.service_type !== 'Engraving'], ['Rolex Vintage Analysis Fee', Number(job.vintage_fee) > 0],
    ['Estimate', docs.has('estimate')], ['Legal Notices', docs.has('estimate'), 1], ['Estimate signed (accepted / not)', !!job.estimate_decision], ['Estimate digital copy', docs.has('estimate')]]
  const rightC = [['Confirmation', docs.has('confirmation')], ['Legal Notices', docs.has('confirmation'), 1], ['Confirmation digital copy', docs.has('confirmation')], ['Invoice', docs.has('invoice')],
    ['Invoice digital copy', docs.has('invoice')], ['Timing analysis', lastTiming?.result === 'pass'], ['Chronoscope service analysis', false], ['Complete paperwork digital copy', true]]
  need(leftC.length * 15.2 + 10)
  for (let i = 0; i < leftC.length; i++) {
    ;[[leftC[i], 34], [rightC[i], 313]].forEach(([it, x]) => { const dx = it[2] ? 21 : 0; box(x + dx, y, false); text(it[0], x + dx + 11, y) }) // every box empty: ticked by hand (Richard, 2026-11-28)
    y -= 15.2
  }
  y += 15.2 - 6

  // ---- After service (page 3 on the sample) ----
  if (y < 260) { newPage(); y = 747 + 23.5 } // own page only when the checklist page is full
  section('After service')
  fields([
    // Filled in after the repair, as on the sample (blank when the assessment is sent)
    [['Bracelet MFG code out', ''], ['Case serial number', ''], ['Dial serial number', '']],
    [['Movement serial number', ''], ['Service end date / completion', ymd(job.completed_at)], ['', '']],
  ])
  section('Remarks & observations')
  const svc = addedServices(job).map(a => a.label + (a.note ? ` (${a.note})` : ''))
  const rl = wrap([svc.length ? `Services added: ${svc.join('; ')}.` : '', job.remarks || ''].filter(Boolean).join(' '), reg, SZ, R - L - 18)
  const bh = Math.max(43, Math.max(1, rl.length) * 13.5 + 18), bw = R - L, r = 3, bx = L, by = y + 12 - bh
  // rounded box, as on the sample (SVG path: y grows downward from the given origin)
  page.drawSvgPath(`M ${r} 0 H ${bw - r} Q ${bw} 0 ${bw} ${r} V ${bh - r} Q ${bw} ${bh} ${bw - r} ${bh} H ${r} Q 0 ${bh} 0 ${bh - r} V ${r} Q 0 0 ${r} 0 Z`, { x: bx, y: by + bh, borderColor: GRID, borderWidth: 0.75 })
  rl.forEach((ln, k) => text(ln, L + 8.3, y + 12 - 16 - k * 13.5))

  return new Blob([await pdf.save()], { type: 'application/pdf' })
}
export const serviceOverviewFileName = job => `JVA-${job.edge_no}-Rolex-Service-Overview.pdf`
