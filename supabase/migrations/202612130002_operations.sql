create function app_private.quantity(value text) returns numeric language plpgsql immutable as $$
begin
 if value is null or value='' then return null; end if;
 if value !~ '^[0-9]{1,9}(\.[0-9]{1,3})?$' then raise exception 'Quantities must be non-negative with at most three decimal places'; end if;
 return value::numeric;
end $$;

create function public.entry_document(entry bigint) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare result jsonb; begin
 perform app_private.actor();
 select to_jsonb(e)-'request_payload' || jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(i)||jsonb_build_object('nos',i.nos::text,'meter',i.meter::text,'weight',i.weight::text) order by serial_number) from outward_items i where i.entry_id=e.id and i.active),'[]'::jsonb),'gate_pass_id',(select id from gate_pass_details where entry_id=e.id)) into result from outward_entries e where e.id=entry;
 if result is null then raise exception 'Outward record not found'; end if; return result;
end $$;

create function app_private.event(event_key_arg text,event_type_arg text,title_arg text,description_arg text,payload_arg jsonb,outward_arg bigint default null,gate_arg bigint default null,actor_arg uuid default null,pdf_arg text default null,delay_arg interval default interval '0') returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 insert into notifications(event_key,category,title,description,payload,outward_id,gate_pass_id,created_by) values(event_key_arg,event_type_arg,title_arg,description_arg,payload_arg,outward_arg,gate_arg,actor_arg) on conflict(event_key) do nothing;
 insert into email_outbox(event_key,event_type,recipient,subject,payload,outward_id,gate_pass_id,pdf_storage_path,next_attempt_at)
 select event_key_arg,event_type_arg,admin_notification_email,title_arg,payload_arg,outward_arg,gate_arg,pdf_arg,now()+delay_arg from application_settings where id=1 on conflict(event_key) do nothing;
end $$;

create function public.save_outward(payload jsonb,request_key uuid,entry_id_arg bigint default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=app_private.actor(); old outward_entries; saved outward_entries; prefs application_settings; item jsonb; n int:=0; next_num bigint; prefix text; number text; document jsonb; key text;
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
  select * into old from outward_entries where id=entry_id_arg for update;
  if not found or old.deleted_at is not null then raise exception 'Active outward record not found'; end if;
  if old.updated_at<>(payload->>'updated_at')::timestamptz or payload->>'updated_at' is null then raise exception 'Record changed. Reload before editing'; end if;
  if old.outward_type<>payload->>'outward_type' then raise exception 'Outward type cannot change'; end if;
 end if;
 if jsonb_typeof(payload->'items')<>'array' or jsonb_array_length(payload->'items') not between 1 and 200 then raise exception 'Enter between one and 200 items'; end if;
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
 jsonb_build_object('record',document,'before',case when entry_id_arg is null then null else to_jsonb(old) end),saved.id,null,actor,null,case when saved.combined_intent and entry_id_arg is null then interval '15 minutes' else interval '0' end);
 insert into audit_logs(actor_id,event_type,outward_id,before_values,after_values) values(actor,case when entry_id_arg is null then 'outward_created' else 'outward_updated' end,saved.id,to_jsonb(old),document);
 return document;
end $$;

create function public.gate_pass_document(pass_id bigint) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare result jsonb; begin
 perform app_private.actor();
 select to_jsonb(g)||jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(i)||jsonb_build_object('quantity',i.quantity::text,'original_nos',i.original_nos::text,'original_meter',i.original_meter::text,'original_weight',i.original_weight::text) order by serial_number) from gate_pass_items i where gate_pass_id=g.id),'[]'::jsonb)) into result from gate_pass_details g where id=pass_id;
 if result is null then raise exception 'Gate pass not found'; end if;return result;
end $$;

create function public.prepare_gate_pass(entry_arg bigint,payload jsonb,request_key uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=app_private.actor(); e outward_entries; g gate_pass_details; c company_settings; item jsonb; original outward_items; n int:=0; doc jsonb; combined boolean:=false; snap jsonb;
begin
 select * into e from outward_entries where id=entry_arg for update;
 if not found or e.deleted_at is not null then raise exception 'Active outward record not found'; end if;
 select * into g from gate_pass_details where entry_id=e.id;
 if found then
  if g.request_id<>request_key then raise exception 'A gate pass has already been issued for this outward'; end if;
  return gate_pass_document(g.id);
 end if;
 if e.updated_at<>(payload->>'source_updated_at')::timestamptz or payload->>'source_updated_at' is null then raise exception 'Outward changed. Reload the gate-pass preview'; end if;
 select * into c from company_settings where id=1;
 if not c.confirmed and not (select prototype from application_settings where id=1) then raise exception 'Confirm issuer details before issuing'; end if;
 if jsonb_typeof(payload->'items')<>'array' or jsonb_array_length(payload->'items')<>(select count(*) from outward_items where entry_id=e.id and active) then raise exception 'Gate pass must include every original item once'; end if;
 snap:=jsonb_build_object('gp_number',e.gp_number,'date',e.date,'party_name',e.party_name,'outward_type',e.outward_type,'source_updated_at',e.updated_at,'company',to_jsonb(c),'demo',(select prototype from application_settings where id=1));
 insert into gate_pass_details(entry_id,snapshot,created_by,request_id) values(e.id,snap,actor,request_key) returning * into g;
 update gate_pass_details set pdf_storage_path='gate-passes/'||g.id||'.pdf' where id=g.id;
 for item in select value from jsonb_array_elements(payload->'items') loop
  n:=n+1;select * into original from outward_items where entry_id=e.id and active and id=(item->>'outward_item_id')::bigint;
  if not found then raise exception 'Gate pass item is not linked to this outward'; end if;
  insert into gate_pass_items(gate_pass_id,outward_item_id,serial_number,description,quantity,return_type,remark,original_nos,original_meter,original_weight)
  values(g.id,original.id,n,item->>'description',app_private.quantity(item->>'quantity'),item->>'return_type',coalesce(item->>'remark',''),original.nos,original.meter,original.weight);
 end loop;
 perform app_private.recalculate(g.id);
 -- Only supersede the deliberately delayed, unsent initial outward email.
 if e.combined_intent then
  delete from email_outbox where event_key='outward:'||e.id and status='Pending'; combined:=found;
 end if;
 doc:=gate_pass_document(g.id)||jsonb_build_object('outward',entry_document(e.id),'employee',(select employee_name from profiles where id=actor));
 perform app_private.event('gate-pass:'||g.id,'gate_pass_generated',case when combined then 'Outward & Gate Pass Created – GP-' else 'Gate Pass Generated – GP-' end||e.gp_number,e.party_name,doc,e.id,g.id,actor,'gate-passes/'||g.id||'.pdf');
 insert into audit_logs(actor_id,event_type,outward_id,gate_pass_id,after_values) values(actor,'gate_pass_generated',e.id,g.id,doc);
 return doc;
end $$;

create function app_private.balances(pass_id bigint) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(to_jsonb(t) order by serial_number),'[]'::jsonb) from (
 select gi.id,gi.outward_item_id,gi.serial_number,gi.description,gi.remark,
 gi.original_nos::text,gi.original_meter::text,gi.original_weight::text,
 coalesce(sum(ii.received_nos),0)::text as received_nos,coalesce(sum(ii.received_meter),0)::text as received_meter,coalesce(sum(ii.received_weight),0)::text as received_weight,
 (gi.original_nos-coalesce(sum(ii.received_nos),0))::text as remaining_nos,(gi.original_meter-coalesce(sum(ii.received_meter),0))::text as remaining_meter,(gi.original_weight-coalesce(sum(ii.received_weight),0))::text as remaining_weight,
 coalesce(bool_or(ii.marked_received),false) as marked_received
 from gate_pass_items gi left join inward_items ii on ii.gate_pass_item_id=gi.id
 where gi.gate_pass_id=pass_id and gi.return_type='Return' group by gi.id
 ) t
$$;

create function app_private.recalculate(pass_id bigint) returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare g gate_pass_details; b jsonb; outstanding boolean:=false; partial boolean:=false; status_arg text; today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 select * into g from gate_pass_details where id=pass_id for update;
 if g.cancelled_at is not null then return 'Cancelled';end if;
 if not exists(select 1 from gate_pass_items where gate_pass_id=pass_id and return_type='Return') then status_arg:='Not Applicable';
 else
  for b in select value from jsonb_array_elements(app_private.balances(pass_id)) loop
   if coalesce((b->>'remaining_nos')::numeric,0)>0 or coalesce((b->>'remaining_meter')::numeric,0)>0 or coalesce((b->>'remaining_weight')::numeric,0)>0 or ((b->>'original_nos') is null and (b->>'original_meter') is null and (b->>'original_weight') is null and not (b->>'marked_received')::boolean) then outstanding:=true;end if;
   if (b->>'received_nos')::numeric>0 or (b->>'received_meter')::numeric>0 or (b->>'received_weight')::numeric>0 or (b->>'marked_received')::boolean then partial:=true;end if;
  end loop;
  status_arg:=case when not outstanding then 'Completed' when today-(g.snapshot->>'date')::date>=15 then 'Overdue' when partial then 'Partially Received' else 'Pending Return' end;
 end if;
 update gate_pass_details set settlement_status=status_arg,system_remark=case status_arg when 'Completed' then 'Received – Completed' when 'Partially Received' then 'Partially Received – Balance Pending' when 'Overdue' then 'Overdue – Material Not Yet Fully Received' else '' end,updated_at=clock_timestamp() where id=pass_id;
 return status_arg;
end $$;

create function public.settlement_document(pass_id bigint) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 perform app_private.actor();
 return public.gate_pass_document(pass_id)||jsonb_build_object('balances',app_private.balances(pass_id),'days_pending',greatest(0,(now() at time zone 'Asia/Kolkata')::date-(select (snapshot->>'date')::date from gate_pass_details where id=pass_id)),
 'history',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('items',(select jsonb_agg(to_jsonb(i)) from inward_items i where inward_transaction_id=t.id),'employee',(select employee_name from profiles where id=t.created_by)) order by created_at desc) from inward_transactions t where gate_pass_id=pass_id),'[]'::jsonb));
end $$;

create function public.record_inward(pass_id bigint,payload jsonb,request_key uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=app_private.actor();g gate_pass_details;t inward_transactions;item jsonb;gi gate_pass_items;rn numeric;rm numeric;rw numeric;sn numeric;sm numeric;sw numeric;marked boolean;previous_mark boolean;count_items int:=0;status_arg text;doc jsonb;event_type_arg text;title_arg text;
begin
 -- This parent-row lock serializes ALL receipts and cancellation for a pass.
 select * into g from gate_pass_details where id=pass_id for update;
 if not found then raise exception 'Gate pass not found';end if;
 select * into t from inward_transactions where request_id=request_key;
 if found then
  if t.request_payload<>payload or t.gate_pass_id<>pass_id then raise exception 'Request key reused with different inward values';end if;
  return t.result_snapshot;
 end if;
 if g.cancelled_at is not null or g.settlement_status in ('Completed','Not Applicable') then raise exception 'This gate pass has no receivable balance';end if;
 if (payload->>'inward_date')::date<(g.snapshot->>'date')::date or (payload->>'inward_date')::date>(now() at time zone 'Asia/Kolkata')::date then raise exception 'Inward date must be between the outward date and today';end if;
 if jsonb_typeof(payload->'items')<>'array' or jsonb_array_length(payload->'items') not between 1 and 200 then raise exception 'Select at least one item received';end if;
 insert into inward_transactions(outward_id,gate_pass_id,inward_date,received_from,receiver_name,receiver_mobile,vehicle_number,remarks,created_by,request_id,request_payload)
 values(g.entry_id,g.id,(payload->>'inward_date')::date,payload->>'received_from',payload->>'receiver_name',payload->>'receiver_mobile',coalesce(payload->>'vehicle_number',''),coalesce(payload->>'remarks',''),actor,request_key,payload) returning * into t;
 for item in select value from jsonb_array_elements(payload->'items') loop
  select * into gi from gate_pass_items where id=(item->>'gate_pass_item_id')::bigint and gate_pass_id=pass_id and return_type='Return' for update;
  if not found then raise exception 'Only Return items belonging to this gate pass may be received';end if;
  rn:=coalesce(app_private.quantity(item->>'received_nos'),0);rm:=coalesce(app_private.quantity(item->>'received_meter'),0);rw:=coalesce(app_private.quantity(item->>'received_weight'),0);marked:=coalesce((item->>'marked_received')::boolean,false);
  select coalesce(sum(received_nos),0),coalesce(sum(received_meter),0),coalesce(sum(received_weight),0),coalesce(bool_or(marked_received),false) into sn,sm,sw,previous_mark from inward_items where gate_pass_item_id=gi.id;
  if (gi.original_nos is null and rn<>0) or (gi.original_meter is null and rm<>0) or (gi.original_weight is null and rw<>0) then raise exception 'Cannot receive an inapplicable measurement';end if;
  if rn+sn>coalesce(gi.original_nos,0) or rm+sm>coalesce(gi.original_meter,0) or rw+sw>coalesce(gi.original_weight,0) then raise exception 'Received quantity exceeds the outstanding balance. Reload this gate pass';end if;
  if marked and (gi.original_nos is not null or gi.original_meter is not null or gi.original_weight is not null or previous_mark) then raise exception 'Mark as Received applies only to outstanding items without measurements';end if;
  if marked and not coalesce((payload->>'confirm_unmeasured')::boolean,false) then raise exception 'Confirm receipt of items without measurable quantities';end if;
  insert into inward_items(inward_transaction_id,gate_pass_item_id,original_outward_item_id,received_nos,received_meter,received_weight,marked_received,remarks) values(t.id,gi.id,gi.outward_item_id,rn,rm,rw,marked,coalesce(item->>'remarks',''));
  count_items:=count_items+1;
 end loop;
 status_arg:=app_private.recalculate(pass_id);
 doc:=settlement_document(pass_id)||jsonb_build_object('inward',to_jsonb(t)-'request_payload','employee',(select employee_name from profiles where id=actor));
 update inward_transactions set result_snapshot=doc where id=t.id;
 event_type_arg:=case when status_arg='Completed' then 'gate_pass_completed' else 'partial_inward' end;
 title_arg:=case when status_arg='Completed' then 'Gate Pass Completed – GP-' else 'Partial Material Received – Gate Pass GP-' end||(g.snapshot->>'gp_number');
 perform app_private.event('inward:'||t.id,event_type_arg,title_arg,payload->>'received_from',doc,g.entry_id,g.id,actor);
 insert into audit_logs(actor_id,event_type,outward_id,gate_pass_id,after_values) values(actor,'inward_received',g.entry_id,g.id,doc);
 return doc;
end $$;
