-- 054: billable parts no longer need a reason (Richard, 2026-12-03; replaces Dylan's 2026-11-12 rule, migrations 026/028).
-- The watchmaker can write optional Notes instead, kept in the same job_parts.reason column (team only: job Parts list and the
-- Rolex Service Overview, never the client documents). Same add_job_part as before, only the reason check removed.
create or replace function public.add_job_part(p_job uuid, p_part text, p_qty integer, p_kind text, p_source text,
  p_component text default null, p_condition text default null, p_required text default null, p_reason text default null)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare j public.jobs; p public.parts; v uuid;
begin
  if public.app_role() not in ('admin', 'watchmaker') then raise exception 'Only a watchmaker can add parts to a job'; end if;
  if p_qty is null or p_qty < 1 then raise exception 'Quantity must be at least 1'; end if;
  if p_kind = 'billable' and (p_component is null or p_condition is null or p_required is null) then
    raise exception 'Billable parts need a component, a condition and Necessary / Optional';
  end if;
  if p_kind = 'billable' and p_required = 'optional' and not public._finding_confirmed(p_job, p_component, p_condition) then
    raise exception 'Optional work must be backed by the watch analysis: confirm or add "% %" first', p_component, lower(p_condition);
  end if;
  select * into j from public.jobs where id = p_job;
  select * into p from public.parts where id = p_part;
  if not found then raise exception 'Part not found'; end if;
  insert into public.job_parts (job_id, part_id, rmc, qty, kind, source, component, condition_term, required, retail, by_user, reason)
  values (p_job, p.id, p.rmc, p_qty, p_kind, p_source, p_component, p_condition, p_required, p.retail, auth.uid(),
          case when p_kind = 'billable' then nullif(trim(p_reason), '') end)
  returning id into v;
  if j.stock_taken_at is not null then perform public._consume_line(v); end if;
  return v;
end $function$;
