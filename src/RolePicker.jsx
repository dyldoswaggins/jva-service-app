import { chooseRole } from './supabase.js'

// Opening screen while the app is open (no sign-in): pick how you're using it on this device.
export const ROLES = [
  { role: 'admin', title: 'Service Manager', hint: 'Everything: jobs, estimates, documents, parts, inbox, settings' },
  { role: 'watchmaker', title: 'Watchmaker', hint: 'Watchmaker dashboard: assessment, parts, timing, bench queue' },
  { role: 'sales', title: 'Sales', hint: 'Client intake on the iPad, pickup and consignment' },
]
export const APPRAISALS_URL = 'https://jva-appraisals.netlify.app'
export const roleTitle = r => ROLES.find(x => x.role === r)?.title || 'View only'

export default function RolePicker({ onSignIn }) {
  return (
    <div className="intake client rolepicker">
      <header className="welcome">
        <img src="/jva-emblem.svg" alt="" className="emblem" />
        <div><div className="brand">J. Vair Anderson</div><h1 className="title">Watch service</h1><div className="msg">Who is using this device?</div></div>
      </header>
      <div className="cards">
        {ROLES.map(r => (
          <button key={r.role} type="button" className="card" onClick={() => { try { localStorage.removeItem('jva.salesView') } catch { /* private mode */ } chooseRole(r.role) }}>
            <span className="card-title">{r.title}</span><span className="msg">{r.hint}</span>
          </button>
        ))}
        {/* Consignment (Richard, 2026-12-10): opens as Sales, straight on the Consignment screen */}
        <button type="button" className="card" onClick={() => { try { localStorage.setItem('jva.salesView', 'consignment') } catch { /* private mode */ } chooseRole('sales') }}>
          <span className="card-title">Consignment</span><span className="msg">Consignment overview: consignor, item, pricing, sale, cheque, return</span>
        </button>
        {/* Appraisals is its own app (jva-appraisals.netlify.app, own staff sign-in) — Dylan 2026-12-09 */}
        <a className="card" href={APPRAISALS_URL}>
          <span className="card-title">Appraisals</span><span className="msg">Insurance appraisals for watches and jewellery</span>
        </a>
      </div>
      {onSignIn && <p className="msg center"><button type="button" className="link" onClick={onSignIn}>Staff sign-in</button></p>}
    </div>
  )
}
