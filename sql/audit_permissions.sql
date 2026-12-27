-- Read-only AccountantOS authorization audit.
-- Execute in Supabase SQL Editor. Every row must satisfy expected_ok = true.
-- Does not change or reveal financial records.
with checks as (
  select 'workspaces RLS enabled' as check_name,
    (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relname='workspaces') as expected_ok
  union all select 'billing_accounts RLS enabled',
    (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relname='billing_accounts')
  union all select 'authenticated cannot INSERT workspaces',
    not has_table_privilege('authenticated','public.workspaces','INSERT')
  union all select 'authenticated cannot UPDATE workspaces',
    not has_table_privilege('authenticated','public.workspaces','UPDATE')
  union all select 'authenticated cannot DELETE workspaces',
    not has_table_privilege('authenticated','public.workspaces','DELETE')
  union all select 'anon cannot SELECT workspaces',
    not has_table_privilege('anon','public.workspaces','SELECT')
  union all select 'authenticated cannot modify billing',
    not (
      has_table_privilege('authenticated','public.billing_accounts','INSERT')
      or has_table_privilege('authenticated','public.billing_accounts','UPDATE')
      or has_table_privilege('authenticated','public.billing_accounts','DELETE')
    )
  union all select 'service_role can read workspaces',
    has_table_privilege('service_role','public.workspaces','SELECT')
  union all select 'service_role can modify workspaces',
    has_table_privilege('service_role','public.workspaces','INSERT')
    and has_table_privilege('service_role','public.workspaces','UPDATE')
  union all select 'service_role can modify billing',
    has_table_privilege('service_role','public.billing_accounts','INSERT')
    and has_table_privilege('service_role','public.billing_accounts','UPDATE')
  union all select 'checkout_locks RLS enabled',
    (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relname='checkout_locks')
  union all
  select 'anon has no privileges: '||table_name,
    not has_table_privilege('anon','public.'||table_name,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  from (values ('workspaces'),('billing_accounts'),('checkout_locks')) as t(table_name)
  union all
  select 'authenticated read only: '||table_name,
    has_table_privilege('authenticated','public.'||table_name,'SELECT')
    and not has_table_privilege('authenticated','public.'||table_name,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  from (values ('workspaces'),('billing_accounts')) as t(table_name)
  union all select 'authenticated has no checkout_locks privileges',
    not has_table_privilege('authenticated','public.checkout_locks','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  union all
  select 'server-only execution: '||signature,
    coalesce(not has_function_privilege('anon',to_regprocedure('public.'||signature),'EXECUTE')
    and not has_function_privilege('authenticated',to_regprocedure('public.'||signature),'EXECUTE')
    and has_function_privilege('service_role',to_regprocedure('public.'||signature),'EXECUTE')
    and not (select prosecdef from pg_proc where oid=to_regprocedure('public.'||signature)),false)
  from (values ('claim_checkout_lock(uuid,uuid)'),('save_checkout_session(uuid,uuid,text)'),('release_checkout_lock(uuid,uuid)')) as f(signature)
)
select check_name, expected_ok from checks order by check_name;

-- Inspect all live policies (particularly unexpected broad policies).
select tablename,policyname,roles,cmd,qual,with_check
from pg_policies where schemaname='public' and tablename in ('workspaces','billing_accounts','checkout_locks')
order by tablename,policyname;
