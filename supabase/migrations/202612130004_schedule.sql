create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
-- The worker token is generated server-side and never appears in browser code.
select vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'kadam_worker_secret','Cron to Edge worker authentication') where not exists(select 1 from vault.decrypted_secrets where name='kadam_worker_secret');
select vault.create_secret('https://kxloziurybecjpmwizge.supabase.co','kadam_project_url','Deployment project URL') where not exists(select 1 from vault.decrypted_secrets where name='kadam_project_url');
create function public.authorize_worker(candidate text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select length(candidate)=64 and exists(select 1 from vault.decrypted_secrets where name='kadam_worker_secret' and decrypted_secret=candidate)
$$;
revoke all on function public.authorize_worker(text) from public,anon,authenticated;
grant execute on function public.authorize_worker(text) to service_role;
create function app_private.invoke_email_worker() returns bigint language plpgsql security definer set search_path=public,pg_temp as $$
declare request_id bigint;begin
 select net.http_post(url:=(select decrypted_secret from vault.decrypted_secrets where name='kadam_project_url')||'/functions/v1/email-worker',headers:=jsonb_build_object('Content-Type','application/json','x-worker-secret',(select decrypted_secret from vault.decrypted_secrets where name='kadam_worker_secret')),body:='{}'::jsonb,timeout_milliseconds:=60000) into request_id;
 return request_id;
end $$;
revoke all on function app_private.invoke_email_worker() from public,anon,authenticated;
-- 03:30 UTC = 09:00 Asia/Kolkata. Date logic itself uses Asia/Kolkata.
select cron.schedule('kadam-daily-overdue','30 3 * * *','select public.run_overdue_check();');
select cron.schedule('kadam-email-outbox','*/5 * * * *','select app_private.invoke_email_worker();');
