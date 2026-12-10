import { useEffect, useMemo, useState } from 'react'
import { api } from './data.js'
import { CONSIGN_PICKUP_NOTE, CONSIGN_STATUSES, consignmentStatus, consignmentTotals } from './rules.js'
import { consignmentFileName, makeConsignmentPdf } from './docs/consignment.js'
import SignaturePad from './repairs/SignaturePad.jsx'

// Consignment tab (Richard, 2026-12-10, migration 056): JVA's "Consignment Overview Template.xlsx" (CONSIGNMENT sheet) as an
// editable record. Service Manager / management and Sales. Every field saves on leaving the box; PDF to print / download / email.
const money = v => (v === '' || v == null || isNaN(Number(v)) ? '' : '$' + Number(v).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const mdy = v => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[2]}/${m[3]}/${m[1]}` : '' }
const today = () => new Date().toLocaleDateString('en-CA')
const bytesToDataUrl = b => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return 'data:image/png;base64,' + btoa(s) }
const okEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e || '')

export default function ConsignmentView({ actions, who }) {
  const [rows, setRows] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [q, setQ] = useState('')
  const [show, setShow] = useState('Active') // Active | Sold | Returned | All | Archived
  const [msg, setMsg] = useState('')

  const reload = () => api.loadConsignments().then(setRows).catch(e => setMsg(e.message))
  useEffect(() => { reload() }, [])
  const put = row => setRows(rs => rs.map(r => (r.id === row.id ? row : r)))

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (rows || []).filter(r => (show === 'Archived' ? r.archived_at : !r.archived_at && (show === 'All' || r.status === show)))
      .filter(r => !t || ['consignor', 'edge_no', 'edge_sku', 'item', 'sold_to', 'phone', 'email', 'cheque_no'].some(k => String(r.data?.[k] || '').toLowerCase().includes(t)))
  }, [rows, q, show])
  const counts = useMemo(() => Object.fromEntries(CONSIGN_STATUSES.map(s => [s, (rows || []).filter(r => !r.archived_at && r.status === s).length])), [rows])
  const open = (rows || []).find(r => r.id === openId)

  const add = async () => {
    setMsg('')
    try { const r = await api.addConsignment({ intake_date: today() }); setRows(rs => [r, ...rs]); setOpenId(r.id); setShow('Active') } catch (e) { setMsg(e.message) }
  }

  if (open) return <ConsignmentSheet key={open.id} row={open} put={put} actions={actions} who={who} onBack={() => setOpenId(null)} />

  return (
    <section className="consign">
      <div className="consign-head">
        <h2>Consignment</h2>
        <span className="grow" />
        <button type="button" className="btn solid" onClick={add}>+ New consignment</button>
      </div>
      <div className="consign-tools">
        <input type="search" placeholder="Search consignor, Edge #, SKU, item, sold to, cheque #" value={q} onChange={e => setQ(e.target.value)} />
        <div className="views">
          {[...CONSIGN_STATUSES, 'All', 'Archived'].map(s => (
            <button key={s} type="button" aria-pressed={show === s} onClick={() => setShow(s)}>{s}{counts[s] ? ` (${counts[s]})` : ''}</button>
          ))}
        </div>
      </div>
      {msg && <p className="msg warn">{msg}</p>}
      {!rows ? <p className="msg">Loading…</p> : !list.length ? <p className="msg">{rows.length ? 'Nothing here.' : 'No consignments yet. Press + New consignment.'}</p> : (
        <table className="consign-list">
          <thead><tr><th>Edge SKU</th><th>Consignor · Edge #</th><th>Item</th><th>Intake</th><th>Price</th><th>Status</th></tr></thead>
          <tbody>
            {list.map(r => { const d = r.data || {}; return (
              <tr key={r.id} onClick={() => setOpenId(r.id)} tabIndex={0} onKeyDown={e => e.key === 'Enter' && setOpenId(r.id)}>
                <td className="num">{d.edge_sku || '–'}</td>
                <td>{[d.consignor, d.edge_no].filter(Boolean).join(' · ') || <span className="msg">New</span>}</td>
                <td className="consign-item">{d.item || ''}</td>
                <td className="num">{mdy(d.intake_date)}</td>
                <td className="num">{money(d.sale_amount || d.initial_price)}</td>
                <td><span className="consign-status" data-s={r.status}>{r.archived_at ? 'Archived' : r.status}</span></td>
              </tr>) })}
          </tbody>
        </table>
      )}
    </section>
  )
}

function ConsignmentSheet({ row, put, actions, onBack }) {
  const [d, setD] = useState(row.data || {})
  const [saved, setSaved] = useState(row.data || {})
  const [msg, setMsg] = useState('')
  const [emailTo, setEmailTo] = useState(row.data?.email || '')
  const [busy, setBusy] = useState('')
  const [signing, setSigning] = useState(null) // which signature is being drawn

  const persist = async data => {
    setMsg('')
    try { const r = await api.saveConsignment(row.id, { data, status: consignmentStatus(data) }); setSaved(data); put(r) } catch (e) { setMsg(e.message) }
  }
  const set = (k, v) => setD(x => ({ ...x, [k]: v }))
  const commit = () => { if (JSON.stringify(d) !== JSON.stringify(saved)) persist(d) }
  const setNow = (k, v) => { const n = { ...d, [k]: v }; setD(n); persist(n) }

  const t = consignmentTotals(d)
  const F = ({ k, label, type = 'text', wide, area, ph, money: m, span }) => (
    <label className={`cf${wide ? ' wide' : ''}`} style={span ? { gridColumn: `span ${span}` } : undefined}>
      <span>{label}</span>
      {area ? <textarea rows={area} value={d[k] ?? ''} placeholder={ph} onChange={e => set(k, e.target.value)} onBlur={commit} />
        : <span className={m ? 'cf-money' : undefined}>
            {m && <i>$</i>}
            <input type={type} inputMode={m ? 'decimal' : undefined} value={d[k] ?? ''} placeholder={ph} onChange={e => set(k, m ? e.target.value.replace(/[^\d.]/g, '') : e.target.value)} onBlur={commit}
              onKeyDown={e => e.key === 'Enter' && !area && e.currentTarget.blur()} />
          </span>}
    </label>
  )
  // Called as a function (not <F/>) so inputs keep focus while typing
  const f = p => F(p)

  const pdf = () => makeConsignmentPdf(d)
  const download = async () => {
    const url = URL.createObjectURL(await pdf()), a = document.createElement('a')
    a.href = url; a.download = consignmentFileName(d); a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  const print = async () => {
    const url = URL.createObjectURL(await pdf())
    if ('ontouchend' in document) return window.open(url, '_blank')
    const fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;width:0;height:0;border:0'; fr.src = url
    fr.onload = () => { try { fr.contentWindow.print() } catch { window.open(url, '_blank') } }
    document.body.appendChild(fr)
  }
  const email = async () => {
    const to = emailTo.trim()
    if (!okEmail(to)) return setMsg('Type a valid email address')
    setBusy('email'); setMsg('')
    try {
      await persist(d)
      const r = await api.emailConsignment(row.id, await pdf(), consignmentFileName(d), to)
      put({ ...row, data: d, status: consignmentStatus(d), emailed_at: r?.emailed_at || new Date().toISOString(), emailed_to: to })
      actions.say(`Consignment Overview emailed to ${to}`)
    } catch (e) { setMsg(e.message) } finally { setBusy('') }
  }
  const archive = async on => {
    try {
      const r = await api.saveConsignment(row.id, { archived_at: on ? new Date().toISOString() : null }); put(r)
      actions.say(on ? 'Consignment archived' : 'Consignment restored', on ? async () => { put(await api.saveConsignment(row.id, { archived_at: null })); actions.say('Restored') } : null)
      if (on) onBack()
    } catch (e) { setMsg(e.message) }
  }

  const Sig = ({ k, label }) => (
    <div className="cf wide consign-sig">
      <span>{label}</span>
      {signing === k ? (
        <>
          <SignaturePad label="Sign here with a finger" onChange={b => { if (b) setNow(k, bytesToDataUrl(b)) }} />
          <div className="actions"><button type="button" className="btn" onClick={() => setSigning(null)}>Done</button></div>
        </>
      ) : d[k] ? (
        <div className="actions"><img src={d[k]} alt={label} className="consign-sigimg" />
          <button type="button" className="btn" onClick={() => { const before = d[k]; setNow(k, null); actions.say(`${label} cleared`, () => setNow(k, before)) }}>Clear</button></div>
      ) : (
        <div className="actions"><button type="button" className="btn" onClick={() => setSigning(k)}>Sign on screen</button><span className="msg">or sign the printed copy</span></div>
      )}
    </div>
  )

  return (
    <section className="consign">
      <div className="consign-head">
        <button type="button" className="btn backbtn" onClick={() => { commit(); onBack() }}>← Consignments</button>
        <h2>Consignment overview</h2>
        <span className="consign-status" data-s={row.status}>{row.archived_at ? 'Archived' : row.status}</span>
      </div>
      {msg && <p className="msg warn">{msg}</p>}

      <fieldset className="consign-box">
        <legend>Consignor</legend>
        <div className="cgrid">
          {f({ k: 'edge_sku', label: 'Edge SKU' })}
          {f({ k: 'consignor', label: 'Consignor', span: 2 })}
          {f({ k: 'edge_no', label: 'Edge #' })}
          {f({ k: 'intake_date', label: 'Date of intake', type: 'date' })}
          {f({ k: 'phone', label: 'Phone', type: 'tel' })}
          {f({ k: 'email', label: 'Email', type: 'email', span: 2 })}
          {f({ k: 'address', label: 'Address', wide: true })}
        </div>
      </fieldset>

      <fieldset className="consign-box">
        <legend>Item information</legend>
        <div className="cgrid">
          {f({ k: 'item', label: 'Item description', area: 4, span: 3 })}
          {f({ k: 'accessories', label: 'Accessories included (box + papers + etc.)', area: 4, span: 2 })}
          {f({ k: 'last_service', label: 'Last service', type: 'date' })}
          {f({ k: 'warranty', label: 'Warranty?', ph: 'e.g. Yes, until 03/2028' })}
        </div>
      </fieldset>

      <fieldset className="consign-box">
        <legend>Retail price · Consignment terms</legend>
        <div className="cgrid">
          {f({ k: 'initial_price', label: 'Initial pricing', money: true })}
          {f({ k: 'commission_rate', label: 'Commission rate (%)', type: 'text', ph: '%' })}
          {f({ k: 'price_adjustments', label: 'List any price adjustments & dates', area: 3, span: 2 })}
          {f({ k: 'terms_notes', label: 'Notes', area: 3, span: 2 })}
        </div>
      </fieldset>

      <fieldset className="consign-box">
        <legend>Sale information</legend>
        <div className="cgrid">
          {f({ k: 'sold_to', label: 'Sold to', span: 2 })}
          {f({ k: 'sale_date', label: 'Sale date', type: 'date' })}
          {f({ k: 'sale_amount', label: 'Sale amount', money: true })}
          {f({ k: 'commission_total', label: 'J. Vair commission total', money: true, ph: t.calcCom != null ? String(t.calcCom.toFixed(2)) : '' })}
          {f({ k: 'consignor_total', label: 'Total cheque value consignor (after deduction)', money: true, ph: t.calcCons != null ? String(t.calcCons.toFixed(2)) : '', span: 2 })}
          <div className="cf wide">
            <span>Commission{d.commission_rate ? ` ${d.commission_rate} %` : ''}: {money(t.commission) || '–'} · Consignor: {money(t.consignor) || '–'}
              {(t.calcCom != null && !d.commission_total) || (t.calcCons != null && !d.consignor_total) ? ' (calculated from the sale amount and rate; type an amount to change it)' : ''}</span>
          </div>
          <div className="cf wide">
            <span>Does consignor have a balance on their profile?</span>
            <div className="actions">
              <div className="chips small">
                <button type="button" className="chip" aria-pressed={d.balance === 'yes'} onClick={() => setNow('balance', d.balance === 'yes' ? null : 'yes')}>Yes</button>
                <button type="button" className="chip" aria-pressed={d.balance === 'no'} onClick={() => setNow('balance', d.balance === 'no' ? null : 'no')}>No</button>
              </div>
              {d.balance === 'yes' && f({ k: 'balance_amount', label: 'Balance of', money: true })}
            </div>
          </div>
        </div>
      </fieldset>

      <fieldset className="consign-box">
        <legend>Cheque information</legend>
        <div className="cgrid">
          {f({ k: 'cheque_to', label: 'Cheque issued to', span: 2 })}
          {f({ k: 'cheque_value', label: 'Cheque value', money: true })}
          {f({ k: 'cheque_no', label: 'Cheque #' })}
          {f({ k: 'cheque_issued_on', label: 'Cheque issued on', type: 'date' })}
          {f({ k: 'cheque_picked_up_on', label: 'Cheque picked up on', type: 'date' })}
          {Sig({ k: 'consignor_sig', label: 'Consignor sign' })}
        </div>
      </fieldset>

      <fieldset className="consign-box">
        <legend>Consignor pick-up / item returned to owner</legend>
        <p className="msg consign-note">{CONSIGN_PICKUP_NOTE}</p>
        <div className="cgrid">
          {f({ k: 'request_method', label: 'Date of request & method', span: 2, ph: 'e.g. phone call' })}
          {f({ k: 'request_date', label: 'Date of request', type: 'date' })}
          {f({ k: 'return_reason', label: 'Reason for return', area: 2, span: 3 })}
          {f({ k: 'received_on', label: 'Client received their items on', type: 'date' })}
          {f({ k: 'assisted_by', label: 'Assisted by', span: 2 })}
          {f({ k: 'pickup_date', label: 'Date of pick-up', type: 'date' })}
          {Sig({ k: 'client_sig', label: 'Client signature' })}
          {Sig({ k: 'employee_sig', label: 'Employee signature' })}
        </div>
      </fieldset>

      {/* PDF and email at the bottom, after the form is filled in (Richard, 2026-12-10) */}
      <div className="consign-send">
        <div className="consign-email">
          <input type="email" placeholder="Email address" value={emailTo} onChange={e => setEmailTo(e.target.value)} />
          <button type="button" className="btn solid" disabled={busy === 'email'} onClick={email}>{busy === 'email' ? 'Sending…' : 'Email PDF'}</button>
          {d.email && emailTo !== d.email && <button type="button" className="btn" onClick={() => setEmailTo(d.email)}>Use consignor's email</button>}
          <span className="grow" />
          <button type="button" className="btn" onClick={print}>Print / Save as PDF</button>
          <button type="button" className="btn" onClick={download}>Download PDF</button>
        </div>
        {row.emailed_at && <span className="msg">Last emailed {new Date(row.emailed_at).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' })} to {row.emailed_to}</span>}
        {msg && <p className="msg warn">{msg}</p>}
      </div>
      <div className="actions consign-foot">
        <span className="msg">Status is set from the form: Sold once a sale is entered, Returned once the item is picked up.</span>
        <span className="grow" />
        {row.archived_at
          ? <button type="button" className="btn" onClick={() => archive(false)}>Restore</button>
          : <button type="button" className="btn" onClick={() => archive(true)}>Archive</button>}
      </div>
    </section>
  )
}
