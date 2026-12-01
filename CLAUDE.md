# JVA Watch Service System — project spec

Read this first, every session. It is the source of truth. When a rule changes, update this file in the same change and add a line to the Changelog at the bottom.

## 1. What this is

A web app for J. Vair Anderson Jewellers' Rolex service workshop (Calgary). It replaces The Edge for watch service (The Edge stays for retail). Built by Dylan Barr, with Richard (Service Manager) also working on it through Claude Code. Neither codes: explain in plain language, ask before anything risky, keep steps small. See §2b before changing anything.

Sections:

| # | Section | Status |
|---|---|---|
| 1 | Parts (stock count, reorder, invoices, models) | **Rebuilt in the app** (`src/parts/`): Count, Reorder, History, Models, **Inventory** (levels, costs, report, job needs, to pick; 2026-11-28). Invoice import (PDF, adds stock + cost, Undo in History) done. Still to port from the prototype: PDF count sheets/report, voice count, drawer sheets/scan, photo check, quick scan. Prototype artifact stays live until cut-over. |
| 2 | Repairs (intake, watchmaker bench screen, parts on a job) | **Parts 1–2 built** (`src/repairs/`): iPad intake with signed receipt, jobs list, job page with condition + request prompts and status gate, CTR kits from Jared's lists (auto), + Add (In CTR / Upgrades / Billable / Search), stock taken when a job leaves Estimate. Next: client-facing intake redesign (Sales see only intake), CTR + polish price, ETA from queue, iPad photos. |
| 3 | Documents (intake receipt, estimate, confirmation, invoice) | **Built** on one harmonized layout from JVA's SAV templates (`src/docs/`, `docs/rolex-customer-documents.md`). Since 2026-11-26 Estimate, Confirmation and Invoice follow the **Rolex SAV page's post-audit format** (same as the receipt). Admin works on the job's SAV sheet (Intake tab) and previews / files each document on its tab. |
| 4 | Dashboards | **Built**: Service Manager (Dashboard tab, `src/ManagerDashboard.jsx`), Watchmaker (Bench tab, `src/WatchmakerDashboard.jsx`). Admin Checklist tab = what's left to build or decide. |

## 2. Stack (agreed)

- **Code** lives in `C:\Users\<you>\jva-service-app` on each person's computer (not OneDrive: sync breaks on `node_modules`), shared through the private GitHub repo. Netlify publishes from GitHub. OneDrive source files (Jared's lists, ROLP invoices, intake worksheet) are read in place.
- **Website** hosted on **Netlify** (store already uses it for the intake form). This app: site `watchservicejva` (https://watchservicejva.netlify.app), team "Watch Service", auto-deploys from GitHub `dyldoswaggins/jva-service-app` branch `main`. Supabase URL/key set as Netlify build env vars.
- **Supabase**: Postgres database, auth, realtime. Project `jva-service` (ref `lexvtfypmutjirluuwwn`), region ca-central-1. URL + publishable key in `.env.local` (not committed) and Netlify env vars.
- **Sign-in (current, 2026-11-12): OPEN ACCESS — no sign-in.** The app opens on a role picker (Service Manager / Watchmaker / Sales); the choice is sent as the `x-app-role` header and trusted while `app_settings.open_access.enabled` is true (migration 030). Anyone with the link can read and change data, so **no real client data until it is switched off** (set it false + Netlify `VITE_ACCESS=signin`). Staff accounts (username + password, roles from `staff_roles`, migrations 019–020) still work and return when it's off. Microsoft (Entra) sign-in kept in code for later (`VITE_SIGNIN=microsoft`).
- **2–4 people at once**, live updates via Supabase Realtime.
- **Stock changes run as a single database transaction** (update `parts.qty` + insert `log` together). Never allow a negative count.
- Roles checked on the server (Row Level Security), not just hidden buttons.
- Prefer a Canadian region for the database if available.
- Daily backups; Excel export of parts, log and jobs any time.
- Keep the code simple and readable. Business rules (order limits, pack maths, CTR kit, pricing) live in one module, not repeated per page.

## 2b. Working together (Dylan + Richard)

Two people change this app, each with their own Claude Code on their own computer. Claude follows these steps every session, without being asked:

1. **Start: get the latest.** `git pull` before reading or changing anything. If it fails or there are local changes you didn't make, stop and explain in plain words before going further.
2. **One person at a time.** Before starting real work, ask whether the other person is working on the app right now. If yes, wait or agree who does what. Never both on the same screen or file at once.
3. **Small, finished steps.** Each change: build (`npm run build`), test in demo mode (`npm run dev`, open `/?demo&role=admin`, also `role=watchmaker` / `role=sales`), then commit with a clear message and `git push`. Anything pushed to `main` **goes live on the site automatically** (Netlify) — never push something half-done or untested.
4. **Database changes** (Supabase): ask the person first, describe it in plain words, save it as the next numbered file in `supabase/migrations/`, apply it, and mention it in the commit. Never delete data or drop tables; no hard deletes.
5. **Record decisions here.** When a rule or design changes, update this file in the same commit and add a Changelog line with the date and who asked ("Richard, 2026-11-20: …"). This file is the shared memory: Claude's own memory is per person and is not shared.
6. **Build checklist.** Open questions and remaining work live in the app's Checklist tab (`src/buildChecklist.js`). Tick items there when done; add new ones there rather than only in chat.
7. **End: push everything.** Finish with a commit and push so the other person starts from the latest. Say plainly what changed and what is not done.
8. **Never commit or share** secrets (`.env.local`, passwords, API keys) or client data (scans, signed documents, names). Test only with demo data.
9. **Disagreements** between what the two people asked for: don't pick one silently — point out the conflict and ask.

Setup for a new person: GitHub collaborator (Write) on `dyldoswaggins/jva-service-app`, Supabase team invite (Developer) on project `jva-service`, own Claude Code; then clone the repo, `npm install`, and create `.env.local` from `.env.example` (Supabase → Project Settings → API).

## 3. People and roles

| Role | Can |
|---|---|
| Admin | Everything, incl. settings, costs, stock adjust, roles |
| Watchmaker | See jobs/parts, analysis, add parts to jobs, change status |
| Sales | Intake: create job, links, service type, requests, visible condition |
| View only | Read |

Anyone without a role = View only. Watchmaker steps must be **minimal** (main task in 2–3 taps).

## 4. Hard rules

- **No customer data as fields.** No name/phone/email/address columns anywhere. **One exception (Dylan, 2026-11-09): the signed intake receipt PDF** (client name, address, signature) is filed with its job in private bucket `job-docs`, readable by **Admin and Sales only** (`job_docs.has_client_data`). Watchmakers never see client details **except the client's name** next to the job number (Richard, 2026-11-28, migration 043: read only through `job_client_names()`; address, phone, email and signed documents stay Admin/Sales only). Jobs link out via three references (below). The ROLP parts list and job breakdown exports contain customer names: **never import those columns**. Open: Alberta PIPA consent wording on the receipt, and a retention period for signed receipts.
- **Job number = JVA Number**: plain digits as JVA writes it (`114486`, Richard 2026-11-27, migration 037) or Edge repair format `124595-001`; provisional `P<yymmdd>-<nn>` until validated. Stored exactly as typed. Pattern `JOB_NO` in rules.js; database check `jobs_edge_no_check`.
- **Job links:** `edgeNo` (Edge repair #, = the job number), `rolexServiceNo` (Rolex/WSC #), `mrwsRef` (MRWS customer reference; printed on Rolex parts invoices and links special-order parts to a job). The invoice side stores extra detail and links by Edge number.
- **`qty` on `parts` is the only stock count**, in **units**. Never keep a second count anywhere.
- **Every stock change** updates `parts.qty` and adds a `log` row in the same transaction.
- **Never hard-delete** jobs (use `cancelled`, or **Delete this intake** = `jobs.deleted_at`, hidden everywhere and restorable from the Deleted filter, migration 036), log rows, or parts (use `archived`).
- **Only add fields**; don't rename or drop existing ones without a migration and a changelog line.
- **ROLP invoice import adds received stock and updates cost** (changed 2026-11-09 by Dylan; was cost-only). Runs as one transaction via `apply_invoice()`; Undo via `undo_invoice()` (takes units back, never below 0; restores cost if still from that invoice). Rules:
  - Invoices dated **on or before 2026-11-05** (11.5 stock confirmation) update **cost only**, never stock (enforced in the database).
  - Cost: `price`, `pack`, `pack_price`, `price_src`, `price_prev`, `price_date`; **latest invoice date wins**.
  - Skip M (watches), E (tools/service cards), RP/IMR (promo); no-charge lines default off.
  - Same invoice number can't be imported twice (unless undone).
  - Nearly every line carries a customer reference (MRWS #); store it per line. **If the MRWS # matches a repair job, prompt at import to set the part aside for that job; otherwise it is stock.** (Set-aside prompt to build with Repairs.)
  - Reader is layout parsing of the Rolex PDF (`src/invoice.js`), no AI; checked against all 52 invoices in `ROLP Invoices` (`node scripts/test-invoices.mjs "<folder>"`).
- **Packing lists** (added 2026-11-09): same import as invoices but no costs (`doc_type = 'packing_list'`).
  - **Whichever document arrives first adds the stock.** Lines are matched to the other document type on **MRWS # + part** (`receipt_lines`); a matched later line adds no stock (an invoice still updates cost). Packing list and invoice numbers differ, so never match on document number.
  - The review screen shows each line's match, quantity differences, and lines on the other document missing from this one, before Apply.
  - Undo of the first document **hands its stock over** to the matched later one instead of removing it.
- **Inbox** (`inbox` table + private storage bucket `inbox`, Admin only): documents arrive by **email** (shared mailbox, fetched by Edge Function `inbox` action `mail`) or upload. Text PDFs (Rolex layout) are read in the browser, no AI. **Scans/photos are read by Claude** (`claude-opus-5-5`, structured output, Edge Function `inbox` action `read`); the file goes to Anthropic (part #s, MRWS #s, no customer names). **Nothing is applied automatically**: Admin checks and presses Apply.
- **Order limits per job (Rolex):** A up to 25, B up to 5, C 1. Warn when a job goes over.
- Money in CAD, stored as numbers, shown `$412.50`. Who/when = user id + timestamp; names looked up when shown.
- Serials: lists show last 4 only (`•••3F2A`); full number on the job and its documents.
- File names carry no client details: `JVA-124595-001-Estimate.pdf`.
- Nothing personal is sent to any AI service.
- **Customer documents (Receipt, Estimate, Confirmation, Invoice) must follow Rolex's required content and share one harmonized template — read `docs/rolex-customer-documents.md` before touching any document.** Watch description is always 4 parts: `watchLine()` (M + model number + "Rolex" + model name), serial, `braceletLine()` (bracelet ref + description), `dialLine()` (dial description). Customer requests in Rolex wording (`REQ` in `src/rules.js`). WSR serial check before the estimate.

## 5. Data (from the Parts prototype — see `data/`)

Exported 2026-11-09 from the live artifact database. Counts: parts 906, models 412, log 924, invoices 0 (none imported yet). Stock baseline = 11.5 stock confirmation: **3,007 units across 535 parts**.

**Imported into Supabase 2026-11-09 and verified** (535 parts / 3,007 units). Schema: `supabase/migrations/`. Import script: `scripts/import-prototype.mjs`.

### Database names (Supabase, snake_case)
Same fields as below, written snake_case in Postgres: `cBy`→`c_by` (uuid), `cAt`→`c_at` (timestamptz), `packPrice`→`pack_price`, `priceSrc`→`price_src`, `pricePrev`→`price_prev`, `price2022`→`price_2022`, `retailSrc`→`retail_src`, `lastUsed`→`last_used` (date), `edgeDesc/edgeRefs/edgeNote`→`edge_desc/edge_refs/edge_note`. Log: `pid`→`part_id`, `by`→`by_user` (uuid), `at` (timestamptz), plus `change` (= qty − prev). Models: `by`→`by_user`. Invoices: `invoiceNo`→`invoice_no`, `addStock`→`add_stock`, `setCost`→`set_cost`, `mrwsRef`→`mrws_ref`, `edgeNo`→`edge_no`.
- Imported claude.ai user ids sit in `c_by_legacy` / `by_legacy`; `profiles.legacy_id` links them to a new login (Dylan = `u_5FbqzfZ79582E4oxzrqCvw`).
- Parts gain `archived` (never delete). Summary log rows have `part_id` null (e.g. `s115_summary`, type Import).
- **Stock changes only via `stock_change(part_id, type, qty | delta, src, ref)`** — locks the row, refuses negatives, writes `log` in the same transaction, checks role (Count/Adjust/Received = Admin; Used/Auto/Returned = Admin or Watchmaker). Direct writes to `log` are revoked; triggers block log edits and deletes of parts/models/invoices.
- Roles live in `profiles.role` (admin/watchmaker/sales/view, default view); new sign-ins get a profile automatically. `app_role()` returns the caller's role for policies.

### parts (one per Rolex part ref)
- `id` = `p_` + rmc, chars outside `[A-Za-z0-9_-.~:@+]` → `_` (e.g. `25/7035` → `p_25_7035`)
- `rmc` = Rolex ref without packaging codes (`B3135-5100-G100` → `3135-5100`, `V14-601` → `14-601`)
- `name`, `cat`, `sub`, `cal` (calibre or blank), `abc` (order class A/B/C)
- `qty` units; `null` = not counted, `0` = counted, none
- `cBy`, `cAt` last count change
- `price` cost per unit CAD; `packPrice`, `pack` (from `-XY` suffix, Y = units), `priceSrc`, `pricePrev`, `price2022`
- `retail` per unit CAD + `retailSrc` (220 movement parts from Jared's lists ≈ cost × 1.25). **Charge customers from `retail`, not `price`.**
- `over` overstock units (included in qty)
- `min` staff-set minimum; missing = suggest ceil(used ÷ 22 months × 2), min 1 if used; packs of 5+ round up to whole packs
- `fits` comma-separated watch/bracelet refs
- Location: `lcab`, `ldrw`, `ltab` (Lista cabinet/drawer/tab) — fields planned, not yet filled
- EDGE usage Jan 2025–Oct 2026: `used`, `jobs`, `lastUsed`, `edgeDesc`, `edgeRefs`, `edgeNote`
- `flag` (text when something needs checking), `note`, `src`, `ord`

### log (one per stock change, add-only)
`pid, rmc, prev, qty, by, at, src, type` (+ planned `change`, `ref`).
Types: **Count, Received, Used, Returned, Adjust, Auto** (Auto = CTR auto-consumption). Existing rows without `type`: Received if `src` starts with "Invoice", else Count.

### models (one per watch ref)
`id` = `m_` + ref uppercased, non-alphanumerics removed (`m_126610LN`). Fields `ref, name, cal (one or more, comma-separated), ok (staff-confirmed), by, at, src, years, conf (high/medium/low)`.
Confirmed by Dylan: Day-Date 40 → 3255, GMT-Master II → 3285, Datejust → 3235. About 74 researched refs were never written (batches mb8, mb9).
**Matching rule:** a part fits a model when the part's `fits` contains the ref (digits match) OR the part's `cal` is one of the model's calibres.

### invoices
`invoiceNo, date, supplier, file, addStock, setCost, by, at, lines[{ref, rmc, qty, pack, units, unitCost, added}], undone?` (+ `mrwsRef`/`edgeNo` to link special orders).

### Blister maths
`B…-G100` = 100 units per pack; `V…` = 1 unit; `-XY` suffix: Y = units per pack. Count individually, reorder in whole packs. Use from the opened blister first.

### Parts categories
- Case: Crown, Crystals, Gaskets, Bezels, Case backs, Pushers, Screws, TBD
- Bracelet: Spring bars, Links, Clasps, Screws, Bracelets, Straps, TBD
- Movement: 15xx, 20xx, 21xx, 22xx, 30xx, 31xx, 32xx, 41xx, Interchangeable, TBD
- Display: Hands, Dials, Screws

## 6. Repairs — agreed design

Reference: the current paper/HTML form "Rolex Service Overview Worksheet" at
`OneDrive - J. Vair Anderson Jewellers › Rolex › 1. Service - Rolex › 1. ROLEX SERVICE DOCUMENTS › 1. SERVICE DOCUMENTS › SAV ALL - POST AUDIT NEW › SERVICE Forms (Workshop intake form) › index.html`.
Rebuild its sections as the job screen, **dropping the Client field**. Its watch-analysis items and condition terms are the strict condition list.

### Intake on iPad + confirm prompts (built 2026-11-09)
- **Sales on iPad** (`IntakeView`): Edge job #, Rolex/WSC #, MRWS #, service type; watch ref (fills model + calibre from `models`), serial, bracelet, dial; **visible condition** (strict terms, intake components only); **client requests** (chips + other); client name/address + **finger signature** → fills JVA's editable receipt (`public/templates/receipt.pdf`, `src/receipt.js`) incl. "Condition noted at intake: …", flattens it, files it on the job, offers it to print. Job created in one step by `create_job()`.
- **Watchmaker at estimate** (`JobView`): every intake condition is a prompt (**Confirm / Change / Not present**); every client request is a prompt (**Include in estimate / Not included + reason**). The job **can't leave Estimate** (except Cancelled) until all prompts are answered. Watchmaker can add conditions found at the bench (incl. Mov't bridges, Balance wheel). Full condition history kept (`job_conditions.state`, `replaces`).
- Confirmed conditions feed the estimate's "Watch analysis" line and "While examining your watch, our watchmakers found…" notes (Rolex estimate guideline). Included requests go on the estimate; declined ones carry the reason.
- Tables: `jobs`, `job_conditions`, `job_requests`, `job_status_log` (trigger), `job_docs`, `job_statuses` (editable list; seeded Estimate, Waiting on parts, On deck, Polishing, Timekeeping, Sent to Toronto, Done, Cancelled). Migrations 006–007.
- **Documents on a job:** Print (from the page; iPad opens the PDF to print/share), Open, and **Email to service manager** — sent from the parts Gmail by Edge Function `send-doc` (Admin + Sales; secrets `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `SERVICE_MANAGER_EMAIL`); `job_docs.emailed_at/_to/_by` recorded (migration 009). Estimates/invoices will use the same buttons when built.
- Decided with defaults (2026-11-09, changeable): Toronto = own status; analysis keeps Mov't bridges + Balance wheel as on the worksheet; **part costs Admin only** (UI; watchmakers see retail).

### Service Manager job sheet = Rolex SAV page (Richard, 2026-11-26, migration 036)
- Copied from `SAV ALL - POST AUDIT NEW › Rolex SAV › index.html` (`src/repairs/SavSheet.jsx`, lists in `src/savCatalog.js`). **Intake tab**, field for field: Job (Our Ref #, Estimate / Confirmation / Invoice dates, status, taken in by, service lead time), Bill to / Deliver to (name, address, city, province, postal code, phone, email, delivery), Watch (model number + name, serial, bracelet, dial, Era/CTR, accessories), Customer requests (pick list → a request the watchmaker answers), Watch analysis (pick list → confirmed condition), **Necessary works** and **Options** (service, part/detail, client price, **Rolex price**; GST 5 % totals), Notes (pick list), Client's decision (Waiting / Accepts / Refuses + OK ticks on options, remarks, delivery weeks, signed by/date), **Rolex World Service** (sent, confirmation n°/date, due, delivery mode, service/invoice n°, Rolex invoice date, shipping, returned; client total vs Rolex cost), Customer invoice extras (shipping charged → a "Shipping" line on the invoice, payment method), **Delete this intake** (warning, then hidden; Restore on the job). Saves on leaving each field.
- Lines: still filled by the watchmaker's assessment, parts and service price (Richard: "both"); **+ Add service / + Add option** picks from the SAV's 31 services with JVA's prices and part details (typed services allowed). Options must name the watch-analysis finding that backs them (rule of 2026-11-09 still enforced).
- Below the SAV sections: "Workshop and records" (watchmaker prompts, validation, intake forms, service overview, price/ETA/photos, parts, timing, completion, contact log, documents, more watch details).
- **Estimate / Confirmation / Invoice tabs** show the document page by page as it prints (`DocPreview.jsx`), Print / Save as PDF, Download, and the existing file / sign / send buttons.
- Documents (`src/docs/serviceDocs.js`): SAV wording and order — Estimate p1 Customer Requests (one line), Watch Analysis, Necessary Works + totals; p2 Option(s) + totals, Notes; p3 "Kindly return this estimate … by email at …", Client's Decision (☐ I accept the estimate, Option(s) (Tick accepted options), ☐ I refuse all work on estimate), validity + delivery, Remarks, undersigned, DATE / SIGNATURE; legal notices (no watch block). Confirmation p1 Accepted Works + totals; p2 Service Lead Time, Notes. Invoice one page, Services Provided + totals, header lower. Kept from Rolex's required content although the SAV page leaves them out: date on the confirmation, Delivery mode and declined options on the confirmation, the exchange-basis notice in Notes, dates as DD/MM/YYYY.
- New columns (036): jobs `estimate_date, confirmation_date, invoice_date, lead_time, delivery_weeks, accessories, decision_remarks, signed_by, signed_date, rolex_prices (jsonb by line key), rolex_ws (jsonb), inv_shipping, payment_method, deleted_at, deleted_by`; job_clients `city, province, delivery`. `loadJobs()` leaves deleted jobs out everywhere (`{ deleted: true }` for the filter).

### Intake forms + e-signature (Richard, 2026-11-25, migration 035)
- **Every Modern, Classic and Vintage intake fills in and files the Receipt + Rolex Immediate Proceed; Vintage also the Vintage Analysis Fee form** (Engraving: receipt + Rolex engraving form, no Immediate Proceed). Replaces the 2026-11-12 rule that Immediate Proceed was only for Vintage or "proceed immediately" (Richard's decision, Dylan to be told).
- Receipt and Vintage Analysis Fee form follow JVA's post-audit **"Rolex Receipt (Modern & Classic) - Editable.pdf"** (SAV ALL - POST AUDIT NEW): measured layout in `src/docs/rolexDoc.js` variant `receipt` (8.14 pt, margins 103/510, colour J.VAIR logo from `public/templates/jva-logo-2026.pdf`, logo only, no client data). The Vintage form keeps every word of "Vintage Analysis Fee Form - Editable_1.pdf" (labelled Bill to lines, Necessary Works, Client's Decision boxes, Remarks, footer address line).
- **e-Signature**: "Sign here on the iPad" = one signature box per form (each form has View form), or "Email me a link to sign" = forms filed unsigned + private link (sign request purpose `intake`, `create_intake_sign_request`, Edge Function `sign`, `IntakeSignPage.jsx`; the client signs each form and ticks accept/decline for the Vintage fee). Unsigned forms record their fill-in spots (`job_docs.fields`); signed copies are filed as new docs labelled "Signed online". The associate draws the Retailer signature on the Immediate Proceed.
- **Forms to the service manager and the rep after every intake** (Richard, 2026-11-27): right after saving, all intake forms are emailed to the service manager (secret `SERVICE_MANAGER_EMAIL`) and the associate (if their email was given); signed on the iPad → the signed copies (client gets them too); signing by link → the filled forms at once, marked "waiting for client signature", then the signed copies when the client signs (`sign` function). The thank-you step "Email to service manager" ticks itself when that email went out. send-doc `signed_copies` with `pending`.
- **Signed copies by email** to the client and to the associate who took the watch in (`jobs.intake_staff_name/email`, @jvairanderson.com only): send-doc `to: signed_copies` after iPad signing; the `sign` function after online signing. Job page → Documents → "Intake forms": status, Email link again, Sign in store, Email signed copies.
- **Client Details is step 1 of the intake** (Richard, 2026-11-25): **JVA Number** (= the job number: OUR REF # on the receipt and Vintage form, Retailer Ref. N° on the Immediate Proceed), name, address, city/province, postal code, phone: **required**; email optional (Richard, 2026-11-26; needed only for "Email me a link to sign", and for the client's emailed copy). Associate name and signature also required; associate email optional (Richard, 2026-11-27; if typed it must be @jvairanderson.com, and only then does the associate get a signed copy); every client signature required (on the iPad, or by the emailed link).
- **After saving, three steps are required** (Richard, 2026-11-25): Print documents, Print bag label, Email to service manager (ticked ✓ when done). "Next client" or "Sign out" before all three shows a warning (Go back and finish / … anyway).
- **Model number / model name auto-suggest** (Richard, 2026-11-25): the model number field always shows a fixed **M** (the job still stores the reference without it; documents add it). Suggestions come from the models table plus `src/rolexReferences.js` (4-digit vintage references and the newest releases the table lacks); tapping one fills number, name and calibre. Anything not listed can be typed by hand. **Bracelet Description / Dial Description** (Richard, 2026-11-27): suggestions while typing from `src/rolexDescriptions.js` (Rolex bracelet families × metals; dial colours × markers, prefixed with the model number); tap to fill, free typing allowed.
- **Notes** under Condition on arrival (Richard, 2026-11-25): saved as the customer request "Notes: …" (watchmaker sees it with the requests); printed under Customer Requests on the receipt (and Vintage form), and under Watch Conditions and Client additional information on the Immediate Proceed (not in its interventions).
- Client details: separate **Postal code** and **Phone** (`job_clients.postal_code/phone`); `address3` kept for older jobs.
- iPad first: intake and signing screens use ≥44 px touch targets, 17 px fields (no Safari zoom), 210 px signature boxes, two columns in portrait.

### Client-facing intake, prices, ETA, photos (built 2026-11-09, migration 011)
- **Sales associates see only the intake** ("Rolex Service Reception", JVA emblem `public/jva-emblem.svg`, numbered steps: timepiece → photos → condition → service & price → estimate & timing → details & signature → "For the boutique" job refs). After saving: "Thank you" page with Print receipt / Email to service manager / Next client (`SalesHome`). Enforced in the database too: Sales can't read parts, stock log, invoices, kits, status logs or other associates' jobs; they read back only jobs/receipts/photos they took in (last 24 h for jobs) and can't update jobs.
- **Prices** (Admin → Settings, `app_settings`): CTR by tier (Modern / Classic / Professional), polishing by watch family/size (line suggested from the model name). Stored on the job (`ctr_tier`, `ctr_price`, `polish`, `polish_family`, `polish_price`) and printed on the receipt with "Estimate before tax" — final estimate after analysis. Amounts to be entered by Dylan.
- **ETA**: `queue_eta()` = today + ceil((open bench jobs ahead + 1) ÷ watches per week) weeks + parts wait days (Settings → Bench capacity). Quoted at intake (`eta_quoted`, on the receipt); live on the job page; watchmaker override (`eta_override` + `eta_note`). Toronto jobs aren't counted in the bench queue.
- **Photos**: iPad camera at intake and on the job (`job_photos`, private bucket `job-photos`, compressed to 1800px JPEG). No client data, so all staff can view.

### CTR kits + parts on jobs (built 2026-11-09, migration 010)
- `ctr_kit_items`: Jared's 21XX, 22XX, 31XX, 32XX, Oyster (= 41XX/4130) lists, 229 lines, all matched to `parts`. Re-import any time: `node scripts/import-ctr-kits.mjs "<Calibre Inventory>" <token>` (temporary `tmp_import_kits` + token, dropped after). Demo copy in `data/ctr_kits.json`.
- **Auto kit** (`auto = true`): Always Change + Always Order + screws with a per-job quantity (Often Changed, "screw" in note or part name); "Only for …" notes → `only_for` exact calibres. Loads by itself when a watchmaker opens a CTR job at Estimate with a calibre (`build_ctr_kit`). Shown as one collapsed line; never printed.
- **+ Add**: In CTR (Often Changed + Keep Stock, not auto), Upgrades (Systematic Upgrade), Billable (★ parts tagged to the watch ref first, then most-used case/bracelet/dial parts; filter box), Search all. Billable needs component → condition (pre-filled from confirmed analysis; Movement = Worn/Damaged) → Required/Optional. Shows stock + Lista location; out of stock = "Order". Warns over Rolex A/B/C limits.
- **Stock**: comes off when the job leaves Estimate (trigger `take_job_stock`, once — `jobs.stock_taken_at`); parts added later come off when added. Never negative: what isn't there is recorded as `short_qty` ("short · order"). Log type Auto (kit) / Used (added), src `Job #…`. Remove = Returned. Learning: the job's watch ref is added to the part's `fits`, model created if missing.
- **Always Order prompt** after stock is taken: tick → `parts.reorder_req` → part shows on the Reorder tab.
- All writes go through `build_ctr_kit`, `add_job_part`, `remove_job_part`, `request_reorder` (watchmaker/Admin); `job_parts` has no direct write access.
- Note: retail prices exist for 220 movement parts only (Jared's lists); case/bracelet parts mostly show "–" until retail is filled.

### Chain of service (Richard, 2026-11-28, migration 042)
1. **Sales**: intake.
2. **Service Manager**: assigns the job to a watchmaker (Watchmaker box on the SAV sheet; dashboard card "To assign").
3. **Watchmaker**: assessment (WSR, prompts, analysis, necessary/optional work, parts), then **Send to service manager** (`jobs.assessed_at/by`; "Take back to change" until the client decides).
4. **Service Manager**: estimate, client decision, confirmation (estimate, confirmation and invoice are Service Manager only).
5. **Watchmaker**: repair, adds/removes parts, timing, final QC, then **Service done** (`completed_at` + status Done).
6. **Service Manager**: call the client, pickup, invoice.
Who has the job now = `jobStage()` in rules.js ("Now:" line on the job, job list, dashboards, Bench). Watchmakers see a job to assess only once it is assigned. **Delete intake** (Service Manager only) also sits at the top of every job.

### Who does what
- **Sales at intake:** job links (Edge #, Rolex #, MRWS), service type (CTR, Partial, Warranty, Quick Service), requests, **visible condition** using the same strict terms.
- **Watchmaker at the bench, one pass top to bottom:**
  1. Watch details (declaration fields: ref, serial, calibre, etc.)
  2. Analysis: sales' marks shown pre-ticked → confirm or change. Strict options only.
  3. CTR kit: automatic, nothing to enter.
  4. **+ Add** for anything beyond the CTR (dropdown, below).
  5. Done → status moves on.
- **System:** CTR consumption, stock, log, wording on client documents.

### CTR (full service at set price)
- **Authority = Jared's calibre lists**: `OneDrive › Sir. Claude Claudentin › Rolex Service › Watchmaking (Jared's Documents) › Calibre Inventory` — `31XX.xlsx`, `22XX.xlsx`, `32XX.xlsx`, `Oyster Inventory.xlsx` (= 4130). Columns: Part Number, Status, Quantity (per job), Price, Stock Amounts, Special Notes, Stock Cost, Inventory, Open Box. Screw lists: `Calibre Screws › 21XX/22XX/32XX Screws.docx`.
- Status values and what they do:

| Jared status | In the app |
|---|---|
| Always Change | **Consumed automatically on every CTR**, Jared's quantity, log type Auto. Reorders via `min`. |
| Always Order | **Consumed automatically on every CTR**, then a **reorder prompt** (one line per part, ticked lines go to the Reorder list; nothing ordered on its own). |
| Often Changed | Dropdown "In CTR" group, one tap, logged, not printed. Screws with a quantity here are **auto-consumed per CTR** too (see below). |
| Systematic Upgrade | Dropdown "Upgrades" group / prompt when old version present. |
| Keep Stock | Dropdown "In CTR" group (less common parts are covered by the CTR price). |

- **Auto screws per CTR:** screws on Jared's lists come off stock automatically with his per-job quantities (e.g. 31xx 3135-5110 ×16, 3135-5115 ×11). Jared's quantities stand. Stock review then posts one **Adjust** for any gap.
- **Calibre-specific notes** in Jared's lists ("Only for 3186/87", "Only for 3130/32") filter by the job's exact calibre.
- **CTR kit parts never print on client documents.** The document shows one CTR line with the set price.
- No list yet for **21xx and 30xx** (Jared has the data): until imported, nothing is auto-consumed for those; dropdown shows case/bracelet + search, and fills from finished jobs.

### + Add (beyond CTR)
Dropdown for the job's calibre and watch ref, most common first:
- **In CTR (logged only, not printed):** Often Changed + Keep Stock movement parts.
- **Upgrades:** Systematic Upgrade.
- **Billable (condition required):** case and bracelet parts by watch ref (`models` + `fits`): crowns, tubes, crystals, etc.
- **Search all parts.**
Each row shows stock on hand and Lista location; out of stock flags as Order (special order, linked by MRWS ref).

Billable parts require **component → condition (strict term) → part → Required / Optional**. Exact condition wording prints on client documents. Movement parts, if billable, use **Worn / Damaged** only, and the line shows the part name. If the component was marked in Analysis, the condition pre-fills.

### Client estimate example
```
ESTIMATE  124595-001
  Rolex CTR (complete service)                    $1,250.00
  Crystal          Chipped     Sapphire crystal   Required   $…
  Movement         Worn        Seconds wheel      Required   $…
  Bezel            Scratched   Polish             Optional   $…
```

### Stock timing
Default: stock comes off when the job leaves the first status (estimate), not when a part is added. Returning a part = add units back with log type Returned, `src: "Job #… (returned)"`.

### Learning
- When a part is used on a job, add the job's watch ref to the part's `fits` (no duplicates); create `models/m_{REF}` if missing (`ok: false`).
- Record what was suggested (`recShown`) and where each part came from (`source`: kit / dropdown / search) on every job.
- ★ on parts used on most past jobs for that model/calibre; counts on hover only. Suggestions only; nothing changes defaults without Admin approval.


### Also from the Setup doc
- Learning targets (later): parts per model+calibre, ignored suggestions drop, parts found by search 3+ times join recommendations, turnaround time per status by calibre, estimate accuracy, reorder levels from usage + Rolex delivery times. Minimum 3 past jobs for a model before suggesting; else calibre; else nothing. Calculated from jobs and log, not stored.
- Optional monthly review (Admin): AI reads last month's jobs with no client data or serials and lists suggested changes; Admin accepts or dismisses each.
- Status changes saved to `statusLog` (status, by, at); jobs can move to any status, including backwards.

### Time on the job (Dylan, 2026-11-09)
- Header counter "On this job" in whole minutes (`src/repairs/JobTimer.jsx`, migration 015 `job_time`). Framed as job time, not a per-person tracker.
- Runs automatically while an Admin/watchmaker has an open-status job on screen; one job at a time (opening another ends the previous). Heartbeat every minute; a session ends at its last beat (page closed, tab hidden, tablet asleep). Pauses after 60 min with no touch; tap the counter to pause/resume.
- Everyone (not Sales) sees the job total (`job_time_total`); only Admin sees the split by person. Rows written only through `time_start/time_beat/time_stop`; never deleted.
- Use later: turnaround and bench time by calibre/service in a report.
- Privacy open questions: data retention period; Alberta PIPA consent wording on the intake receipt.

## 7. Job history analysis (done 2026-11-08)

`data/ctr_job_analysis.csv`: share of in-house CTR jobs using each part, by calibre family. Built from the EDGE Job Breakdown Report (Jan 2025 – Oct 2026), customer column dropped.
Kept 132 jobs: removed 172 sent to Toronto (FedEx / RCL / "shipped to Rolex"), 25 not completed, 34 with fewer than 5 parts logged. EDGE under-logs screws and jewels, so low percentages for those mean "not logged", not "not used". Use for ★ ranking and sanity checks only; Jared's lists win.

## 8. Style

- Colours (CSS variables, light / dark):
  `--bg #fbfaf7 / #0c1a21`, `--surface #ffffff / #11232b`, `--fg #14232b / #ebe5d8`, `--muted #5f6b70 / #97a5aa`, `--line #e2dccf / #22404b`, `--line2 #efeae0 / #1a323c`, `--navy #003349 / #d9c08a`, `--gold #9c7c3f / #d2b47a`, `--focus #bb9b5f / #d2b47a`, `--band #f1ebdd / #182e37`, `--hover #faf8f3 / #152a33`, `--warn #8a5a14 / #e6be7a`, `--warn-bg #f8ecd7 / #33281a`.
- **No red/green to show status.** Words plus gold left edge (done) or warn tag (to check). In charts use other colours plus line patterns.
- System font: `system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`. Base 15px; part numbers and quantities 15px semibold, tabular figures; nothing under 12px. Sentence case; uppercase only for small "J. VAIR ANDERSON" and category bars. Line height 1.4. Printed docs: same font, 11pt min, black on white.
- Compact rows (~34px). Sticky header with small gold "J. VAIR ANDERSON". `.btn` / `.btn.solid` (navy; one solid button per panel). Navy category bar, cream subcategory bar, rows expand with `i`.
- **Undo, not "Are you sure?"**
- Wording: plain language, 1–2 word labels, symbols where clear (★ suggested, ••• masked, ✓ done), messages one short line. Same word for the same action everywhere.
- One search box: job #, serial, part #.
- **Service Manager Jobs tab** (Richard, 2026-11-26) mimics JVA's "Rolex SAV" intake page (`SAV ALL - POST AUDIT NEW › Rolex SAV › index.html`): job list on the left (search, status filter, job # + status pill + client · model), the open job on the right with **Intake / Estimate / Confirmation / Invoice** tabs; panels styled as its fieldsets (Cormorant Garamond titles, IBM Plex Sans/Mono, small uppercase labels; fonts from Google Fonts, used only there). Status pills keep the no red/green rule. Watchmakers keep the plain list and one-page job. Two warnings are allowed here instead of Undo (Richard, 2026-11-26): **Delete this intake** and **Record decision** (declined parts go back to stock).

## 8b. Setup still to finish (needs people, not code)
- **Email-code sign-in (current):** Gmail app password → Supabase → Authentication → Emails → SMTP (smtp.gmail.com, 465) + templates "Magic Link" and "Confirm signup" show `{{ .Token }}` + Site URL `https://watchservicejva.netlify.app` + raise the email rate limit. After Dylan's first sign-in: set his `profiles.role = 'admin'` and `legacy_id = 'u_5FbqzfZ79582E4oxzrqCvw'`.
- **Microsoft sign-in (later, optional):** IT completes `docs/microsoft-signin-setup.md` Part 1 → Dylan enters client ID / secret / tenant in Supabase → Authentication → Providers → Azure, and sets Site URL `https://watchservicejva.netlify.app` (+ redirect `http://localhost:5173`).
- **Scan reading:** Dylan creates an Anthropic API key (JVA account) and adds it in Supabase → Edge Functions → Secrets as `ANTHROPIC_API_KEY`.
- **Email inbox, Gmail option (chosen 2026-11-09, no IT needed):** dedicated Gmail account (2-step verification on) runs `scripts/gmail-inbox.gs` (Google Apps Script, deployed as a web app) → Edge Function `inbox` action `ingest`, protected by secret `INGEST_SECRET` (24+ chars, same value in Supabase secrets and the script's properties); web app URL saved as secret `GMAIL_SCRIPT_URL`. Handled mail gets the label "Sent to JVA app"; nothing deleted.
- **Email is checked only on request** (Dylan, 2026-11-09): Admin presses **Check email** in the Inbox → `inbox` action `check` → runs the Gmail script (or fetches the M365 mailbox). No timer/schedule. Reading happens in the background; rows appear live.
- **Email inbox, Microsoft 365 option (alternative):** IT completes Part 2 → Dylan adds secrets `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `INBOX_MAILBOX`, `CRON_SECRET` → then schedule (SQL, once): enable `pg_cron` + `pg_net`, store the cron secret in Vault, and `cron.schedule('inbox-mail', '*/5 * * * *', …net.http_post to /functions/v1/inbox with body {"action":"mail"} and header x-cron-secret…)`.

## 9. Open items

From Jared (he has the data; files go in his folder):
- 21xx and 30xx calibre lists (statuses + per-job quantities)
- "Open Box" column meaning (Yes / Could / No)
- CTR vs non-CTR legend (may be Dylan's): which categories/parts are inside the CTR price, exceptions (e.g. oscillator, balance complete), whether it varies by CTR tier (Modern / Classic / Professional)

From Dylan:
- Status list (editable in settings; seed from: Estimate, Waiting on parts, On deck, Polishing, Timekeeping, Done)
- Mov't bridges and Balance wheel: own analysis items or folded into Movement (Worn / Damaged)
- Who besides Dylan gets Admin
- Part costs: visible to watchmakers or Admin only
- Toronto send-outs: a field, or tracked with their own status

## 10. Build order (suggested)

1. Project setup: Netlify + Supabase + Microsoft sign-in; roles.
2. Import `data/` (parts, models, log); verify 3,007 units / 535 parts in stock.
3. Parts screens (match the prototype: Count, Reorder, History, Models; imports cost-only).
4. Repairs (Sections 6) — test alongside the paper worksheet before switching.
5. Documents.
6. Dashboard.
Cut-over: freeze counts in the artifact, re-export, import, switch. Keep the artifact running until then (it is live for the Rolex certification).

## Changelog
| Date | Change |
|---|---|
| 2026-11-09 | Spec created from claude.ai chats (Setup doc, Parts handoff v29, Repairs decisions). Superseded from Setup doc: single-artifact stack → Supabase/Netlify; job # `2026-0001` → Edge format `124595-001`; customer data on jobs → none; per-part billing settings → CTR model (kit auto-consumed, only extras printed). |
| 2026-11-09 | Code folder moved out of OneDrive to `C:\Users\dylan\jva-service-app` + private GitHub repo; Netlify deploys from GitHub. |
| 2026-11-09 | Supabase project `jva-service` created in ca-central-1 (replaces US-East "Watch Service", to be deleted). App skeleton: Vite + React + supabase-js. |
| 2026-11-09 | Database created (migrations 001–002): snake_case names (mapping in §5), profiles/roles, RLS, `stock_change()`, add-only log, no hard deletes, realtime. Prototype data imported and verified: 906 parts, 412 models, 924 log rows, 535 parts / 3,007 units in stock. Netlify team-login wall turned off (Microsoft sign-in + RLS protect the app). |
| 2026-11-09 | Parts screens built (Count, Reorder, History, Models) with rules in `src/rules.js`, data access in `src/data.js`. Undo toast replaces confirm prompts (archive replaces delete). Excel exports are CSV for now. Demo mode for local testing: `npm run dev`, open `/?demo` (loads `data/` in memory; `src/demo.js` never ships in the build). |
| 2026-11-09 | **Rule change (Dylan): invoices now add received stock**, not cost only. Migration 003: `apply_invoice()` / `undo_invoice()`, `parts.price_date`, unique active invoice number, baseline date 2026-11-05 enforced server-side. MRWS # stored per line; set-aside-for-job prompt deferred to Repairs. PDF reader in `src/invoice.js` (pdf.js). |
| 2026-11-09 | Packing lists + Inbox (migration 004, Edge Function `inbox`): doc_type on documents, `receipt_lines` matching on MRWS # + part (first document adds stock), `receipt_matches()` preview, undo hands stock over, inbox table + private bucket, Claude reads scans, mailbox fetch ready (waiting on IT). Parts "Import invoice" → Inbox tab. |
| 2026-11-09 | Gmail drop-off: Edge Function `inbox` action `ingest` (secret `INGEST_SECRET`) + `scripts/gmail-inbox.gs`, so a Gmail account can feed the Inbox without Microsoft 365 / IT approval. |
| 2026-11-09 | No automatic email checks: **Check email** button (Admin) → `inbox` action `check`; Gmail script runs as a web app on request (`GMAIL_SCRIPT_URL`); reading runs in the background. |
| 2026-11-09 | Sign-in switched to email codes (no IT needed): `src/SignIn.jsx`, migration 005 restricts logins to @jvairanderson.com. Microsoft sign-in kept behind `VITE_SIGNIN=microsoft`. |
| 2026-11-09 | Repairs part 1: iPad intake (Sales) with signed receipt filed on the job (exception to the customer-data rule, Admin + Sales only), condition + request prompts the watchmaker must answer before a job leaves Estimate, jobs list, job page, status log. Costs hidden from non-Admins. Jared's folder now has 21XX (41XX = Oyster Inventory copy); 30xx still missing. |
| 2026-11-09 | Job documents: Print from the site + Email to service manager via parts Gmail (Edge Function `send-doc`, migration 009). Open idea from Dylan: remote digital signature for estimates (client signs from home) — decide with Documents. |
| 2026-11-09 | Repairs part 2 (migration 010): CTR kits from Jared's lists, parts on jobs, stock taken on leaving Estimate (never negative, shortfalls flagged), returns, learning `fits`, Always Order → reorder. Intake now fills model + calibre as soon as the ref matches. Requested next: client-facing intake design, Sales limited to intake, CTR + polish price, queue ETA, iPad photos. |
| 2026-11-09 | Migration 011: client-facing intake ("Rolex Service Reception"), Sales limited to intake (UI + RLS), CTR price by tier + polishing offer by family (Admin → Settings), queue ETA with watchmaker override, iPad photos. |
| 2026-11-09 | Rolex customer documents reviewed → `docs/rolex-customer-documents.md`. Migration 013: bracelet ref + dial ref saved at intake, WSR check (gates Estimate). Intake requires model name, bracelet ref + description, dial description; watch line `M<ref> Rolex <model>`; requests in Rolex wording (Do not refinish case/bracelet when no polish); receipt restructured. Added Dial "Stained", Bracelet "Stretched". |
| 2026-11-09 | Harmonized document engine `src/docs/rolexDoc.js` copying JVA's SAV templates; content flows onto extra pages (no clipping); JVA Alberta legal notices page on every document; receipt rebuilt on it. Condition text grouped by part. Old fixed-field receipt template removed. |
| 2026-11-09 | Migration 014: Estimate, Confirmation, Invoice. `job_clients` (client name/address, Admin + intake associate only — extends the receipt exception), `jobs.extra_lines/estimate_notes/estimate_decision`, `job_parts.decision`, `set_job_part_price()`, `record_decision()` (declined parts back to stock), `create_job(…, p_client)`. |
| 2026-11-09 | Migration 015: time on the job. `job_time` + `time_start/beat/stop`, `job_time_total` (Admin sees per person). Header counter in minutes, auto while a watchmaker has the job open. Demo `&sample` seeds once. |
| 2026-11-09 | Migration 016: watchmaker assessment, Necessary vs Optional (`JobAssessment.jsx`). Optional parts/service lines must be backed by a confirmed watch-analysis finding (DB + UI); `set_job_part_need()`; service lines added by the watchmaker, priced by the office; estimate blocked while optional work is unbacked. |
| 2026-11-09 | Workflow v2.1 golden rule 3: intake shows/prints a timeframe only for a plain CTR (no polishing, no requests beyond the overhaul; `timeframeAtIntake`, `CTR_INCLUDED` in rules.js). Otherwise "Timing: with your estimate", no `eta_quoted`. |
| 2026-11-09 | Migration 017: Modern/Classic/Vintage at intake (`jobs.classification`, `vintage_fee`, service type `Vintage analysis`, doc kind `vintage_fee`, settings `vintage`). Vintage signs the Vintage Analysis Fee form instead of the receipt; no CTR/polish/kit/ETA; excluded from queue_eta; job page notes Rolex Toronto. Immediate Proceed form pending a decision. |
| 2026-11-10 | Migration 018: Rolex Immediate Proceed form at Vintage intake with the Vintage Analysis Fee form (Workflow v2.1); both signed once, printed together (`mergePdfs`), filed separately. |
| 2026-11-10 | Migration 019: `staff_roles` (email → role/name/title; Watchmaker→watchmaker, Service Manager→admin, Admin→admin, Rolex Professional→sales), applied by `handle_new_user` when Dylan creates the account in Supabase. Dylan = admin, legacy history linked. Sign-in is now email + password (code as backup, no new accounts from codes); "Change password" in the header. No passwords stored by the app. |
| 2026-11-12 | Sign-in by **username** + password (`richard` → richard@jvairanderson.com behind the scenes; Outlook not needed). Migration 020: `staff_roles.legacy_id`, re-linked automatically when an account is (re)created. |
| 2026-11-12 | To-do dashboard on the Jobs page (`TodoPanel.jsx`): Admin — estimates to send (24 h / 72 h weekend, overdue in red), waiting for client, confirmations to send, Vintage to ship, ready to invoice; everyone — parts short; watchmakers — to assess, bench queue by ETA. `loadJobs` now includes doc kinds and part shortages. |
| 2026-11-12 | Documents re-measured to JVA SAV templates (estimate page 2 Clients Decision, DD/MM/YYYY, receipt/invoice variants, template capitalisation). Online estimate signing: migrations 021 (`sign_requests`, client email, `signed_estimate`) + 022 (`job_docs.fields`), Edge Function `sign`, `/sign/<token>` page, "Email for signature" / "Sign in store". Email sending needs GMAIL_USER / GMAIL_APP_PASSWORD secrets. |
| 2026-11-12 | Phase 1 (scanned-files plan): Rolex Immediate Proceed on Rolex's own PDF at every complete-service intake; CTR prices = Rolex CO offers; polish $210; Immediate Proceed 15 % setting; migration 023 (movement serial, bracelet links, clasp code, Rolex service #, ident_changed_at + stale-document warning); job-bag label. |
| 2026-11-12 | Immediate Proceed not routine in store (receipt shows the estimated price, estimate within 24 h; Rolex Pre-Approval not used): only Vintage, or "Proceed immediately" ticked at intake. |
| 2026-11-12 | Phase 4a: per-job uploads (migration 024: job_docs label/note/content_type, kind upload; jobs.estimate_source, rolex_estimate) and Rolex estimate PDF → JVA estimate (local reader tested on 193 Rolex documents, review screen with job/serial/model checks). |
| 2026-11-12 | Phase 2: migration 025 (jobs remarks/precleaned/handling/exclusions/timing; job_parts supply/ordered/picked + set_job_part_supply), Service overview panel, parts sourcing + pick list, Rolex Timing Analysis entry/print. |
| 2026-11-12 | Removed the pick list and part sourcing ticks (Dylan): parts process stays automatic — calibre CTR kit, stock off when the job leaves Estimate, shortages flagged. |
| 2026-11-12 | Migration 026: reason required for every part added beyond the CTR kit; printed under Watch analysis on client documents. |
| 2026-11-12 | Phase 5: migrations 027–029 (completion fields, Ready for pickup / Picked up, mark_picked_up, job_contacts, Sales pickup RLS, purchase_date; reason only for billable parts). Completion panel + Service Advisor checklist, Sales Pickup screen + handover, contact log, warranty purchase date, dashboard buckets. |
| 2026-11-12 | **Open access, no sign-in** (Dylan: "fully open for now"). Migration 030: `open_access()` setting; `app_role()` trusts the `x-app-role` header while it's on; policies/grants extended to anon. App opens on a role picker (`RolePicker.jsx`: Service Manager = admin, Watchmaker, Sales), choice kept in localStorage `jva.role`, "Switch role" in the header. Edge functions accept the header (verify_jwt off). Time on the job isn't recorded without a person. **Keep real client data out until it's switched off:** `update app_settings set value='{"enabled": false}' where key='open_access'` + Netlify `VITE_ACCESS=signin`. |
| 2026-11-12 | Migration 031: **Engraving** service type — straight to Rolex Toronto (Dylan). Intake asks text, font, letter case, position, note (`jobs.engraving`); fills Rolex Canada's Engraving Request Form (`public/templates/rolex-engraving.pdf`, `src/docs/engravingForm.js`, doc kind `engraving_request`; "Authorized By" signed by hand), printed with the receipt. No watchmaker prompts, assessment, parts, timing, estimate or bench ETA; dashboard "Send to Rolex Toronto"; request "Engraving by Rolex" carries the details. |
| 2026-11-12 | Intake (Dylan's review): class + complete-service offer chosen from the model (`src/serviceCatalog.js`, from Rolex's "2025-2026 Rolex Service Prices.xlsx": calibre → Modern/Classic/Vintage, restoration refs → Vintage, model name → collection → offer band; "Change" / "Other offers" to override; band mapping to be confirmed). Bracelet ref and "For the boutique" removed from intake; client email field (copy emailed via `send-doc` `to: 'client'` once email is connected). Migration 032: provisional job # `P<yymmdd>-<nn>` (`next_provisional_no()`), `create_job` saves client email, `build_checklist` setting. Watch validation panel + dashboard bucket (Service Manager enters Edge #, WSC #, MRWS #, bracelet ref). Migration 033: filling an empty identifier no longer flags earlier documents; signed intake docs never flagged. Admin **Checklist** tab (`ChecklistView.jsx`, `buildChecklist.js`): information needed, to build, setup, done — ticks/notes/added items saved. |
| 2026-11-12 | Class from the reference digits first (Dylan: 6 = Modern, 5 = Classic, 4 = Vintage; calibre only when no usable reference; full reference list to come — Checklist). Polishing shows only the model's line ("Other lines" to change). |
| 2026-11-12 | Migration 034: final QC (`qc_at`, `qc_by`, `qc_checker`). Under the timing analysis the watchmaker signs off once a second watchmaker has checked the watch. Invoice, status Done / Ready for pickup / Picked up and "Mark ready for pickup" wait for a passed timing + QC (`finishBlockers`, in-store services only). Watchmaker to-do: Final QC. |
| 2026-11-12 | **Dashboards.** Service Manager: Dashboard tab, Admin home (`ManagerDashboard.jsx`): headline numbers (in the workshop, estimates due/overdue, waiting on client, ready for pickup, this week), to-do cards, status bars + bench load, turnaround last 90 days vs Rolex 24 h targets, weekly taken-in / done, longest open. Watchmaker: Bench tab, watchmaker home (`WatchmakerDashboard.jsx`): to assess with estimate due, next up by ETA with next step (parts / service / timing / final QC), timing due, QC, parts short, time on each job; no client details or costs. Dashboard rows open the job (`jump` prop on JobsView). |
| 2026-11-18 | §2b "Working together" (Dylan): Richard also works on the app with his own Claude Code. Every session: pull first, one person at a time, test in demo before pushing (push = live), database changes asked + saved as migrations, decisions recorded here + Changelog, Checklist tab for open items, push at the end, no secrets or client data. Sign-in section and dashboards row brought up to date. |
| 2026-11-25 | **Missing part costs filled from EDGE (Dylan).** 133 in-stock parts had no cost; set `price` to the cost on the latest EDGE item received (EdgeRawItems 2026-11-20, `Vendor Style` = part #; EDGE cost is per unit and matched the app's costs, median ratio 1.00 over 449 parts), `price_src` = "EDGE cost, invoice … (date)", `price_date` = EDGE entered date, so later ROLP invoices still update them. Jared's calibre-list "Price" is retail (≈ cost × 1.25), not cost, so it wasn't used. 47 in-stock parts (185 units) still have no cost. Stock value at cost: $44,813.89 (551 part #s, 3,065 units). Report: `Rolex Service › Stock Exports › Parts Inventory Report 2026-11-25.xlsx`. |
| 2026-11-25 | **Intake forms + e-signature (Richard).** Migration 035: `job_clients.postal_code/phone`, `jobs.intake_staff_name/email`, sign requests for intake forms (`purpose`, `doc_ids`, `create_intake_sign_request`, `apply_signed_intake`; estimate requests no longer cancel intake ones). Receipt + Rolex Immediate Proceed on **every** Modern/Classic/Vintage intake (replaces the 2026-11-12 Dylan rule) + Vintage Analysis Fee form for Vintage, each signed in its own box on the iPad or by emailed link; associate signs the Immediate Proceed; signed copies emailed to client + associate. Receipt and Vintage form re-laid on JVA's post-audit receipt (colour logo, 8.14 pt). Intake made iPad-friendly. Edge Functions `sign` and `send-doc` updated. |
| 2026-11-25 | Intake (Richard): Client Details moved to the top with a required **JVA Number** (the job number on every form); all client fields, associate name/email and all signatures required. |
| 2026-11-25 | Sales thank-you page (Richard): Print documents, Print bag label and Email to service manager required; warning on Next client / Sign out until all three are done. |
| 2026-11-25 | Intake (Richard): model number (fixed M) and model name auto-suggest from the models table + `src/rolexReferences.js` (vintage 4-digit + newest references); free typing still allowed. |
| 2026-11-25 | Intake (Richard): Notes box under Condition on arrival → Customer Requests on the receipt, Watch Conditions and Client additional information on the Immediate Proceed. |
| 2026-11-25 | Intake order (Richard): 1 Client Details, 2 Your timepiece, 3 Photos, 4 Your service, 5 Condition on arrival (+ Notes), 6 Estimate and timing, 7 Signatures, 8 For the boutique. |
| 2026-11-26 | Intake (Richard): step 2 renamed "Timepiece Information" (was "Your timepiece"). |
| 2026-11-26 | Intake (Richard): client email optional (still required when the client signs by emailed link). |
| 2026-11-26 | Intake (Richard): step 3 renamed "Timepiece Photo/s" (was "Photos"), its description line removed. |
| 2026-11-26 | Intake (Richard): step 4 renamed "Rolex Service Information" (was "Your service"). |
| 2026-11-26 | Intake (Richard): Classic described as "Serviced in-store or at Rolex Toronto (Model/Reference depending)" (`CLASSES` in rules.js). |
| 2026-11-26 | **Service Manager Jobs tab redesigned like the Rolex SAV page (Richard).** `JobsView` (Admin): job rail + working sheet; `JobView` `tabs`: Intake (job, validation, bill to, watch, requests, prompts, analysis, overview, service/price/ETA/photos), Estimate (assessment, parts, estimate + decision), Confirmation (confirmation, timing + QC), Invoice (completion, invoice, contact log, documents). `JobDocuments` `part` prop; `loadJobs({ clients })` adds the client name for Admin only. No database change. |
| 2026-11-26 | **Job sheet + documents copied from the Rolex SAV page (Richard).** Migration 036 (columns only). Service Manager Intake tab = the SAV sheet (`SavSheet.jsx`, `savCatalog.js`): all SAV fields incl. Rolex price per line, Rolex World Service, invoice extras; + Add service/option from the SAV list; decision with OK ticks. Estimate/Confirmation/Invoice tabs preview the documents (`DocPreview.jsx`). Estimate, Confirmation and Invoice PDFs switched to the SAV post-audit format (`serviceDocs.js`, `rolexDoc.js` `savInvoice`, `savItem`, `savBox`, `rich`, `line`, legal page without watch block). **Delete this intake** with a warning = soft delete (`deleted_at`), Deleted filter + Restore. |
| 2026-11-27 | Intake (Richard): associate (service advisor) email no longer required; name and signature still are. A typed email must be @jvairanderson.com. |
| 2026-11-27 | Intake (Richard): step 8 renamed "Rolex Sales Advisor" (was "For the boutique"). |
| 2026-11-27 | Intake (Richard): "Bracelet Description" and "Dial Description" capitalised; both suggest Rolex wording while typing (`src/rolexDescriptions.js`). |
| 2026-11-27 | Intake (Richard): forms emailed automatically to the service manager and the rep after every intake (signed copies; or filled forms waiting for the client's online signature, then the signed ones). Edge Functions `send-doc` (v5) and `sign` (v5) deployed. |
| 2026-11-27 | send-doc v6: `{ to: "check" }` (Admin) reports which email secrets are filled in (yes/no only, sends nothing). Checked 2026-11-27: GMAIL_USER, GMAIL_APP_PASSWORD and SERVICE_MANAGER_EMAIL all still missing, so no app email goes out yet. |
| 2026-11-27 | Photos (Richard): "+ Take photo" opens the iPad / phone back camera (as before); new "Choose photos" picks from the photo library or files. Intake and job page. |
| 2026-11-27 | **Email connected (Richard).** Supabase secrets GMAIL_USER (JVA service Gmail), GMAIL_APP_PASSWORD and SERVICE_MANAGER_EMAIL set; send-doc `{ to: "test" }` (Admin) sends one plain test email to the service manager; test sent OK. Note: saving secrets bumps Edge Function version numbers without changing code. |
| 2026-11-27 | Intake (Richard): "Optional" hint removed from the client Email box (it stays optional). |
| 2026-11-27 | Intake (Richard): Vintage Analysis Fee acceptance tick and every signature box (client per form, associate) marked required (*) with a warning until the fee is ticked; all were already enforced before saving. |
| 2026-11-27 | **JVA Number may be plain digits (Richard).** Intake failed with "jobs_edge_no_check" for numbers like 124595. Migration 037: check now accepts `^d{4,7}$` as well as `124595-001` and provisional; stored as typed. Intake shows a clear message for any other format. |
| 2026-11-27 | Receipt (Richard): "Watch condition on arrival" and "Indicative estimate (before analysis)" removed. The Receipt now has the letter, Customer Requests (incl. Notes), Acknowledgement and Authorization, signature, legal notices. Conditions still go to the watchmaker prompts and the Immediate Proceed; the Vintage fee form is unchanged. |
| 2026-11-27 | Signatures on documents (Richard): SignaturePad trims each signature to its ink; documents place it right after "SIGNATURE:", sitting on the line, up to 32 pt tall, with 12 pt more space above the DATE / SIGNATURE line. Applies to iPad and online signing (fill-in spot size). |
| 2026-11-27 | Intake (Richard): "Refinish (polish and satin-finish) case and bracelet" also offered for Vintage, under the Rolex Vintage Analysis Fee. Ticked = request "Refinish case and bracelet"; not ticked = "Do not refinish case" / "Do not refinish bracelet". No JVA polishing line or price for Vintage (Rolex prices it in the vintage estimate). On the Immediate Proceed the Vintage refinish choice is written in the interventions. |
| 2026-11-27 | Vintage polishing $420 (Richard): Settings → Vintage "Polish and satin-finish" (app_settings.vintage.polish, default 420); intake shows it under the Vintage fee and adds it to the estimate total when chosen (job polish_price). Rolex Immediate Proceed: Yes ticked when polishing is chosen, No otherwise, for every class; for Vintage the form's "$210" is covered and "$420" printed (measured spot x 411, y 368), and the total includes it. |
| 2026-11-27 | Vintage intake (Richard): two boxes, each with a tick: **Rolex Vintage Analysis Fee** (ticked by default) and **Vintage Service Warranty** (vintage repair covered by the Rolex service warranty, request "Vintage repair under Rolex service warranty", VINTAGE_WARRANTY_REQUEST). At least one required. Warranty only: no analysis fee (jobs.vintage_fee 0, no fee line on documents), no Vintage Analysis Fee form, Receipt + Immediate Proceed only. No database change. |
| 2026-11-27 | Intake (Richard): **Estimated weeks** box under Estimate and timing — choose (Approximately 6 to 18 weeks (Vintage), 4, 6, 8, 12 weeks) or type; Vintage starts on 6 to 18 weeks. Migration 038: create_job saves it as jobs.lead_time (the SAV sheet's "Service lead time", printed on the Confirmation). Not printed on intake forms (Richard: nowhere for now). |
| 2026-11-27 | Documents (Richard): the service lead time (chosen at intake or set on the SAV sheet) prints on the Estimate ("Delivery: approximately 6 to 18 weeks on approval."; the sheet's Delivery weeks still wins if filled) and on the Confirmation ("Service Lead Time: …"). |
| 2026-11-27 | Intake emails to the service manager and sales advisor (Richard): subject "Signed Rolex Repair Intake, <job #>, <client name>, <M ref + model name>, <date>" ("Rolex Repair Intake (waiting for client signature), …" when signing by link); body repeats those details + forms signed + taken in by; signature = J.VAIR logo (public/email-logo.png, inline) | J. Vair Timepiece Service Department, 403-266-1669, 409 3 St SW, Calgary, AB T2P 4Z2, jvairanderson.com. Sender name "J. Vair Timepiece Service Department". Shared code supabase/functions/_shared/intakeMail.ts (send-doc + sign). Client emails unchanged. |
| 2026-11-27 | Client emails (Richard approved the drafts): formal "Your Rolex Service Documents – J. Vair Jewellers, Job …" (signed copies) and "Action Required: Please Review and Sign Your Rolex Service Documents – Job …" (signing link); greeting "Dear <full name>,", details block (job, timepiece, date received, documents), next-step sentence by service (in-house / Vintage / Engraving), same J. Vair Timepiece Service Department signature + logo. intakeClientMail in _shared/intakeMail.ts; send-doc and sign redeployed. send-doc test also sends the two client samples to the service manager. Estimate emails unchanged. |
| 2026-11-27 | Intake (Richard): Estimated weeks list = Approximately 6 weeks … Approximately 18 weeks; the box is editable with a tap-to-open list (▾). Vintage still starts on "Approximately 6 to 18 weeks". |
| 2026-11-27 | Intake (Richard): Vintage no longer pre-fills "Approximately 6 to 18 weeks"; Estimated weeks works the same for every class (6–18 week list or typed). |
| 2026-11-27 | Intake (Richard): **Parts and costs** under Notes — 3 rows (part | $ cost) + "+ Add"; the costs are added to the Estimate before tax and written on the Rolex Immediate Proceed (interventions + total). Shown on the intake and the Immediate Proceed only, not saved as job lines (Richard). Migration 039 (save as job lines) was applied and then undone by 040 (create_job back to 038). Estimated weeks list now Approximately 3 … 18 weeks. |
| 2026-11-27 | Intake (Richard): "Anything else you'd like?" request chips + "Something else" removed from step 4; **Parts and costs** moved there (from under Notes in step 5). Requests now come from the service choices and Notes; at least one request **or** part is required. |
| 2026-11-27 | Email signature (Richard): logo at its true proportions (160×43, width and height set for Outlook) and compact fixed line heights, one block shared by staff and client emails. send-doc and sign redeployed. |
| 2026-11-27 | Intake emails (Richard): every subject starts with "DO NOT REPLY – "; a small note under the signature says the mailbox is not monitored (call 403-266-1669). Signature rebuilt as fixed-height table rows (Outlook); logo size read from the PNG (fits 160×70) so a new logo only needs public/email-logo.png replaced. Waiting on the stacked JVA logo file (OneDrive not signed in on this PC). |
| 2026-11-27 | Email signature logo (Richard): the stacked J.VAIR logo (emblem, J.VAIR, EST. JEWELLERS 1925) replaces the wide one — public/email-logo.png, 387×348, shown about 78×70 px. Copy saved as G:Rolex. Service - RolexJ Vair Logo - Stacked (email signature).png. |
| 2026-11-27 | Immediate Proceed (Richard): everything from the intake shows, nothing cut off with "…". Interventions (other requests, Vintage fee, parts) and Watch Conditions + Notes are drawn on the form's two lines at 9.5 pt, shrinking to 7.5 pt, then four smaller rows (7–6 pt); if still too long, "… continued on page 2" and a page with the full text is added after the form (`fitSection` in `src/docs/immediateProceed.js`). |
| 2026-11-27 | Bag label (Richard): prints on the top half of a letter sheet (8.5 × 5.5 in, dashed "cut here" line) instead of a 4 × 2 in label. Adds **Services** (complete overhaul tier + price, refinish + price, Vintage fee, engraving, parts and costs from the intake) and **Customer requests** (incl. Notes), text shrinking to fit; footer shows the intake date, estimated weeks, class · service (`src/docs/label.js`). Parts typed at intake show on the label printed from the thank-you page only (they aren't saved on the job). |
| 2026-11-27 | Immediate Proceed (Richard): **Watch Conditions has four dotted lines** instead of Rolex's two, in the same space (Rolex's lines covered, same dotted style); conditions + Notes fill them at 9.5 → 7 pt, page 2 only beyond that. |
| 2026-11-27 | **Watchmaker screens in workshop order (Richard).** Job page (watchmaker): steps Overview → Assess → Parts → Timing & QC → Finish (+ Records), opens on the step the job is at, ✓ on done steps, "Next" button (`JobView` `wm` branch). Jobs tab (non-Admin): grouped by stage (To assess, With the client, Waiting on parts, Ready for the bench, On the bench, At Rolex Toronto, Finished), filters In progress / Finished / All, no duplicate to-do box. Bench tiles numbered 1–5. Service Manager screens unchanged. |
| 2026-11-27 | Lead time (Richard): one **weeks box** (`src/repairs/WeeksBox.jsx`) at Sales intake (Estimated weeks) and on the SAV sheet (Service lead time): type, or tap ▾ for **Approximately 2 … 18 weeks** (`LEAD_TIMES` in savCatalog.js). Replaces the 3–18 intake list and the SAV sheet's short suggestion list. |
| 2026-11-27 | **Assign jobs to watchmakers (Richard).** Migration 041: `jobs.assigned_to` (first name), `assigned_by`, `assigned_at`; app_settings `watchmakers` = Emmanuel, Jared (`src/watchmakers.js`). Service Manager: **Watchmaker** box in the SAV sheet's Job panel (saves at once, Undo) + coloured name tag in the job list. Watchmaker Bench and Jobs: one block per watchmaker in their colour (Emmanuel blue, Jared plum, Unassigned grey; never red/green), "Show: All watchmakers / Emmanuel / Jared / Unassigned" kept on the device (no individual watchmaker sign-in yet); job page shows the name. |
| 2026-11-28 | **Chain of service (Richard).** Migration 042: `jobs.assessed_at`, `assessed_by`. `jobStage()` (rules.js) decides who has the job: To assign → With the watchmaker (assessment) → Estimate to prepare / waiting for the client / confirmation to send → With the watchmaker (repair) → Service manager (call, pickup, invoice). Watchmaker: **Send to service manager** (after Parts, prompts must be answered) and **Service done** (after timing + QC) (`Handoff.jsx`); the Service Manager checklist no longer shows on the watchmaker's Finish step. Service Manager dashboard: To assign, With the watchmakers, Estimates to prepare (only once sent). "Now:" line on every job, stage in the job list. **Delete intake** button at the top of every job, Service Manager only (same warning, restorable). |
| 2026-11-28 | **Client name for watchmakers + side-by-side screens (Richard).** Changes Dylan's 2026-11-09 rule "watchmakers never see client details": watchmakers now see the **client's name only** (migration 043: `job_client_names(job_ids)`, Admin + Watchmaker, security definer; job_clients table policies unchanged, so address/phone/email stay hidden). `loadJobs({ names })`, `loadJob` add `client_name`. Watchmaker Jobs and Bench: watchmakers side by side (one column each in their colour, stages inside), each job a card (`JobCard.jsx`: job # · client, watch · •••serial, service, to-confirm tag, ETA / next step); columns stack on narrow screens. Job page header shows the client name. Dylan to be told. |
| 2026-11-28 | **Intake parts suggestions (Richard).** Typing in a Parts and costs row suggests (1) **JVA services** from the SAV list with JVA's customer prices (part replacements/repairs with their part details, e.g. "Crystal Replacement – Sapphire crystal …" $200) and (2) **parts for this watch** once the model number is in Timepiece Information: migration 044 `intake_part_suggestions(ref, calibres)` (security definer, Admin/Sales/Watchmaker) returns part #, name and **retail only, never cost**; matching = part.fits has the reference digits or part.cal is one of the model's calibres (§5). Tap fills part + price, both editable (`PartRow.jsx`). Data note: only ~60 case/bracelet parts are linked to models yet and none has a retail price, so parts for a watch are mostly movement parts until fits/retail are filled. |
| 2026-11-28 | **CTR kit editable on the job (Richard).** Parts step: the kit list is open by default; every kit line (and every added line) has a **quantity box** and **Remove**; removed kit parts are listed under "Removed from the CTR kit" with **Put back**. A quantity change = remove + add again (stock returned / taken and logged as usual). The kit now loads automatically only the first time (never again once its parts were removed). No database change (`remove_job_part` / `add_job_part`). |
| 2026-11-28 | Bench search (Richard): search box top right of the Bench (client name, job #, serial, model number or name, watchmaker); typing shows matching job cards from every stage and watchmaker in place of the columns; clearing brings the columns back. |
| 2026-11-28 | Watchmaker job page (Richard): **Next: … →** is a big solid button, shown twice: on the right of the "Now:" line at the top and at the bottom of each step. |
| 2026-11-28 | Watchmaker Jobs tab heading (Richard): "Rolex Service Overview" (was "Repair jobs"). |
| 2026-11-28 | **WSR check = Service Manager; prompts, parts and timing = watchmaker (Richard).** Service Manager job sheet: only the **WSR serial number check** button, plus a summary line "Watchmaker to confirm: N …"; Dashboard card "WSR serial check". Intake conditions and client requests are answered only on the watchmaker's job page (no WSR button there; a note says the Service Manager does it). Parts and Timing analysis are view-only for the Service Manager (no quantity, Remove, + Add, Enter timing). `benchPrompts()` (rules.js) = the watchmaker's prompts without WSR, used for "to confirm" counts and Send to service manager; `openPrompts()` still includes WSR and still gates leaving Estimate. |
| 2026-11-28 | **Rolex Service Overview report (Richard).** "Send to service manager" now makes the **Rolex Service Overview** PDF like JVA's sample (`src/docs/serviceOverview.js`: Intake, Watch details, Service required by component with status and part # / retail, Watch analysis with notes, Parts beyond the CTR kit + kit line, Service checklist, After service + remarks). send-doc v29 `{ to: "service_overview" }` (Admin or Watchmaker) files it on the job's Documents (kind other, label "Rolex Service Overview", client data: Admin/Sales only) and emails it to the service manager: subject "DO NOT REPLY – Rolex Service Overview, <job #>, <client>, <M ref + model>, <date>", same signature as the intake emails (`serviceOverviewMail` in _shared/intakeMail.ts). **Timing & QC stays locked** (Next button and step) until the assessment is sent. No database change. |
| 2026-11-28 | Service Manager job sheet (Richard): **one Watch section**: the SAV watch fields and the former "More watch details" merged, each field once (model number, model name, serial, calibre, Era/CTR, movement #, movement serial, accessories, dial description / ref / serial, bracelet description / reference / links, clasp code, WSC #, MRWS #, Rolex service # Toronto), then the 4-line watch description and the service / WSR line. "More watch details" removed from Workshop and records. Rolex Service Overview tested live on TEST job 125858 (filed + emailed). |
| 2026-11-28 | **Rolex Service Overview PDF matched to JVA's sample (Richard).** Measured from the sample: margins 33.7/578.2, title 17.25 pt, green #0f5132 headings + rule, dark letter-spaced labels with #e6e2da underlines, #d9d5cc table grid, #f4f2ee header rows with grey #6b6f6c headings, Service required as two side-by-side tables, analysis items bold (grey when nothing noted) with italic notes, MRWS tick boxes, After service on its own page left blank for after the repair, rounded remarks box. |
| 2026-11-28 | **Watch section shared (Richard):** `WatchFields.jsx` is the same Watch section on the Service Manager's job sheet and at the top of the watchmaker's Overview step (above Service, price and timing); both save to the same job, so edits show on both sides. Watchmaker Records step now holds the documents only. On the job sheet, **WSR serial number check** and **Watch validation** sit right under Watch. |
| 2026-11-28 | Service Manager job sheet (Richard): **Watch validation** panel removed (WSC #, MRWS #, bracelet reference are in the Watch section). It still shows only on a job with a provisional P… number, the one place to enter the real job number. |
| 2026-11-28 | **Suggested parts for the watch (Richard).** Parts step (watchmaker): "Suggested for this watch" list, parts used before on other jobs with the same reference first (★ used N×, `partsUsedOnModel`), then parts linked to the model (fits) or its calibre (§5 rule), each with Add (opens the usual add form: billable for case/bracelet/display, In CTR for movement). Grows by itself (parts used on a job are linked to its model). The CTR kit still loads only for CTR jobs; calibres with no list or linked parts (e.g. 7135) show nothing until parts are linked. No database change. |
| 2026-11-28 | Watchmaker job page (Richard): **Service overview** moved from Overview to **Assess**, above Necessary and optional work (Assess: prompts → Watch analysis → Service overview → Necessary and optional work). Overview = Watch + Service, price and timing. |
| 2026-11-28 | Rolex Service Overview PDF (Richard): **Parts lists every part on the job**, one row each (CTR kit lines first, then parts the watchmaker added; remarks = part name · type · condition/required for billable · reason · short), each with an empty MRWS box. **Service checklist boxes all empty** (ticked by hand). A section heading is never left alone at the foot of a page; After service follows the checklist when there is room. |
| 2026-11-28 | Watchmaker (Richard): **Send to service manager** and **Service done** buttons made big (52 px, 17 pt bold), like the Next button. |
| 2026-11-28 | Watch section (Richard): Movement # removed from the section (Calibre takes its place; the stored value is kept); Dial ref # now before Dial description, Bracelet reference before Bracelet description. Same on the Service Manager's sheet and the watchmaker's Overview. |
| 2026-11-28 | Watch analysis (Richard): **Notes** under the finding chips, one box per confirmed finding (saved on leaving the box to `job_conditions.note`); printed in italics under the item on the Rolex Service Overview. Service Manager sees them read-only. No database change. |
| 2026-11-28 | **Parts not in the list (Richard).** Migration 045: `job_part_requests` (job, part #, name, qty, who/when, state open/cancelled/noted, received_at/qty/part_id), `norm_rmc()`, trigger on `log`: a Received row whose part # matches (packaging codes, case and dashes ignored) marks open requests received. Watchmaker: box at the bottom of the Parts step (Part #, Name, Qty, + Add row, Request parts; a part # already in the list is refused with "use + Add → Search"). Service Manager: dashboard card **Requested parts received** and "Received" tag on the job until **✓ Noted**. Requests print in the Rolex Service Overview's Parts table. |
| 2026-11-28 | Timing analysis (Richard): positions in the order **Crown down, Crown left, Crown up**, Dial up, Dial down (sheets saved before are re-ordered when opened or printed: `normSheet`, sheet `v: 2`); **1st criterion** and **2nd criterion** on their own lines, each with a box the watchmaker fills (calculated value shown until typed); **Actual daily rate (average difference)** is a row under day 3 with a box and a fixed "s/d"; **day 4** on its own below with date, time, a blank Position box and a box with a fixed "hr". No database change. |
| 2026-11-28 | Timing analysis (Richard): 4-day observation day 1 = **Crown left / 24 hr**, day 3 = **Dial up / 24 hr** (were Dial up / Crown up; labels only, earlier sheets show the new labels); **date and time boxes** under Actual daily rate (`sheet.dailyAt`), printed beside it. |
| 2026-11-28 | Timing analysis (Richard): day 4 Position is the fixed label **Power Reserve** (was a blank box). |
| 2026-11-28 | Timing analysis (Richard): amplitude boxes only at Crown down (24 hr and 0 hr) and Dial up (0 hr); the others removed (`AMP24`, `AMP0`), also left blank on the printed sheet. |
| 2026-11-28 | Timing analysis (Richard): Actual daily rate on one row like the paper form: date, time, "Actual daily rate: (average difference)" under Position, wide s/d box across State and Difference. |
| 2026-11-28 | Timing analysis (Richard): Actual daily rate row = label + s/d box under Difference only (date and time boxes removed from it); day 4 Power Reserve stays below on its own. |
| 2026-11-28 | Timing analysis (Richard): the hr box (day 4) lines up with the State boxes and the s/d box with the Difference boxes (same width). |
| 2026-11-28 | Bigger tabs and buttons for the Service Manager and watchmakers (Richard): main tabs 46 px / 16 pt, buttons 42 px / 15 pt, SAV job tabs 50 px, watchmaker step tabs 52 px, Next 52 px, handoff buttons 56 px (`.staff` on the app shell, styles.css). Sales intake unchanged. |
| 2026-11-28 | "← Jobs" back button on the job page (Richard): solid blue (#2f6f9f, white text, bold, 46 px) so it stands out. |
| 2026-11-28 | Bench and watchmaker Jobs (Richard): the filters (Show: All watchmakers / Emmanuel / Jared / Unassigned; In progress / Finished / All) made bigger (46 px, 16 pt bold, thicker outline). |
| 2026-11-28 | **Reorder list (Richard):** search box (part #, description, category, calibre, "class A"); **Order** editable by the Service Manager. Migration 046: `parts.order_qty` (+ `order_qty_by/at`) overrides the suggested number for everyone, in the totals and the Excel export ("Order qty" + "Suggested qty"); "edited · suggested N · Reset"; Undo on each change; cleared automatically when the part is received (trigger on `log` type Received). |
| 2026-11-28 | Models tab (Richard): references shown with the Rolex **M** in front (M14000, M126610LN); stored as before without it; search finds them with or without the M. |
| 2026-11-28 | Service Manager Dashboard "To do now" (Richard): one column per watchmaker in their colour (Unassigned last), one card per job listing all its tasks; **Urgent** (overdue: warn colour, card tinted) first, then **Needs attention** (due within 12 h, parts short, requested parts received: gold), then the rest; legend with counts (`TodoByWatchmaker` in TodoPanel.jsx). The bucket list stays for the Jobs page. |
| 2026-11-28 | **Job statuses (Richard).** Migration 047, list now A–Z: Approved, Cancelled, Completed, Declined Service, Estimate Sent to Client, Final Checks, In Service, In Service - Waiting for Parts, Intake, Picked up, Polishing, Ready for Pickup, Sent to Rolex, Timekeeping. Similar old names renamed (jobs follow): Estimate → **Intake**, Waiting on parts → In Service - Waiting for Parts, On deck → In Service, Sent to Toronto → Sent to Rolex, Done → Completed, Ready for pickup → Ready for Pickup. "Estimate stage" = Intake or Estimate Sent to Client (`PRE` / `isPre` in rules.js): prompts must be answered to leave it; stock comes off when a job leaves it for anything but Declined Service or Cancelled (`take_job_stock` updated; `mark_picked_up` uses Ready for Pickup). New jobs start at Intake. Status history keeps the old names. |
| 2026-11-28 | **Inventory tab (Richard)**, Service Manager, right of Jobs (`src/parts/InventoryView.jsx`): **Levels** (stock, min, level, location; search, category, In stock / Low / Not counted / All), **Costs** (unit cost, retail, value at cost, cost source, total), **Report** (totals + "Download inventory report (Excel)", every part or in-stock only, all fields), **Job needs** (parts on open jobs against stock; estimate-stage demand vs stock; short lines with Add to Reorder / Take from stock; parts requested that aren't in the list), **To pick** (stock handed to jobs, ✓ Picked tick, picked in the last 7 days). Migration 048: `job_parts.received_at/received_qty`; a delivery line that adds stock (`receipt_lines.stocked`) is **handed automatically to jobs short of that part** (matching MRWS # first, then oldest intake; approved jobs only) via `_consume_line`, flagged "to pick"; `fill_short_line()` (Take from stock); `pick_job_part()` sets `picked_at/by` and moves a job from In Service - Waiting for Parts to In Service when nothing is left short or to pick. Watchmaker and job Parts lists show gold **✓ Received · to pick / ✓ Picked** (no green, §8); job cards show "N received · to pick" / "✓ Parts received"; dashboard card "Parts to pick". **Replaces Dylan's 2026-11-12 "no pick ticks" decision (Richard's decision, Dylan to be told).** |
| 2026-11-28 | Inventory → Job needs (Richard): a **Picked** tick beside every part whose stock was taken (kit and added parts, not only received ones); ticked parts show gold **✓ Picked** on the watchmaker's and the job's Parts list. Untick to undo. |
| 2026-11-28 | Inventory → Job needs and To pick (Richard): one block per watchmaker in their colour (Unassigned last), jobs oldest intake first, and a search box on each (job #, client, watch, watchmaker, part # or name). |
| 2026-11-28 | Watchmaker Parts step (Richard): a **Picked** checkbox on every part taken from stock (kit and added); ticking it sets the same `picked_at` as Inventory → Job needs, so the Service Manager sees it checked and "✓ Picked" (and the other way round). Service Manager's job page shows the ticks read-only. |
| 2026-11-28 | Service Manager job page, Parts (Richard): **Remove** button on every part line (kit and added) like the watchmaker's; stock goes back as usual (`remove_job_part`, Admin allowed). Quantities, + Add and Picked stay the watchmaker's. |
| 2026-11-28 | Picked by (Richard): migration 049 `job_parts.picked_by_name`; `pick_job_part` records the job's assigned watchmaker when a watchmaker ticks ("go by the watchmaker who did the job") and **Richard** when the Service Manager ticks. Shown as "✓ Picked · Emmanuel" / "✓ Picked · Richard" on the job's Parts list and in Inventory. Parts picked before this show no name. |
| 2026-12-01 | Watch analysis (Richard): **Other** chip after the parts list: type the part of the watch and its condition, then **Add** (saved as a confirmed bench finding, like the chips). When a part is chosen, an "Other condition" box + **Add** sits after its condition chips. Typed findings print on the estimate wording, get a Notes box, and get their own rows in the Rolex Service Overview's Watch analysis. No database change. |
| 2026-12-01 | Job Parts (Richard): the add button is now **+ Add parts** and the Service Manager has it too (same In CTR / Upgrades / Billable / Search all; `add_job_part` already allowed Admin). Quantities and Picked stay the watchmaker's. |
| 2026-12-01 | Rolex Service Overview PDF, Parts table (Richard): columns #, Rolex part #, Qty., Remarks (part name · type), Requests (billable condition + Required/Optional, reason, "N short · order", "Not in parts list: to order / received"), MRWS box; JVA # column removed. |
| 2026-12-01 | Rolex Service Overview Parts table (Richard): **Requests column left blank**; all comments (part name, type, billable condition + Required/Optional, reason, short, not in parts list) go under Remarks. |
| 2026-12-01 | **Service Manager overrides on estimate lines (Richard).** Migration 050: `jobs.line_overrides` (jsonb by line key). On the SAV sheet every Necessary works / Options line, including the watchmaker's parts and the overhaul, refinish and Vintage fee lines, has **↓ Option / ↑ Necessary** (move) and **×** (delete) until the decision is recorded. A deleted part line leaves the estimate and documents only: the part stays on the job, stock unchanged (Richard: "Off estimate only"); deleted lines are listed under Necessary works as "Removed from the estimate" with **Put back**. Lines the Service Manager moves to Options don't need a backing finding. Applied in `documentLines()` (src/docs/lines.js), so the watchmaker's assessment and all documents follow. |
| 2026-12-01 | Options OK ticks (Richard): a ticked option was only kept on screen until **Record decision**, so the Confirmation and Invoice left it out. Ticks are now saved on the job at once (`line_overrides[key].ok`) and, until the decision is recorded, ticked options count as accepted on the Confirmation and Invoice (`decidedLines`). Moving a line (↓ Option / ↑ Necessary) is now stored as an override for typed lines too (the database refused unbacked typed options). |
| 2026-12-01 | Service Manager Jobs list (Richard): status filter starts on **All statuses**, and every click on the Jobs tab resets it to All statuses and returns to the list. Watchmakers unchanged. |
| 2026-12-01 | Confirmation and Invoice (Richard): accepted (ticked) options print after the necessary works under a bold **Options** heading (Accepted Works / Services Provided); Shipping stays last on the invoice. No heading when no option is ticked. |
| 2026-12-01 | Confirmation (Richard): "Delivery mode" line removed (page 2 shows Service Lead Time, then Notes). |
