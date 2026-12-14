create or replace function public.company_stock() returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 perform app_private.actor();
 return (
   with products as (
     select id, kind, trim(regexp_replace(lower(name), '[^[:alnum:]]+', ' ', 'g')) as words
     from stock_products
   ), movements as (
     select i.*, e.deleted_at, coalesce(i.stock_product_id, matched.id) as product_id
     from outward_items i
     join outward_entries e on e.id = i.entry_id
     left join lateral (
       -- Exact names win. With extra description text, require a single candidate.
       select case when count(*) filter (where p.words = d.words) = 1
                   then min(p.id) filter (where p.words = d.words)
                   when count(*) = 1 then min(p.id) end as id
       from products p
       cross join lateral (select trim(regexp_replace(lower(i.description), '[^[:alnum:]]+', ' ', 'g')) as words) d
       where i.stock_product_id is null and p.kind = e.outward_type and p.words <> ''
         and strpos(' ' || d.words || ' ', ' ' || p.words || ' ') > 0
     ) matched on true
   ), sent as (
     select m.product_id, sum(case p.unit when 'nos' then m.nos when 'meter' then m.meter else m.weight end) qty
     from movements m join stock_products p on p.id = m.product_id
     where exists (select 1 from gate_pass_items g where g.outward_item_id = m.id)
        or (m.active and m.deleted_at is null and not exists (
          select 1 from gate_pass_details g where g.entry_id = m.entry_id
        ))
     group by m.product_id
   ), returned as (
     select m.product_id, sum(case p.unit when 'nos' then r.received_nos when 'meter' then r.received_meter else r.received_weight end) qty
     from inward_items r join movements m on m.id = r.original_outward_item_id
     join stock_products p on p.id = m.product_id
     group by m.product_id
   ), added as (
     select product_id, sum(quantity) qty from stock_additions group by product_id
   )
   select coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object(
     'added', coalesce(a.qty,0), 'sent', coalesce(s.qty,0), 'returned', coalesce(r.qty,0),
     'available', coalesce(a.qty,0) - coalesce(s.qty,0) + coalesce(r.qty,0)
   ) order by p.kind,p.name), '[]'::jsonb)
   from stock_products p left join added a on a.product_id=p.id
   left join sent s on s.product_id=p.id left join returned r on r.product_id=p.id
 );
end $$;

alter publication supabase_realtime add table public.stock_additions;
