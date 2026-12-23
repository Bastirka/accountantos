-- STAGING ONLY: real database Checkout RPC regression. All test writes roll back.
begin;
do $test$
declare
  owner_id uuid;
  token_a uuid := gen_random_uuid();
  token_b uuid := gen_random_uuid();
  session_fixture text := 'cs_test_sql_' || gen_random_uuid()::text;
  result record;
begin
  if (select count(*) from auth.users) <> 2
     or (select count(*) from public.checkout_locks) <> 0 then
    raise exception 'Unexpected staging fixture; stop';
  end if;
  select id into owner_id from auth.users order by id limit 1;

  execute 'set local role service_role';
  select * into result from public.claim_checkout_lock(owner_id,token_a);
  if result.claimed is distinct from true then raise exception 'Service role could not claim lock'; end if;

  select * into result from public.claim_checkout_lock(owner_id,token_b);
  if result.claimed is distinct from false then raise exception 'Second lock unexpectedly claimed'; end if;

  if public.save_checkout_session(owner_id,token_b,session_fixture) is true then
    raise exception 'Wrong token saved session';
  end if;
  if public.save_checkout_session(owner_id,token_a,session_fixture) is distinct from true then
    raise exception 'Correct token could not save session';
  end if;

  select * into result from public.claim_checkout_lock(owner_id,token_b);
  if result.claimed is distinct from false or result.session_id is distinct from session_fixture then
    raise exception 'Existing checkout session was not returned';
  end if;
  if public.release_checkout_lock(owner_id,token_b) is true then
    raise exception 'Wrong token released lock';
  end if;
  if public.release_checkout_lock(owner_id,token_a) is distinct from true then
    raise exception 'Correct token could not release lock';
  end if;
  execute 'reset role';
end
$test$;
rollback;
select 'Checkout RPC service role claim, duplicate prevention, session reuse and token-scoped release passed' as result;
