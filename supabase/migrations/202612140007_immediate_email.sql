-- Dispatch after commit through pg_net; retain cron for retries.
CREATE OR REPLACE FUNCTION app_private.event(event_key_arg text, event_type_arg text, title_arg text, description_arg text, payload_arg jsonb, outward_arg bigint DEFAULT NULL::bigint, gate_arg bigint DEFAULT NULL::bigint, actor_arg uuid DEFAULT NULL::uuid, pdf_arg text DEFAULT NULL::text, delay_arg interval DEFAULT '00:00:00'::interval)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
 insert into notifications(event_key,category,title,description,payload,outward_id,gate_pass_id,created_by) values(event_key_arg,event_type_arg,title_arg,description_arg,payload_arg,outward_arg,gate_arg,actor_arg) on conflict(event_key) do nothing;
 insert into email_outbox(event_key,event_type,recipient,subject,payload,outward_id,gate_pass_id,pdf_storage_path,next_attempt_at)
 select event_key_arg,event_type_arg,admin_notification_email,title_arg,payload_arg,outward_arg,gate_arg,pdf_arg,now() from application_settings where id=1 on conflict(event_key) do nothing;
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