create table app_private.recovery_limits(user_id uuid primary key references auth.users(id) on delete cascade,last_requested timestamptz not null);
alter table app_private.recovery_limits enable row level security;
create function public.claim_recovery(address text) returns text language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare target uuid;recipient text;
begin
 select u.id,u.email into target,recipient from auth.users u join public.profiles p on p.id=u.id
 where lower(u.email)=lower(address) and u.email_confirmed_at is not null and p.active and u.deleted_at is null;
 if target is null then return null;end if;
 insert into app_private.recovery_limits as l values(target,now()) on conflict(user_id) do update set last_requested=now() where l.last_requested < now()-interval '5 minutes';
 if found then return recipient;end if;
 return null;
end $$;
revoke all on function public.claim_recovery(text) from public,anon,authenticated;
grant execute on function public.claim_recovery(text) to service_role;
alter table public.application_settings alter column prototype set default false;
update public.application_settings set prototype=false where id=1;
