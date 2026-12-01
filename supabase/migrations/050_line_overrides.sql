-- 050: Service Manager overrides on the estimate lines (Richard, 2026-12-01).
-- jobs.line_overrides = { "<line key>": { "hidden": true } | { "kind": "necessary" | "optional", "decision": "accepted" | "declined" } }
-- Line keys as in src/docs/lines.js: ctr, polish, vintage_fee, part:<job_parts.id>. A hidden part line is off the estimate
-- and documents only: the part stays on the job and its stock is unchanged (Richard: "Off estimate only").
alter table public.jobs add column if not exists line_overrides jsonb not null default '{}'::jsonb;
