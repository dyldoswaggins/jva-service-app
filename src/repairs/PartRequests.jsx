import { useState } from 'react'
import { api } from '../data.js'
import { fmtTime } from '../rules.js'

// Parts not in the parts list (Richard, 2026-11-28, migration 045): the watchmaker types part #, name and qty at the bottom
// of the Parts step. When an invoice or packing list brings that part # into stock, the database marks the request
// received and the Service Manager is flagged (dashboard "Requested parts received" + here) until they press Noted.
// Part # compared like the database's norm_rmc(): no packaging codes, case, dashes or spaces.
export const normRmc = t => String(t || '').replace(/^[BbVv](?=[0-9])/, '').replace(/-[Gg][0-9]+$/, '').toUpperCase().replace(/[^A-Z0-9]/g, '')

export default function PartRequests({ job, allParts, can, userId, actions, onChange }) {
  const blank = () => [{ rmc: '', name: '', qty: '1' }]
  const [rows, setRows] = useState(blank)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const list = (job.job_part_requests || []).filter(r => r.state !== 'cancelled').sort((a, b) => (a.at < b.at ? -1 : 1))
  const known = new Map([...(allParts?.values?.() || [])].map(p => [normRmc(p.rmc), p]))
  if (!can.bench && !list.length) return null

  const set = (i, k, v) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  const filled = rows.filter(r => r.rmc.trim())
  const inList = filled.map(r => known.get(normRmc(r.rmc))).filter(Boolean)
  const save = async () => {
    setMsg('')
    if (inList.length) return setMsg(`Already in the parts list: ${inList.map(p => p.rmc).join(', ')}. Add it with + Add → Search.`)
    if (filled.some(r => !(Number(r.qty) > 0))) return setMsg('Qty must be 1 or more.')
    setBusy(true)
    try {
      for (const r of filled) await api.addPartRequest({ job_id: job.id, rmc: r.rmc.trim().toUpperCase(), name: r.name.trim() || null, qty: Math.round(Number(r.qty)), by_user: userId || null, by_name: job.assigned_to || null })
      setRows(blank()); await onChange()
      actions.say(`${filled.length} part${filled.length === 1 ? '' : 's'} requested · the service manager is flagged when received`)
    } catch (e) { setMsg(e.message) }
    setBusy(false)
  }
  const update = async (r, fields, text) => { try { await api.updatePartRequest(r.id, fields); await onChange(); actions.say(text) } catch (e) { setMsg(e.message) } }

  return (
    <div className="subpanel partreq">
      <b>Parts not in the list</b> <span className="msg">Part #, name and qty to order. The service manager is flagged when it arrives in stock.</span>
      {list.length > 0 && (
        <table className="imp"><tbody>
          {list.map(r => (
            <tr key={r.id}>
              <td className="mono b">{r.rmc}</td><td className="d">{r.name || '—'}</td><td className="r">{r.qty}</td>
              <td className="msg">{r.received_at
                ? <b className={r.state === 'noted' ? '' : 'tag warn'}>{r.state === 'noted' ? '✓ ' : ''}Received {fmtTime(r.received_at)}{r.received_qty ? ` (${r.received_qty})` : ''}</b>
                : `Requested ${fmtTime(r.at)}${r.by_name ? ` · ${r.by_name}` : ''}`}</td>
              <td>
                {r.received_at && r.state === 'open' && can.edit && <button type="button" className="btn" onClick={() => update(r, { state: 'noted', noted_at: new Date().toISOString(), noted_by: userId || null }, `${r.rmc}: noted`)}>✓ Noted</button>}
                {!r.received_at && r.state === 'open' && (can.bench || can.edit) && <button type="button" className="btn" onClick={() => update(r, { state: 'cancelled' }, `${r.rmc}: request cancelled`)}>Cancel</button>}
              </td>
            </tr>
          ))}
        </tbody></table>
      )}
      {list.some(r => r.received_at) && <p className="msg">Received parts are in stock now: add them to the job with + Add → Search.</p>}
      {can.bench && (
        <>
          <div className="partreq-rows">
            <div className="partreq-head msg"><span>Part #</span><span>Name</span><span>Qty</span><span /></div>
            {rows.map((r, i) => (
              <div key={i} className="partreq-row">
                <input className="mono" value={r.rmc} onChange={e => set(i, 'rmc', e.target.value)} placeholder="e.g. 3230-0913" aria-label="Part #" />
                <input value={r.name} onChange={e => set(i, 'name', e.target.value)} placeholder="Name" aria-label="Name" />
                <input type="number" min="1" inputMode="numeric" value={r.qty} onChange={e => set(i, 'qty', e.target.value)} aria-label="Qty" />
                {rows.length > 1 ? <button type="button" className="btn" onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} aria-label="Remove row">×</button> : <span />}
              </div>
            ))}
          </div>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setRows(rs => [...rs, { rmc: '', name: '', qty: '1' }])}>+ Add row</button>
            <button type="button" className="btn solid" disabled={!filled.length || busy} onClick={save}>{busy ? 'Saving…' : 'Request parts'}</button>
          </div>
        </>
      )}
      {msg && <p className="msg warn">{msg}</p>}
    </div>
  )
}
