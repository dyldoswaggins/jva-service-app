-- 044: part suggestions at the Sales intake (Richard, 2026-11-28). Read-only lookup: parts that fit the watch (part.fits
-- contains the reference digits, or part.cal is one of the model's calibres — the §5 matching rule), returning only the part
-- number, name and the CUSTOMER price (retail). Never the cost. Sales can't read the parts table itself (RLS unchanged).
create or replace function public.intake_part_suggestions(p_ref text, p_calibres text)
returns table (rmc text, name text, cat text, retail numeric)
language sql
stable
security definer
set search_path = public
as $$
  with r as (
    select nullif(regexp_replace(coalesce(p_ref, ''), '\D', '', 'g'), '') as digits,
           array_remove(array(select trim(x) from unnest(string_to_array(coalesce(p_calibres, ''), ',')) x), '') as cals
  )
  select p.rmc, p.name, p.cat, p.retail
  from public.parts p, r
  where not coalesce(p.archived, false)
    and public.app_role() in ('admin', 'sales', 'watchmaker')
    and ((r.digits is not null and length(r.digits) >= 4 and regexp_replace(coalesce(p.fits, ''), '\D', ' ', 'g') ~ ('(^| )' || r.digits || '( |$)'))
      or (coalesce(p.cal, '') <> '' and p.cal = any (r.cals)))
  order by (p.cat <> 'Movement') desc, p.retail is null, p.name
  limit 200
$$;

revoke all on function public.intake_part_suggestions(text, text) from public;
grant execute on function public.intake_part_suggestions(text, text) to anon, authenticated;
