-- Model Description (Richard, 2026-12-03): a free-text box in the Watch section, between Model name and Serial #,
-- on the Service Manager's job sheet and the watchmaker's Overview. Screen only, not printed on documents.
-- Column only: existing job policies already let Admin and Watchmaker update jobs.
alter table public.jobs add column if not exists model_description text;
