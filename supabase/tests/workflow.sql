-- Run on a migrated project. All fixtures and email jobs roll back.
begin;
insert into auth.users(id,email) values('00000000-0000-4000-8000-000000000101','admin-test@example.invalid'),('00000000-0000-4000-8000-000000000102','employee-test@example.invalid');
insert into profiles(id,employee_name,role) values('00000000-0000-4000-8000-000000000101','Test Administrator','admin'),('00000000-0000-4000-8000-000000000102','Test Employee','employee');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
set local role authenticated;
do $$
declare e jsonb;g jsonb;r jsonb;p jsonb;k uuid:=gen_random_uuid();gid bigint;itemid bigint;rejected boolean;
begin
 p:=jsonb_build_object('outward_type','material','date',(now() at time zone 'Asia/Kolkata')::date,'party_name','FICTIONAL TEST ONLY','items',jsonb_build_array(jsonb_build_object('description','Independent dimensions','nos','10','meter','40.125','weight','2.250'),jsonb_build_object('description','Unmeasured return'),jsonb_build_object('description','Non-return','nos','2')));
 e:=save_outward(p,k);
 if save_outward(p,k)->>'id'<>e->>'id' then raise exception 'Idempotency failed';end if;
 g:=prepare_gate_pass((e->>'id')::bigint,jsonb_build_object('source_updated_at',e->>'updated_at','items',jsonb_build_array(jsonb_build_object('outward_item_id',e#>>'{items,0,id}','description','Independent dimensions','quantity','10','return_type','Return'),jsonb_build_object('outward_item_id',e#>>'{items,1,id}','description','Unmeasured return','return_type','Return'),jsonb_build_object('outward_item_id',e#>>'{items,2,id}','description','Non-return','quantity','2','return_type','Non-Return'))),gen_random_uuid());
 gid:=(g->>'id')::bigint;itemid:=(g#>>'{items,0,id}')::bigint;
 p:=jsonb_build_object('inward_date',(now() at time zone 'Asia/Kolkata')::date,'received_from','Test party','receiver_name','Test receiver','receiver_mobile','9999999999','items',jsonb_build_array(jsonb_build_object('gate_pass_item_id',itemid,'received_nos','4','received_meter','10.125','received_weight','0.25')));k:=gen_random_uuid();
 r:=record_inward(gid,p,k);
 if r->>'settlement_status'<>'Partially Received' or r#>>'{balances,0,remaining_meter}'<>'30.000' then raise exception 'Partial balance failed: %',r;end if;
 if jsonb_array_length(record_inward(gid,p,k)->'history')<>1 then raise exception 'Duplicate receipt';end if;
 rejected:=false;begin perform record_inward(gid,jsonb_set(p,'{items,0,received_nos}','"7"'),gen_random_uuid());exception when others then rejected:=true;end;
 if not rejected then raise exception 'Overreceipt accepted';end if;
 p:=jsonb_set(p,'{items}',jsonb_build_array(jsonb_build_object('gate_pass_item_id',itemid,'received_nos','6','received_meter','30','received_weight','2')));
 r:=record_inward(gid,p,gen_random_uuid());if r->>'settlement_status'='Completed' then raise exception 'Unmeasured item incorrectly completed';end if;
 p:=jsonb_set(p,'{items}',jsonb_build_array(jsonb_build_object('gate_pass_item_id',g#>>'{items,1,id}','marked_received',true)))||'{"confirm_unmeasured":true}'::jsonb;
 r:=record_inward(gid,p,gen_random_uuid());if r->>'settlement_status'<>'Completed' then raise exception 'Full receipt failed';end if;
 perform read_notifications(null);
 if not exists(select 1 from notification_reads) then raise exception 'Read states missing';end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000102',true);
 if exists(select 1 from notification_reads) or exists(select 1 from email_outbox) then raise exception 'Private rows leaked';end if;
 rejected:=false;begin perform save_outward(e||jsonb_build_object('items',e->'items'),gen_random_uuid(),(e->>'id')::bigint);exception when insufficient_privilege then rejected:=true;end;
 if not rejected then raise exception 'Employee edit authorized';end if;
 rejected:=false;begin update outward_entries set party_name='tamper';exception when insufficient_privilege then rejected:=true;end;
 if not rejected then raise exception 'Direct write authorized';end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000103',true);
 if exists(select 1 from outward_entries) then raise exception 'Nonmember can read';end if;
end $$;
reset role;
update gate_pass_details set snapshot=jsonb_set(snapshot,'{date}',to_jsonb(((now() at time zone 'Asia/Kolkata')::date-16)::text)) where snapshot->>'party_name'='FICTIONAL TEST ONLY';
update inward_items set received_nos=1 where received_nos=6 and gate_pass_item_id in (select id from gate_pass_items where description='Independent dimensions' and gate_pass_id in (select id from gate_pass_details where snapshot->>'party_name'='FICTIONAL TEST ONLY'));
update gate_pass_details set settlement_status='Partially Received' where snapshot->>'party_name'='FICTIONAL TEST ONLY';
select run_overdue_check();
select run_overdue_check();
do $$ declare j email_outbox; begin
if (select count(*) from notifications where category='gate_pass_overdue' and description='FICTIONAL TEST ONLY')<>1 then raise exception 'Overdue dedup failed'; end if;
select * into j from claim_email_jobs(10) where event_type='gate_pass_overdue' limit 1;
perform finish_email_job(j.id,j.lease_token,false,null,'test retry',false,true);
if not exists(select 1 from email_outbox where id=j.id and status='Pending' and next_attempt_at>now()) then raise exception 'retry failed';end if;
end $$;
select 'PASS: partial/full receipt, independent balances, overreceipt rollback, unmeasured confirmation, idempotency, own reads, admin restrictions and RLS' as result;
rollback;

