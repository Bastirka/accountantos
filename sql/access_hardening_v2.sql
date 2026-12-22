-- Staging-tested permission hardening. No records are modified.
-- Apply after setup.sql and checkout_lock_v1.sql. PostgreSQL 17 / Supabase.
begin;
revoke all on public.workspaces, public.billing_accounts, public.checkout_locks from anon, authenticated, public;
grant select on public.workspaces, public.billing_accounts to authenticated;
grant select,insert,update,delete on public.workspaces, public.billing_accounts, public.checkout_locks to service_role;
revoke execute on function public.claim_checkout_lock(uuid,uuid) from public, anon, authenticated;
grant execute on function public.claim_checkout_lock(uuid,uuid) to service_role;
revoke execute on function public.save_checkout_session(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.save_checkout_session(uuid,uuid,text) to service_role;
revoke execute on function public.release_checkout_lock(uuid,uuid) from public, anon, authenticated;
grant execute on function public.release_checkout_lock(uuid,uuid) to service_role;
commit;
