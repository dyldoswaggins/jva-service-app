-- 055: bracelets, links, straps and clasps to add to The Edge (Richard, 2026-12-10)
-- When a Rolex invoice or packing list is applied, its bracelet / link / strap / clasp lines are listed here so the
-- Service Manager can key them into The Edge (retail inventory) and tick each one off. They still add to the app's
-- own stock as before. The same item arriving on the packing list and on the invoice (same MRWS # + part) is listed once.
-- Nothing is deleted: a line from a document that is later undone simply stops showing (unless already ticked).

create table public.edge_items (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references public.invoices(id),
  doc_type text not null default 'invoice',
  doc_no text,
  doc_date date,
  line_no integer,
  kind text not null check (kind in ('Bracelet', 'Link', 'Strap', 'Clasp')),
  part_id text,
  rmc text not null,
  ref text,
  description text,
  qty numeric,
  units integer,
  unit_cost numeric,
  mrws_ref text,
  at timestamptz not null default now(),
  by_user uuid,
  added_at timestamptz,
  added_by uuid,
  added_by_name text
);
create index edge_items_doc on public.edge_items (doc_id);
alter table public.edge_items enable row level security;
create policy "admin reads edge items" on public.edge_items for select to authenticated, anon using (public.app_role() = 'admin');
grant select on public.edge_items to authenticated, anon;
create trigger edge_items_no_delete before delete on public.edge_items for each row execute function public.block_change();

-- Called right after Apply. Skips a line already listed from the other document type (same MRWS # + part, document not undone).
create or replace function public.record_edge_items(p_doc uuid, p_items jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare d public.invoices; it jsonb; n integer := 0;
begin
  if public.app_role() <> 'admin' then raise exception 'Only the service manager can record Edge items'; end if;
  select * into d from public.invoices where id = p_doc;
  if not found then raise exception 'Document not found'; end if;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if coalesce(it->>'mrws_ref', '') <> '' and exists (
      select 1 from public.edge_items e join public.invoices i on i.id = e.doc_id
       where not coalesce(i.undone, false) and e.doc_id <> p_doc
         and e.mrws_ref = it->>'mrws_ref' and public.norm_rmc(e.rmc) = public.norm_rmc(it->>'rmc')) then
      continue;
    end if;
    if exists (select 1 from public.edge_items e where e.doc_id = p_doc and e.line_no = (it->>'line_no')::int) then continue; end if;
    insert into public.edge_items (doc_id, doc_type, doc_no, doc_date, line_no, kind, part_id, rmc, ref, description, qty, units, unit_cost, mrws_ref, by_user)
    values (p_doc, coalesce(d.doc_type, 'invoice'), d.invoice_no, d.date, (it->>'line_no')::int, it->>'kind', it->>'part_id', it->>'rmc',
            it->>'ref', it->>'description', (it->>'qty')::numeric, (it->>'units')::int, nullif(it->>'unit_cost', '')::numeric,
            nullif(it->>'mrws_ref', ''), auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

-- Tick / untick "Added to The Edge"
create or replace function public.set_edge_added(p_id uuid, p_added boolean, p_name text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.app_role() <> 'admin' then raise exception 'Only the service manager can tick Edge items'; end if;
  update public.edge_items
     set added_at = case when p_added then now() end, added_by = case when p_added then auth.uid() end,
         added_by_name = case when p_added then nullif(trim(p_name), '') end
   where id = p_id;
end $$;

grant execute on function public.record_edge_items(uuid, jsonb) to authenticated, anon;
grant execute on function public.set_edge_added(uuid, boolean, text) to authenticated, anon;
alter publication supabase_realtime add table public.edge_items;
