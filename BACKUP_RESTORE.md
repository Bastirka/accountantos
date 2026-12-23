# AccountantOS backup / restore release gate

Status: **PARTIALLY VERIFIED**. A staging database and Storage-metadata restore drill
passed on 2026-12-23 using a local disposable PostgreSQL 17 target. Staging uses a
Free plan organization, so Supabase managed backups remain unavailable.
Do not treat user JSON export or a database-only backup as disaster recovery. Supabase
database backups exclude the underlying Storage file bytes.

## Required backup set
1. Use the supported Supabase CLI logical backup procedure (schema, roles, data, Auth
   and required configuration) or an approved platform backup. Check current CLI docs
   and command help. Keep database credentials out of shell arguments, git and logs.
2. Separately export Storage object bytes and a manifest of relative object paths,
   SHA-256 digests, byte sizes and content types using the supported Storage API or
   S3-compatible client. Do not copy or modify Storage metadata tables as a substitute.
3. Encrypt the backup and manifest with separately managed recovery keys. Store an
   encrypted copy outside the source project, with restricted access and defined
   retention. Record timestamp, schema version, project ref, counts and backup digests.
4. Ensure database and object snapshots are consistent: pause application writes
   during the snapshot or use a reviewed consistency strategy. Never expose or
   reuse production Stripe credentials in the restore environment.

## Isolated restore drill
- Obtain owner approval for a separate, disposable, possibly billable restore target.
  Verify its project ref against the source before every command. Never restore over
  production or the existing shared staging project.
- Restore database and roles using the supported platform/CLI procedure. Restore private
  bucket configuration and object bytes through supported APIs. For test use only
  synthetic companies, documents and separately scoped credentials.
- Compare table counts, fixture values, document manifest digests, storage content
  types, object count and missing/unregistered object count. Run
  `sql/audit_permissions.sql` and `sql/audit_storage.sql` on the isolated target.
- Exercise two-account login, document upload/download, archive/restore and workspace
  reads. Verify a different user cannot access the restored data. Check Stripe remains
  disabled or configured only to its sandbox.
- Record recovery point age, actual elapsed restore time, exact backup identifier,
  observed pass/fail and reviewer. Proposed beta targets: RPO <= 24h and RTO <= 4h;
  owner must approve and prove them with a real drill. Remove only the reviewed
  disposable fixture environment, with explicit confirmation.

## Provider references
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- https://supabase.com/docs/guides/storage/management/download-objects

## 2026-12-23 staging restore drill evidence

- Created a full logical staging database dump and verified its SHA-256 digest before use.
- A local PostgreSQL 17 target cannot install the Supabase-managed `supabase_vault`
  extension. A second restore-test dump excluded only that provider extension and
  restored the `public`, `auth` and `storage` schemas with their ACLs into a disposable
  local database. This limitation does not invalidate the full source dump; it documents
  the difference between a managed Supabase target and a vanilla PostgreSQL target.
- Source and restored counts matched for `public.workspaces`, `public.billing_accounts`,
  `public.checkout_locks`, `auth.users`, `auth.identities`, `storage.buckets`, and
  `storage.objects`.
- The restored copy passed `sql/audit_permissions.sql` and `sql/audit_storage.sql` with
  every check true. The source had zero Storage objects, so this drill does not prove
  object-byte export or restoration.
- The local restore database and temporary connection material are removed after the
  recorded verification. The local dump was moved to the operator's Trash for
  recoverable cleanup, not retained as a release backup. A future release drill must repeat the process after a
  synthetic document has been uploaded and include a Storage object manifest.
