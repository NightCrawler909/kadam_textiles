alter table public.application_settings
 add column notification_email_2 text,
 add column notification_email_3 text,
 add constraint valid_additional_recipients check (
   (notification_email_2 is null or notification_email_2 ~ '^[^@,;[:space:]]+@[^@,;[:space:]]+\.[^@,;[:space:]]+$') and
   (notification_email_3 is null or notification_email_3 ~ '^[^@,;[:space:]]+@[^@,;[:space:]]+\.[^@,;[:space:]]+$') and
   lower(admin_notification_email) <> lower(notification_email_2) and
   lower(admin_notification_email) <> lower(notification_email_3) and
   lower(notification_email_2) <> lower(notification_email_3)
 );
alter table public.email_outbox add column additional_recipients text[] not null default '{}';

create or replace function public.save_settings(payload jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=app_private.actor(true);c jsonb:=payload->'company';p jsonb:=payload->'preferences';before_arg jsonb;
begin
 select get_settings() into before_arg;
 if coalesce((c->>'confirmed')::boolean,false) and (trim(coalesce(c->>'address',''))='' or trim(coalesce(c->>'name',''))='') then raise exception 'Enter the company name and factory address before confirming issuer details';end if;
 if p->>'admin_notification_email' !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'Enter a valid administrator email';end if;
 update company_settings set name=c->>'name',address=c->>'address',telephone=c->>'telephone',confirmed=(c->>'confirmed')::boolean,use_logo=(c->>'use_logo')::boolean,updated_by=actor,updated_at=now() where id=1;
 update application_settings set retention_months=(p->>'retention_months')::integer,shared_numbering=(p->>'shared_numbering')::boolean,next_shared=(p->>'next_shared')::bigint,next_material=(p->>'next_material')::bigint,next_weft=(p->>'next_weft')::bigint,admin_notification_email=trim(p->>'admin_notification_email'),
   notification_email_2=case when p ? 'notification_email_2' then nullif(trim(p->>'notification_email_2'),'') else notification_email_2 end,
   notification_email_3=case when p ? 'notification_email_3' then nullif(trim(p->>'notification_email_3'),'') else notification_email_3 end where id=1;
 insert into audit_logs(actor_id,event_type,before_values,after_values) values(actor,'settings_updated',before_arg,get_settings());return get_settings();
end $$;
-- Dispatch after commit through pg_net; retain cron for retries.
CREATE OR REPLACE FUNCTION app_private.event(event_key_arg text, event_type_arg text, title_arg text, description_arg text, payload_arg jsonb, outward_arg bigint DEFAULT NULL::bigint, gate_arg bigint DEFAULT NULL::bigint, actor_arg uuid DEFAULT NULL::uuid, pdf_arg text DEFAULT NULL::text, delay_arg interval DEFAULT '00:00:00'::interval)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
 insert into notifications(event_key,category,title,description,payload,outward_id,gate_pass_id,created_by) values(event_key_arg,event_type_arg,title_arg,description_arg,payload_arg,outward_arg,gate_arg,actor_arg) on conflict(event_key) do nothing;
 insert into email_outbox(event_key,event_type,recipient,additional_recipients,subject,payload,outward_id,gate_pass_id,pdf_storage_path,next_attempt_at)
 select event_key_arg,event_type_arg,admin_notification_email,array_remove(array[notification_email_2,notification_email_3],null),title_arg,payload_arg,outward_arg,gate_arg,pdf_arg,now() from application_settings where id=1 on conflict(event_key) do nothing;
 if found then
  begin
   perform app_private.invoke_email_worker();
  exception when others then
   -- Keep the committed outbox job available to the scheduled fallback.
   raise warning 'Immediate email dispatch unavailable; scheduled worker will retry';
  end;
 end if;
end $function$
;