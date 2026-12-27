-- Additive Stripe webhook idempotency and audit migration.
-- Apply after sql/setup.sql. It creates no customer or finance records.
begin;

create table if not exists public.stripe_webhook_events(
 event_id text primary key check (char_length(event_id) between 1 and 255),
 event_type text not null check (char_length(event_type) between 1 and 255),
 status text not null check (status in ('processing','processed','failed')),
 attempts integer not null default 1 check (attempts > 0),
 last_error text,
 received_at timestamptz not null default now(),
 processed_at timestamptz,
 updated_at timestamptz not null default now()
);
alter table public.stripe_webhook_events enable row level security;
revoke all on public.stripe_webhook_events from anon, authenticated, public;
grant select,insert,update,delete on public.stripe_webhook_events to service_role;

create or replace function public.claim_webhook_event(p_event_id text,p_event_type text)
returns table(claimed boolean,status text) language plpgsql set search_path=public as $$
begin
 return query with claimed_event as (
  insert into public.stripe_webhook_events(event_id,event_type,status,attempts,last_error,received_at,updated_at)
  values(p_event_id,p_event_type,'processing',1,null,now(),now())
  on conflict(event_id) do update set
   event_type=excluded.event_type,status='processing',attempts=public.stripe_webhook_events.attempts+1,
   last_error=null,updated_at=now()
  where public.stripe_webhook_events.status='failed'
    or (public.stripe_webhook_events.status='processing' and public.stripe_webhook_events.updated_at<=now()-interval '15 minutes')
  returning true as claimed, public.stripe_webhook_events.status
 ) select * from claimed_event
 union all select false,e.status from public.stripe_webhook_events e
  where e.event_id=p_event_id and not exists(select 1 from claimed_event);
end $$;

create or replace function public.complete_webhook_event(p_event_id text)
returns boolean language sql set search_path=public as $$
 update public.stripe_webhook_events set status='processed',processed_at=now(),updated_at=now(),last_error=null
 where event_id=p_event_id and status='processing' returning true
$$;

create or replace function public.fail_webhook_event(p_event_id text,p_error text)
returns boolean language sql set search_path=public as $$
 update public.stripe_webhook_events set status='failed',last_error=left(coalesce(p_error,''),500),updated_at=now()
 where event_id=p_event_id and status='processing' returning true
$$;

revoke execute on function public.claim_webhook_event(text,text) from public, anon, authenticated;
grant execute on function public.claim_webhook_event(text,text) to service_role;
revoke execute on function public.complete_webhook_event(text) from public, anon, authenticated;
grant execute on function public.complete_webhook_event(text) to service_role;
revoke execute on function public.fail_webhook_event(text,text) from public, anon, authenticated;
grant execute on function public.fail_webhook_event(text,text) to service_role;
commit;
