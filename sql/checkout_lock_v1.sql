-- Additive staging migration. It never changes finance records or auth users.
begin;
create table if not exists public.checkout_locks(
 user_id uuid primary key references auth.users(id) on delete cascade,
 token uuid not null,
 session_id text unique,
 expires_at timestamptz not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.checkout_locks enable row level security;
revoke all on public.checkout_locks from anon, authenticated, public;
grant select,insert,update,delete on public.checkout_locks to service_role;
create or replace function public.claim_checkout_lock(p_user_id uuid,p_token uuid)
returns table(claimed boolean,session_id text) language plpgsql set search_path=public as $$
begin
 return query with claimed_lock as (
  insert into public.checkout_locks(user_id,token,session_id,expires_at,updated_at)
  values(p_user_id,p_token,null,now()+interval '24 hours',now())
  on conflict(user_id) do update set token=excluded.token,session_id=null,expires_at=excluded.expires_at,updated_at=excluded.updated_at
  where public.checkout_locks.expires_at <= now()
  returning true as claimed, public.checkout_locks.session_id
 ) select * from claimed_lock union all select false,l.session_id from public.checkout_locks l where l.user_id=p_user_id and not exists(select 1 from claimed_lock);
end $$;
create or replace function public.save_checkout_session(p_user_id uuid,p_token uuid,p_session_id text)
returns boolean language sql set search_path=public as $$
 update public.checkout_locks set session_id=p_session_id,updated_at=now() where user_id=p_user_id and token=p_token returning true
$$;
create or replace function public.release_checkout_lock(p_user_id uuid,p_token uuid)
returns boolean language sql set search_path=public as $$
 delete from public.checkout_locks where user_id=p_user_id and token=p_token returning true
$$;
revoke execute on function public.claim_checkout_lock(uuid,uuid) from public, anon, authenticated;
grant execute on function public.claim_checkout_lock(uuid,uuid) to service_role;
revoke execute on function public.save_checkout_session(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.save_checkout_session(uuid,uuid,text) to service_role;
revoke execute on function public.release_checkout_lock(uuid,uuid) from public, anon, authenticated;
grant execute on function public.release_checkout_lock(uuid,uuid) to service_role;
commit;
