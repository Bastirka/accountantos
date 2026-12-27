begin;
create table if not exists public.api_limits (
  user_id uuid references auth.users(id) on delete cascade,
  scope text not null,
  minute_start timestamptz not null,
  hits integer not null check (hits > 0),
  primary key(user_id,scope)
);
alter table public.api_limits enable row level security;
revoke all on public.api_limits from public, anon, authenticated;
grant select,insert,update on public.api_limits to service_role;

create or replace function public.consume_api_request(p_user uuid,p_scope text)
returns boolean language plpgsql security invoker set search_path=pg_catalog as $$
declare
  cap integer := case p_scope when 'checkout' then 5 when 'portal' then 10
    when 'documents' then 60 when 'billing' then 60 when 'workspace' then 120 end;
begin
  if cap is null then raise exception 'Unknown scope'; end if;
  insert into public.api_limits as bucket(user_id,scope,minute_start,hits)
  values(p_user,p_scope,date_trunc('minute',clock_timestamp()),1)
  on conflict(user_id,scope) do update set
    minute_start=greatest(bucket.minute_start,excluded.minute_start),
    hits=case when bucket.minute_start < excluded.minute_start then 1 else bucket.hits+1 end
  where bucket.minute_start < excluded.minute_start or bucket.hits < cap;
  return found;
end $$;
revoke all on function public.consume_api_request(uuid,text) from public,anon,authenticated;
grant execute on function public.consume_api_request(uuid,text) to service_role;
commit;
