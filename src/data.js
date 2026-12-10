// Data layer: every read/write to the database goes through here.
// Live mode = Supabase. Demo mode (local dev only, add ?demo to the address) = the data/ export in memory.
import { supabase, isConfigured } from './supabase.js'

// ---------------- live (Supabase) ----------------
const live = {
  mode: 'live',
  configured: isConfigured,
  async session() {
    const { data } = await supabase.auth.getSession()
    return data.session
  },
  onAuth(cb) {
    const { data } = supabase.auth.onAuthStateChange((_e, s) => cb(s))
    return () => data.subscription.unsubscribe()
  },
  // Microsoft sign-in (needs IT; switch on with VITE_SIGNIN=microsoft)
  signIn: () =>
    supabase.auth.signInWithOAuth({ provider: 'azure', options: { scopes: 'email', redirectTo: location.origin } }),
  // Email + password (accounts created by Admin in Supabase → Authentication → Users)
  async signInPassword(email, password) {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw new Error(/invalid login|credentials/i.test(error.message) ? 'Username or password is wrong.' : error.message)
  },
  async changePassword(password) {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw new Error(/should be different/i.test(error.message) ? 'Choose a different password from your current one.' : error.message)
  },
  // Email code sign-in (backup): only @jvairanderson.com, enforced in the database
  async sendCode(email) {
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } })
    if (error) throw new Error(/database error|saving new user/i.test(error.message)
      ? 'Only J. Vair Anderson email addresses can sign in.'
      : /rate|limit|security purposes/i.test(error.message) ? 'Too many codes sent. Wait a minute and try again.' : error.message)
  },
  async verifyCode(email, token) {
    const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' })
    if (error) throw new Error(/expired|invalid/i.test(error.message) ? 'That code is wrong or has expired. Send a new one.' : error.message)
  },
  signOut: () => supabase.auth.signOut(),

  async loadAll() {
    const all = async (table, order) => {
      const rows = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from(table).select('*').order(order).range(from, from + 999)
        if (error) throw error
        rows.push(...data)
        if (data.length < 1000) return rows
      }
    }
    const [parts, models, profiles] = await Promise.all([all('parts', 'id'), all('models', 'id'), all('profiles', 'id')])
    return { parts, models, profiles }
  },
  async loadLog(limit = 500) {
    const { data, error } = await supabase.from('log').select('*').order('at', { ascending: false }).limit(limit)
    if (error) throw error
    return data
  },
  async loadInvoices() {
    const { data, error } = await supabase.from('invoices').select('*').order('at', { ascending: false }).limit(200)
    if (error) throw error
    return data
  },
  async stockChange({ partId, type, qty = null, delta = null, src = null, ref = null }) {
    const { data, error } = await supabase.rpc('stock_change', {
      p_part_id: partId, p_type: type, p_qty: qty, p_delta: delta, p_src: src, p_ref: ref,
    })
    if (error) throw error
    return data
  },
  async applyInvoice(invoice, lines) {
    const { data, error } = await supabase.rpc('apply_invoice', { p_invoice: invoice, p_lines: lines })
    if (error) throw error
    return data
  },
  async undoInvoice(id) {
    const { data, error } = await supabase.rpc('undo_invoice', { p_id: id })
    if (error) throw error
    return data
  },
  // Bracelets, links, straps, clasps to key into The Edge (migration 055)
  async recordEdgeItems(docId, items) {
    const { data, error } = await supabase.rpc('record_edge_items', { p_doc: docId, p_items: items })
    if (error) throw error
    return data
  },
  async loadEdgeItems() {
    const { data, error } = await supabase.from('edge_items').select('*, invoices(undone)').order('at', { ascending: false }).limit(1000)
    if (error) throw error
    return (data || []).filter(x => x.added_at || !x.invoices?.undone)
  },
  async setEdgeAdded(id, added, name) {
    const { error } = await supabase.rpc('set_edge_added', { p_id: id, p_added: added, p_name: name || null })
    if (error) throw error
  },
  async receiptMatches(docType, lines) {
    const { data, error } = await supabase.rpc('receipt_matches', { p_doc_type: docType, p_lines: lines })
    if (error) throw error
    return data
  },
  // ---------- jobs ----------
  // ---------- completion, pickup, contact log (migration 027) ----------
  async addContact(jobId, method, direction, summary) {
    const { error } = await supabase.from('job_contacts').insert({ job_id: jobId, method, direction, summary })
    if (error) throw error
  },
  async loadPickupJobs() {
    const { data, error } = await supabase.from('jobs').select('id, edge_no, watch_ref, watch_name, serial, classification, service_type, intake_at, completed_at, job_clients(name)')
      .eq('status', 'Ready for Pickup').order('completed_at', { ascending: true })
    if (error) throw error
    return data
  },
  async markPickedUp(jobId, checklist) {
    const { error } = await supabase.rpc('mark_picked_up', { p_job: jobId, p_checklist: checklist })
    if (error) throw error
  },
  async loadStatuses() {
    const { data, error } = await supabase.from('job_statuses').select('*').order('ord')
    if (error) throw error
    return data
  },
  // Client name only (migration 043, Richard 2026-11-28): watchmakers and Admin see the name next to the job number
  async clientNames(jobs) {
    const ids = (jobs || []).map(j => j.id)
    if (!ids.length) return jobs
    const { data, error } = await supabase.rpc('job_client_names', { p_job_ids: ids })
    if (error) return jobs
    const m = new Map((data || []).map(r => [r.job_id, r.name]))
    for (const j of jobs) j.client_name = m.get(j.id) || j.client_name || null
    return jobs
  },
  async loadJobs({ clients = false, deleted = false, names = false } = {}) {
    // deleted: only the jobs hidden with "Delete this intake" (migration 036); otherwise they're left out everywhere
    // clients: the client's name for the Service Manager's job list (Admin only; RLS shows it to no one else)
    const { data, error } = await supabase.from('jobs')
      .select('*, job_conditions(state), job_requests(state), job_docs(kind, at), job_parts(state, short_qty, received_at, picked_at), job_part_requests(state, received_at, rmc)' + (clients ? ', job_clients(name)' : '')).filter('deleted_at', deleted ? 'not.is' : 'is', null).order('intake_at', { ascending: false }).limit(500)
    if (error) throw error
    return names ? this.clientNames(data) : data
  },
  async loadJob(id) {
    const { data, error } = await supabase.from('jobs')
      .select('*, job_conditions(*), job_requests(*), job_status_log(*), job_docs(*), job_parts(*), job_photos(*), job_clients(*), job_contacts(*), job_part_requests(*)').eq('id', id).single()
    if (error) throw error
    const jc = Array.isArray(data.job_clients) ? data.job_clients[0] : data.job_clients
    if (jc) data.client_name = jc.name || null
    else await this.clientNames([data]) // watchmakers: the name only (043)
    return data
  },
  async createJob(job, conditions, requests, client = null) {
    const { data, error } = await supabase.rpc('create_job', { p_job: job, p_conditions: conditions, p_requests: requests, p_client: client })
    if (error) throw error
    return data
  },
  // ---------- estimate / confirmation / invoice ----------
  async saveJobClient(jobId, fields, exists) {
    const q = exists ? supabase.from('job_clients').update(fields).eq('job_id', jobId) : supabase.from('job_clients').insert({ job_id: jobId, ...fields })
    const { error } = await q
    if (error) throw error
  },
  async setJobPartPrice(lineId, retail) {
    const { error } = await supabase.rpc('set_job_part_price', { p_line: lineId, p_retail: retail })
    if (error) throw error
  },
  async setJobPartSupply(lineId, field, value) {
    const { error } = await supabase.rpc('set_job_part_supply', { p_line: lineId, p_field: field, p_value: value })
    if (error) throw error
  },
  async setJobPartNeed(lineId, required, component = null, term = null) {
    const { error } = await supabase.rpc('set_job_part_need', { p_line: lineId, p_required: required, p_component: component, p_term: term })
    if (error) throw error
  },
  // ---------- online signing of the estimate (migration 021, Edge Function "sign") ----------
  async createSignRequest(jobId, docId, lines, channel, email = null) {
    const { data, error } = await supabase.rpc('create_sign_request', { p_job: jobId, p_doc: docId, p_lines: lines, p_channel: channel, p_email: email })
    if (error) throw error
    return data
  },
  // Intake forms (migration 035): the client signs the receipt / Immediate Proceed / Vintage fee form by email link, or later in store
  async createIntakeSignRequest(jobId, docIds, channel, email = null) {
    const { data, error } = await supabase.rpc('create_intake_sign_request', { p_job: jobId, p_docs: docIds, p_channel: channel, p_email: email })
    if (error) throw error
    return data
  },
  async loadSignRequests(jobId) {
    const { data, error } = await supabase.from('sign_requests').select('id, token, channel, email, created_at, emailed_at, cancelled_at, signed_at, signer_name, expires_at, doc_id, purpose, doc_ids, decision').eq('job_id', jobId).order('created_at', { ascending: false })
    if (error) throw error
    return data
  },
  async signCall(body) {
    const { data, error } = await supabase.functions.invoke('sign', { body })
    if (error) {
      const msg = await error.context?.json?.().then(j => j.error).catch(() => null)
      throw new Error(msg || error.message)
    }
    return data
  },
  emailSignRequest(id) { return this.signCall({ action: 'email', request_id: id, origin: location.origin }) },
  signGet(token) { return this.signCall({ action: 'get', token }) },
  signSubmit(payload) { return this.signCall({ action: 'submit', ...payload }) },
  async recordDecision(jobId, { refused, accepted, declined, extra }) {
    const { error } = await supabase.rpc('record_decision', { p_job: jobId, p_refused: refused, p_accepted: accepted, p_declined: declined, p_extra: extra })
    if (error) throw error
  },
  async updateJob(id, fields) {
    const { error } = await supabase.from('jobs').update(fields).eq('id', id)
    if (error) throw error
  },
  // ---------- time on the job (bench) ----------
  async timeStart(jobId) {
    const { data, error } = await supabase.rpc('time_start', { p_job: jobId })
    if (error) throw error
    return data
  },
  async timeBeat(id) {
    const { data, error } = await supabase.rpc('time_beat', { p_id: id })
    if (error) throw error
    return data
  },
  async timeStop(id) {
    const { error } = await supabase.rpc('time_stop', { p_id: id })
    if (error) throw error
  },
  async jobTime(jobId) {
    const { data, error } = await supabase.rpc('job_time_total', { p_job: jobId })
    if (error) throw error
    return data
  },
  // ---------- settings, ETA, photos ----------
  // Intake part suggestions for the watch (migration 044): part #, name and customer price only, never the cost
  async intakePartSuggestions(ref, calibres) {
    const { data, error } = await supabase.rpc('intake_part_suggestions', { p_ref: ref || '', p_calibres: calibres || '' })
    if (error) throw error
    return data || []
  },
  async loadSettings() {
    const { data, error } = await supabase.from('app_settings').select('*')
    if (error) throw error
    return Object.fromEntries(data.map(r => [r.key, r.value]))
  },
  async saveSetting(key, value) {
    const { error } = await supabase.from('app_settings').update({ value, updated_at: new Date().toISOString() }).eq('key', key)
    if (error) throw error
  },
  async queueEta(jobId = null) {
    const { data, error } = await supabase.rpc('queue_eta', { p_job: jobId })
    if (error) throw error
    return data
  },
  async uploadJobPhoto(jobId, blob, label, userId) {
    const path = `${jobId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`
    const up = await supabase.storage.from('job-photos').upload(path, blob, { contentType: 'image/jpeg' })
    if (up.error) throw up.error
    const { error } = await supabase.from('job_photos').insert({ job_id: jobId, file_path: path, label, by_user: userId })
    if (error) throw error
  },
  async photoUrl(photo) {
    const { data, error } = await supabase.storage.from('job-photos').createSignedUrl(photo.file_path, 3600)
    if (error) throw error
    return data.signedUrl
  },
  // ---------- CTR kits + parts on jobs ----------
  // Parts used on other jobs for the same watch reference (suggestions on the Parts step, Richard 2026-11-28): part id → times used
  async partsUsedOnModel(ref, exceptJobId) {
    const r = String(ref || '').trim().toUpperCase()
    if (!r) return {}
    const { data, error } = await supabase.from('job_parts').select('part_id, job_id, kind, jobs!inner(watch_ref)').eq('jobs.watch_ref', r).neq('kind', 'ctr_kit').limit(1000)
    if (error) return {}
    const out = {}
    for (const l of data || []) if (l.job_id !== exceptJobId) out[l.part_id] = (out[l.part_id] || 0) + 1
    return out
  },
  async loadKit(family) {
    const { data, error } = await supabase.from('ctr_kit_items').select('*').eq('family', family)
    if (error) throw error
    return data
  },
  async buildKit(jobId) {
    const { data, error } = await supabase.rpc('build_ctr_kit', { p_job: jobId })
    if (error) throw error
    return data
  },
  async addJobPart({ jobId, partId, qty, kind, source, component = null, condition = null, required = null, reason = null }) {
    const { data, error } = await supabase.rpc('add_job_part', {
      p_job: jobId, p_part: partId, p_qty: qty, p_kind: kind, p_source: source,
      p_component: component, p_condition: condition, p_required: required, p_reason: reason,
    })
    if (error) throw error
    return data
  },
  async removeJobPart(lineId) {
    const { data, error } = await supabase.rpc('remove_job_part', { p_line: lineId })
    if (error) throw error
    return data
  },
  async requestReorder(partId, on) {
    const { error } = await supabase.rpc('request_reorder', { p_part: partId, p_on: on })
    if (error) throw error
  },
  async addCondition(row) {
    const { error } = await supabase.from('job_conditions').insert(row)
    if (error) throw error
  },
  // Inventory tab (migration 048): open jobs with every part line and part request
  async loadInventoryJobs() {
    const { data, error } = await supabase.from('jobs')
      .select('id, edge_no, status, watch_ref, watch_name, serial, assigned_to, mrws_ref, stock_taken_at, intake_at, completed_at, job_parts(*), job_part_requests(*)')
      .is('deleted_at', null).not('status', 'in', '("Cancelled","Picked up")').order('intake_at', { ascending: true }).limit(500)
    if (error) throw error
    return this.clientNames(data)
  },
  async fillShortLine(lineId) {
    const { data, error } = await supabase.rpc('fill_short_line', { p_line: lineId })
    if (error) throw error
    return data
  },
  async pickJobPart(lineId, on) {
    const { data, error } = await supabase.rpc('pick_job_part', { p_line: lineId, p_on: on })
    if (error) throw error
    return data
  },
  async addPartRequest(row) {
    const { error } = await supabase.from('job_part_requests').insert(row)
    if (error) throw error
  },
  async updatePartRequest(id, fields) {
    const { error } = await supabase.from('job_part_requests').update(fields).eq('id', id)
    if (error) throw error
  },
  async updateCondition(id, fields) {
    const { error } = await supabase.from('job_conditions').update(fields).eq('id', id)
    if (error) throw error
  },
  async addRequest(row) {
    const { error } = await supabase.from('job_requests').insert(row)
    if (error) throw error
  },
  async updateRequest(id, fields) {
    const { error } = await supabase.from('job_requests').update(fields).eq('id', id)
    if (error) throw error
  },
  async uploadJobDoc(jobId, kind, blob, fileName, userId) {
    const path = `${jobId}/${Date.now()}-${fileName}`
    const up = await supabase.storage.from('job-docs').upload(path, blob, { contentType: 'application/pdf' })
    if (up.error) throw up.error
    const { data, error } = await supabase.from('job_docs').insert({ job_id: jobId, kind, file_path: path, file_name: fileName, by_user: userId, fields: blob.fields || null }).select().single()
    if (error) throw error
    return data
  },
  // Any file on a job (Rolex paperwork, emails, scans, photos): kind 'upload' with a label
  async uploadJobFile(jobId, file, label, note, userId) {
    const safe = file.name.replace(/[^\w.\- ]+/g, '_')
    const path = `${jobId}/${Date.now()}-${safe}`
    const up = await supabase.storage.from('job-docs').upload(path, file, { contentType: file.type || 'application/octet-stream' })
    if (up.error) throw up.error
    const { data, error } = await supabase.from('job_docs').insert({ job_id: jobId, kind: 'upload', label, note: note || null, content_type: file.type || null,
      file_path: path, file_name: file.name, by_user: userId }).select().single()
    if (error) throw error
    return data
  },
  // Email a job document to the watch service manager (Edge Function send-doc, parts Gmail)
  // Rolex Service Overview (Richard, 2026-11-28): filed on the job and emailed to the service manager by send-doc
  async sendServiceOverview(jobId, blob, fileName, submittedBy) {
    const buf = new Uint8Array(await blob.arrayBuffer()); let bin = ''
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000))
    const { data, error } = await supabase.functions.invoke('send-doc', { body: { to: 'service_overview', job_id: jobId, pdf: btoa(bin), file_name: fileName, submitted_by: submittedBy || '' } })
    if (error) {
      const msg = await error.context?.json?.().then(j => j.error).catch(() => null)
      throw new Error(msg || error.message)
    }
    return data
  },
  // Consignment overview (migration 056): Service Manager / management and Sales
  async loadConsignments() {
    const { data, error } = await supabase.from('consignments').select('*').order('c_at', { ascending: false }).limit(2000)
    if (error) throw error
    return data || []
  },
  async addConsignment(data = {}) {
    const { data: row, error } = await supabase.from('consignments').insert({ data }).select().single()
    if (error) throw error
    return row
  },
  async saveConsignment(id, fields) { // fields: { data?, status?, archived_at? }
    const { data: row, error } = await supabase.from('consignments').update(fields).eq('id', id).select().single()
    if (error) throw error
    return row
  },
  // Email the Consignment Overview PDF to any address (send-doc, J. Vair service Gmail)
  // files: [{ blob, name }] = separate PDFs (agreement, overview); to: [client, rep] (Richard, 2026-12-10)
  async emailConsignment(id, files, to) {
    const b64 = async blob => { const buf = new Uint8Array(await blob.arrayBuffer()); let bin = ''
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); return btoa(bin) }
    const list = await Promise.all(files.map(async f => ({ pdf: await b64(f.blob), file_name: f.name })))
    const { data, error } = await supabase.functions.invoke('send-doc', { body: { to: 'consignment', consignment_id: id, emails: to, files: list } })
    if (error) {
      const msg = await error.context?.json?.().then(j => j.error).catch(() => null)
      throw new Error(msg || error.message)
    }
    return data
  },
  async emailJobDoc(docId, to = 'manager') { // to: 'manager' (service manager) | 'client' (the job's client email)
    const { data, error } = await supabase.functions.invoke('send-doc', { body: { doc_id: docId, to } })
    if (error) {
      const msg = await error.context?.json?.().then(j => j.error).catch(() => null)
      throw new Error(msg || error.message)
    }
    return data
  },
  // Signed intake paperwork, one email to the client and one to the associate (Richard, 2026-11-25) → { client, staff, errors }
  // pending: forms still waiting for the client's online signature (associate + service manager only)
  async emailSignedCopies(docIds, { pending = false } = {}) {
    const { data, error } = await supabase.functions.invoke('send-doc', { body: { doc_ids: docIds, to: 'signed_copies', pending } })
    if (error) {
      const msg = await error.context?.json?.().then(j => j.error).catch(() => null)
      throw new Error(msg || error.message)
    }
    return data
  },
  async jobDocFile(doc) {
    const { data, error } = await supabase.storage.from('job-docs').download(doc.file_path)
    if (error) throw error
    return data
  },
  // ---------- inbox ----------
  async loadInbox() {
    const { data, error } = await supabase.from('inbox').select('*').order('received_at', { ascending: false }).limit(150)
    if (error) throw error
    return data
  },
  async uploadToInbox(file, userId) {
    const path = `upload/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]+/g, '_')}`
    const mime = file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : '')
    const up = await supabase.storage.from('inbox').upload(path, file, { contentType: mime || undefined })
    if (up.error) throw up.error
    const { data, error } = await supabase.from('inbox')
      .insert({ source: 'upload', file_path: path, file_name: file.name, mime, by_user: userId }).select().single()
    if (error) throw error
    await live.readInbox(data.id).catch(() => {}) // errors are saved on the inbox row
    return data
  },
  async readInbox(id, force = false) {
    const { data, error } = await supabase.functions.invoke('inbox', { body: { action: 'read', id, force } })
    if (error) {
      const msg = await error.context?.json?.().then(j => j.error).catch(() => null)
      throw new Error(msg || error.message)
    }
    return data
  },
  // "Check email": fetch new documents from the connected mailbox, only when asked
  async checkEmail() {
    const { data, error } = await supabase.functions.invoke('inbox', { body: { action: 'check' } })
    if (error) {
      const msg = await error.context?.json?.().then(j => j.error).catch(() => null)
      throw new Error(msg || error.message)
    }
    return data
  },
  async inboxFile(row) {
    const { data, error } = await supabase.storage.from('inbox').download(row.file_path)
    if (error) throw error
    return new File([data], row.file_name, { type: row.mime || data.type })
  },
  async updateInbox(id, fields) {
    const { error } = await supabase.from('inbox').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', id)
    if (error) throw error
  },
  async updatePart(id, fields) {
    const { data, error } = await supabase.from('parts').update(fields).eq('id', id).select().single()
    if (error) throw error
    return data
  },
  async addPart(row) {
    const { data, error } = await supabase.from('parts').insert(row).select().single()
    if (error) throw error
    return data
  },
  async saveModel(id, fields, insert = false) {
    const q = insert ? supabase.from('models').insert({ id, ...fields }) : supabase.from('models').update(fields).eq('id', id)
    const { data, error } = await q.select().single()
    if (error) throw error
    return data
  },
  subscribe({ onPart, onModel, onLog, onInbox, onJob }) {
    const ch = supabase
      .channel('live-' + crypto.randomUUID())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'parts' }, e => onPart?.(e.new))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'models' }, e => onModel?.(e.new))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'log' }, e => onLog?.(e.new))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inbox' }, e => onInbox?.(e.new))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, e => onJob?.(e.new))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_conditions' }, e => onJob?.({ id: e.new?.job_id }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_requests' }, e => onJob?.({ id: e.new?.job_id }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_parts' }, e => onJob?.({ id: e.new?.job_id }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_part_requests' }, e => onJob?.({ id: e.new?.job_id }))
      .subscribe()
    return () => supabase.removeChannel(ch)
  },
}

// Demo mode: local dev only, loaded on demand so it never ships in the public build.
let api = live
if (import.meta.env.DEV && new URLSearchParams(location.search).has('demo')) {
  api = (await import('./demo.js')).makeDemo()
}
export { api }
