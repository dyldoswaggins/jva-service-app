-- 049: who picked a part (Richard, 2026-11-28). No individual sign-in yet, so the name comes from the role that ticked:
-- a watchmaker's tick = the watchmaker the job is assigned to (Richard: "go by the watchmaker who did the job"),
-- a Service Manager's tick = "Richard" (Richard, 2026-11-28: the service manager). Shown next to "✓ Picked".
alter table public.job_parts add column if not exists picked_by_name text;

create or replace function public.pick_job_part(p_line uuid, p_on boolean) returns text
language plpgsql security definer set search_path = public as $$
declare v_job uuid; v_status text; v_role text := public.app_role(); v_name text;
begin
  if v_role not in ('admin', 'watchmaker') then raise exception 'Only the Service Manager or a watchmaker can pick parts'; end if;
  select j.id, case when v_role = 'admin' then 'Richard' else coalesce(nullif(j.assigned_to, ''), 'Watchmaker') end
    into v_job, v_name from public.job_parts l join public.jobs j on j.id = l.job_id where l.id = p_line;
  if v_job is null then raise exception 'Part line not found'; end if;
  update public.job_parts set picked_at = case when p_on then now() end, picked_by = case when p_on then auth.uid() end,
         picked_by_name = case when p_on then v_name end
   where id = p_line;
  select status into v_status from public.jobs where id = v_job;
  if p_on and v_status = 'In Service - Waiting for Parts' and not exists (
       select 1 from public.job_parts where job_id = v_job and state = 'active' and (short_qty > 0 or (received_at is not null and picked_at is null))) then
    update public.jobs set status = 'In Service' where id = v_job;
    v_status := 'In Service';
  end if;
  return v_status;
end $$;
