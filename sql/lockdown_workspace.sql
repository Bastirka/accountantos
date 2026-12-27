-- AccountantOS: apply after deploying /api/workspace.
-- Blocks direct browser writes; authorized reads and server-only service_role writes remain.
begin;
grant usage on schema public to service_role;
grant select,insert,update,delete on public.workspaces to service_role;
revoke all on public.workspaces from anon, authenticated, public;
grant select on public.workspaces to authenticated;
alter table public.workspaces enable row level security;
alter table public.billing_accounts enable row level security;
grant select,insert,update on public.billing_accounts to service_role;
revoke all on public.billing_accounts from anon, authenticated, public;
grant select on public.billing_accounts to authenticated;
commit;
