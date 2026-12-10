-- 056: Consignment overview (Richard, 2026-12-10)
-- One record per consigned item, every field of JVA's "Consignment Overview Template.xlsx" (CONSIGNMENT sheet):
-- consignor + Edge #, intake date, phone, email, address, item, accessories, last service, warranty, pricing, terms,
-- sale, commission, balance, cheque, return / pick-up and signatures. The fields live in `data` (jsonb) so the form can grow.
-- Client details are allowed here (Richard's decision; exception to the "no client details as fields" rule, Dylan to be told):
-- readable and editable by the Service Manager / management (admin) and Sales only, never watchmakers.
-- Never deleted: archived_at hides a record (restorable).

create table public.consignments (
  id uuid primary key default gen_random_uuid(),
  data jsonb not null default '{}'::jsonb,
  status text not null default 'Active' check (status in ('Active', 'Sold', 'Returned')),
  c_at timestamptz not null default now(),
  c_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  emailed_at timestamptz,
  emailed_to text,
  archived_at timestamptz,
  archived_by uuid
);
alter table public.consignments enable row level security;
create policy "admin and sales read consignments" on public.consignments for select to authenticated, anon
  using (public.app_role() in ('admin', 'sales'));
create policy "admin and sales add consignments" on public.consignments for insert to authenticated, anon
  with check (public.app_role() in ('admin', 'sales'));
create policy "admin and sales change consignments" on public.consignments for update to authenticated, anon
  using (public.app_role() in ('admin', 'sales')) with check (public.app_role() in ('admin', 'sales'));
grant select, insert, update on public.consignments to authenticated, anon;
create trigger consignments_no_delete before delete on public.consignments for each row execute function public.block_change();

-- Who / when on every change
create or replace function public.consignments_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op = 'INSERT' then new.c_by := auth.uid(); new.c_at := now(); end if;
  return new;
end $$;
create trigger consignments_touch before insert or update on public.consignments for each row execute function public.consignments_touch();

alter publication supabase_realtime add table public.consignments;
