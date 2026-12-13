create function public.cancel_gate_pass(pass_id bigint,reason text) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=app_private.actor(true);g gate_pass_details;doc jsonb;
begin
 if length(trim(reason)) not between 5 and 1000 then raise exception 'Provide a cancellation reason (5–1000 characters)';end if;
 select * into g from gate_pass_details where id=pass_id for update;
 if not found then raise exception 'Gate pass not found';end if;
 if g.cancelled_at is not null then return gate_pass_document(pass_id);end if;
 update gate_pass_details set cancelled_at=now(),cancelled_by=actor,cancellation_reason=reason,settlement_status='Cancelled',system_remark='Cancelled – '||reason,updated_at=now() where id=pass_id;
 doc:=gate_pass_document(pass_id);
 perform app_private.event('cancelled:'||pass_id,'gate_pass_cancelled','Gate Pass Cancelled – GP-'||(g.snapshot->>'gp_number'),reason,jsonb_build_object('before',to_jsonb(g),'after',doc,'employee',(select employee_name from profiles where id=actor)),g.entry_id,g.id,actor);
 insert into audit_logs(actor_id,event_type,outward_id,gate_pass_id,before_values,after_values) values(actor,'gate_pass_cancelled',g.entry_id,g.id,to_jsonb(g),doc);
 return doc;
end $$;
create function public.set_entry_deleted(entry_arg bigint,deleted boolean) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=app_private.actor(true); e outward_entries;begin
 select * into e from outward_entries where id=entry_arg for update;
 if not found then raise exception 'Record not found';end if;
 update outward_entries set deleted_at=case when deleted then now() else null end,updated_at=clock_timestamp(),updated_by=actor where id=entry_arg;
 insert into audit_logs(actor_id,event_type,outward_id,before_values,after_values) values(actor,'outward_visibility_changed',entry_arg,to_jsonb(e),jsonb_build_object('deleted',deleted));
 perform app_private.event('visibility:'||entry_arg||':'||clock_timestamp(),'outward_updated','Outward Record Updated – GP-'||e.gp_number,case when deleted then 'Soft deleted; gate pass settlement is retained' else 'Restored' end,jsonb_build_object('before',to_jsonb(e),'deleted',deleted),entry_arg,null,actor);
end $$;

create function public.get_settings() returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 perform app_private.actor(true);
 return jsonb_build_object('company',(select to_jsonb(c)-'id'-'updated_by'-'updated_at' from company_settings c where id=1),'preferences',(select to_jsonb(a)-'id' from application_settings a where id=1),'demo',(select prototype from application_settings where id=1),'retention_review_count',(select count(*) from outward_entries where date < (now() at time zone 'Asia/Kolkata')::date-make_interval(months=>(select retention_months from application_settings where id=1))));
end $$;
create function public.save_settings(payload jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=app_private.actor(true);c jsonb:=payload->'company';p jsonb:=payload->'preferences';before_arg jsonb;
begin
 select get_settings() into before_arg;
 if coalesce((c->>'confirmed')::boolean,false) and (trim(coalesce(c->>'address',''))='' or trim(coalesce(c->>'telephone',''))='') then raise exception 'Confirm the factory address and telephone before marking issuer details confirmed';end if;
 if p->>'admin_notification_email' !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'Enter a valid administrator email';end if;
 update company_settings set name=c->>'name',address=c->>'address',telephone=c->>'telephone',confirmed=(c->>'confirmed')::boolean,use_logo=(c->>'use_logo')::boolean,updated_by=actor,updated_at=now() where id=1;
 update application_settings set retention_months=(p->>'retention_months')::integer,shared_numbering=(p->>'shared_numbering')::boolean,next_shared=(p->>'next_shared')::bigint,next_material=(p->>'next_material')::bigint,next_weft=(p->>'next_weft')::bigint,admin_notification_email=p->>'admin_notification_email' where id=1;
 insert into audit_logs(actor_id,event_type,before_values,after_values) values(actor,'settings_updated',before_arg,get_settings());return get_settings();
end $$;
create function public.read_notifications(notification_arg bigint default null) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=app_private.actor();begin
 insert into notification_reads(notification_id,user_id) select id,actor from notifications where notification_arg is null or id=notification_arg on conflict do nothing;
end $$;

create function public.run_overdue_check() returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare run_id bigint;g gate_pass_details;total integer:=0;status_arg text;doc jsonb;
begin
 insert into scheduler_runs(job_name,status) values('daily_overdue','Processing') returning id into run_id;
 begin
  for g in select * from gate_pass_details where cancelled_at is null and settlement_status not in ('Completed','Not Applicable','Cancelled') and (now() at time zone 'Asia/Kolkata')::date-(snapshot->>'date')::date>=15 for update skip locked loop
   status_arg:=app_private.recalculate(g.id);
   if status_arg='Overdue' then
    doc:=jsonb_build_object('gate_pass',to_jsonb(g),'balances',app_private.balances(g.id),'days_pending',(now() at time zone 'Asia/Kolkata')::date-(g.snapshot->>'date')::date,'settlement_status','Overdue','message','Material has not been fully received even after 15 calendar days.');
    perform app_private.event('overdue15:'||g.id,'gate_pass_overdue','OVERDUE MATERIAL RETURN – Gate Pass GP-'||(g.snapshot->>'gp_number'),g.snapshot->>'party_name',doc,g.entry_id,g.id);
    total:=total+1;
   end if;
  end loop;
  update scheduler_runs set status='Succeeded',processed=total,finished_at=now() where id=run_id;
 exception when others then
  update scheduler_runs set status='Failed',error=left(sqlerrm,500),finished_at=now() where id=run_id;
 end;
 return total;
end $$;

create function public.claim_email_jobs(batch_size integer default 5) returns setof email_outbox language plpgsql security definer set search_path=public,pg_temp as $$
begin
 -- An expired lease that crossed the provider boundary is uncertain, never blindly retried.
 update email_outbox set status='Failed',ambiguous=true,last_error='Delivery outcome unknown after interrupted processing. Reconcile in Brevo before retrying.',lease_token=null where status='Processing' and processing_at<now()-interval '10 minutes' and provider_started_at is not null;
 update email_outbox set status='Pending',lease_token=null,next_attempt_at=now() where status='Processing' and processing_at<now()-interval '10 minutes' and provider_started_at is null;
 return query with chosen as (select id from email_outbox where status='Pending' and next_attempt_at<=now() and attempt_count<5 order by created_at for update skip locked limit least(greatest(batch_size,1),10))
 update email_outbox e set status='Processing',attempt_count=attempt_count+1,lease_token=gen_random_uuid(),processing_at=now(),provider_started_at=null from chosen where e.id=chosen.id returning e.*;
end $$;
create function public.begin_email_send(job_id uuid,lease uuid) returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
begin
 update email_outbox set provider_started_at=now() where id=job_id and lease_token=lease and status='Processing' and provider_started_at is null;
 return found;
end $$;
create function public.finish_email_job(job_id uuid,lease uuid,success boolean,message_id text default null,error_code text default null,uncertain boolean default false,retryable boolean default false) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare job email_outbox;next_status text;begin
 select * into job from email_outbox where id=job_id and lease_token=lease and status='Processing' for update;
 if not found then raise exception 'Email lease is no longer valid';end if;
 next_status:=case when success then 'Sent' when not uncertain and retryable and job.attempt_count<5 then 'Pending' else 'Failed' end;
 update email_outbox set status=next_status,provider_message_id=message_id,sent_at=case when success then now() else null end,last_error=left(error_code,300),ambiguous=uncertain,lease_token=null,next_attempt_at=now()+make_interval(secs=>(least(3600,60*power(2,job.attempt_count))::integer)) where id=job_id;
 insert into email_delivery_logs(outbox_id,status,attempt,detail,provider_message_id) values(job_id,next_status,job.attempt_count,left(error_code,300),message_id);
end $$;
create function public.retry_failed_email(job_id uuid,confirmed_not_delivered boolean default false) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=app_private.actor(true);job email_outbox;begin
 select * into job from email_outbox where id=job_id for update;
 if not found or job.status<>'Failed' then raise exception 'Only failed email jobs can be retried';end if;
 if job.ambiguous and not confirmed_not_delivered then raise exception 'Check Brevo delivery logs and confirm this email was not delivered before retrying';end if;
 update email_outbox set status='Pending',attempt_count=0,next_attempt_at=now(),ambiguous=false,last_error=null,provider_started_at=null where id=job_id;
 insert into audit_logs(actor_id,event_type,outward_id,gate_pass_id,before_values,after_values) values(actor,'email_retry',job.outward_id,job.gate_pass_id,jsonb_build_object('job_id',job.id,'ambiguous',job.ambiguous),jsonb_build_object('confirmed_not_delivered',confirmed_not_delivered));
end $$;

create function public.set_employee_profile(user_arg uuid,name_arg text,role_arg text,active_arg boolean) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=app_private.actor(true);old profiles;begin
 perform pg_advisory_xact_lock(728610);
 select * into old from profiles where id=user_arg for update;
 if old.role='admin' and old.active and (not active_arg or role_arg<>'admin') and (select count(*) from profiles where role='admin' and active)<=1 then raise exception 'Keep at least one active administrator';end if;
 insert into profiles(id,employee_name,role,active) values(user_arg,name_arg,role_arg,active_arg) on conflict(id) do update set employee_name=excluded.employee_name,role=excluded.role,active=excluded.active;
 insert into audit_logs(actor_id,event_type,before_values,after_values) values(actor,'employee_updated',to_jsonb(old),jsonb_build_object('id',user_arg,'employee_name',name_arg,'role',role_arg,'active',active_arg));
end $$;

-- Deny implicit PUBLIC execute, then explicitly allow only reviewed entry points.
revoke all on all functions in schema app_private from public,anon,authenticated;
revoke all on function public.entry_document(bigint),public.save_outward(jsonb,uuid,bigint),public.gate_pass_document(bigint),public.prepare_gate_pass(bigint,jsonb,uuid),public.settlement_document(bigint),public.record_inward(bigint,jsonb,uuid),public.cancel_gate_pass(bigint,text),public.set_entry_deleted(bigint,boolean),public.get_settings(),public.save_settings(jsonb),public.read_notifications(bigint),public.run_overdue_check(),public.claim_email_jobs(integer),public.begin_email_send(uuid,uuid),public.finish_email_job(uuid,uuid,boolean,text,text,boolean,boolean),public.retry_failed_email(uuid,boolean),public.set_employee_profile(uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.entry_document(bigint),public.save_outward(jsonb,uuid,bigint),public.gate_pass_document(bigint),public.prepare_gate_pass(bigint,jsonb,uuid),public.settlement_document(bigint),public.record_inward(bigint,jsonb,uuid),public.cancel_gate_pass(bigint,text),public.set_entry_deleted(bigint,boolean),public.get_settings(),public.save_settings(jsonb),public.read_notifications(bigint),public.retry_failed_email(uuid,boolean),public.set_employee_profile(uuid,text,text,boolean) to authenticated;
grant execute on function public.run_overdue_check(),public.claim_email_jobs(integer),public.begin_email_send(uuid,uuid),public.finish_email_job(uuid,uuid,boolean,text,text,boolean,boolean) to service_role;

-- Private PDFs: employees can read only while their profile remains active.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('gate-passes','gate-passes',false,10485760,array['application/pdf']) on conflict(id) do nothing;
create policy gate_pass_pdf_read on storage.objects for select to authenticated using(bucket_id='gate-passes' and public.is_member());
alter publication supabase_realtime add table public.notifications,public.notification_reads,public.outward_entries,public.gate_pass_details,public.inward_transactions;
