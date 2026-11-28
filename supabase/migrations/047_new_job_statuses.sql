-- 047: new job status list (Richard, 2026-11-28). Similar old names are renamed to Richard's wording (jobs follow through
-- "on update cascade"); nothing is deleted. The status history (job_status_log) keeps the names used at the time.
--   Estimate → Intake · Waiting on parts → In Service - Waiting for Parts · On deck → In Service · Sent to Toronto → Sent to Rolex
--   Done → Completed · Ready for pickup → Ready for Pickup
--   New: Estimate Sent to Client, Approved, Declined Service, Final Checks. Kept: Polishing, Timekeeping, Picked up, Cancelled.
-- ord = alphabetical, so every status drop-down lists them A–Z.
-- The stock rule is replaced first, so renaming Estimate → Intake does not take any stock.
-- Stock comes off when the job leaves the estimate stage (Intake / Estimate Sent to Client) for anything but
-- Declined Service or Cancelled.
create or replace function public.take_job_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare l uuid;
begin
  if old.status in ('Intake', 'Estimate Sent to Client') and new.status not in ('Intake', 'Estimate Sent to Client', 'Declined Service', 'Cancelled')
     and new.stock_taken_at is null then
    for l in select id from public.job_parts where job_id = new.id and state = 'active' and consumed_qty < qty loop
      perform public._consume_line(l);
    end loop;
    update public.jobs set stock_taken_at = now() where id = new.id;
  end if;
  return null;
end $$;

create or replace function public.mark_picked_up(p_job uuid, p_checklist jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare j public.jobs;
begin
  if public.app_role() not in ('admin', 'sales') then raise exception 'Only Sales or Admin hand watches back'; end if;
  select * into j from public.jobs where id = p_job for update;
  if not found or j.status <> 'Ready for Pickup' then raise exception 'This watch is not ready for pickup'; end if;
  if coalesce((p_checklist->>'id_checked')::boolean, false) is not true then raise exception 'Check the client''s government photo ID first'; end if;
  update public.jobs set status = 'Picked up', picked_up_at = now(), picked_up_by = auth.uid(), pickup_checklist = p_checklist where id = p_job;
end $$;

update public.job_statuses set name = 'Intake' where name = 'Estimate';
update public.job_statuses set name = 'In Service - Waiting for Parts' where name = 'Waiting on parts';
update public.job_statuses set name = 'In Service' where name = 'On deck';
update public.job_statuses set name = 'Sent to Rolex' where name = 'Sent to Toronto';
update public.job_statuses set name = 'Completed' where name = 'Done';
update public.job_statuses set name = 'Ready for Pickup' where name = 'Ready for pickup';
insert into public.job_statuses (name, ord, kind) values
  ('Estimate Sent to Client', 0, 'open'), ('Approved', 0, 'open'), ('Declined Service', 0, 'open'), ('Final Checks', 0, 'open')
on conflict (name) do nothing;
update public.job_statuses s set ord = x.rn * 10
  from (select name, row_number() over (order by lower(name)) rn from public.job_statuses) x where x.name = s.name;

alter table public.jobs alter column status set default 'Intake';
