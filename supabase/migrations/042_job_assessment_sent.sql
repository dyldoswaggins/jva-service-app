-- 042: chain of service (Richard, 2026-11-28). The watchmaker sends the finished assessment (prompts answered, parts and
-- work chosen) to the service manager, who then prepares the estimate. Adds columns only.
alter table public.jobs
  add column if not exists assessed_at timestamptz,
  add column if not exists assessed_by uuid;
