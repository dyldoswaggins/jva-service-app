import { Fragment, useEffect, useMemo, useState } from 'react'
import PartRequests from './PartRequests.jsx'
import { api } from '../data.js'
import { ORDER_LIMIT, fitsModel, locStr, modelId, money, num, termsFor, isPre } from '../rules.js'
import { isBacked } from '../docs/lines.js'

const KIND = { ctr_kit: 'CTR kit', in_ctr: 'In CTR', upgrade: 'Upgrade', billable: 'Billable' }
const STATUS_LABEL = { often_changed: 'Often changed', keep_stock: 'Keep stock', upgrade: 'Systematic upgrade', other: 'Other parts in inventory' }
const CTR_ORDER = ['often_changed', 'keep_stock', 'upgrade', 'other']
const byNo = (a, b) => String(a || '').localeCompare(String(b || ''), 'en', { numeric: true })
// Which analysis component a billable part belongs to (by its subcategory)
const COMPONENT_OF = {
  Crown: 'Crown', Crystals: 'Crystal', Bezels: 'Bezel', 'Case backs': 'Case back', Gaskets: 'Case', Pushers: 'Case',
  Links: 'Bracelet', Bracelets: 'Bracelet', Straps: 'Bracelet', Clasps: 'Clasp', 'Spring bars': 'Springbars', Hands: 'Hands', Dials: 'Dial',
}
const componentFor = p => (p.cat === 'Movement' ? 'Movement' : COMPONENT_OF[p.sub] || (p.cat === 'Bracelet' ? 'Bracelet' : 'Case'))
const termsForComponent = c => (c === 'Movement' ? ['Worn', 'Damaged'] : termsFor(c))
export const familyOf = cal => (/^\d{4}/.test(cal || '') ? cal.slice(0, 2) + 'xx' : null)

// Parts on a job: the CTR kit (automatic) + anything added. Stock comes off when the job leaves Estimate.
export default function JobParts({ job, allParts, models, can, userId, actions, onChange }) {
  const [kit, setKit] = useState([])
  const [tab, setTab] = useState(null)        // null | in_ctr | upgrade | billable | search
  const [q, setQ] = useState('')
  const [pick, setPick] = useState(null)      // { part, kind, source, qty, component, condition, required }
  const [showKit, setShowKit] = useState(true)
  const [qtyEdit, setQtyEdit] = useState({}) // line id → typed quantity
  const [msg, setMsg] = useState('')
  const [ticked, setTicked] = useState({}) // In CTR: part id → option, added together
  const fam = familyOf(job.calibre)
  const lines = (job.job_parts || []).filter(l => l.state === 'active')
  const kitLines = lines.filter(l => l.kind === 'ctr_kit')
  const extra = lines.filter(l => l.kind !== 'ctr_kit')
  const taken = !!job.stock_taken_at

  useEffect(() => { if (fam) api.loadKit(fam).then(setKit).catch(() => setKit([])); else setKit([]) }, [fam])
  // Suggested for this watch (Richard, 2026-11-28): parts used before on the same reference + parts linked to the model or calibre
  const [used, setUsed] = useState({})
  useEffect(() => { api.partsUsedOnModel(job.watch_ref, job.id).then(setUsed).catch(() => setUsed({})) }, [job.watch_ref, job.id])

  // CTR kit loads by itself for the watchmaker: nothing to enter
  useEffect(() => {
    if (can.bench && job.service_type === 'CTR' && fam && kit.some(k => k.auto) && !(job.job_parts || []).some(l => l.kind === 'ctr_kit') && isPre(job))
      api.buildKit(job.id).then(n => { if (n) { actions.say(`CTR kit loaded: ${n} parts (${fam})`); onChange() } }).catch(e => setMsg(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id, fam, kit.length, kitLines.length, job.service_type])

  const fitsCal = k => !k.only_for?.length || k.only_for.includes(job.calibre)
  const model = useMemo(() => ({ ref: job.watch_ref || '', cal: job.calibre || '' }), [job.watch_ref, job.calibre])
  const confirmed = (job.job_conditions || []).filter(c => c.state === 'confirmed')
  const options = useMemo(() => {
    const P = id => allParts.get(id)
    // In CTR (Richard, 2026-12-03): Often changed, then Keep stock, then Systematic upgrade; part numbers in numerical order within each
    if (tab === 'in_ctr') {
      // Search box (Richard, 2026-12-03): filters the kit list and adds every other inventory part that matches, at the bottom
      const s = q.trim().toLowerCase()
      const hit = p => !s || String(p.rmc).toLowerCase().includes(s) || String(p.name).toLowerCase().includes(s)
      const rows = kit.filter(k => !k.auto && CTR_ORDER.includes(k.status) && fitsCal(k) && P(k.part_id) && hit(P(k.part_id)))
        .map(k => ({ part: P(k.part_id), qty: k.qty, status: k.status, kind: k.status === 'upgrade' ? 'upgrade' : 'in_ctr', hint: STATUS_LABEL[k.status] + (k.note ? ` · ${k.note}` : '') }))
      if (s.length >= 2) {
        const inKit = new Set(rows.map(o => o.part.id))
        rows.push(...[...allParts.values()].filter(p => !p.archived && !inKit.has(p.id) && hit(p)).sort((a, b) => byNo(a.rmc, b.rmc)).slice(0, 60)
          .map(p => ({ part: p, qty: 1, status: 'other', kind: 'in_ctr', hint: [p.cat, p.sub].filter(Boolean).join(' › ') })))
      }
      return rows.sort((a, b) => CTR_ORDER.indexOf(a.status) - CTR_ORDER.indexOf(b.status) || byNo(a.part.rmc, b.part.rmc))
    }
    if (tab === 'upgrade') return kit.filter(k => k.status === 'upgrade' && fitsCal(k) && P(k.part_id))
      .map(k => ({ part: P(k.part_id), qty: k.qty, hint: k.note || 'Systematic upgrade' }))
    if (tab === 'billable') {
      // Parts tagged to this watch first (★), then the most-used case / bracelet / dial parts.
      // Tags grow by themselves: every part used on a job is tagged to that watch ref.
      const s = q.trim().toLowerCase()
      const pool = [...allParts.values()].filter(p => !p.archived && ['Case', 'Bracelet', 'Display'].includes(p.cat) &&
        (!s || String(p.rmc).toLowerCase().includes(s) || String(p.name).toLowerCase().includes(s) || String(p.sub).toLowerCase().includes(s)))
      const tagged = model.ref ? pool.filter(p => fitsModel(p, model)) : []
      const rest = pool.filter(p => !tagged.includes(p)).sort((a, b) => (b.used || 0) - (a.used || 0))
      return [...tagged.map(p => ({ part: p, qty: 1, hint: `★ fits ${model.ref} · ${p.sub}` })),
        ...rest.slice(0, 60).map(p => ({ part: p, qty: 1, hint: `${p.cat} › ${p.sub}${p.used ? ` · used ${p.used}×` : ''}` }))]
    }
    if (tab === 'search') {
      const s = q.trim().toLowerCase()
      if (s.length < 2) return []
      return [...allParts.values()].filter(p => !p.archived && (String(p.rmc).toLowerCase().includes(s) || String(p.name).toLowerCase().includes(s)))
        .slice(0, 60).map(p => ({ part: p, qty: 1, hint: `${p.cat} › ${p.sub}` }))
    }
    return []
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, q, kit, allParts, model.ref, model.cal])

  const suggested = useMemo(() => {
    const m = models?.get?.(modelId(job.watch_ref || '-'))
    const mm = { ref: job.watch_ref || '', cal: [job.calibre, m?.cal].filter(Boolean).join(',') }
    const onIt = new Set(lines.map(l => l.part_id))
    const out = []
    for (const p of allParts.values()) {
      if (p.archived || onIt.has(p.id)) continue
      const n = used[p.id] || 0, fits = mm.ref && fitsModel(p, { ref: mm.ref, cal: '' }), cal = !!p.cal && mm.cal.split(',').includes(p.cal)
      if (!n && !fits && !cal) continue
      out.push({ part: p, n, score: n * 100 + (fits ? 10 : 0) + (cal ? 1 : 0),
        hint: [n ? `★ used ${n}× on ${mm.ref}` : null, fits && !n ? `fits ${mm.ref}` : null, cal && !n && !fits ? `calibre ${p.cal}` : null].filter(Boolean).join(' · ') })
    }
    return out.sort((a, b) => b.score - a.score || (b.part.used || 0) - (a.part.used || 0))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allParts, used, job.watch_ref, job.calibre, lines.length, models])
  const addSuggested = o => { setTab('search'); setQ(''); const kind = ['Case', 'Bracelet', 'Display'].includes(o.part.cat) ? 'billable' : 'in_ctr'; const component = componentFor(o.part)
    setPick({ part: o.part, kind, source: 'dropdown', qty: 1, component, condition: confirmed.find(c => c.component === component)?.term || '', required: 'required', reason: '' }) }
  const choose = o => {
    const kind = tab === 'search' ? (['Case', 'Bracelet', 'Display'].includes(o.part.cat) ? 'billable' : 'in_ctr') : tab
    const component = componentFor(o.part)
    const condition = confirmed.find(c => c.component === component)?.term || ''
    setPick({ part: o.part, kind, source: tab === 'search' ? 'search' : 'dropdown', qty: o.qty || 1, component, condition, required: 'required', reason: '' })
  }
  const onJob = pid => lines.filter(l => l.part_id === pid).reduce((s, l) => s + l.qty, 0)
  const over = pick && ORDER_LIMIT[pick.part.abc] && onJob(pick.part.id) + Number(pick.qty) > ORDER_LIMIT[pick.part.abc]

  async function add() {
    setMsg('')
    try {
      await api.addJobPart({ jobId: job.id, partId: pick.part.id, qty: Number(pick.qty), kind: pick.kind, source: pick.source,
        component: pick.kind === 'billable' ? pick.component : null, condition: pick.kind === 'billable' ? pick.condition : null,
        required: pick.kind === 'billable' ? pick.required : null, reason: pick.kind === 'billable' ? pick.reason.trim() : null })
      actions.say(`${pick.part.rmc} added`)
      setPick(null); onChange()
    } catch (e) { setMsg(e.message) }
  }
  // In CTR tick boxes (Richard, 2026-12-03): tick several parts, then add them all at once with the kit quantity
  async function addTicked() {
    setMsg('')
    const list = Object.values(ticked)
    try {
      for (const o of list) await api.addJobPart({ jobId: job.id, partId: o.part.id, qty: Math.round(Number(o.qty)) || 1, kind: o.kind, source: 'dropdown', component: null, condition: null, required: null, reason: null })
      actions.say(list.length === 1 ? `${list[0].part.rmc} added` : `${list.length} parts added`)
      setTicked({}); onChange()
    } catch (e) { setMsg(e.message); onChange() }
  }
  // Change a quantity (Richard, 2026-11-28): the line is removed (stock back if taken) and added again with the new quantity
  async function setQty(l, n) {
    n = Math.round(Number(n))
    setQtyEdit(e => { const x = { ...e }; delete x[l.id]; return x })
    if (!n || n < 1 || n === l.qty) return
    setMsg('')
    try {
      await api.removeJobPart(l.id)
      await api.addJobPart({ jobId: job.id, partId: l.part_id, qty: n, kind: l.kind, source: l.source || 'kit', component: l.component || null, condition: l.condition_term || null, required: l.required || null, reason: l.reason || null })
      actions.say(`${l.rmc}: ${l.qty} → ${n}`)
      onChange()
    } catch (e) { setMsg(e.message) }
  }
  async function putBack(l) {
    try { await api.addJobPart({ jobId: job.id, partId: l.part_id, qty: l.qty, kind: l.kind, source: l.source || 'kit' }); actions.say(`${l.rmc} put back`); onChange() } catch (e) { setMsg(e.message) }
  }
  async function remove(l) {
    try {
      const back = await api.removeJobPart(l.id)
      actions.say(`${l.rmc} removed${back ? `, ${back} back in stock` : ''}`)
      onChange()
    } catch (e) { setMsg(e.message) }
  }

  const stockCell = p => p ? <>{p.qty ?? '–'}{locStr(p) ? <span className="loc">{locStr(p)}</span> : null}</> : ''
  const lineState = l => !taken ? <span className="msg">comes off when estimate leaves</span>
    : l.short_qty ? <b className="tag warn">{l.short_qty} short · order</b>
      // Received on a delivery and handed to this job (migration 048): gold ✓ Received, then ✓ Picked once the Service Manager ticks it
      : l.picked_at ? <span className="gold-ok">✓ Picked{l.picked_by_name ? ` · ${l.picked_by_name}` : ''}{l.received_at ? ' (received)' : ''}</span>
      : l.received_at ? <span className="gold-ok">✓ Received · to pick</span>
        : <span className="msg">✓ taken</span>
  // Picked tick for the watchmaker (Richard, 2026-11-28): same picked_at as Inventory → Job needs, so either side shows ✓ Picked
  const [picking, setPicking] = useState(null)
  const pickable = l => taken && !(l.short_qty > 0) && (l.consumed_qty || 0) > 0
  const pickBox = l => pickable(l) ? (
    <label className="picktick" title="Picked">
      <input type="checkbox" checked={!!l.picked_at} disabled={!can.bench || picking === l.id} aria-label={'Picked ' + l.rmc}
        onChange={async e => { setPicking(l.id); try { await api.pickJobPart(l.id, e.target.checked); actions.say(e.target.checked ? `${l.rmc} picked` : `${l.rmc}: pick undone`); await onChange() } catch (er) { setMsg(er.message) } setPicking(null) }} />
    </label>) : null
  const alwaysOrder = taken ? kitLines.filter(l => kit.find(k => k.part_id === l.part_id)?.status === 'always_order') : []

  return (
    <section className="panel">
      <div className="actions">
        <h3 className="grow">Parts</h3>
        {(can.bench || can.edit) && <button type="button" className="btn solid" onClick={() => setTab(tab ? null : (job.service_type === 'CTR' && kit.length ? 'in_ctr' : 'search'))}>{tab ? 'Close' : '+ Add parts'}</button>}
      </div>
      {msg && <p className="msg warn">{msg}</p>}

      {job.service_type === 'CTR' && (
        !fam ? <p className="msg">Enter the calibre in Watch details to load the CTR kit.</p>
          : !kit.some(k => k.auto) ? <p className="msg">No CTR list for {fam} yet (Jared). Add parts with + Add.</p>
            : (
              <div className="kitline">
                <button type="button" className="link" onClick={() => setShowKit(!showKit)}>CTR kit ({fam}): {kitLines.length} parts, {num(kitLines.reduce((s, l) => s + l.qty, 0))} units</button>
                <span className="msg"> · automatic · not printed · {taken ? `taken${kitLines.some(l => l.short_qty) ? `, ${kitLines.filter(l => l.short_qty).length} short` : ''}` : 'comes off when the estimate leaves'}</span>
                {showKit && (
                  <table className="imp">
                    <thead><tr>{taken && <th>Picked</th>}<th>Part #</th><th>Name</th><th className="r">Qty</th><th className="r">Stock</th><th>Status</th><th /></tr></thead>
                    <tbody>{kitLines.map(l => { const p = allParts.get(l.part_id); return (
                      <tr key={l.id}>{taken && <td>{pickBox(l)}</td>}<td className="mono b">{l.rmc}</td><td className="d">{p?.name}</td>
                        <td className="r">{can.bench ? <QtyBox l={l} edit={qtyEdit} setEdit={setQtyEdit} onSet={setQty} /> : l.qty}</td>
                        <td className="r">{stockCell(p)}</td><td>{lineState(l)}</td>
                        <td>{(can.bench || can.edit) && <button type="button" className="btn" onClick={() => remove(l)}>Remove</button>}</td></tr>
                    ) })}</tbody>
                  </table>
                )}
              </div>
            )
      )}

      {extra.length > 0 && (
        <table className="imp">
          <thead><tr>{taken && <th>Picked</th>}<th>Part #</th><th>Name</th><th>Type</th><th>Condition</th><th className="r">Qty</th><th className="r">Retail</th><th className="r">Stock</th><th>Status</th><th /></tr></thead>
          <tbody>
            {extra.map(l => { const p = allParts.get(l.part_id); return (
              <tr key={l.id}>
                {taken && <td>{pickBox(l)}</td>}<td className="mono b">{l.rmc}</td><td className="d" title={p?.name}>{p?.name}{l.reason ? <div className="msg">Reason: {l.reason}</div> : null}</td><td>{KIND[l.kind]}</td>
                <td>{l.kind === 'billable' ? `${l.component} · ${l.condition_term} · ${l.required === 'optional' ? 'Optional' : 'Necessary'}` : ''}</td>
                <td className="r">{can.bench ? <QtyBox l={l} edit={qtyEdit} setEdit={setQtyEdit} onSet={setQty} /> : l.qty}</td><td className="r">{l.retail != null ? money(l.retail * l.qty) : '–'}</td>
                <td className="r">{stockCell(p)}</td><td>{lineState(l)}</td>
                <td>{(can.bench || can.edit) && <button type="button" className="btn" onClick={() => remove(l)}>Remove</button>}</td>
              </tr>
            ) })}
          </tbody>
        </table>
      )}
      {!extra.length && !kitLines.length && <p className="msg">No parts on this job yet.</p>}
      {can.bench && (() => {
        // Kit parts the watchmaker removed (and not added again): put back with one tap
        const removed = (job.job_parts || []).filter(l => l.kind === 'ctr_kit' && l.state === 'removed' && !lines.some(a => a.part_id === l.part_id))
          .filter((l, i, a) => a.findIndex(x => x.part_id === l.part_id) === i)
        return removed.length > 0 && (
          <details className="removedkit"><summary className="msg">Removed from the CTR kit ({removed.length})</summary>
            {removed.map(l => <div key={l.id} className="actions"><span className="mono b">{l.rmc}</span> <span className="grow">{allParts.get(l.part_id)?.name} · {l.qty}</span><button type="button" className="btn" onClick={() => putBack(l)}>Put back</button></div>)}
          </details>
        )
      })()}

      {alwaysOrder.length > 0 && can.bench && (
        <div className="subpanel">
          <b>Reorder? These kit parts are always ordered after a CTR:</b>
          {alwaysOrder.map(l => { const p = allParts.get(l.part_id); return (
            <label key={l.id} className="tog"><input type="checkbox" checked={!!p?.reorder_req}
              onChange={async e => { await api.requestReorder(l.part_id, e.target.checked); onChange() }} /> {l.rmc} {p?.name} (stock {p?.qty ?? 0})</label>
          ) })}
        </div>
      )}

      {can.bench && !tab && (
        <div className="subpanel suggested">
          <b>Suggested for this watch</b> <span className="msg">{job.watch_ref ? `M${String(job.watch_ref).replace(/^M/i, '')}` : 'set the model number'}{job.calibre ? ` · calibre ${job.calibre}` : ''} · parts used before on this model, then parts linked to it</span>
          {suggested.length ? (
            <table className="imp"><tbody>
              {suggested.slice(0, 15).map(o => (
                <tr key={o.part.id}>
                  <td className="mono b">{o.part.rmc}</td><td className="d" title={o.part.name}>{o.part.name}</td><td className="msg">{o.hint}</td>
                  <td className="r">{o.part.qty ?? 0}{locStr(o.part) ? <span className="loc">{locStr(o.part)}</span> : ''}</td>
                  <td>{(o.part.qty ?? 0) < 1 ? <b className="tag warn">Order</b> : ''}</td>
                  <td><button type="button" className="btn" onClick={() => addSuggested(o)}>Add</button></td>
                </tr>
              ))}
            </tbody></table>
          ) : <p className="msg">Nothing linked to this model or calibre yet. Use + Add → Search; every part added to a job is linked to its model for next time.</p>}
          {suggested.length > 15 && <p className="msg">+ {suggested.length - 15} more: + Add → Search.</p>}
        </div>
      )}

      {tab && (
        <div className="subpanel">
          <div className="chips small">
            {job.service_type === 'CTR' && kit.length > 0 && <button type="button" className="chip" aria-pressed={tab === 'in_ctr'} onClick={() => setTab('in_ctr')}>In CTR</button>}
            {kit.some(k => k.status === 'upgrade') && <button type="button" className="chip" aria-pressed={tab === 'upgrade'} onClick={() => setTab('upgrade')}>Upgrades</button>}
            <button type="button" className="chip" aria-pressed={tab === 'billable'} onClick={() => setTab('billable')}>Billable ({job.watch_ref || 'set ref'})</button>
            <button type="button" className="chip" aria-pressed={tab === 'search'} onClick={() => setTab('search')}>Search all</button>
          </div>
          {tab === 'in_ctr' && !pick && <input type="search" className="ctrsearch" value={q} onChange={e => setQ(e.target.value)} placeholder="Search all parts in inventory: part # or name" aria-label="Search parts" />}
          {(tab === 'search' || tab === 'billable') && <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={tab === 'billable' ? 'Filter: crystal, crown, 25-…' : 'Part # or name'} />}
          {pick ? (
            <div className="stack">
              <div><b className="mono">{pick.part.rmc}</b> {pick.part.name} · stock {pick.part.qty ?? 0}{(pick.part.qty ?? 0) < Number(pick.qty) ? <b className="tag warn"> order (special order, MRWS)</b> : ''}</div>
              <div className="actions">
                <label className="tog">Qty <input type="number" min="1" value={pick.qty} onChange={e => setPick({ ...pick, qty: e.target.value })} style={{ width: 64 }} /></label>
                <span className="msg">{KIND[pick.kind]}</span>
              </div>
              {pick.kind === 'billable' && (
                <>
                  <div className="chips small"><span className="msg">Component</span>
                    {[...new Set([pick.component, 'Case', 'Bezel', 'Crystal', 'Crown', 'Crown tube', 'Case back', 'Dial', 'Hands', 'Bracelet', 'Clasp', 'Springbars', 'Movement'])].map(c =>
                      <button key={c} type="button" className="chip" aria-pressed={pick.component === c} onClick={() => setPick({ ...pick, component: c, condition: confirmed.find(x => x.component === c)?.term || '' })}>{c}</button>)}
                  </div>
                  <div className="chips small"><span className="msg">Condition</span>
                    {termsForComponent(pick.component).map(t => <button key={t} type="button" className="chip" aria-pressed={pick.condition === t} onClick={() => setPick({ ...pick, condition: t })}>{t}</button>)}
                  </div>
                  <div className="chips small">
                    <button type="button" className="chip" aria-pressed={pick.required === 'required'} onClick={() => setPick({ ...pick, required: 'required' })}>Necessary</button>
                    <button type="button" className="chip" aria-pressed={pick.required === 'optional'} onClick={() => setPick({ ...pick, required: 'optional' })}>Optional</button>
                  </div>
                  {pick.required === 'optional' && (confirmed.length ? (
                    <div className="chips small"><span className="msg">Backed by (watch analysis)</span>
                      {confirmed.map(c => <button key={c.id} type="button" className="chip" aria-pressed={isBacked(job, pick.component, pick.condition) && pick.component === c.component && pick.condition === c.term}
                        onClick={() => setPick({ ...pick, component: c.component, condition: c.term })}>{c.component} {c.term.toLowerCase()}</button>)}
                    </div>
                  ) : <p className="msg warn">Optional work must be backed by a finding: confirm or add it in Watch analysis first.</p>)}
                </>
              )}
              {pick.kind === 'billable' && <label className="stackfield">Why is this part needed? <span className="msg">(charged separately: required, printed on the client documents under Watch analysis)</span>
                <input value={pick.reason} onChange={e => setPick({ ...pick, reason: e.target.value })} placeholder={pick.kind === 'billable' && pick.condition ? `e.g. ${pick.component} ${pick.condition.toLowerCase()}` : 'e.g. Crystal chipped at 2'} />
              </label>}
              {over && <p className="msg warn">Over the Rolex limit for class {pick.part.abc} ({ORDER_LIMIT[pick.part.abc]} per job).</p>}
              <div className="actions">
                <button type="button" className="btn solid" disabled={(pick.kind === 'billable' && pick.reason.trim().length < 3) || (pick.kind === 'billable' && (!pick.condition || (pick.required === 'optional' && !isBacked(job, pick.component, pick.condition))))} onClick={add}>Add to job</button>
                <button type="button" className="btn" onClick={() => setPick(null)}>Back</button>
              </div>
            </div>
          ) : (
            <table className="imp">
              <tbody>
                {options.map((o, i) => (<Fragment key={o.part.id}>
                  {tab === 'in_ctr' && o.status !== options[i - 1]?.status && <tr key={'h' + o.status} className="grouphead"><td colSpan={7}>{STATUS_LABEL[o.status]}</td></tr>}
                  <tr key={o.part.id} className="click" onClick={() => (tab === 'in_ctr' ? setTicked(t => { const x = { ...t }; if (x[o.part.id]) delete x[o.part.id]; else x[o.part.id] = { ...o, qty: o.qty || 1 }; return x }) : choose(o))}>
                    {tab === 'in_ctr' && <td className="tick"><input type="checkbox" checked={!!ticked[o.part.id]} readOnly aria-label={'Tick ' + o.part.rmc} /></td>}
                    <td className="mono b">{o.part.rmc}</td><td className="d" title={o.part.name}>{o.part.name}</td><td className="msg">{o.hint}</td>
                    <td className="r">{o.part.qty ?? 0}{locStr(o.part) ? <span className="loc">{locStr(o.part)}</span> : ''}</td>
                    <td>{(o.part.qty ?? 0) < 1 ? <b className="tag warn">Order</b> : ''}</td>
                    {tab === 'in_ctr' && <td className="tickqty" onClick={e => e.stopPropagation()}>
                      {/* Quantity to confirm once ticked (Richard, 2026-12-03): Jared's quantity filled in, change it if needed */}
                      {ticked[o.part.id] && <label>Qty <input type="number" min="1" inputMode="numeric" value={ticked[o.part.id].qty ?? ''} aria-label={'Quantity ' + o.part.rmc}
                        onChange={e => { const v = e.target.value; setTicked(t => ({ ...t, [o.part.id]: { ...t[o.part.id], qty: v } })) }} />
                        {Number(ticked[o.part.id].qty) > (o.part.qty ?? 0) && <b className="tag warn">short · order</b>}</label>}
                    </td>}
                  </tr>
                </Fragment>))}
                {!options.length && <tr><td className="msg">{tab === 'search' ? 'Type at least 2 characters.' : tab === 'in_ctr' && q.trim() ? 'No part matches.' : tab === 'billable' && !job.watch_ref ? 'Set the watch reference first.' : 'Nothing here.'}</td></tr>}
              </tbody>
            </table>
          )}
          {tab === 'in_ctr' && !pick && (
            <div className="actions">
              <button type="button" className="btn solid" disabled={!Object.keys(ticked).length || Object.values(ticked).some(o => !(Math.round(Number(o.qty)) >= 1))} onClick={addTicked}>Add {Object.keys(ticked).length || ''} ticked part{Object.keys(ticked).length === 1 ? '' : 's'}</button>
              {Object.keys(ticked).length > 0 && <button type="button" className="btn" onClick={() => setTicked({})}>Clear ticks</button>}
            </div>
          )}
        </div>
      )}
      <PartRequests job={job} allParts={allParts} can={can} userId={userId} actions={actions} onChange={onChange} />
    </section>
  )
}

// Quantity on a job line: type a new number, saved when the box is left or Enter is pressed
function QtyBox({ l, edit, setEdit, onSet }) {
  const v = edit[l.id] ?? String(l.qty)
  return <input className="qtybox" type="number" min="1" inputMode="numeric" value={v} aria-label={'Quantity ' + l.rmc}
    onChange={e => setEdit(x => ({ ...x, [l.id]: e.target.value }))} onBlur={e => onSet(l, e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}
