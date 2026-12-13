create function public.query_entries(search_text text default '',kind text default '',from_date date default null,to_date date default null,oldest boolean default false,with_deleted boolean default false,page_offset integer default 0,page_size integer default 100) returns setof jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 perform app_private.actor();
 return query select entry_document(e.id) from outward_entries e where (with_deleted or e.deleted_at is null) and (kind='' or e.outward_type=kind) and (from_date is null or e.date>=from_date) and (to_date is null or e.date<=to_date) and (search_text='' or position(lower(search_text) in lower(e.gp_number))>0 or position(lower(search_text) in lower(e.party_name))>0)
 order by case when oldest then e.date end asc,case when not oldest then e.date end desc,case when oldest then e.id end asc,case when not oldest then e.id end desc limit least(greatest(page_size,1),500) offset greatest(page_offset,0);
end $$;
revoke all on function public.query_entries(text,text,date,date,boolean,boolean,integer,integer) from public,anon;
grant execute on function public.query_entries(text,text,date,date,boolean,boolean,integer,integer) to authenticated;
