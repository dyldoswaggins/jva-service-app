// Consignment Agreement PDF (Richard, 2026-12-10): JVA's paper "Consignment Agreement" (page 1) and "Consignment List" (page 2),
// word for word, filled from the consignment record. A separate document from the Consignment Overview (printed and emailed apart).
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { CONSIGN_AGREEMENT as A } from '../rules.js'
import { consignmentFileName } from './consignment.js'

const mdy = v => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[2]}/${m[3]}/${m[1]}` : String(v || '') }
const money = v => (v === '' || v == null || isNaN(Number(v)) ? String(v ?? '') : '$' + Number(v).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const dataUrlBytes = u => { const b = atob(String(u).split(',')[1] || ''); return Uint8Array.from(b, c => c.charCodeAt(0)) }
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
function clipLines(lines, font, size, width, maxLines) {
  if (lines.length <= maxLines) return lines
  const keep = lines.slice(0, Math.max(1, maxLines)); let last = keep[keep.length - 1] + '…'
  while (last.length > 1 && font.widthOfTextAtSize(last, size) > width) last = last.slice(0, -2) + '…'
  keep[keep.length - 1] = last; return keep
}

export const agreementFileName = d => consignmentFileName(d, 'Consignment-Agreement')

export async function makeAgreementPdf(d = {}) {
  const pdf = await PDFDocument.create()
  pdf.setTitle(agreementFileName(d).replace(/\.pdf$/, ''))
  pdf.setAuthor('J. Vair Anderson')
  const reg = await pdf.embedFont(StandardFonts.TimesRoman), bold = await pdf.embedFont(StandardFonts.TimesRomanBold)
  const ink = rgb(0, 0, 0), blue = rgb(0.1, 0.18, 0.45), grey = rgb(0.4, 0.42, 0.44)
  const L = 72, R = 552, W = R - L
  const LOGO_BOX = { left: 200, bottom: 660, right: 415, top: 725 }
  let logo = null
  try { const tpl = await PDFDocument.load(await fetch('/templates/jva-logo-2026.pdf').then(r => r.arrayBuffer())); logo = await pdf.embedPage(tpl.getPage(0), LOGO_BOX) } catch { /* text heading only */ }
  const img = async u => { if (!u) return null; try { return await pdf.embedPng(dataUrlBytes(u)) } catch { return null } }

  const head = (page, title) => {
    if (logo) { const w = 190, h = w * 65 / 215; page.drawPage(logo, { x: (612 - w) / 2, y: 700, width: w, height: h }) }
    else { const t = 'J.VAIR'; page.drawText(t, { x: (612 - bold.widthOfTextAtSize(t, 34)) / 2, y: 725, size: 34, font: bold }) }
    const ts = 16, tw = bold.widthOfTextAtSize(title, ts), tx = (612 - tw) / 2
    page.drawText(title, { x: tx, y: 672, size: ts, font: bold, color: ink })
    page.drawLine({ start: { x: tx, y: 669 }, end: { x: tx + tw, y: 669 }, thickness: 0.9, color: ink })
    A.footer.forEach((s, i) => page.drawText(s, { x: R - reg.widthOfTextAtSize(s, 10.5) , y: 62 - i * 14, size: 10.5, font: reg, color: ink }))
  }
  // "Label: ______" with the value written on the line (blue like handwriting is avoided: values in dark blue type)
  const field = (page, label, value, x, x1, y) => {
    page.drawText(label, { x, y, size: 12, font: reg, color: ink })
    const lx = x + reg.widthOfTextAtSize(label, 12) + 3
    page.drawLine({ start: { x: lx, y: y - 2 }, end: { x: x1, y: y - 2 }, thickness: 0.6, color: ink })
    let s = 12, v = String(value || '').replace(/\s*\r?\n\s*/g, ', '); while (s > 6 && reg.widthOfTextAtSize(v, s) > x1 - lx - 6) s -= 0.5
    while (v.length > 1 && reg.widthOfTextAtSize(v, s) > x1 - lx - 6) v = v.slice(0, -2) + '…'
    if (v) page.drawText(v, { x: lx + 3, y: y + 1, size: s, font: reg, color: blue })
  }
  const sigLine = async (page, label, dataUrl, y, x1 = 360) => {
    page.drawText(label, { x: L + 6, y, size: 12, font: reg, color: ink })
    const lx = L + 6 + reg.widthOfTextAtSize(label, 12) + 2
    page.drawLine({ start: { x: lx, y: y - 2 }, end: { x: x1, y: y - 2 }, thickness: 0.6, color: ink })
    const im = await img(dataUrl)
    if (im) { const s = Math.min(34 / im.height, (x1 - lx - 6) / im.width); page.drawImage(im, { x: lx + 4, y: y - 3, width: im.width * s, height: im.height * s }) }
  }
  const para = (page, text, y, size = 11.5, x = L, width = W) => {
    const lines = wrap(text, reg, size, width)
    lines.forEach((t, i) => page.drawText(t, { x, y: y - i * size * 1.25, size, font: reg, color: ink }))
    return y - lines.length * size * 1.25
  }

  // ---- Page 1: Consignment Agreement
  const p1 = pdf.addPage([612, 792])
  head(p1, 'Consignment Agreement')
  field(p1, 'Name:', d.consignor, L, 400, 640); field(p1, 'Date:', mdy(d.intake_date), 410, R, 640)
  field(p1, 'Address:', d.address, L, R, 615)
  field(p1, 'Telephone:', d.phone, L, 268, 590); field(p1, 'Email:', d.email, 276, R, 590)
  field(p1, 'Receipt #:', d.edge_no, L, 268, 565)
  let y = 535
  y = para(p1, A.intro, y) - 9
  for (const c of A.clauses(d.commission_rate || A.defaultRate)) y = para(p1, c, y) - 9
  y = para(p1, A.confirm, y) - 16
  await sigLine(p1, "Customer's Signature:", d.customer_sig, y)
  y -= 52
  p1.drawText(A.retrievalTitle, { x: L + 6, y, size: 11.5, font: reg, color: ink })
  y = para(p1, A.retrieval, y - 15, 11.5, L + 6, W - 6) - 26
  await sigLine(p1, "Customer's Signature:", d.retrieval_sig, y)
  if (d.retrieval_date) p1.drawText(`Date: ${mdy(d.retrieval_date)}`, { x: 372, y, size: 12, font: reg, color: blue })

  // ---- Page 2: Consignment List
  const p2 = pdf.addPage([612, 792])
  head(p2, 'Consignment List')
  const X = [L - 2, 244, 352, 450, 518], top = 650, hh = 30, rh = 56, n = A.listRows
  const heads = ['Item Description', 'List Sale Price', 'Minimum\nAcceptable Price', "Consignor's\nInitial"]
  const bottom = top - hh - n * rh
  for (const x of X) p2.drawLine({ start: { x, y: top }, end: { x, y: bottom }, thickness: 0.7, color: ink })
  for (let i = 0; i <= n + 1; i++) { const yy = i === 0 ? top : top - hh - (i - 1) * rh; p2.drawLine({ start: { x: X[0], y: yy }, end: { x: X[4], y: yy }, thickness: 0.7, color: ink }) }
  heads.forEach((h, i) => h.split('\n').forEach((t, j) => p2.drawText(t, { x: X[i] + 4, y: top - 12 - j * 12, size: 11, font: reg, color: ink })))
  const items = (d.items || []).slice(0, n)
  for (let i = 0; i < items.length; i++) {
    const it = items[i] || {}, ry = top - hh - i * rh
    const cw = X[1] - X[0] - 8
    let s = 11, lines; for (; s >= 6; s -= 0.5) { lines = wrap(it.desc || '', reg, s, cw); if (lines.length * s * 1.15 <= rh - 8) break }
    if (s < 6) s = 6
    lines = clipLines(wrap(it.desc || '', reg, s, cw), reg, s, cw, Math.floor((rh - 8) / (s * 1.15)))
    lines.forEach((t, k) => p2.drawText(t, { x: X[0] + 4, y: ry - 4 - s - k * s * 1.15, size: s, font: reg, color: blue }))
    const price = (v, x0, x1) => { if (v === '' || v == null) return; const t = money(v); let z = 12; while (z > 6 && reg.widthOfTextAtSize(t, z) > x1 - x0 - 10) z -= 0.5; p2.drawText(t, { x: x0 + 6, y: ry - 22, size: z, font: reg, color: blue }) }
    price(it.list, X[1], X[2]); price(it.min, X[2], X[3])
    const im = await img(it.initial)
    if (im) { const sc = Math.min((rh - 10) / im.height, (X[4] - X[3] - 8) / im.width); p2.drawImage(im, { x: X[3] + 4, y: ry - rh + 5, width: im.width * sc, height: im.height * sc }) }
  }
  field(p2, 'Consignor Name:', d.consignor, L, 330, bottom - 34)
  field(p2, 'Date:', mdy(d.intake_date), L, 230, bottom - 58)
  p2.drawText('Received By', { x: L, y: bottom - 82, size: 12, font: reg, color: ink })
  p2.drawLine({ start: { x: L + 66, y: bottom - 84 }, end: { x: 340, y: bottom - 84 }, thickness: 0.6, color: ink })
  p2.drawText('for JVA.', { x: 344, y: bottom - 82, size: 12, font: reg, color: ink })
  const rim = await img(d.received_sig)
  if (rim) { const s = Math.min(30 / rim.height, 150 / rim.width); p2.drawImage(rim, { x: L + 70, y: bottom - 85, width: rim.width * s, height: rim.height * s }) }
  if (d.received_by) { const x0 = rim ? L + 230 : L + 72; let z = 12, t = String(d.received_by); while (z > 6 && reg.widthOfTextAtSize(t, z) > 340 - x0 - 4) z -= 0.5
    while (t.length > 1 && reg.widthOfTextAtSize(t, z) > 340 - x0 - 4) t = t.slice(0, -2) + '…'; p2.drawText(t, { x: x0, y: bottom - 81, size: z, font: reg, color: blue }) }

  const pages = pdf.getPages()
  pages.forEach((p, i) => { const t = `${agreementFileName(d)} · page ${i + 1} of ${pages.length}`; p.drawText(t, { x: R - reg.widthOfTextAtSize(t, 7), y: 22, size: 7, font: reg, color: grey }) })
  return new Blob([await pdf.save()], { type: 'application/pdf' })
}
