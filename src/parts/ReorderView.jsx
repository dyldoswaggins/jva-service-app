import { useState } from 'react'
import { bigPack, isCounted, minIsSet, minOf, money, num, orderClassText, reorderList, toCsv, download } from '../rules.js'

// Search box + Order editable by the Service Manager (Richard, 2026-11-28, migration 046): parts.order_qty overrides the
// suggested number for everyone and in the Excel export; it clears itself when the part is received. Reset = suggested again.
const qOf = x => (x.p.order_qty != null ? x.p.order_qty : x.need)
export default function ReorderView({ parts, can = {}, actions, userId }) {
  const showCost = !!can.costs
  const [q, setQ] = useState('')
  const all = reorderList(parts)
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const L = words.length ? all.filter(({ p }) => { const h = [p.rmc, p.name, p.cat, p.sub, p.cal, p.abc && 'class ' + p.abc].join(' ').toLowerCase(); return words.every(w => h.includes(w)) }) : all
  const setOrder = (p, v) => {
    const n = v === '' ? null : Math.max(0, Math.round(Number(v)))
    if (v !== '' && isNaN(Number(v))) return
    if ((p.order_qty ?? null) === n) return
    actions?.update(p, { order_qty: n, order_qty_by: n == null ? null : userId || null, order_qty_at: n == null ? null : new Date().toISOString() }, n == null ? 'order back to suggested' : `order ${n}`)
  }
  const notCounted = parts.filter(p => !isCounted(p) && minOf(p) > 0).length
  const total = L.reduce((s, x) => s + qOf(x) * (Number(x.p.price) || 0), 0)

  const exportCsv = () =>
    download(
      `Rolex parts reorder ${new Date().toLocaleDateString('en-CA')}.csv`,
      toCsv(L.map(({ p, need, packs }) => { const oq = p.order_qty != null ? p.order_qty : need; const k = bigPack(p); return {
        Class: p.abc || '', 'Rolex part # (RMC)': p.rmc, Description: p.name, Category: p.cat, Subcategory: p.sub,
        Calibre: p.cal || '', 'In stock': p.qty, Min: minOf(p), 'Min is suggested': minIsSet(p) ? '' : 'Yes',
        'Order qty': oq, 'Suggested qty': need, Packs: k ? Math.ceil(oq / k) : packs || '', 'Pack size': bigPack(p) || 1,
        ...(showCost ? { 'Pack price': p.pack_price ?? '', 'Unit cost': p.price ?? '', 'Est. cost': p.price != null ? +(oq * p.price).toFixed(2) : '' } : {}),
        'Used since Jan 2025': p.used || 0,
      } }))
    )

  return (
    <div className="panel">
      <h2>Reorder list</h2>
      <p className="msg">
        {L.length} counted part{L.length === 1 ? ' is' : 's are'} at or below minimum{showCost ? ` · estimated ${money(total)}` : ''}.
        {notCounted ? ` ${notCounted} parts with a minimum aren't counted yet and aren't included.` : ''} * = suggested
        minimum from 2025–26 use; set your own in each part's details.
      </p>
      <div className="actions reorder-search">
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search part #, description, category, calibre" aria-label="Search the reorder list" />
        {words.length > 0 && <span className="msg">{L.length} of {all.length}</span>}
      </div>
      {L.length ? (
        <>
          <div className="imp-wrap">
            <table className="imp">
              <thead>
                <tr><th>Part #</th><th>Description</th><th>Category</th><th className="r">In stock</th><th className="r">Min</th>
                  <th className="r">Order</th>{showCost && <><th className="r">Unit cost</th><th className="r">Est.</th></>}<th className="r">Used 25–26</th></tr>
              </thead>
              <tbody>
                {['A', 'B', 'C'].flatMap(cls => {
                  const g = L.filter(x => (x.p.abc || 'B') === cls)
                  if (!g.length) return []
                  return [
                    <tr key={cls} className="grp"><td colSpan={showCost ? 9 : 7}>Class {cls} · {orderClassText(cls)} · {g.length} part{g.length === 1 ? '' : 's'}</td></tr>,
                    ...g.map(({ p, need, packs }) => (
                      <tr key={p.id}>
                        <td className="mono b">{p.rmc}</td><td className="d" title={p.name}>{p.name}</td><td>{p.cat} › {p.sub}</td>
                        <td className="r">{num(p.qty)}</td><td className="r">{num(minOf(p))}{minIsSet(p) ? '' : '*'}</td>
                        <td className="r b">{can.edit ? (
                          <input key={`${p.id}:${p.order_qty ?? ''}`} className="qtybox orderbox" type="number" min="0" inputMode="numeric" defaultValue={p.order_qty ?? need}
                            aria-label={'Order ' + p.rmc} onBlur={e => setOrder(p, e.target.value === String(need) && p.order_qty == null ? '' : e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
                        ) : num(qOf({ p, need }))}
                          {p.order_qty != null
                            ? <div className="heard">edited · suggested {num(need)}{can.edit && <> · <button type="button" className="linkbtn" onClick={() => setOrder(p, '')}>Reset</button></>}</div>
                            : packs ? <div className="heard">{packs} pack{packs === 1 ? '' : 's'} of {bigPack(p)}</div> : null}</td>
                        {showCost && <td className="r">{p.price != null ? money(p.price) : '–'}</td>}
                        {showCost && <td className="r">{p.price != null ? money(qOf({ p, need }) * p.price) : '–'}</td>}
                        <td className="r">{num(p.used || 0)}</td>
                      </tr>
                    )),
                  ]
                })}
              </tbody>
            </table>
          </div>
          <div className="actions"><button type="button" className="btn solid" onClick={exportCsv}>Reorder list (Excel)</button></div>
        </>
      ) : <p className="msg">{words.length ? 'Nothing matches the search.' : 'Nothing is below minimum.'}</p>}
    </div>
  )
}
