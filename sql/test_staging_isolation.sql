-- READ-ONLY, staging only. Requires exactly two synthetic Auth accounts and one workspace.
-- Never use this script on a database with real customer data.
do $test$
declare
  owner_id uuid;
  other_id uuid;
  visible_rows integer;
  foreign_rows integer;
begin
  if (select count(*) from auth.users) <> 2
     or (select count(*) from public.workspaces) <> 1 then
    raise exception 'Unexpected staging fixture; stop and prepare two synthetic users and one workspace';
  end if;
  select user_id into strict owner_id from public.workspaces;
  select id into strict other_id from auth.users where id <> owner_id;

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', owner_id, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if auth.uid() is distinct from owner_id then raise exception 'Owner identity mismatch'; end if;
  select count(*) into visible_rows from public.workspaces;
  select count(*) into foreign_rows from public.workspaces where user_id <> owner_id;
  if visible_rows <> 1 or foreign_rows <> 0 then raise exception 'Owner RLS test failed'; end if;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', other_id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', other_id, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if auth.uid() is distinct from other_id then raise exception 'Second identity mismatch'; end if;
  select count(*) into visible_rows from public.workspaces;
  select count(*) into foreign_rows from public.workspaces where user_id = owner_id;
  if visible_rows <> 0 or foreign_rows <> 0 then raise exception 'Cross-user RLS test failed'; end if;
  execute 'reset role';

  -- Check that direct mutations are blocked by actual table grants.
  if has_table_privilege('authenticated','public.workspaces','INSERT')
     or has_table_privilege('authenticated','public.workspaces','UPDATE')
     or has_table_privilege('authenticated','public.workspaces','DELETE')
     or has_table_privilege('anon','public.workspaces','SELECT') then
    raise exception 'Direct access is too broad';
  end if;
end
$test$;
select 'owner can read own workspace; second user cannot see it; direct client writes and anonymous reads denied' as result;
