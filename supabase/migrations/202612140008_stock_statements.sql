create table public.stock_products (
 id bigint generated always as identity primary key,
 name text not null check(length(trim(name)) between 1 and 180),
 kind text not null check(kind in ('material','weft')),
 unit text not null check(unit in ('nos','meter','weight')),
 created_at timestamptz not null default now()
);
create unique index stock_product_name on public.stock_products(kind,lower(trim(name)));
create table public.stock_additions (
 id bigint generated always as identity primary key,
 product_id bigint not null references public.stock_products,
 quantity numeric(15,3) not null check(quantity>=0),
 note text not null check(length(trim(note)) between 1 and 500),
 created_by uuid not null references public.profiles,
 created_at timestamptz not null default now(),
 request_id uuid not null unique
);
alter table public.stock_products enable row level security;
alter table public.stock_additions enable row level security;
create policy stock_products_read on public.stock_products for select to authenticated using(public.is_member());
create policy stock_additions_read on public.stock_additions for select to authenticated using(public.is_member());
grant select on public.stock_products,public.stock_additions to authenticated;
alter table public.outward_items add column stock_product_id bigint references public.stock_products;
create index outward_stock_product on public.outward_items(stock_product_id);

create function public.add_company_stock(payload jsonb,request_key uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=app_private.actor(true); product bigint; prior stock_additions;
begin
 perform pg_advisory_xact_lock(hashtextextended(request_key::text,0));
 select * into prior from stock_additions where request_id=request_key;
 if found then return;end if;
 product:=nullif(payload->>'product_id','')::bigint;
 if product is null then
  insert into stock_products(name,kind,unit) values(trim(payload->>'name'),payload->>'kind',payload->>'unit') returning id into product;
 end if;
 insert into stock_additions(product_id,quantity,note,created_by,request_id) values(product,app_private.quantity(payload->>'quantity'),trim(payload->>'note'),actor,request_key);
 insert into audit_logs(actor_id,event_type,after_values) values(actor,'company_stock_added',payload);
end $$;

create function public.company_stock() returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 perform app_private.actor();
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.kind,x.name) from (
 select p.*,coalesce(a.qty,0) as added,coalesce(o.qty,0) as sent,coalesce(r.qty,0) as returned,
 coalesce(a.qty,0)-coalesce(o.qty,0)+coalesce(r.qty,0) as available
 from stock_products p
 left join lateral(select sum(quantity) qty from stock_additions where product_id=p.id) a on true
 left join lateral(select sum(case p.unit when 'nos' then i.nos when 'meter' then i.meter else i.weight end) qty
  from outward_items i join outward_entries e on e.id=i.entry_id
  where i.stock_product_id=p.id and (
    exists(select 1 from gate_pass_items g where g.outward_item_id=i.id)
    or (i.active and e.deleted_at is null and not exists(select 1 from gate_pass_details g where g.entry_id=e.id))
  )) o on true
 left join lateral(select sum(case p.unit when 'nos' then r.received_nos when 'meter' then r.received_meter else r.received_weight end) qty
  from inward_items r join outward_items i on i.id=r.original_outward_item_id where i.stock_product_id=p.id) r on true
 ) x),'[]'::jsonb);
end $$;

create function public.party_statement(search_text text default '',kind_arg text default '',from_arg date default null,to_arg date default null) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 perform app_private.actor();
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.date,x.entry_id,x.serial_number) from (
 select e.id entry_id,e.date,e.gp_number,e.party_name,e.outward_type,i.serial_number,i.description,
 i.nos,i.meter,i.weight,coalesce(nullif(i.remarks,''),nullif(g.remark,''),e.through) remarks,
 case when d.cancelled_at is not null then 'Cancelled' when g.id is null then 'Not issued' else g.return_type end return_type,
 case when g.return_type='Return' and d.cancelled_at is null then g.original_nos-coalesce(r.nos,0) end remaining_nos,
 case when g.return_type='Return' and d.cancelled_at is null then g.original_meter-coalesce(r.meter,0) end remaining_meter,
 case when g.return_type='Return' and d.cancelled_at is null then g.original_weight-coalesce(r.weight,0) end remaining_weight
 from outward_entries e join outward_items i on i.entry_id=e.id
 left join gate_pass_details d on d.entry_id=e.id
 left join gate_pass_items g on g.outward_item_id=i.id and g.gate_pass_id=d.id
 left join lateral(select sum(received_nos) nos,sum(received_meter) meter,sum(received_weight) weight from inward_items where gate_pass_item_id=g.id) r on true
 where (g.id is not null or (d.id is null and i.active)) and (e.deleted_at is null or d.id is not null)
 and (kind_arg='' or e.outward_type=kind_arg)
 and (from_arg is null or e.date>=from_arg) and (to_arg is null or e.date<=to_arg)
 and (search_text='' or strpos(lower(e.party_name),lower(trim(search_text)))>0 or strpos(lower(i.description),lower(trim(search_text)))>0 or strpos(lower(e.gp_number),lower(trim(search_text)))>0)
 ) x),'[]'::jsonb);
end $$;
revoke all on function public.add_company_stock(jsonb,uuid),public.company_stock(),public.party_statement(text,text,date,date) from public,anon;
grant execute on function public.add_company_stock(jsonb,uuid),public.company_stock(),public.party_statement(text,text,date,date) to authenticated;

create or replace function public.save_outward(payload jsonb,request_key uuid,entry_id_arg bigint default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=app_private.actor(); old outward_entries; saved outward_entries; prefs application_settings; item jsonb; n int:=0; next_num bigint; prefix text; number text; document jsonb; key text; before_document jsonb;
begin
 if entry_id_arg is null then
  -- Lock the numbering row BEFORE checking idempotency for concurrent retries.
  select * into prefs from application_settings where id=1 for update;
  select * into saved from outward_entries where request_id=request_key;
  if found then
   if saved.request_payload<>payload then raise exception 'Request key was already used with different values'; end if;
   return entry_document(saved.id);
  end if;
 else
  perform app_private.actor(true);
  select * into old from outward_entries where id=entry_id_arg for update;
  if not found or old.deleted_at is not null then raise exception 'Active outward record not found'; end if;
  if old.updated_at<>(payload->>'updated_at')::timestamptz or payload->>'updated_at' is null then raise exception 'Record changed. Reload before editing'; end if;
  before_document:=entry_document(old.id);
  if old.outward_type<>payload->>'outward_type' then raise exception 'Outward type cannot change'; end if;
 end if;
 if payload->'items' is null or jsonb_typeof(payload->'items')<>'array' or jsonb_array_length(payload->'items') not between 1 and 200 then raise exception 'Enter between one and 200 items'; end if;
 if entry_id_arg is null then
  prefix:=case when prefs.shared_numbering then '' when payload->>'outward_type'='material' then 'M-' else 'W-' end;
  next_num:=case when prefs.shared_numbering then prefs.next_shared when payload->>'outward_type'='material' then prefs.next_material else prefs.next_weft end;
  loop number:=prefix||next_num; exit when not exists(select 1 from outward_entries where gp_number=number); next_num:=next_num+1; end loop;
  update application_settings set next_shared=case when prefs.shared_numbering then next_num+1 else next_shared end,next_material=case when not prefs.shared_numbering and payload->>'outward_type'='material' then next_num+1 else next_material end,next_weft=case when not prefs.shared_numbering and payload->>'outward_type'='weft' then next_num+1 else next_weft end where id=1;
  insert into outward_entries(gp_number,outward_type,date,party_name,through,receiver_name,receiver_mobile,vehicle_number,created_by,updated_by,request_id,request_payload,combined_intent)
  values(number,payload->>'outward_type',(payload->>'date')::date,trim(payload->>'party_name'),coalesce(payload->>'through',''),coalesce(payload->>'receiver_name',''),coalesce(payload->>'receiver_mobile',''),coalesce(payload->>'vehicle_number',''),actor,actor,request_key,payload,coalesce((payload->>'combined_intent')::boolean,false)) returning * into saved;
 else
  update outward_entries set date=(payload->>'date')::date,party_name=trim(payload->>'party_name'),through=coalesce(payload->>'through',''),receiver_name=coalesce(payload->>'receiver_name',''),receiver_mobile=coalesce(payload->>'receiver_mobile',''),vehicle_number=coalesce(payload->>'vehicle_number',''),updated_at=clock_timestamp(),updated_by=actor where id=entry_id_arg returning * into saved;
  -- Retain historical items referenced by issued passes and inward transactions.
  update outward_items set active=false where entry_id=entry_id_arg and active;
 end if;
 for item in select value from jsonb_array_elements(payload->'items') loop
  n:=n+1;
  if nullif(item->>'stock_product_id','') is not null and not exists(select 1 from stock_products p where p.id=(item->>'stock_product_id')::bigint and p.kind=saved.outward_type and app_private.quantity(item->>p.unit)>0) then
   raise exception 'Select a matching stock product and enter its quantity';
  end if;
  insert into outward_items(entry_id,serial_number,description,nos,meter,weight,remarks,stock_product_id) values(saved.id,n,trim(item->>'description'),app_private.quantity(item->>'nos'),app_private.quantity(item->>'meter'),app_private.quantity(item->>'weight'),coalesce(item->>'remarks',''),nullif(item->>'stock_product_id','')::bigint);
 end loop;
 document:=entry_document(saved.id)||jsonb_build_object('employee',(select employee_name from profiles where id=actor));
 key:=case when entry_id_arg is null then 'outward:'||saved.id else 'updated:'||saved.id||':'||saved.updated_at end;
 perform app_private.event(key,case when entry_id_arg is null then saved.outward_type||'_outward_created' else 'outward_updated' end,case when entry_id_arg is null then initcap(saved.outward_type)||' Outward Created – GP-' else 'Outward Record Updated – GP-' end||saved.gp_number,saved.party_name,
 jsonb_build_object('record',document,'before',case when entry_id_arg is null then null else before_document end),saved.id,null,actor,null,case when saved.combined_intent and entry_id_arg is null then interval '15 minutes' else interval '0' end);
 insert into audit_logs(actor_id,event_type,outward_id,before_values,after_values) values(actor,case when entry_id_arg is null then 'outward_created' else 'outward_updated' end,saved.id,before_document,document);
 return document;
end $$;


