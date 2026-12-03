import { useEffect, useRef, useState } from 'react'
import { api } from '../data.js'
import { SERVICE_TYPES, fmtDate, money } from '../rules.js'
import { compressPhoto } from '../photos.js'

// Price quoted at intake, ETA (queue or watchmaker override) and photos of the watch.
export default function JobServiceInfo({ job, can, userId, actions, onChange }) {
  const [queue, setQueue] = useState(null)
  const [urls, setUrls] = useState({})
  const [msg, setMsg] = useState('')
  const camRef = useRef(null), libRef = useRef(null)
  const photos = job.job_photos || []

  useEffect(() => { api.queueEta(job.id).then(setQueue).catch(() => setQueue(null)) }, [job.id, job.status])
  useEffect(() => {
    let live = true
    Promise.all(photos.map(async p => [p.id, await api.photoUrl(p).catch(() => null)])).then(e => live && setUrls(Object.fromEntries(e)))
    return () => { live = false }
  }, [photos.length])

  const eta = job.eta_override || queue?.eta
  const saveEta = async (date, note) => {
    try { await api.updateJob(job.id, { eta_override: date || null, eta_note: note ?? job.eta_note ?? null }); actions.say(date ? `ETA set to ${fmtDate(date)}` : 'ETA back to automatic'); onChange() } catch (e) { setMsg(e.message) }
  }
  // Class, service, polishing, quoted date and ETA editable by the Service Manager and watchmakers (Richard, 2026-12-03)
  const edit = !!can.bench
  const save = async (field, value, label) => {
    if ((job[field] ?? null) === (value ?? null)) return
    try { await api.updateJob(job.id, { [field]: value }); actions.say(`${label} saved`); onChange() } catch (e) { setMsg(e.message) }
  }
  const num = v => (String(v).trim() === '' ? null : Number(v))
  const SERVICES = [...SERVICE_TYPES, 'Vintage analysis']
  const addPhotos = async files => {
    for (const f of files) {
      try { await api.uploadJobPhoto(job.id, await compressPhoto(f), 'Bench', userId) } catch (e) { setMsg(e.message) }
    }
    onChange()
  }
  const total = job.classification === 'Vintage' ? Number(job.vintage_fee) || 0 : (Number(job.ctr_price) || 0) + (job.polish ? Number(job.polish_price) || 0 : 0)

  return (
    <section className="panel">
      <h3>Service, price and timing</h3>
      {job.classification === 'Vintage' && (
        <p className="flagline">Vintage: always serviced by Rolex Toronto (RCL). Watchmaker gathers the WSC information only (calibre, bracelet, serial, reference, condition); the Service Manager completes the WSC Declaration before shipping. Photos required.</p>
      )}
      {edit ? (
        <div className="facts edit">
          <div><dt>Class</dt><dd><select value={job.classification || ''} onChange={e => save('classification', e.target.value || null, 'Class')}>
            <option value="" />{['Modern', 'Classic', 'Vintage'].map(x => <option key={x}>{x}</option>)}</select></dd></div>
          <div><dt>Service</dt><dd>
            <select value={job.service_type || ''} onChange={e => save('service_type', e.target.value, 'Service')}>{SERVICES.map(x => <option key={x} value={x}>{x === 'CTR' ? 'Complete service (CTR)' : x}</option>)}</select>
            <input key={`t:${job.ctr_tier ?? ''}`} defaultValue={job.ctr_tier || ''} placeholder="Tier / offer" aria-label="Service tier" onBlur={e => save('ctr_tier', e.target.value.trim() || null, 'Tier')} />
            <input key={`p:${job.ctr_price ?? ''}`} type="number" step="0.01" min="0" defaultValue={job.ctr_price ?? ''} placeholder="Price $" aria-label="Service price" onBlur={e => save('ctr_price', num(e.target.value), 'Service price')} />
          </dd></div>
          {job.classification === 'Vintage' && <div><dt>Analysis fee</dt><dd><input key={`v:${job.vintage_fee ?? ''}`} type="number" step="0.01" min="0" defaultValue={job.vintage_fee ?? ''} placeholder="$" aria-label="Analysis fee" onBlur={e => save('vintage_fee', num(e.target.value), 'Analysis fee')} /></dd></div>}
          <div><dt>Polishing</dt><dd>
            <select value={job.polish ? 'yes' : 'no'} onChange={e => save('polish', e.target.value === 'yes', 'Polishing')}><option value="no">No</option><option value="yes">Yes</option></select>
            {job.polish && <>
              <input key={`f:${job.polish_family ?? ''}`} defaultValue={job.polish_family || ''} placeholder="Line (e.g. Datejust)" aria-label="Polishing line" onBlur={e => save('polish_family', e.target.value.trim() || null, 'Polishing line')} />
              <input key={`pp:${job.polish_price ?? ''}`} type="number" step="0.01" min="0" defaultValue={job.polish_price ?? ''} placeholder="Price $" aria-label="Polishing price" onBlur={e => save('polish_price', num(e.target.value), 'Polishing price')} />
            </>}
          </dd></div>
          <div><dt>Quoted at intake</dt><dd>{total ? money(total) : '—'} · ready ~
            <input type="date" key={`q:${job.eta_quoted ?? ''}`} defaultValue={job.eta_quoted || ''} aria-label="Quoted ready date" onChange={e => save('eta_quoted', e.target.value || null, 'Quoted date')} /></dd></div>
          {job.classification !== 'Vintage' && job.service_type !== 'Engraving' && <div><dt>ETA now</dt><dd>
            <input type="date" key={`e:${job.eta_override || 'auto'}`} defaultValue={job.eta_override || eta || ''} aria-label="ETA now" onChange={e => saveEta(e.target.value)} />
            <span className="msg">{job.eta_override ? 'set by hand' : queue ? `queue: ${queue.ahead} ahead` : ''}</span></dd></div>}
        </div>
      ) : (
      <div className="facts">
        <div><dt>Class</dt><dd>{job.classification || '—'}</dd></div>
        <div><dt>Service</dt><dd>{job.service_type}{job.ctr_tier ? ` · ${job.ctr_tier}` : ''}{job.ctr_price != null ? ` · ${money(job.ctr_price)}` : ''}</dd></div>
        {job.classification === 'Vintage' && <div><dt>Analysis fee</dt><dd>{job.vintage_fee != null ? money(job.vintage_fee) : '—'} + GST · accepted at intake</dd></div>}
        <div><dt>Polishing</dt><dd>{job.polish ? `Yes · ${job.polish_family || ''}${job.polish_price != null ? ` · ${money(job.polish_price)}` : ''}` : 'No'}</dd></div>
        <div><dt>Quoted at intake</dt><dd>{total ? money(total) : '—'}{job.eta_quoted ? ` · ready ~${fmtDate(job.eta_quoted)}` : ''}</dd></div>
        {job.classification !== 'Vintage' && job.service_type !== 'Engraving' && <div><dt>ETA now</dt><dd><b>{eta ? fmtDate(eta) : '—'}</b> {job.eta_override ? '(set by watchmaker)' : queue ? `(queue: ${queue.ahead} ahead)` : ''}</dd></div>}
      </div>
      )}
      {can.bench && (
        <div className="actions">
          {job.eta_override && <button type="button" className="btn" onClick={() => saveEta(null)}>Back to automatic</button>}
          <input defaultValue={job.eta_note || ''} placeholder="Reason (e.g. waiting on Rolex parts)" onBlur={e => e.target.value !== (job.eta_note || '') && saveEta(job.eta_override, e.target.value)} style={{ flex: 1, minWidth: 200 }} />
        </div>
      )}
      <div className="photos">
        {photos.map(p => urls[p.id] && (
          <a key={p.id} className="thumb" href={urls[p.id]} target="_blank" rel="noreferrer" title={`${p.label || ''} ${fmtDate(String(p.at).slice(0, 10))}`}><img src={urls[p.id]} alt={p.label || 'Watch photo'} /></a>
        ))}
        {can.status && <button type="button" className="thumb add" onClick={() => camRef.current.click()}>+ Take photo</button>}
        {can.status && <button type="button" className="thumb add" onClick={() => libRef.current.click()}>Choose photos</button>}
        <input ref={camRef} type="file" accept="image/*" capture="environment" multiple hidden onChange={e => { addPhotos([...e.target.files]); e.target.value = '' }} />
        <input ref={libRef} type="file" accept="image/*" multiple hidden onChange={e => { addPhotos([...e.target.files]); e.target.value = '' }} />
        {!photos.length && !can.status && <p className="msg">No photos.</p>}
      </div>
      {msg && <p className="msg warn">{msg}</p>}
    </section>
  )
}
