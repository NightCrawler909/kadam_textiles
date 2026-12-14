create or replace function public.record_inward(pass_id bigint,payload jsonb,request_key uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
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
 if jsonb_typeof(payload->'items') is distinct from 'array' or jsonb_array_length(payload->'items') not between 1 and 200 then raise exception 'Select at least one item received';end if;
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
 title_arg:=case when status_arg='Completed' then 'Gate Pass Completed – GP-' else 'Partial '||case when g.snapshot->>'outward_type'='weft' then 'Weft' else 'Material' end||' Received – Gate Pass GP-' end||(g.snapshot->>'gp_number');
 perform app_private.event('inward:'||t.id,event_type_arg,title_arg,payload->>'received_from',doc,g.entry_id,g.id,actor);
 insert into audit_logs(actor_id,event_type,outward_id,gate_pass_id,after_values) values(actor,'inward_received',g.entry_id,g.id,doc);
 return doc;
end $$;

