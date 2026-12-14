-- Capture the receiver with the issuer and party at issue time.
create function app_private.snapshot_receiver() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
 new.snapshot := new.snapshot || jsonb_build_object('receiver_name',
   (select receiver_name from outward_entries where id = new.entry_id));
 return new;
end $$;
revoke all on function app_private.snapshot_receiver() from public, anon, authenticated;
create trigger capture_gate_pass_receiver before insert on public.gate_pass_details
for each row execute function app_private.snapshot_receiver();
