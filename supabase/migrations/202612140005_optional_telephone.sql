-- Telephone is optional; issuer confirmation requires a name and address.
create or replace function public.save_settings(payload jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=app_private.actor(true);c jsonb:=payload->'company';p jsonb:=payload->'preferences';before_arg jsonb;
begin
 select get_settings() into before_arg;
 if coalesce((c->>'confirmed')::boolean,false) and (trim(coalesce(c->>'address',''))='' or trim(coalesce(c->>'name',''))='') then raise exception 'Enter the company name and factory address before confirming issuer details';end if;
 if p->>'admin_notification_email' !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'Enter a valid administrator email';end if;
 update company_settings set name=c->>'name',address=c->>'address',telephone=c->>'telephone',confirmed=(c->>'confirmed')::boolean,use_logo=(c->>'use_logo')::boolean,updated_by=actor,updated_at=now() where id=1;
 update application_settings set retention_months=(p->>'retention_months')::integer,shared_numbering=(p->>'shared_numbering')::boolean,next_shared=(p->>'next_shared')::bigint,next_material=(p->>'next_material')::bigint,next_weft=(p->>'next_weft')::bigint,admin_notification_email=p->>'admin_notification_email' where id=1;
 insert into audit_logs(actor_id,event_type,before_values,after_values) values(actor,'settings_updated',before_arg,get_settings());return get_settings();
end $$;