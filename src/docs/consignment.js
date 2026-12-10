// Consignment Overview PDF (Richard, 2026-12-10): the CONSIGNMENT sheet of JVA's "Consignment Overview Template.xlsx",
// section for section, filled from a consignment record. Letter size, one page (a second page only if text runs long).
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { consignmentTotals, CONSIGN_PICKUP_NOTE, withConsignAuto } from '../rules.js'

const mdy = v => { // MM/DD/YYYY on every document (Richard, 2026-12-04)
  if (!v) return ''
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[2]}/${m[3]}/${m[1]}` : String(v)
}
const money = v => (v === '' || v == null || isNaN(Number(v)) ? String(v ?? '') : '$' + Number(v).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))

function wrap(text, font, size, width) {
  // Words longer than the box are broken into pieces, so nothing runs past the box edge (Richard, 2026-12-10)
  const out = []
  for (const para of String(text ?? '').split(/\r?\n/)) {
    let line = ''
    for (let w of para.split(/\s+/).filter(Boolean)) {
      while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
        let n = w.length - 1; while (n > 1 && font.widthOfTextAtSize(w.slice(0, n), size) > width) n--
        if (line) { out.push(line); line = '' }
        out.push(w.slice(0, n)); w = w.slice(n)
      }
      const t = line ? line + ' ' + w : w
      if (font.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = w } else line = t
    }
    out.push(line)
  }
  return out
}
// Lines that fit in a box of height h at this size; the last kept line ends with … when text is cut
export function clipLines(lines, font, size, width, maxLines) {
  if (lines.length <= maxLines) return lines
  const keep = lines.slice(0, Math.max(1, maxLines)); let last = keep[keep.length - 1] + '…'
  while (last.length > 1 && font.widthOfTextAtSize(last, size) > width) last = last.slice(0, -2) + '…'
  keep[keep.length - 1] = last; return keep
}
const dataUrlBytes = u => { const b = atob(String(u).split(',')[1] || ''); return Uint8Array.from(b, c => c.charCodeAt(0)) }

export function consignmentFileName(d = {}, kind = 'Consignment-Overview') {
  const ref = String(d.edge_sku || d.edge_no || '').replace(/[^\w-]+/g, '_')
  return `JVA-${kind}${ref ? '-' + ref : ''}.pdf`
}

export async function makeConsignmentPdf(d0 = {}) {
  const d = withConsignAuto(d0) // item + initial pricing follow the consignment list until typed over
  const pdf = await PDFDocument.create()
  pdf.setTitle(consignmentFileName(d).replace(/\.pdf$/, ''))
  const reg = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const ital = await pdf.embedFont(StandardFonts.HelveticaOblique)
  const ink = rgb(0.08, 0.14, 0.17), grey = rgb(0.4, 0.42, 0.44), line = rgb(0.55, 0.55, 0.55), band = rgb(0.9, 0.89, 0.86), gold = rgb(0.45, 0.36, 0.2)
  const L = 40, R = 572, W = R - L, TOP = 752, BOTTOM = 40
  let page, y
  // J.VAIR "Jewellers since 1925" colour logo, same file and crop as the Rolex receipt (Richard, 2026-12-10)
  const LOGO_BOX = { left: 200, bottom: 660, right: 415, top: 725 }
  let logo = null
  try { const tpl = await PDFDocument.load(await fetch('/templates/jva-logo-2026.pdf').then(r => r.arrayBuffer())); logo = await pdf.embedPage(tpl.getPage(0), LOGO_BOX) } catch { /* logo missing: text heading only */ }
  const sigs = {}
  for (const k of ['consignor_sig', 'client_sig', 'employee_sig']) if (d[k]) { try { sigs[k] = await pdf.embedPng(dataUrlBytes(d[k])) } catch { /* not a PNG: leave the line blank */ } }

  const newPage = () => {
    page = pdf.addPage([612, 792]); y = TOP
    if (logo) { const h = 44, w = h * (LOGO_BOX.right - LOGO_BOX.left) / (LOGO_BOX.top - LOGO_BOX.bottom); page.drawPage(logo, { x: L - 4, y: y - 14, width: w, height: h }) }
    else page.drawText('J. VAIR ANDERSON', { x: L, y: y + 6, size: 8, font: bold, color: gold })
    const t = 'CONSIGNMENT OVERVIEW', ts = 15
    page.drawText(t, { x: (612 - bold.widthOfTextAtSize(t, ts)) / 2, y: y - 12, size: ts, font: bold, color: ink })
    const sku = `EDGE SKU: ${d.edge_sku || '____________________'}`
    page.drawText(sku, { x: R - reg.widthOfTextAtSize(sku, 9), y: y + 6, size: 9, font: reg, color: ink })
    y -= 30
  }
  const need = h => { if (y - h < BOTTOM) newPage() }

  // One cell: small label at the top, value below (wraps, shrinks to fit); sig = signature image on the line
  const cell = (x0, w, h, label, value, { sig, money: m } = {}) => {
    const x = L + x0 * W, cw = w * W
    page.drawRectangle({ x, y: y - h, width: cw, height: h, borderWidth: 0.6, borderColor: line })
    if (label) { let ls = 7; while (ls > 5 && bold.widthOfTextAtSize(label, ls) > cw - 8) ls -= 0.25; page.drawText(label, { x: x + 4, y: y - 9, size: ls, font: bold, color: grey }) }
    if (sig) {
      const img = sigs[sig]
      if (img) { const s = Math.min((h - 12) / img.height, (cw - 10) / img.width); page.drawImage(img, { x: x + 6, y: y - h + 3, width: img.width * s, height: img.height * s }) }
      return
    }
    const text = m ? money(value) : String(value ?? '')
    if (!text) return
    let size = 10, lines
    for (; size >= 5; size -= 0.5) { lines = wrap(text, reg, size, cw - 8); if (lines.length * size * 1.15 <= h - 10) break }
    if (size < 5) size = 5
    lines = clipLines(wrap(text, reg, size, cw - 8), reg, size, cw - 8, Math.floor((h - 10) / (size * 1.15)))
    lines.forEach((t, i) => page.drawText(t, { x: x + 4, y: y - 9.5 - size * 0.9 - i * size * 1.15, size, font: reg, color: ink }))
  }
  const row = (h, cells) => { need(h); for (const c of cells) cell(c[0], c[1], h, c[2], c[3], c[4]); y -= h }
  const bar = (title, right) => {
    need(18 + 25)
    page.drawRectangle({ x: L, y: y - 16, width: W, height: 16, color: band, borderWidth: 0.6, borderColor: line })
    if (right) page.drawRectangle({ x: L + 0.62 * W, y: y - 16, width: 0.38 * W, height: 16, color: band, borderWidth: 0.6, borderColor: line })
    page.drawText(title, { x: L + 5, y: y - 12, size: 9, font: bold, color: ink })
    if (right) page.drawText(right, { x: L + 0.62 * W + 5, y: y - 12, size: 9, font: bold, color: ink })
    y -= 16
  }
  const gap = () => { y -= 6 }
  const S = 0.62 // left part of the sheet (columns A–F), right = G–I

  newPage()
  const t = consignmentTotals(d)
  row(22, [[0, S, 'CONSIGNOR + EDGE #', [d.consignor, d.edge_no].filter(Boolean).join(' · ')], [S, 1 - S, 'DATE OF INTAKE', mdy(d.intake_date)]])
  row(22, [[0, S, 'PHONE', d.phone], [S, 1 - S, 'EMAIL', d.email]])
  row(26, [[0, 1, 'ADDRESS', d.address]])
  gap()

  bar('Item Information', 'Accessories included')
  need(72)
  { const top = y
    cell(0, S, 72, 'ITEM DESCRIPTION', d.item)
    cell(S, 1 - S, 40, '(Box + Papers + etc.)', d.accessories)
    y = top - 40
    cell(S, 0.24, 32, 'LAST SERVICE', mdy(d.last_service))
    cell(S + 0.24, 1 - S - 0.24, 32, 'WARRANTY?', d.warranty)
    y = top - 72 }
  gap()

  bar('Retail Price', 'Consignment Terms')
  row(22, [[0, S, 'INITIAL PRICING', d.initial_price, { money: true }], [S, 1 - S, 'COMMISSION RATE', d.commission_rate !== '' && d.commission_rate != null ? `${d.commission_rate} %` : '']])
  row(44, [[0, S, 'LIST ANY PRICE ADJUSTMENTS & DATES', d.price_adjustments], [S, 1 - S, 'NOTES', d.terms_notes]])
  gap()

  bar('Sale Information')
  row(22, [[0, S, 'SOLD TO', d.sold_to], [S, 1 - S, 'SALE DATE', mdy(d.sale_date)]])
  need(44)
  { const top = y
    cell(0, S, 22, 'SALE AMOUNT', d.sale_amount, { money: true })
    y = top - 22
    cell(0, S, 22, 'J. VAIR COMMISSION % / TOTAL $', [d.commission_rate !== '' && d.commission_rate != null ? `${d.commission_rate} %` : '', t.commission !== '' ? money(t.commission) : ''].filter(Boolean).join('  /  '))
    y = top
    cell(S, 1 - S, 44, 'TOTAL CHEQUE VALUE CONSIGNOR $ AFTER DEDUCTION', t.consignor, { money: true })
    y = top - 44 }
  need(24)
  { const x = L, h = 24
    page.drawRectangle({ x, y: y - h, width: S * W, height: h, borderWidth: 0.6, borderColor: line })
    page.drawText('DOES CONSIGNOR HAVE A BALANCE ON THEIR PROFILE?', { x: x + 4, y: y - 9, size: 7, font: bold, color: grey })
    const box = (bx, on, label) => {
      page.drawRectangle({ x: bx, y: y - 20, width: 8, height: 8, borderWidth: 0.7, borderColor: ink })
      if (on) page.drawText('X', { x: bx + 1.4, y: y - 18.8, size: 8, font: bold, color: ink })
      page.drawText(label, { x: bx + 12, y: y - 19.5, size: 9, font: reg, color: ink })
    }
    box(x + 6, d.balance === 'yes', `Yes, balance of: ${d.balance === 'yes' && d.balance_amount !== '' && d.balance_amount != null ? money(d.balance_amount) : '______________'}`)
    box(x + 220, d.balance === 'no', 'No')
    y -= h }
  gap()

  bar('Cheque Information')
  row(22, [[0, 1, 'CHEQUE ISSUED TO', d.cheque_to]])
  row(22, [[0, S, 'CHEQUE VALUE', d.cheque_value, { money: true }], [S, 1 - S, 'CHEQUE #', d.cheque_no]])
  row(22, [[0, S, 'CHEQUE ISSUED ON', mdy(d.cheque_issued_on)]])
  row(30, [[0, S, 'CHEQUE PICKED UP ON', mdy(d.cheque_picked_up_on)], [S, 1 - S, 'CONSIGNOR SIGN', '', { sig: 'consignor_sig' }]])
  gap()

  bar('Consignor Pick-up / Item returned to Owner')
  { const lines = wrap(CONSIGN_PICKUP_NOTE, ital, 7.5, W - 10), h = lines.length * 9 + 6
    need(h)
    page.drawRectangle({ x: L, y: y - h, width: W, height: h, borderWidth: 0.6, borderColor: line })
    lines.forEach((s, i) => page.drawText(s, { x: L + 5, y: y - 10 - i * 9, size: 7.5, font: ital, color: ink }))
    y -= h }
  row(22, [[0, S, 'DATE OF REQUEST & METHOD', d.request_method], [S, 1 - S, 'DATE OF REQUEST', mdy(d.request_date)]])
  row(30, [[0, S, 'REASON FOR RETURN', d.return_reason]])
  row(22, [[0, S, 'CLIENT RECEIVED THEIR ITEMS ON', mdy(d.received_on)], [S, 1 - S, 'ASSISTED BY', d.assisted_by]])
  row(30, [[0, S, 'CLIENT SIGNATURE', '', { sig: 'client_sig' }], [S, 1 - S, 'DATE OF PICK-UP', mdy(d.pickup_date)]])
  row(30, [[0, S, 'EMPLOYEE SIGNATURE', '', { sig: 'employee_sig' }]])

  const pages = pdf.getPages()
  pages.forEach((p, i) => {
    const f = `${consignmentFileName(d)}${pages.length > 1 ? ` · page ${i + 1} of ${pages.length}` : ''}`
    p.drawText(f, { x: R - reg.widthOfTextAtSize(f, 7), y: 28, size: 7, font: reg, color: grey })
  })
  return new Blob([await pdf.save()], { type: 'application/pdf' })
}
