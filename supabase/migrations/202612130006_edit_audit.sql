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
  insert into outward_items(entry_id,serial_number,description,nos,meter,weight,remarks) values(saved.id,n,trim(item->>'description'),app_private.quantity(item->>'nos'),app_private.quantity(item->>'meter'),app_private.quantity(item->>'weight'),coalesce(item->>'remarks',''));
 end loop;
 document:=entry_document(saved.id)||jsonb_build_object('employee',(select employee_name from profiles where id=actor));
 key:=case when entry_id_arg is null then 'outward:'||saved.id else 'updated:'||saved.id||':'||saved.updated_at end;
 perform app_private.event(key,case when entry_id_arg is null then saved.outward_type||'_outward_created' else 'outward_updated' end,case when entry_id_arg is null then initcap(saved.outward_type)||' Outward Created – GP-' else 'Outward Record Updated – GP-' end||saved.gp_number,saved.party_name,
 jsonb_build_object('record',document,'before',case when entry_id_arg is null then null else before_document end),saved.id,null,actor,null,case when saved.combined_intent and entry_id_arg is null then interval '15 minutes' else interval '0' end);
 insert into audit_logs(actor_id,event_type,outward_id,before_values,after_values) values(actor,case when entry_id_arg is null then 'outward_created' else 'outward_updated' end,saved.id,before_document,document);
 return document;
end $$;

