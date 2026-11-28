-- 045: parts requested for a job that are not in the parts list (Richard, 2026-11-28)
-- The watchmaker types part #, name and qty on the job's Parts step. When an invoice or packing list later brings that
-- part # into stock (a log row of type Received), the request is marked received and the Service Manager is flagged.
-- Nothing is deleted: a request is cancelled (state) or noted by the Service Manager (state 'noted').

create table public.job_part_requests (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id),
  rmc text not null check (length(trim(rmc)) > 0),
  name text,
  qty integer not null default 1 check (qty > 0),
  state text not null default 'open' check (state in ('open', 'cancelled', 'noted')),
  by_user uuid,
  by_name text,
  at timestamptz not null default now(),
  received_at timestamptz,
  received_qty integer,
  received_part_id text,
  noted_at timestamptz,
  noted_by uuid
);
create index job_part_requests_job on public.job_part_requests (job_id);
alter table public.job_part_requests enable row level security;
create policy "staff reads part requests" on public.job_part_requests for select to authenticated, anon using (public.app_role() in ('admin', 'watchmaker'));
create policy "staff adds part requests" on public.job_part_requests for insert to authenticated, anon with check (public.app_role() in ('admin', 'watchmaker'));
create policy "staff updates part requests" on public.job_part_requests for update to authenticated, anon using (public.app_role() in ('admin', 'watchmaker'));
grant select, insert, update on public.job_part_requests to authenticated, anon;
create trigger job_part_requests_no_delete before delete on public.job_part_requests for each row execute function public.block_change();

-- Part # compared without packaging codes, case, dashes or spaces (B3135-5100-G100 = 3135-5100 = 3135 5100)
create or replace function public.norm_rmc(t text) returns text language sql immutable as $$
  select regexp_replace(upper(regexp_replace(regexp_replace(coalesce(t, ''), '^[BbVv](?=[0-9])', ''), '-[Gg][0-9]+$', '')), '[^A-Z0-9]', '', 'g')
$$;

-- Stock received → mark matching open requests as received
create or replace function public.mark_part_requests_received() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.type = 'Received' and coalesce(new.change, 0) > 0 and new.rmc is not null then
    update public.job_part_requests r
       set received_at = now(), received_qty = new.change, received_part_id = new.part_id
     where r.state = 'open' and r.received_at is null and public.norm_rmc(r.rmc) = public.norm_rmc(new.rmc);
  end if;
  return new;
end $$;
create trigger log_marks_part_requests after insert on public.log for each row execute function public.mark_part_requests_received();

alter publication supabase_realtime add table public.job_part_requests;
