// Supabase Edge Function "send-doc": email a job document (receipt, estimate, invoice…) from the parts
// Gmail account to the watch service manager. Admin + Sales only (documents can hold client details).
// Also { doc_ids, to: "signed_copies" }: the intake paperwork to the client, the associate who took the watch in and the service
// manager (Richard, 2026-11-27). pending: true = forms waiting for the client's online signature: associate + service manager only.
// Secrets: GMAIL_USER (the Gmail address), GMAIL_APP_PASSWORD (16-char app password),
//          SERVICE_MANAGER_EMAIL (where documents go).
import nodemailer from "npm:nodemailer@6";
import { createClient } from "npm:@supabase/supabase-js@2";
import { consignmentMail, intakeClientMail, intakeStaffMail, serviceOverviewMail } from "../_shared/intakeMail.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const svc = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-app-role" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const KIND = { vintage_fee: "Vintage Analysis Fee form", immediate_proceed: "Rolex Immediate Proceed", receipt: "Receipt", estimate: "Estimate", confirmation: "Confirmation", invoice: "Invoice", other: "Document" } as Record<string, string>;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    const { doc_id, doc_ids, to: target, pending } = body;
    const toClient = target === "client"; // the client's own copy (email given at intake), else the service manager

    // Act as the signed-in person: RLS decides whether they may see this document
    const auth = req.headers.get("Authorization") || "";
    const user = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { ...(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth) ? { Authorization: auth } : {}), "x-app-role": req.headers.get("x-app-role") || "" } } });
    const { data: role } = await user.rpc("app_role");

    // { to: "service_overview", job_id, pdf (base64), file_name, submitted_by } (Admin or Watchmaker, Richard 2026-11-28): the watchmaker's
    // Rolex Service Overview, made in the browser when the assessment is sent. Filed on the job's Documents (client data: Admin /
    // Sales only, so the watchmaker can't open it afterwards) and emailed to the service manager.
    if (target === "service_overview") {
      if (!["admin", "watchmaker"].includes(role)) return json({ error: "Only a watchmaker or Admin can send the service overview" }, 403);
      const { job_id, pdf, file_name, submitted_by } = body;
      if (!job_id || typeof pdf !== "string" || pdf.length > 8_000_000) return json({ error: "Missing report" }, 400);
      const { data: job } = await svc.from("jobs").select("id, edge_no, watch_ref, watch_name, intake_at").eq("id", job_id).single();
      if (!job) return json({ error: "Job not found" }, 404);
      const { data: c } = await svc.from("job_clients").select("name").eq("job_id", job_id).maybeSingle();
      const bytes = Uint8Array.from(atob(pdf), ch => ch.charCodeAt(0));
      const name = String(file_name || `JVA-${job.edge_no}-Rolex-Service-Overview.pdf`).replace(/[^\w.-]/g, "_");
      const path = `${job_id}/${Date.now()}-${name}`;
      const up = await svc.storage.from("job-docs").upload(path, bytes, { contentType: "application/pdf" });
      if (up.error) return json({ error: up.error.message }, 500);
      const { data: who } = await user.auth.getUser();
      const { data: doc, error: insErr } = await svc.from("job_docs").insert({ job_id, kind: "other", label: "Rolex Service Overview", file_path: path, file_name: name,
        content_type: "application/pdf", has_client_data: true, by_user: who?.user?.id ?? null }).select("id").single();
      if (insErr) return json({ error: insErr.message }, 500);
      const gmail = Deno.env.get("GMAIL_USER"), pass = Deno.env.get("GMAIL_APP_PASSWORD"), mgr = (Deno.env.get("SERVICE_MANAGER_EMAIL") || "").trim();
      if (!gmail || !pass || !mgr) return json({ ok: true, doc_id: doc.id, emailed: false, error: "Filed under Documents; email isn't connected yet" });
      const m = await serviceOverviewMail({ job, clientName: c?.name || "", submittedBy: submitted_by || "" });
      const transport = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: gmail, pass } });
      await transport.sendMail({ from: `"J. Vair Timepiece Service Department" <${gmail}>`, to: mgr, subject: m.subject, text: m.text, html: m.html,
        attachments: [{ filename: name, content: bytes, contentType: "application/pdf" }, ...m.inline] });
      await svc.from("job_docs").update({ emailed_at: new Date().toISOString(), emailed_to: mgr, emailed_by: who?.user?.id ?? null }).eq("id", doc.id);
      return json({ ok: true, doc_id: doc.id, emailed: true });
    }

    if (!["admin", "sales"].includes(role)) return json({ error: "Only Admin or Sales can email documents" }, 403);

    // { to: "consignment", consignment_id, emails: [client, rep], files: [{ pdf (base64), file_name }] } (Admin or Sales, Richard
    // 2026-12-10): the Consignment Agreement and the Consignment Overview, made in the browser, as two separate PDF attachments, to the
    // client and the rep typed on the consignment. Sent date and addresses are recorded on the record. (Old form: email + pdf + file_name.)
    if (target === "consignment") {
      const { consignment_id } = body;
      const ok = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
      const emails = (Array.isArray(body.emails) ? body.emails : [body.email]).map((e: unknown) => String(e || "").trim()).filter(Boolean);
      if (!emails.length || emails.length > 4 || !emails.every(ok)) return json({ error: "Check the email addresses" }, 400);
      const files = Array.isArray(body.files) ? body.files : [{ pdf: body.pdf, file_name: body.file_name }];
      if (!files.length || files.length > 4 || files.some((f: any) => typeof f?.pdf !== "string" || !f.pdf || f.pdf.length > 8_000_000)) return json({ error: "Missing PDF" }, 400);
      const { data: row } = await user.from("consignments").select("id, data").eq("id", consignment_id).maybeSingle();
      if (!row) return json({ error: "Consignment not found" }, 404);
      const gmail = Deno.env.get("GMAIL_USER"), pass = Deno.env.get("GMAIL_APP_PASSWORD");
      if (!gmail || !pass) return json({ error: "email isn't connected yet" }, 400);
      const attachments = files.map((f: any) => ({ filename: String(f.file_name || "JVA-Consignment.pdf").replace(/[^\w.-]/g, "_"),
        content: Uint8Array.from(atob(f.pdf), ch => ch.charCodeAt(0)), contentType: "application/pdf" }));
      const m = await consignmentMail({ d: row.data || {}, both: files.length > 1 });
      const transport = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: gmail, pass } });
      const sent: string[] = [], errors: string[] = [];
      for (const to of emails) {
        try { await transport.sendMail({ from: `"J. Vair Anderson Jewellers" <${gmail}>`, to, subject: m.subject, text: m.text, html: m.html, attachments: [...attachments, ...m.inline] }); sent.push(to) }
        catch (e) { errors.push(`${to}: ${(e as Error).message}`) }
      }
      if (!sent.length) return json({ error: errors.join("; ") || "Not sent" }, 500);
      const at = new Date().toISOString();
      await svc.from("consignments").update({ emailed_at: at, emailed_to: sent.join(", ") }).eq("id", row.id);
      return json({ ok: true, to: sent, errors, emailed_at: at });
    }

    // { to: "check" } (Admin): which email settings are filled in — yes/no only, never the values; sends nothing (Richard, 2026-11-27)
    if (target === "check") {
      if (role !== "admin") return json({ error: "Admin only" }, 403);
      const has = (k: string) => !!(Deno.env.get(k) || "").trim();
      const mgr = Deno.env.get("SERVICE_MANAGER_EMAIL") || "";
      return json({ GMAIL_USER: has("GMAIL_USER"), GMAIL_APP_PASSWORD: has("GMAIL_APP_PASSWORD"), SERVICE_MANAGER_EMAIL: has("SERVICE_MANAGER_EMAIL"),
        manager_looks_valid: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mgr) });
    }
    // { to: "test" } (Admin): one plain test email to the service manager, no attachments or client data (Richard, 2026-11-27)
    if (target === "test") {
      if (role !== "admin") return json({ error: "Admin only" }, 403);
      const gmail = Deno.env.get("GMAIL_USER"), pass = Deno.env.get("GMAIL_APP_PASSWORD"), mgr = (Deno.env.get("SERVICE_MANAGER_EMAIL") || "").trim();
      if (!gmail || !pass || !mgr) return json({ error: "email isn't connected yet" }, 400);
      const transport = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: gmail, pass } });
      // A sample of the intake email (made-up job, no client data, no attachments)
      const sm = await intakeStaffMail({ job: { edge_no: "000000", watch_ref: "126610LN", watch_name: "Submariner Date" }, clientName: "Sample Client",
        forms: ["Receipt", "Rolex Immediate Proceed"], takenBy: "Sample Advisor", extra: "TEST EMAIL: a sample of the intake email format. No real job." });
      await transport.sendMail({ from: `"J. Vair Timepiece Service Department" <${gmail}>`, to: mgr, subject: `TEST: ${sm.subject}`, text: sm.text, html: sm.html, attachments: sm.inline });
      // …and samples of the two client emails, so they can be checked before a client receives one
      const sample = { edge_no: "000000", watch_ref: "126610LN", watch_name: "Submariner Date", classification: "Modern", service_type: "CTR" };
      for (const kind of ["signed", "sign"] as const) {
        const cm = await intakeClientMail({ job: sample, clientName: "Sample Client", forms: ["Receipt", "Rolex Immediate Proceed"], kind,
          link: "https://watchservicejva.netlify.app/", expires: new Date(Date.now() + 30 * 864e5) });
        await transport.sendMail({ from: `"J. Vair Timepiece Service Department" <${gmail}>`, to: mgr, subject: `TEST: ${cm.subject}`, text: cm.text, html: cm.html, attachments: cm.inline });
      }
      return json({ ok: true, sent: true });
    }

    // ---- signed intake paperwork: one email with every form, to the client and to the associate who took the watch in
    //      (Richard, 2026-11-25). { doc_ids: [...], to: "signed_copies" }. The associate's address is always @jvairanderson.com (migration 035).
    if (target === "signed_copies") {
      if (!Array.isArray(doc_ids) || !doc_ids.length || doc_ids.length > 6) return json({ error: "Missing documents" }, 400);
      const { data: docs } = await user.from("job_docs").select("*").in("id", doc_ids);
      if (!docs?.length || docs.length !== doc_ids.length || new Set(docs.map((d: any) => d.job_id)).size !== 1) return json({ error: "Documents not found" }, 404);
      const jobId = docs[0].job_id;
      const [{ data: job }, { data: c }] = await Promise.all([
        svc.from("jobs").select("edge_no, watch_ref, watch_name, classification, service_type, intake_at, intake_staff_name, intake_staff_email").eq("id", jobId).single(),
        svc.from("job_clients").select("name, email").eq("job_id", jobId).maybeSingle(),
      ]);
      const gmail = Deno.env.get("GMAIL_USER"), pass = Deno.env.get("GMAIL_APP_PASSWORD");
      if (!gmail || !pass) return json({ error: "email isn't connected yet" }, 400);
      const attachments = [];
      for (const d of docs) {
        const { data: file } = await svc.storage.from("job-docs").download(d.file_path);
        if (!file) return json({ error: "A file could not be opened" }, 500);
        attachments.push({ filename: d.file_name, content: new Uint8Array(await file.arrayBuffer()), contentType: "application/pdf" });
      }
      const transport = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: gmail, pass } });
      const watch = [job.watch_ref && `M${String(job.watch_ref).replace(/^M/i, "")}`, "Rolex", String(job.watch_name || "").replace(/^rolex\s+/i, "")].filter(Boolean).join(" ");
      const list = docs.map((d: any) => KIND[d.kind] || "Document").join(", ");
      const out: Record<string, string | null> = { client: null, staff: null, manager: null };
      const errors: string[] = [];
      const ok = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e || "");
      if (!pending && ok(c?.email)) {
        try {
          // Client's signed copies: formal email approved by Richard (2026-11-27)
          const cm = await intakeClientMail({ job, clientName: c?.name || "", forms: docs.map((d: any) => KIND[d.kind] || "Document"), kind: "signed" });
          await transport.sendMail({ from: `"J. Vair Timepiece Service Department" <${gmail}>`, to: c!.email, subject: cm.subject, text: cm.text, html: cm.html,
            attachments: [...attachments, ...cm.inline] });
          out.client = c!.email;
        } catch (e) { errors.push(`client: ${(e as Error).message}`) }
      }
      // Sales advisor and service manager: "Signed Rolex Repair Intake, job, client, model, date" + forms + signature (Richard, 2026-11-27)
      const staffMail = await intakeStaffMail({ job, clientName: c?.name || "", forms: docs.map((d: any) => KIND[d.kind] || "Document"), pending: !!pending,
        takenBy: job.intake_staff_name || "", extra: pending ? `${c?.name || "The client"} has been emailed a link to sign; the signed copies follow once they sign.` : "" });
      const send = (to: string) => transport.sendMail({ from: `"J. Vair Timepiece Service Department" <${gmail}>`, to, subject: staffMail.subject,
        text: staffMail.text, html: staffMail.html, attachments: [...attachments, ...staffMail.inline] });
      if (/^[^@\s]+@jvairanderson\.com$/i.test(job.intake_staff_email || "")) {
        try { await send(job.intake_staff_email); out.staff = job.intake_staff_email } catch (e) { errors.push(`associate: ${(e as Error).message}`) }
      }
      const manager = Deno.env.get("SERVICE_MANAGER_EMAIL") || "";
      if (ok(manager)) {
        try { await send(manager); out.manager = manager } catch (e) { errors.push(`service manager: ${(e as Error).message}`) }
      }
      const { data: who } = await user.auth.getUser();
      if (out.client) for (const d of docs) await svc.from("job_docs").update({ emailed_at: new Date().toISOString(), emailed_to: out.client, emailed_by: who?.user?.id ?? null }).eq("id", d.id);
      return json({ ok: true, ...out, errors });
    }
    if (!doc_id) return json({ error: "Missing document" }, 400);
    const { data: doc, error } = await user.from("job_docs").select("*, jobs(edge_no, watch_ref, watch_name)").eq("id", doc_id).single();
    if (error || !doc) return json({ error: "Document not found" }, 404);
    const { data: who } = await user.auth.getUser();

    const gmail = Deno.env.get("GMAIL_USER"), pass = Deno.env.get("GMAIL_APP_PASSWORD");
    let to = Deno.env.get("SERVICE_MANAGER_EMAIL") || "";
    if (toClient) {
      const { data: c } = await svc.from("job_clients").select("email").eq("job_id", doc.job_id).maybeSingle();
      to = c?.email || "";
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return json({ error: "No client email on this job" }, 400);
    }
    if (!gmail || !pass || !to) return json({ error: "email isn't connected yet" }, 400);

    const { data: file, error: dlErr } = await svc.storage.from("job-docs").download(doc.file_path);
    if (dlErr || !file) return json({ error: "The file could not be opened" }, 500);

    const kind = KIND[doc.kind] || "Document";
    const job = doc.jobs || {};
    const transport = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: gmail, pass } });
    await transport.sendMail({
      from: `"J. Vair Anderson Watch Service" <${gmail}>`,
      to,
      subject: toClient ? `Your Rolex service ${kind.toLowerCase()} · J. Vair Anderson` : `${kind} ${job.edge_no || ""} ${[job.watch_ref, job.watch_name].filter(Boolean).join(" ")}`.trim(),
      text: toClient
        ? `Thank you for entrusting your Rolex to J. Vair Anderson.\n\nYour signed ${kind.toLowerCase()} is attached. Please bring it, with photo ID, when you collect your watch.\n\nJ. Vair Anderson · 409 – 3rd Street SW, Calgary · (403) 266-1669`
        : `${kind} for job ${job.edge_no} is attached.\n\nSent from the Watch Service app.`,
      attachments: [{ filename: doc.file_name, content: new Uint8Array(await file.arrayBuffer()), contentType: "application/pdf" }],
    });
    await svc.from("job_docs").update({ emailed_at: new Date().toISOString(), emailed_to: to, emailed_by: who?.user?.id ?? null }).eq("id", doc_id);
    return json({ ok: true, to });
  } catch (e) {
    const m = (e as Error).message || "";
    return json({ error: /auth|credential|535/i.test(m) ? "Gmail refused the sign-in. Check GMAIL_USER and the app password." : m }, 500);
  }
});
