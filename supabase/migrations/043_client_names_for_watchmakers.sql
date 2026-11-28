-- 043: watchmakers see the client's name next to the job number (Richard, 2026-11-28; changes Dylan's 2026-11-09 rule that
-- watchmakers never see client details). Only the name: address, phone and email stay Admin / Sales only (job_clients RLS
-- unchanged). Read through this function, never the table.
create or replace function public.job_client_names(p_job_ids uuid[])
returns table (job_id uuid, name text)
language sql
stable
security definer
set search_path = public
as $$
  select c.job_id, c.name
  from public.job_clients c
  where c.job_id = any (p_job_ids)
    and public.app_role() in ('admin', 'watchmaker')
$$;

revoke all on function public.job_client_names(uuid[]) from public;
grant execute on function public.job_client_names(uuid[]) to anon, authenticated;
