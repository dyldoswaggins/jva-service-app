-- 051: Service Manager's own wording for Customer Requests and Watch Analysis (Richard, 2026-12-01).
-- Empty (null) = the automatic wording built from the requests / confirmed conditions. When filled, it replaces that
-- wording on the Estimate and Confirmation. "Reset" on the job sheet sets it back to null.
alter table public.jobs add column if not exists requests_text text;
alter table public.jobs add column if not exists analysis_text text;
