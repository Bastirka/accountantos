import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = name => fs.readFileSync(new URL('../sql/'+name, import.meta.url), 'utf8');
const scopes = ['claim_checkout_lock(uuid,uuid)', 'save_checkout_session(uuid,uuid,text)', 'release_checkout_lock(uuid,uuid)'];
test('initial setup and existing deployments restrict all Checkout RPCs to the service role', () => {
  for (const file of ['setup.sql','checkout_lock_v1.sql','access_hardening_v2.sql']) {
    const sql = read(file);
    for (const signature of scopes) {
      assert.ok(sql.includes('revoke execute on function public.'+signature+' from public, anon, authenticated;'), file+' '+signature);
      assert.ok(sql.includes('grant execute on function public.'+signature+' to service_role;'), file+' '+signature);
    }
  }
});
test('permission-only upgrade removes all direct-client privileges and restores only authenticated reads', () => {
  const sql = read('access_hardening_v2.sql');
  assert.match(sql,/begin\s*;/i);
  assert.match(sql,/commit\s*;/i);
  assert.match(sql,/revoke all on public\.workspaces, public\.billing_accounts, public\.checkout_locks from anon, authenticated, public;/i);
  assert.match(sql,/grant select on public\.workspaces, public\.billing_accounts to authenticated;/i);
  assert.doesNotMatch(sql,/\b(insert into|delete from|update public\.|truncate table|drop table)\b/i);
  assert.doesNotMatch(sql,/grant[^;]*\bto\s+(?:anon|public)\b/i);
});
test('fresh and legacy setup scripts do not leave broad client table grants', () => {
  for (const file of ['setup.sql','lockdown_workspace.sql','fix_billing_permissions.sql','normalize_workspace_v1.sql','checkout_lock_v1.sql']) {
    const sql = read(file);
    assert.match(sql,/revoke all on (?:table )?public\.[^;]* from anon, authenticated, public;/i, file);
    assert.doesNotMatch(sql,/revoke insert,\s*update,\s*delete on [^;]* from authenticated;/i,file);
  }
});
test('live audit covers non-DML grants, Checkout ACLs and role-level isolation fixture', () => {
  const sql=read('audit_permissions.sql');
  assert.match(sql,/TRUNCATE,REFERENCES,TRIGGER,MAINTAIN/);
  assert.match(sql,/has_function_privilege\('authenticated'/);
  assert.match(sql,/has_function_privilege\('anon'/);
  assert.match(sql,/has_function_privilege\('service_role'/);
  const fixture=read('test_staging_isolation.sql');
  assert.match(fixture,/set local role authenticated/);
  assert.match(fixture,/Cross-user RLS test failed/);
});
