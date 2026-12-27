-- AccountantOS: secure initial setup. Run in Supabase SQL Editor (do not expose any secret).
-- This is a migration template; do not re-run against live data without a reviewed backup.
create table if not exists public.workspaces(
 user_id uuid primary key references auth.users(id) on delete cascade,
 payload jsonb not null default '{"companies":[],"current":"","transactions":[],"invoices":[]}'::jsonb,
 updated_at timestamptz not null default now(),
 constraint workspace_payload_object check(jsonb_typeof(payload)='object'),
 constraint workspace_payload_size check(octet_length(payload::text)<=5000000)
);
alter table public.workspaces enable row level security;
drop policy if exists "workspace owner read" on public.workspaces;
drop policy if exists "workspace owner insert" on public.workspaces;
drop policy if exists "workspace owner update" on public.workspaces;
drop policy if exists "workspace owner delete" on public.workspaces;
create policy "workspace owner read" on public.workspaces for select to authenticated using ((select auth.uid())=user_id);
-- The browser can read only its own workspace under RLS; all mutations must pass the
-- authenticated /api/workspace server endpoint, which enforces paid plan limits.
grant usage on schema public to authenticated, service_role;
revoke all on public.workspaces from anon, authenticated, public;
grant select on public.workspaces to authenticated;
grant select,insert,update,delete on public.workspaces to service_role;

create table if not exists public.billing_accounts(
 user_id uuid primary key references auth.users(id) on delete cascade,
 stripe_customer_id text unique,
 stripe_subscription_id text unique,
 stripe_price_id text,
 plan text,
 status text not null default 'inactive',
 current_period_end timestamptz,
 updated_at timestamptz not null default now()
);
alter table public.billing_accounts enable row level security;
drop policy if exists "billing owner read" on public.billing_accounts;
create policy "billing owner read" on public.billing_accounts for select to authenticated using ((select auth.uid())=user_id);
revoke all on public.billing_accounts from anon, authenticated, public;
grant select on public.billing_accounts to authenticated;
grant select,insert,update,delete on public.billing_accounts to service_role;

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
