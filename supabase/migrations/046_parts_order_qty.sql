-- 046: order quantity edited on the Reorder list (Richard, 2026-11-28)
-- parts.order_qty = the number the Service Manager typed under "Order" (null = use the suggested number).
-- Everyone sees it; it goes in the Excel export; it clears itself when that part is received (invoice / packing list).
alter table public.parts add column if not exists order_qty integer check (order_qty is null or order_qty >= 0);
alter table public.parts add column if not exists order_qty_by uuid;
alter table public.parts add column if not exists order_qty_at timestamptz;

create or replace function public.clear_order_qty_on_receipt() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.type = 'Received' and coalesce(new.change, 0) > 0 and new.part_id is not null then
    update public.parts set order_qty = null, order_qty_by = null, order_qty_at = null where id = new.part_id and order_qty is not null;
  end if;
  return new;
end $$;
create trigger log_clears_order_qty after insert on public.log for each row execute function public.clear_order_qty_on_receipt();
