-- Run after webhook_events_v1.sql in isolated staging or local PostgreSQL.
begin;
set local role service_role;
do $$
declare
  key_id text := 'evt_fixture_' || gen_random_uuid();
  result record;
  client_role text;
begin
  foreach client_role in array array['anon','authenticated'] loop
    if has_table_privilege(client_role,'public.stripe_webhook_events','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
      or has_function_privilege(client_role,'public.claim_webhook_event(text,text)','EXECUTE')
      or has_function_privilege(client_role,'public.complete_webhook_event(text)','EXECUTE')
      or has_function_privilege(client_role,'public.fail_webhook_event(text,text)','EXECUTE')
    then raise exception 'Unexpected webhook access for %',client_role;
    end if;
  end loop;
  select * into strict result from public.claim_webhook_event(key_id,'test');
  if result.claimed is not true then raise exception 'First claim failed'; end if;
  select * into strict result from public.claim_webhook_event(key_id,'test');
  if result.claimed is not false or result.status <> 'processing' then raise exception 'Duplicate claim'; end if;
  if public.fail_webhook_event(key_id,'synthetic') is not true then raise exception 'Failure missing'; end if;
  select * into strict result from public.claim_webhook_event(key_id,'test');
  if result.claimed is not true then raise exception 'Retry failed'; end if;
  if public.complete_webhook_event(key_id) is not true then raise exception 'Completion failed'; end if;
  select * into strict result from public.claim_webhook_event(key_id,'test');
  if result.claimed is not false or result.status <> 'processed' then raise exception 'Replay accepted'; end if;
  if (select attempts from public.stripe_webhook_events where event_id=key_id) is distinct from 2
  then raise exception 'Incorrect attempt count'; end if;
end $$;
rollback;
