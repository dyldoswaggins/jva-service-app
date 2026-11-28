-- 048: Inventory tab — received stock paired to jobs automatically, then picked (Richard, 2026-11-28).
-- Replaces Dylan's 2026-11-12 decision to have no pick ticks (Richard's decision, Dylan to be told).
-- job_parts.received_at / received_qty: units that arrived on a delivery and were handed to this job line (it was short).
-- job_parts.picked_at / picked_by (columns from 025): the part was taken out and put with the watch.
alter table public.job_parts add column if not exists received_at timestamptz;
alter table public.job_parts add column if not exists received_qty integer;

-- Hand stock of one part to the jobs short of it: first the job whose MRWS # matches the delivery line, then the oldest job.
-- Only jobs past the estimate stage (stock already taken), not deleted, cancelled or declined.
create or replace function public._fill_short_lines(p_part text, p_mrws text) returns integer
language plpgsql security definer set search_path = public as $$
declare r record; v_take integer; v_total integer := 0;
begin
  for r in
    select l.id from public.job_parts l join public.jobs j on j.id = l.job_id
    where l.part_id = p_part and l.state = 'active' and l.short_qty > 0 and j.stock_taken_at is not null
      and j.deleted_at is null and j.status not in ('Cancelled', 'Declined Service', 'Picked up')
    order by (nullif(p_mrws, '') is not null and j.mrws_ref = p_mrws) desc, j.intake_at, l.at
  loop
    exit when coalesce((select qty from public.parts where id = p_part), 0) <= 0;
    v_take := public._consume_line(r.id);
    if v_take > 0 then
      update public.job_parts set received_at = now(), received_qty = coalesce(received_qty, 0) + v_take, picked_at = null, picked_by = null
       where id = r.id;
      v_total := v_total + v_take;
    end if;
  end loop;
  return v_total;
end $$;

-- A delivery line that added stock → pair it with waiting jobs at once
create or replace function public.receipt_line_fills_jobs() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.stocked and new.part_id is not null then perform public._fill_short_lines(new.part_id, new.mrws_ref); end if;
  return new;
end $$;
create trigger receipt_lines_fill_jobs after insert on public.receipt_lines for each row execute function public.receipt_line_fills_jobs();

-- "Take from stock" on Inventory → Job needs (stock that came in another way, e.g. a count)
create or replace function public.fill_short_line(p_line uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare v_take integer;
begin
  if public.app_role() <> 'admin' then raise exception 'Only the Service Manager can hand stock to a job'; end if;
  v_take := public._consume_line(p_line);
  if v_take > 0 then
    update public.job_parts set received_at = now(), received_qty = coalesce(received_qty, 0) + v_take, picked_at = null, picked_by = null where id = p_line;
  end if;
  return v_take;
end $$;

-- Picked tick. When nothing is left to receive or pick on the job and it is "In Service - Waiting for Parts", it moves to
-- "In Service". Returns the job's status.
create or replace function public.pick_job_part(p_line uuid, p_on boolean) returns text
language plpgsql security definer set search_path = public as $$
declare v_job uuid; v_status text;
begin
  if public.app_role() not in ('admin', 'watchmaker') then raise exception 'Only the Service Manager or a watchmaker can pick parts'; end if;
  update public.job_parts set picked_at = case when p_on then now() end, picked_by = case when p_on then auth.uid() end
   where id = p_line returning job_id into v_job;
  if v_job is null then raise exception 'Part line not found'; end if;
  select status into v_status from public.jobs where id = v_job;
  if p_on and v_status = 'In Service - Waiting for Parts' and not exists (
       select 1 from public.job_parts where job_id = v_job and state = 'active' and (short_qty > 0 or (received_at is not null and picked_at is null))) then
    update public.jobs set status = 'In Service' where id = v_job;
    v_status := 'In Service';
  end if;
  return v_status;
end $$;

grant execute on function public.fill_short_line(uuid) to authenticated, anon;
grant execute on function public.pick_job_part(uuid, boolean) to authenticated, anon;
revoke execute on function public._fill_short_lines(text, text) from public, anon, authenticated;
