import { useEffect, useMemo, useState, useRef } from 'react'
import { api } from './data.js'
import { CONSIGN_AGREEMENT, CONSIGN_PICKUP_NOTE, CONSIGN_STATUSES, consignAuto, consignmentStatus, consignmentTotals } from './rules.js'
import { agreementFileName, makeAgreementPdf } from './docs/consignmentAgreement.js'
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
    try { const r = await api.addConsignment({ intake_date: today(), commission_rate: CONSIGN_AGREEMENT.defaultRate, items: [{}] }); setRows(rs => [r, ...rs]); setOpenId(r.id); setShow('Active') } catch (e) { setMsg(e.message) }
  }

  if (open) return <ConsignmentSheet key={open.id} row={open} put={put} actions={actions} who={who} onBack={() => setOpenId(null)} />

  return (
    <section className="consign">
      {/* iPad-friendly look (Richard, 2026-12-11): branded header, big touch targets, one card per consignment */}
      <header className="consign-hero">
        <img src="/jva-emblem.svg" alt="" className="consign-emblem" />
        <div>
          <span className="consign-kicker">J. Vair Anderson</span>
          <h2>Consignment</h2>
        </div>
        <span className="grow" />
        <button type="button" className="btn solid consign-new" onClick={add}>+ New consignment</button>
      </header>
      <div className="consign-tools">
        <input type="search" placeholder="Search consignor, Edge #, SKU, item, sold to, cheque #" value={q} onChange={e => setQ(e.target.value)} />
        <div className="views consign-filter">
          {[...CONSIGN_STATUSES, 'All', 'Archived'].map(s => (
            <button key={s} type="button" aria-pressed={show === s} onClick={() => setShow(s)}>{s}{counts[s] ? ` (${counts[s]})` : ''}</button>
          ))}
        </div>
      </div>
      {msg && <p className="msg warn">{msg}</p>}
      {!rows ? <p className="msg">Loading…</p> : !list.length ? <p className="msg">{rows.length ? 'Nothing here.' : 'No consignments yet. Press + New consignment.'}</p> : (
        <div className="consign-cards">
          {list.map(r => { const d = r.data || {}, price = money(d.sale_amount || d.initial_price || consignAuto(d).initial_price), item = d.item || consignAuto(d).item; return (
            <button type="button" key={r.id} className="consign-card" data-s={r.archived_at ? 'Archived' : r.status} onClick={() => setOpenId(r.id)}>
              <span className="cc-top">
                <span className="cc-name">{d.consignor || 'New consignment'}</span>
                <span className="consign-status" data-s={r.status}>{r.archived_at ? 'Archived' : r.status}</span>
              </span>
              <span className="cc-item">{item || <i>No item yet</i>}</span>
              <span className="cc-meta">
                <span><small>Edge #</small>{d.edge_no || '–'}</span>
                <span><small>SKU</small>{d.edge_sku || '–'}</span>
                <span><small>{d.sale_amount ? 'Sold' : 'Price'}</small>{price || '–'}</span>
                <span><small>Intake</small>{mdy(d.intake_date) || '–'}</span>
              </span>
            </button>) })}
        </div>
      )}
    </section>
  )
}

function ConsignmentSheet({ row, put, actions, onBack }) {
  const [d, setD] = useState(row.data || {})
  const [saved, setSaved] = useState(row.data || {})
  const [msg, setMsg] = useState('')
  const [emailTo, setEmailTo] = useState(row.data?.email || '')
  const [repTo, setRepTo] = useState(row.data?.rep_email || '')
  // Agreement first, then the overview (Richard, 2026-12-10): one record, the shared details typed once
  const [tab, setTab] = useState(row.data?.customer_sig ? 'overview' : 'agreement')
  const [busy, setBusy] = useState('')
  const [view, setView] = useState(null) // which PDF is shown on screen
  const [signing, setSigning] = useState(null) // which signature is being drawn

  const persist = async data => {
    setMsg('')
    try { const r = await api.saveConsignment(row.id, { data, status: consignmentStatus(data) }); setSaved(data); put(r) } catch (e) { setMsg(e.message) }
  }
  const set = (k, v) => setD(x => ({ ...x, [k]: v }))
  const commit = () => { if (JSON.stringify(d) !== JSON.stringify(saved)) persist(d) }
  const setNow = (k, v) => { const n = { ...d, [k]: v }; setD(n); persist(n) }

  const t = consignmentTotals(d)
  const auto = consignAuto(d)
  const val = k => d[k] ?? (k in auto ? auto[k] : '')
  const F = ({ k, label, type = 'text', wide, area, ph, money: m, span }) => (
    <label className={`cf${wide ? ' wide' : ''}`} style={span ? { gridColumn: `span ${span}` } : undefined}>
      <span>{label}</span>
      {area ? <textarea rows={area} value={val(k)} placeholder={ph} onChange={e => set(k, e.target.value)} onBlur={commit} />
        : <span className={m ? 'cf-money' : undefined}>
            {m && <i>$</i>}
            <input type={type} inputMode={m ? 'decimal' : undefined} value={val(k)} placeholder={ph} onChange={e => set(k, m ? e.target.value.replace(/[^\d.]/g, '') : e.target.value)} onBlur={commit}
              onKeyDown={e => e.key === 'Enter' && !area && e.currentTarget.blur()} />
          </span>}
    </label>
  )
  // Called as a function (not <F/>) so inputs keep focus while typing
  const f = p => F(p)

  // Two separate documents (Richard, 2026-12-10): printed, downloaded and emailed apart
  const DOCS = { agreement: { make: () => makeAgreementPdf(d), name: () => agreementFileName(d), title: 'Consignment Agreement' },
    overview: { make: () => makeConsignmentPdf(d), name: () => consignmentFileName(d), title: 'Consignment Overview' } }
  const download = async which => {
    const url = URL.createObjectURL(await DOCS[which].make()), a = document.createElement('a')
    a.href = url; a.download = DOCS[which].name(); a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  const print = async which => {
    const url = URL.createObjectURL(await DOCS[which].make())
    if ('ontouchend' in document) return window.open(url, '_blank')
    const fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;width:0;height:0;border:0'; fr.src = url
    fr.onload = () => { try { fr.contentWindow.print() } catch { window.open(url, '_blank') } }
    document.body.appendChild(fr)
  }
  const email = async () => {
    const to = [emailTo.trim(), repTo.trim()].filter(Boolean)
    if (!to.length) return setMsg('Type the client or rep email')
    if (!to.every(okEmail)) return setMsg('Check the email addresses')
    setBusy('email'); setMsg('')
    try {
      const n = { ...d, rep_email: repTo.trim() || null }; setD(n); await persist(n)
      const files = [{ blob: await makeAgreementPdf(n), name: agreementFileName(n) }, { blob: await makeConsignmentPdf(n), name: consignmentFileName(n) }]
      const r = await api.emailConsignment(row.id, files, to)
      put({ ...row, data: n, status: consignmentStatus(n), emailed_at: r?.emailed_at || new Date().toISOString(), emailed_to: to.join(', ') })
      actions.say(`Agreement and overview emailed to ${to.join(' and ')}`)
    } catch (e) { setMsg(e.message) } finally { setBusy('') }
  }
  const archive = async on => {
    try {
      const r = await api.saveConsignment(row.id, { archived_at: on ? new Date().toISOString() : null }); put(r)
      actions.say(on ? 'Consignment archived' : 'Consignment restored', on ? async () => { put(await api.saveConsignment(row.id, { archived_at: null })); actions.say('Restored') } : null)
      if (on) onBack()
    } catch (e) { setMsg(e.message) }
  }

  const SigBox = ({ id, label, value, onSet }) => (
    <div className="cf wide consign-sig">
      <span>{label}</span>
      {signing === id ? (
        <>
          <SignaturePad label="Sign here with a finger" onChange={b => { if (b) onSet(bytesToDataUrl(b)) }} />
          <div className="actions"><button type="button" className="btn" onClick={() => setSigning(null)}>Done</button></div>
        </>
      ) : value ? (
        <div className="actions"><img src={value} alt={label} className="consign-sigimg" />
          <button type="button" className="btn" onClick={() => { const before = value; onSet(null); actions.say(`${label} cleared`, () => onSet(before)) }}>Clear</button></div>
      ) : (
        <div className="actions"><button type="button" className="btn" onClick={() => setSigning(id)}>Sign on screen</button><span className="msg">or sign the printed copy</span></div>
      )}
    </div>
  )
  const items = d.items?.length ? d.items : [{}]
  const setItem = (i, k, v, now) => { const list = items.map((x, j) => (j === i ? { ...x, [k]: v } : x)); const n = { ...d, items: list }; setD(n); if (now) persist(n) }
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
        <div className="consign-title">
          <span className="consign-kicker">{d.consignor || 'New consignment'}{d.edge_no ? ` · ${d.edge_no}` : ''}</span>
          <h2>{tab === 'agreement' ? 'Consignment agreement' : 'Consignment overview'}</h2>
        </div>
        <span className="consign-status" data-s={row.status}>{row.archived_at ? 'Archived' : row.status}</span>
      </div>
      <div className="consign-steps">
        <button type="button" aria-pressed={tab === 'agreement'} onClick={() => { commit(); setTab('agreement') }}>1 · Consignment agreement{d.customer_sig ? ' ✓' : ''}</button>
        <button type="button" aria-pressed={tab === 'overview'} onClick={() => { commit(); setTab('overview') }}>2 · Consignment overview</button>
      </div>
      {msg && <p className="msg warn">{msg}</p>}

      {tab === 'agreement' && <>
      <fieldset className="consign-box">
        <legend>Consignor</legend>
        <div className="cgrid">
          {f({ k: 'consignor', label: 'Name', span: 3 })}
          {f({ k: 'intake_date', label: 'Date', type: 'date' })}
          {f({ k: 'edge_no', label: 'Receipt #' })}
          {f({ k: 'address', label: 'Address', wide: true })}
          {f({ k: 'phone', label: 'Telephone', type: 'tel' })}
          {f({ k: 'email', label: 'Email', type: 'email', span: 2 })}
          {f({ k: 'commission_rate', label: 'Commission fee (%)', ph: CONSIGN_AGREEMENT.defaultRate })}
        </div>
        <p className="msg">Typed once: these fill the consignment overview too.</p>
      </fieldset>

      <fieldset className="consign-box">
        <legend>Terms and conditions</legend>
        <div className="consign-terms">
          <p>{CONSIGN_AGREEMENT.intro}</p>
          {CONSIGN_AGREEMENT.clauses('\u0000').map(c => {
            // Clause 5: the commission fee is a box right in the sentence, 25 % by default, editable (Richard, 2026-12-10)
            if (!c.includes('\u0000')) return <p key={c.slice(0, 3)}>{c}</p>
            const [before, after] = c.split('\u0000')
            return <p key={c.slice(0, 3)}>{before}<input className="consign-rate" inputMode="decimal" aria-label="Commission fee (%)" value={d.commission_rate ?? ''}
              placeholder={CONSIGN_AGREEMENT.defaultRate} onChange={e => set('commission_rate', e.target.value.replace(/[^\d.]/g, ''))} onBlur={commit}
              onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />{after}</p>
          })}
          <p>{CONSIGN_AGREEMENT.confirm}</p>
        </div>
        <div className="cgrid">{SigBox({ id: 'customer_sig', label: "Customer's signature", value: d.customer_sig, onSet: v => setNow('customer_sig', v) })}</div>
      </fieldset>

      <fieldset className="consign-box">
        <legend>Consignment list</legend>
        <table className="consign-items">
          <thead><tr><th>Item description</th><th>List sale price</th><th>Minimum acceptable price</th><th>Consignor's initial</th><th /></tr></thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={i}>
                <td><textarea rows={3} value={it.desc || ''} onChange={e => setItem(i, 'desc', e.target.value)} onBlur={commit} /></td>
                <td><span className="cf-money"><i>$</i><input inputMode="decimal" value={it.list || ''} onChange={e => setItem(i, 'list', e.target.value.replace(/[^\d.]/g, ''))} onBlur={commit} /></span></td>
                <td><span className="cf-money"><i>$</i><input inputMode="decimal" value={it.min || ''} onChange={e => setItem(i, 'min', e.target.value.replace(/[^\d.]/g, ''))} onBlur={commit} /></span></td>
                <td>{SigBox({ id: 'init' + i, label: 'Initial', value: it.initial, onSet: v => setItem(i, 'initial', v, true) })}</td>
                <td>{items.length > 1 && <button type="button" className="btn" onClick={() => { const n = { ...d, items: items.filter((_, j) => j !== i) }; setD(n); persist(n); actions.say('Item removed', () => { setD(d); persist(d) }) }}>Remove</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length < CONSIGN_AGREEMENT.listRows && <div className="actions"><button type="button" className="btn" onClick={() => { const n = { ...d, items: [...items, {}] }; setD(n); persist(n) }}>+ Add item</button></div>}
        <div className="cgrid">
          {f({ k: 'received_by', label: 'Received by (for JVA)', span: 2 })}
          {SigBox({ id: 'received_sig', label: 'Received by: signature', value: d.received_sig, onSet: v => setNow('received_sig', v) })}
        </div>
      </fieldset>

      <fieldset className="consign-box">
        <legend>Retrieval acknowledgment</legend>
        <p className="consign-terms">{CONSIGN_AGREEMENT.retrieval}</p>
        <div className="cgrid">
          {f({ k: 'retrieval_date', label: 'Date retrieved', type: 'date' })}
          {SigBox({ id: 'retrieval_sig', label: "Customer's signature", value: d.retrieval_sig, onSet: v => setNow('retrieval_sig', v) })}
        </div>
      </fieldset>
      <div className="actions"><span className="grow" /><button type="button" className="btn solid big" onClick={() => { commit(); setTab('overview'); window.scrollTo(0, 0) }}>Next: Consignment overview →</button></div>
      </>}

      {tab === 'overview' && <>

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

      </>}

      {/* PDF and email at the bottom, after the form is filled in (Richard, 2026-12-10) */}
      <div className="consign-send">
        <div className="consign-docs">
          {['agreement', 'overview'].map(k => (
            <div key={k} className="actions">
              <b>{DOCS[k].title}</b><span className="grow" />
              <button type="button" className={`btn${view === k ? ' solid' : ''}`} aria-pressed={view === k} onClick={() => { commit(); setView(view === k ? null : k) }}>{view === k ? 'Hide PDF' : 'View PDF'}</button>
              <button type="button" className="btn" onClick={() => print(k)}>Print / Save as PDF</button>
              <button type="button" className="btn" onClick={() => download(k)}>Download PDF</button>
            </div>
          ))}
          {view && <PdfPages key={view} make={DOCS[view].make} version={JSON.stringify(saved)} />}
        </div>
        <div className="consign-email">
          <label className="cf"><span>Client email</span><input type="email" placeholder="Client email" value={emailTo} onChange={e => setEmailTo(e.target.value)} /></label>
          <label className="cf"><span>Rep email</span><input type="email" placeholder="name@jvairanderson.com" value={repTo} onChange={e => setRepTo(e.target.value)} /></label>
          <button type="button" className="btn solid" disabled={busy === 'email'} onClick={email}>{busy === 'email' ? 'Sending…' : 'Email both documents'}</button>
          {d.email && emailTo !== d.email && <button type="button" className="btn" onClick={() => setEmailTo(d.email)}>Use consignor's email</button>}
        </div>
        <span className="msg">The agreement and the overview go as two separate PDFs.</span>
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

// The filled-in form as it prints, page by page (Richard, 2026-12-11): rebuilt from what's saved each time it changes
function PdfPages({ make, version }) {
  const box = useRef(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(true)
  useEffect(() => {
    let stop = false
    setBusy(true); setErr('')
    ;(async () => {
      const blob = await make()
      const pdfjs = await import('pdfjs-dist')
      const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), verbosity: 0 }).promise
      const pages = []
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i), v = page.getViewport({ scale: 2 })
        const c = document.createElement('canvas'); c.width = v.width; c.height = v.height; c.className = 'docpage'
        c.setAttribute('aria-label', `Page ${i} of ${pdf.numPages}`)
        await page.render({ canvasContext: c.getContext('2d'), viewport: v }).promise
        pages.push(c)
      }
      if (!stop && box.current) { box.current.replaceChildren(...pages); setBusy(false) }
    })().catch(e => { if (!stop) { setErr(e.message); setBusy(false) } })
    return () => { stop = true }
  }, [version]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="consign-preview">
      {busy && <p className="msg">Preparing…</p>}
      {err && <p className="msg warn">{err}</p>}
      <div className="docs" ref={box} />
    </div>
  )
}
