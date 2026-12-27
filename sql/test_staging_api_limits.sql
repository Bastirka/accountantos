-- Use a synthetic staging account with no prior counters.
begin;
set local role service_role;
do $$
declare
  u uuid := current_setting('aos.synthetic_user_id')::uuid;
begin
  if has_function_privilege('authenticated','public.consume_api_request(uuid,text)','execute')
    or has_function_privilege('anon','public.consume_api_request(uuid,text)','execute')
    then raise exception 'Unexpected execution grant'; end if;
  for i in 1..5 loop
    if not public.consume_api_request(u,'checkout') then raise exception 'Early denial'; end if;
  end loop;
  if public.consume_api_request(u,'checkout') then raise exception 'Over limit'; end if;
  if not public.consume_api_request(u,'portal') then raise exception 'Scope collision'; end if;
  update public.api_limits set minute_start=minute_start-interval '1 minute'
    where user_id=u and scope='checkout';
  if not public.consume_api_request(u,'checkout') then raise exception 'Reset failed'; end if;
end $$;
rollback;
