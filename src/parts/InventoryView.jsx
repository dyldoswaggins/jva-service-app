import { useEffect, useMemo, useState } from 'react'
import { api } from '../data.js'
import { useWatchmakers, wmClass } from '../watchmakers.js'
import { CAT_ORDER, download, fmtTime, isCounted, isLow, locStr, minIsSet, minOf, money, num, toCsv, watchLine } from '../rules.js'

// Inventory tab, Service Manager (Richard, 2026-11-28, migration 048). Sub-tabs:
//  Levels · Costs · Report (export) · Job needs (parts on open jobs vs stock; what to order) · To pick (stock that arrived
//  and was handed to a job automatically; tick when picked → the job's parts are ready).
// parts.qty stays the only stock count; nothing here changes stock except "Take from stock" (fill_short_line).
const SUBS = [['levels', 'Levels'], ['costs', 'Costs'], ['report', 'Report'], ['needs', 'Job needs'], ['pick', 'To pick'], ['edge', 'For The Edge']]
const FINISHED = ['Completed', 'Ready for Pickup', 'Picked up', 'Cancelled', 'Declined Service']

export const jobPartsState = j => {
  const lines = (j.job_parts || []).filter(l => l.state === 'active')
  const short = lines.filter(l => l.short_qty > 0).length
  const toPick = lines.filter(l => l.received_at && !l.picked_at).length
  const requested = (j.job_part_requests || []).filter(r => r.state === 'open' && !r.received_at).length
  return { short, toPick, requested, ready: !!j.stock_taken_at && !short && !toPick && !requested }
}

export default function InventoryView({ parts, can, actions, userId, who }) {
  const [sub, setSub] = useState(() => { try { return localStorage.getItem('jva.inv') || 'levels' } catch { return 'levels' } })
  const pick = k => { setSub(k); try { localStorage.setItem('jva.inv', k) } catch { /* private mode */ } }
  const [jobs, setJobs] = useState(null)
  const [err, setErr] = useState('')
  const load = () => api.loadInventoryJobs().then(setJobs).catch(e => setErr(e.message))
  const [edge, setEdge] = useState(null)
  const loadEdge = () => api.loadEdgeItems().then(setEdge).catch(e => setErr(e.message))
  useEffect(() => { load(); loadEdge() }, [])
  const byId = useMemo(() => new Map(parts.map(p => [p.id, p])), [parts])
  const live = parts.filter(p => !p.archived)
  const toPickN = (jobs || []).reduce((s, j) => s + jobPartsState(j).toPick, 0)
  const needN = (jobs || []).filter(j => !FINISHED.includes(j.status) && (jobPartsState(j).short || jobPartsState(j).requested)).length

  return (
    <div className="panel inventory">
      <h2>Inventory</h2>
      <div className="sav-tabs inv-tabs" role="tablist">
        {SUBS.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={sub === k} onClick={() => pick(k)}>
            {l}{k === 'pick' && toPickN ? <b className="tag warn"> {toPickN}</b> : ''}{k === 'needs' && needN ? <b className="tag warn"> {needN}</b> : ''}{k === 'edge' && edge?.filter(x => !x.added_at).length ? <b className="tag warn"> {edge.filter(x => !x.added_at).length}</b> : ''}
          </button>
        ))}
      </div>
      {err && <p className="msg warn">{err}</p>}
      {sub === 'levels' && <Levels parts={live} />}
      {sub === 'costs' && <Costs parts={live} showCost={can.costs} />}
      {sub === 'report' && <Report parts={live} showCost={can.costs} />}
      {sub === 'needs' && <Needs jobs={jobs} byId={byId} actions={actions} reload={load} />}
      {sub === 'edge' && <ForEdge items={edge} actions={actions} reload={loadEdge} />}
      {sub === 'pick' && <ToPick jobs={jobs} byId={byId} actions={actions} reload={load} who={who} userId={userId} />}
    </div>
  )
}

function useFilter(parts, extra = () => true) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const list = parts.filter(p => (!cat || p.cat === cat) && extra(p) && (!words.length || words.every(w => [p.rmc, p.name, p.cat, p.sub, p.cal, locStr(p)].join(' ').toLowerCase().includes(w))))
    .sort((a, b) => CAT_ORDER.indexOf(a.cat) - CAT_ORDER.indexOf(b.cat) || String(a.rmc).localeCompare(String(b.rmc)))
  const bar = (
    <>
      <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search part #, name, calibre, location" aria-label="Search inventory" />
      <select value={cat} onChange={e => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{CAT_ORDER.map(c => <option key={c}>{c}</option>)}</select>
    </>
  )
  return { list, bar }
}
const levelOf = p => !isCounted(p) ? 'Not counted' : p.qty <= 0 ? 'Out' : isLow(p) ? 'Low' : 'OK'
const SHOW = 300

function Levels({ parts }) {
  const [show, setShow] = useState('stock')
  const { list, bar } = useFilter(parts, p => show === 'all' || (show === 'stock' ? (p.qty || 0) > 0 : show === 'low' ? ['Low', 'Out'].includes(levelOf(p)) && minOf(p) > 0 : levelOf(p) === 'Not counted'))
  return (
    <>
      <div className="actions inv-bar">{bar}
        <select value={show} onChange={e => setShow(e.target.value)} aria-label="Show">
          <option value="stock">In stock</option><option value="low">Low or out (with a minimum)</option><option value="uncounted">Not counted</option><option value="all">All parts</option>
        </select>
        <span className="msg">{num(list.length)} parts · {num(list.reduce((s, p) => s + (p.qty || 0), 0))} units</span>
      </div>
      <div className="imp-wrap"><table className="imp">
        <thead><tr><th>Part #</th><th>Name</th><th>Category</th><th>Location</th><th className="r">In stock</th><th className="r">Min</th><th>Level</th><th className="r">Used 25–26</th></tr></thead>
        <tbody>{list.slice(0, SHOW).map(p => { const lv = levelOf(p); return (
          <tr key={p.id}><td className="mono b">{p.rmc}</td><td className="d" title={p.name}>{p.name}</td><td>{p.cat} › {p.sub}</td><td>{locStr(p) || '–'}</td>
            <td className="r b">{isCounted(p) ? num(p.qty) : '–'}</td><td className="r">{minOf(p) ? `${num(minOf(p))}${minIsSet(p) ? '' : '*'}` : '–'}</td>
            <td>{lv === 'OK' ? <span className="msg">OK</span> : <b className={lv === 'Not counted' ? 'tag' : 'tag warn'}>{lv}</b>}</td><td className="r">{num(p.used || 0)}</td></tr>
        ) })}</tbody>
      </table></div>
      {list.length > SHOW && <p className="msg">Showing {SHOW} of {num(list.length)}: search to narrow it, or use Report for the full list.</p>}
    </>
  )
}

function Costs({ parts, showCost }) {
  const [sort, setSort] = useState('value')
  const { list, bar } = useFilter(parts, p => (p.qty || 0) > 0)
  const val = p => (p.qty || 0) * (Number(p.price) || 0)
  const rows = [...list].sort((a, b) => sort === 'value' ? val(b) - val(a) : 0)
  const total = rows.reduce((s, p) => s + val(p), 0), noCost = rows.filter(p => p.price == null).length
  if (!showCost) return <p className="msg">Part costs are for the Service Manager only.</p>
  return (
    <>
      <div className="actions inv-bar">{bar}
        <select value={sort} onChange={e => setSort(e.target.value)} aria-label="Sort"><option value="value">Highest stock value first</option><option value="cat">By category</option></select>
        <span className="msg">{num(rows.length)} parts in stock · value at cost <b>{money(total)}</b>{noCost ? ` · ${noCost} without a cost` : ''}</span>
      </div>
      <div className="imp-wrap"><table className="imp">
        <thead><tr><th>Part #</th><th>Name</th><th>Category</th><th className="r">In stock</th><th className="r">Unit cost</th><th className="r">Retail</th><th className="r">Value at cost</th><th>Cost from</th></tr></thead>
        <tbody>{rows.slice(0, SHOW).map(p => (
          <tr key={p.id}><td className="mono b">{p.rmc}</td><td className="d" title={p.name}>{p.name}</td><td>{p.cat} › {p.sub}</td><td className="r">{num(p.qty)}</td>
            <td className="r">{p.price != null ? money(p.price) : <b className="tag warn">no cost</b>}</td><td className="r">{p.retail != null ? money(p.retail) : '–'}</td>
            <td className="r b">{p.price != null ? money(val(p)) : '–'}</td><td className="msg d" title={p.price_src || ''}>{p.price_src || '–'}</td></tr>
        ))}</tbody>
      </table></div>
      {rows.length > SHOW && <p className="msg">Showing {SHOW} of {num(rows.length)}: search to narrow it, or use Report for the full list.</p>}
    </>
  )
}

function Report({ parts, showCost }) {
  const [which, setWhich] = useState('all')
  const list = parts.filter(p => which === 'all' || (p.qty || 0) > 0)
    .sort((a, b) => CAT_ORDER.indexOf(a.cat) - CAT_ORDER.indexOf(b.cat) || String(a.sub).localeCompare(String(b.sub)) || String(a.rmc).localeCompare(String(b.rmc)))
  const inStock = parts.filter(p => (p.qty || 0) > 0)
  const units = inStock.reduce((s, p) => s + p.qty, 0)
  const atCost = inStock.reduce((s, p) => s + p.qty * (Number(p.price) || 0), 0)
  const atRetail = inStock.reduce((s, p) => s + p.qty * (Number(p.retail) || 0), 0)
  const exportCsv = () => download(`JVA Rolex parts inventory ${new Date().toLocaleDateString('en-CA')}.csv`, toCsv(list.map(p => ({
    'Rolex part # (RMC)': p.rmc, Description: p.name, Category: p.cat, Subcategory: p.sub, Calibre: p.cal || '', Class: p.abc || '',
    'In stock': isCounted(p) ? p.qty : '', Level: levelOf(p), Min: minOf(p) || '', 'Min is suggested': minOf(p) && !minIsSet(p) ? 'Yes' : '',
    'Pack size': p.pack || '', Location: locStr(p),
    ...(showCost ? { 'Unit cost': p.price ?? '', 'Value at cost': p.price != null && isCounted(p) ? +(p.qty * p.price).toFixed(2) : '', 'Cost from': p.price_src || '' } : {}),
    'Retail (unit)': p.retail ?? '', 'Value at retail': p.retail != null && isCounted(p) ? +(p.qty * p.retail).toFixed(2) : '',
    'Last counted': p.c_at ? String(p.c_at).slice(0, 10) : '', 'Used since Jan 2025': p.used || 0, 'Jobs since Jan 2025': p.jobs || 0, 'Last used': p.last_used || '',
    'Fits': p.fits || '', Flag: p.flag || '', Note: p.note || '',
  }))))
  return (
    <div className="stack inv-report">
      <div className="kpis">
        <div className="kpi"><span>Part #s in stock</span><b>{num(inStock.length)}</b></div>
        <div className="kpi"><span>Units in stock</span><b>{num(units)}</b></div>
        {showCost && <div className="kpi"><span>Value at cost</span><b>{money(atCost)}</b></div>}
        <div className="kpi"><span>Value at retail</span><b>{money(atRetail)}</b><small className="msg">parts with a retail price only</small></div>
        <div className="kpi"><span>Low or out</span><b>{num(parts.filter(p => minOf(p) > 0 && ['Low', 'Out'].includes(levelOf(p))).length)}</b></div>
      </div>
      <div className="actions">
        <select value={which} onChange={e => setWhich(e.target.value)} aria-label="Which parts">
          <option value="all">Every part in the list ({num(parts.length)})</option><option value="stock">Only parts in stock ({num(inStock.length)})</option>
        </select>
        <button type="button" className="btn solid" onClick={exportCsv}>Download inventory report (Excel)</button>
      </div>
      <p className="msg">One row per part: part #, description, category, calibre, class, stock, level, minimum, pack, location{showCost ? ', unit cost, value at cost, cost source' : ''}, retail, value at retail, last count, use since Jan 2025, fits, flags and notes. Opens in Excel.</p>
    </div>
  )
}

// Job needs and To pick (Richard, 2026-11-28): one block per watchmaker in their colour (Unassigned last), jobs oldest first,
// and a search box (job #, client, watch, watchmaker, part # or name).
const byIntake = (a, b) => String(a.j.intake_at || '').localeCompare(String(b.j.intake_at || ''))
const words = q => q.trim().toLowerCase().split(/\s+/).filter(Boolean)
const jobText = j => [j.edge_no, j.client_name, watchLine(j), j.watch_ref, j.assigned_to || 'unassigned', j.status, j.serial].join(' ').toLowerCase()
const partText = (l, byId) => [l.rmc, byId.get(l.part_id)?.name, l.name].join(' ').toLowerCase()
function SearchBox({ q, setQ, placeholder }) {
  return <input type="search" className="inv-search" value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
}
function WmGroups({ items, render }) {
  const names = useWatchmakers()
  const groups = [...names, null].map(n => ({ n, items: items.filter(x => (names.includes(x.j.assigned_to) ? x.j.assigned_to : null) === n).sort(byIntake) })).filter(g => g.items.length)
  return groups.map(g => (
    <section key={g.n || 'none'} className={`inv-wm ${wmClass(g.n, names)}`}>
      <h3>{g.n || 'Unassigned'} <span className="msg">{new Set(g.items.map(x => x.j.id)).size} job{new Set(g.items.map(x => x.j.id)).size === 1 ? '' : 's'}</span></h3>
      {render(g.items)}
    </section>
  ))
}

function JobHead({ j, st }) {
  return (
    <div className="inv-jobhead">
      <b className="mono">{j.edge_no}</b>{j.client_name ? ` · ${j.client_name}` : ''} <span className="msg">{watchLine(j)} · {j.status}{j.assigned_to ? ` · ${j.assigned_to}` : ''}</span>
      {st.ready ? <span className="gold-ok">✓ Parts ready</span> : j.stock_taken_at ? <b className="tag warn">{[st.short && `${st.short} short`, st.requested && `${st.requested} to order (not in list)`, st.toPick && `${st.toPick} to pick`].filter(Boolean).join(' · ')}</b> : null}
    </div>
  )
}

function Needs({ jobs, byId, actions, reload }) {
  const [onlyOrder, setOnlyOrder] = useState(true)
  const [busy, setBusy] = useState(null)
  const [q, setQ] = useState('')
  const W = words(q)
  if (!jobs) return <p className="msg">Loading jobs…</p>
  const open = jobs.filter(j => !FINISHED.includes(j.status))
  // Units still needed by jobs that haven't taken stock yet (estimate stage), per part — to see if stock covers them all
  const demand = new Map()
  for (const j of open) if (!j.stock_taken_at) for (const l of (j.job_parts || []).filter(x => x.state === 'active')) demand.set(l.part_id, (demand.get(l.part_id) || 0) + l.qty)
  const lineInfo = (j, l) => {
    const p = byId.get(l.part_id), stock = p?.qty || 0
    if (!j.stock_taken_at) { const d = demand.get(l.part_id) || 0; return d > stock ? { order: true, text: `${num(stock)} in stock for ${num(d)} needed on estimates · order ${num(d - stock)}` } : { text: `✓ in stock (${num(stock)})`, ok: true } }
    if (l.short_qty > 0) return { order: true, text: `${l.short_qty} short · order`, fill: stock > 0 }
    if (l.picked_at) return { text: `✓ Picked${l.picked_by_name ? ` · ${l.picked_by_name}` : ''}${l.received_at ? ' (received)' : ''}`, ok: true, can: true }
    if (l.received_at) return { text: `Received ${fmtTime(l.received_at)} · to pick`, pick: true, can: true }
    return { text: '✓ Taken from stock · to pick', ok: true, can: true }
  }
  const rows = open.map(j => {
    const lines = (j.job_parts || []).filter(l => l.state === 'active').map(l => ({ l, i: lineInfo(j, l) }))
    const reqs = (j.job_part_requests || []).filter(r => r.state === 'open' && !r.received_at)
    return { j, lines, reqs, needs: lines.some(x => x.i.order) || reqs.length > 0 }
  }).filter(r => r.lines.length || r.reqs.length).filter(r => !onlyOrder || r.needs)
    .filter(r => !W.length || W.every(w => jobText(r.j).includes(w) || r.lines.some(x => partText(x.l, byId).includes(w)) || r.reqs.some(x => partText(x, byId).includes(w))))
  const reorder = async (p, on) => { try { await api.requestReorder(p.id, on); actions.say(on ? `${p.rmc} added to the Reorder list` : `${p.rmc} off the Reorder list`); await actions.reload?.() } catch (e) { actions.say(e.message) } }
  // Picked tick on every line whose stock is taken (Richard, 2026-11-28): shows as ✓ Picked on the watchmaker's Parts list
  const tick = async (l, on) => { setBusy(l.id); try { const st = await api.pickJobPart(l.id, on); actions.say(on ? `${l.rmc} picked${st === 'In Service' ? ' · job In Service' : ''}` : `${l.rmc}: pick undone`); await reload() } catch (e) { actions.say(e.message) } setBusy(null) }
  const fill = async l => { try { const n = await api.fillShortLine(l.id); actions.say(n ? `${l.rmc}: ${n} taken from stock for the job · to pick` : `${l.rmc}: none in stock`); await reload(); await actions.reload?.() } catch (e) { actions.say(e.message) } }
  return (
    <>
      <div className="actions inv-bar">
        <SearchBox q={q} setQ={setQ} placeholder="Search job #, client, watch, part #" />
        <label className="tog"><input type="checkbox" checked={onlyOrder} onChange={e => setOnlyOrder(e.target.checked)} /> Only jobs with parts to order</label>
        <span className="msg">Parts on open jobs against stock. Approved jobs take their stock automatically; what isn't there is short and must be ordered (it is handed to the job by itself when it arrives). Tick the box when a part is picked: the watchmaker sees ✓ Picked.</span>
      </div>
      {!rows.length && <p className="msg">{W.length ? 'Nothing matches the search.' : onlyOrder ? 'Nothing to order for open jobs. ✓' : 'No parts on open jobs.'}</p>}
      <WmGroups items={rows} render={items => items.map(({ j, lines, reqs }) => (
        <section key={j.id} className="inv-job">
          <JobHead j={j} st={jobPartsState(j)} />
          <table className="imp"><tbody>
            {lines.filter(x => !onlyOrder || x.i.order).map(({ l, i }) => { const p = byId.get(l.part_id); return (
              <tr key={l.id}><td>{i.can ? <label className="picktick"><input type="checkbox" checked={!!l.picked_at} disabled={busy === l.id} onChange={e => tick(l, e.target.checked)} aria-label={`Picked ${l.rmc}`} /></label> : null}</td><td className="mono b">{l.rmc}</td><td className="d" title={p?.name}>{p?.name}</td><td className="r">{l.qty}</td>
                <td>{i.ok ? <span className="gold-ok">{i.text}</span> : <b className={i.order ? 'tag warn' : 'tag'}>{i.text}</b>}</td>
                <td className="r">{i.fill && <button type="button" className="btn" onClick={() => fill(l)}>Take from stock</button>}
                  {i.order && p && (p.reorder_req ? <button type="button" className="btn" onClick={() => reorder(p, false)}>✓ On Reorder list</button> : <button type="button" className="btn solid" onClick={() => reorder(p, true)}>Add to Reorder</button>)}</td></tr>
            ) })}
            {reqs.map(r => (
              <tr key={r.id}><td /><td className="mono b">{r.rmc}</td><td className="d">{r.name || '—'}</td><td className="r">{r.qty}</td><td><b className="tag warn">Not in parts list · order (requested by {r.by_name || 'watchmaker'})</b></td><td /></tr>
            ))}
          </tbody></table>
        </section>
      ))} />
    </>
  )
}

function ToPick({ jobs, byId, actions, reload }) {
  const [busy, setBusy] = useState(null)
  const [q, setQ] = useState('')
  const W = words(q)
  if (!jobs) return <p className="msg">Loading jobs…</p>
  const week = Date.now() - 7 * 864e5
  const rows = jobs.flatMap(j => (j.job_parts || []).filter(l => l.state === 'active' && l.received_at && (!l.picked_at || new Date(l.picked_at) > week)).map(l => ({ j, l })))
    .filter(({ j, l }) => !W.length || W.every(w => jobText(j).includes(w) || partText(l, byId).includes(w)))
    .sort((a, b) => byIntake(a, b) || String(a.l.received_at).localeCompare(String(b.l.received_at)))
  const waiting = rows.filter(r => !r.l.picked_at), done = rows.filter(r => r.l.picked_at)
  const requested = jobs.flatMap(j => (j.job_part_requests || []).filter(r => r.state === 'open' && r.received_at).map(r => ({ j, r })))
  const tick = async (l, on) => {
    setBusy(l.id)
    try {
      const st = await api.pickJobPart(l.id, on)
      const j = jobs.find(x => x.id === l.job_id)
      actions.say(on ? `${l.rmc} picked${st === 'In Service' && j?.status !== 'In Service' ? ` · ${j?.edge_no} parts ready, now In Service` : ''}` : `${l.rmc}: pick undone`)
      await reload()
    } catch (e) { actions.say(e.message) }
    setBusy(null)
  }
  const row = ({ j, l }) => { const p = byId.get(l.part_id); const st = jobPartsState(j); return (
    <tr key={l.id} className={l.picked_at ? 'picked' : ''}>
      <td><label className="picktick"><input type="checkbox" checked={!!l.picked_at} disabled={busy === l.id} onChange={e => tick(l, e.target.checked)} aria-label={`Picked ${l.rmc} for ${j.edge_no}`} /> {l.picked_at ? `✓ Picked${l.picked_by_name ? ` · ${l.picked_by_name}` : ''}` : 'Picked'}</label></td>
      <td><b className="mono">{j.edge_no}</b>{j.client_name ? ` · ${j.client_name}` : ''}<div className="msg">{watchLine(j)}{j.assigned_to ? ` · ${j.assigned_to}` : ''}</div></td>
      <td className="mono b">{l.rmc}</td><td className="d" title={p?.name}>{p?.name}</td><td className="r">{l.received_qty || l.qty}</td><td>{locStr(p) || '–'}</td>
      <td className="msg">Received {fmtTime(l.received_at)}{l.picked_at ? ` · picked ${fmtTime(l.picked_at)}` : ''}</td>
      <td>{st.ready ? <span className="gold-ok">✓ Parts ready</span> : <span className="msg">{[st.short && `${st.short} still short`, st.toPick && `${st.toPick} to pick`].filter(Boolean).join(' · ')}</span>}</td>
    </tr>
  ) }
  return (
    <>
      <p className="msg">Stock that arrived (invoice or packing list) and was handed to a job automatically: the job with the matching MRWS # first, then the oldest. Tick when the part is picked and put with the watch; when nothing is left to pick or order, the job shows "Parts ready" and moves from Waiting for Parts to In Service.</p>
      <div className="actions inv-bar"><SearchBox q={q} setQ={setQ} placeholder="Search job #, client, watch, part #" /></div>
      {waiting.length ? <WmGroups items={waiting} render={items => (
        <div className="imp-wrap"><table className="imp picktable">
          <thead><tr><th>Picked</th><th>Job</th><th>Part #</th><th>Name</th><th className="r">Qty</th><th>Location</th><th>When</th><th>Job parts</th></tr></thead>
          <tbody>{items.map(row)}</tbody>
        </table></div>
      )} /> : <p className="msg">{W.length ? 'Nothing matches the search.' : 'Nothing waiting to be picked. ✓'}</p>}
      {requested.length > 0 && (
        <div className="subpanel"><b>Requested parts received (not in the list before)</b>
          <ul className="msg">{requested.map(({ j, r }) => <li key={r.id}><b className="mono">{j.edge_no}</b> · {r.rmc} {r.name || ''} × {r.qty} · received {fmtTime(r.received_at)}: add it to the job (Parts → + Add → Search), then press Noted on the job.</li>)}</ul>
        </div>
      )}
      {done.length > 0 && (
        <details className="inv-done"><summary className="msg">Picked in the last 7 days ({done.length})</summary>
          <WmGroups items={done} render={items => <table className="imp picktable"><tbody>{items.map(row)}</tbody></table>} />
        </details>
      )}
    </>
  )
}

// For The Edge (Richard, 2026-12-10, migration 055): bracelets, links, straps and clasps from applied invoices / packing lists,
// to key into The Edge's retail inventory. Tick each one once it's in The Edge; download the list for keying or import.
function ForEdge({ items, actions, reload }) {
  const [show, setShow] = useState('todo')
  const [q, setQ] = useState('')
  if (!items) return <p className="msg">Loading…</p>
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const list = items.filter(x => (show === 'all' || (show === 'todo' ? !x.added_at : !!x.added_at))
    && (!words.length || words.every(w => [x.rmc, x.ref, x.description, x.kind, x.mrws_ref, x.doc_no].join(' ').toLowerCase().includes(w))))
  const todo = items.filter(x => !x.added_at).length
  const tick = async (x, on) => {
    try {
      await api.setEdgeAdded(x.id, on, 'Richard'); await reload()
      actions.say(on ? `${x.rmc} added to The Edge` : `${x.rmc}: back to the list`, on ? async () => { await api.setEdgeAdded(x.id, false); await reload() } : null)
    } catch (e) { actions.say(e.message) }
  }
  const exportCsv = () => download(`JVA bracelets links straps for The Edge ${new Date().toLocaleDateString('en-CA')}.csv`, toCsv(list.map(x => ({
    'Type': x.kind, 'Rolex part #': x.rmc, 'Ref on document': x.ref, 'Description': x.description, 'Qty': x.qty, 'Units': x.units,
    'Unit cost (CAD)': x.unit_cost ?? '', 'MRWS #': x.mrws_ref || '', 'Document': `${x.doc_type === 'packing_list' ? 'Packing list' : 'Invoice'} ${x.doc_no || ''}`,
    'Document date': x.doc_date || '', 'Added to The Edge': x.added_at ? new Date(x.added_at).toLocaleDateString('en-CA') : '',
  }))))
  return (
    <>
      <p className="msg">Bracelets, links, straps and clasps from applied invoices and packing lists. They are already in the app's stock; key each one into The Edge, then tick it. {todo ? `${todo} still to add.` : 'All added. ✓'}</p>
      <div className="actions">
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search part #, description, MRWS #, document" style={{ flex: 1, minWidth: 220 }} />
        <div className="chips small">
          {[['todo', 'To add'], ['done', 'Added'], ['all', 'All']].map(([k, l]) => <button key={k} type="button" className="chip" aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}
        </div>
        <button type="button" className="btn solid" onClick={exportCsv} disabled={!list.length}>Download list (Excel)</button>
      </div>
      {list.length ? (
        <div className="imp-wrap">
          <table className="imp">
            <thead><tr><th>In The Edge</th><th>Type</th><th>Part #</th><th>Description</th><th className="r">Units</th><th className="r">Unit cost</th><th>MRWS #</th><th>Document</th></tr></thead>
            <tbody>
              {list.map(x => (
                <tr key={x.id} className={x.added_at ? 'off' : ''}>
                  <td><label className="tog"><input type="checkbox" checked={!!x.added_at} onChange={e => tick(x, e.target.checked)} aria-label={`${x.rmc} added to The Edge`} />
                    {x.added_at ? <span className="msg"> ✓ {fmtTime(x.added_at)}{x.added_by_name ? ` · ${x.added_by_name}` : ''}</span> : ''}</label></td>
                  <td>{x.kind}</td>
                  <td className="mono b">{x.rmc}</td>
                  <td className="d" title={x.description}>{x.description}</td>
                  <td className="r">{num(x.units ?? x.qty)}</td>
                  <td className="r">{x.unit_cost != null ? money(x.unit_cost) : '–'}</td>
                  <td>{x.mrws_ref || ''}</td>
                  <td>{x.doc_type === 'packing_list' ? 'Packing list' : 'Invoice'} {x.doc_no} · {x.doc_date || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="msg">{show === 'todo' ? 'Nothing to add to The Edge. ✓' : 'Nothing here.'}</p>}
    </>
  )
}
