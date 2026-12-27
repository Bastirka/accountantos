# AccountantOS preproduction audit — 2026-12-11

## Decision: NO-GO for real client financial records and live billing
Scope: launch-readiness source changes and GitHub CI, not a live infrastructure audit. Latest verified baseline: 070afc64156dfbae5688a89cb457959c1444c39a, Actions run 48860903423 successful. Subsequent commits require fresh CI. Unit and mocked API tests do not establish production security.

| Area | Evidence / remaining gate |
|---|---|
| Authentication | Existing authenticated API tests; verify real email verification, password reset, session expiry and logout in staging. |
| Tenant isolation | Mocked API tests; run sql/audit_permissions.sql read-only against target database, verify RLS/grants and direct REST denial with two nonprivileged users. |
| Storage | Private bucket and signed URL checks in code; verify actual bucket policies, cross-user access denial, upload limits, expired URLs, orphan cleanup. |
| Archive | Restore and server protections implemented; test reload, concurrent edits, company deletion restrictions, retention and authorized purge procedure. |
| OCR | Browser PDF/image code and source checks; test real synthetic Latvian receipts, scanned/mixed PDFs, 20-page limit, CDN failure, mobile memory, logout during OCR. |
| VAT | Cent arithmetic and document summary/CSV tests; accountant must validate tax treatment, mixed rates, credit notes, dates, deductibility and sales/purchase separation. Not a tax return. |
| Reconciliation | Partial allocations and server validation; test direction, concurrent approval, duplicate bank IDs, rejected suggestions, legacy records. No automatic migration or split payment across invoices. |
| Billing | Sandbox only; test checkout, webhook signature/replay, cancellation, renewal, failed payments, portal and entitlement changes. Live requires explicit approval. |
| Backup | Obtain encrypted backup and prove restore in isolated staging; record RPO/RTO. |
| Privacy | Approve DPA, privacy notice, subprocessors, retention, access/export/deletion process and legal seller details. |
| Operations | Verify secrets, dependency audit, rate limits, monitoring, alerts, incident response, rollback and support ownership. |
| Browser | Run full end-to-end staging smoke test on desktop and mobile with synthetic data. |

## Compatibility
CSV invoices accept optional direction: purchase (negative bank payment) or sale (positive receipt). Missing direction must not be inferred. Transactions accept optional bankTransactionId, unique within company; bank identifiers should be namespaced by bank/account if necessary. Legacy approved links need explicit review and direction before enforcing migration; do not silently infer or discard financial allocations.

## Release sequence
1. Green CI at exact candidate commit; review changes and dependency/security findings.
2. Backup and restore drill; isolated staging with synthetic data.
3. Execute gates above and record dated evidence, responsible reviewer and pass/fail.
4. Accountant and security/privacy approval; resolve all blockers.
5. Explicit owner authorization for merge/deploy and separately for live billing. Roll back on data integrity or isolation failure.

## 2026-12-12 launch-readiness update

- Added `sql/checkout_lock_v1.sql`: a database-enforced, per-user Checkout lease. A parallel request cannot create a second Stripe Checkout session; after the first session is recorded, repeat requests reuse it. Expired Stripe Checkout events release only the matching lock token.
- Local regression suite: 71/71 passed, including parallel Checkout and expired-session webhook paths. The staging migration was applied to `ejcrausartgysxehixfx`.
- This is not an end-to-end Stripe result until the new Preview is deployed with staging-only Stripe keys and the synthetic-account scenario is executed. GitHub Actions did not report a status for the previously deployed commit; Vercel reported the Preview as READY.

## 2026-12-12 staging browser evidence

- Created two auto-confirmed synthetic Auth users in `ejcrausartgysxehixfx`; email confirmation was restored immediately afterwards.
- Fixed a release-blocking Preview defect: the browser had a hardcoded production Supabase reference, so staging users could not authenticate. Commit `8cc681b` replaces it with the deployment's browser-safe `/api/config` values.
- Verified in the deployed Preview: both synthetic users authenticated; user A saved `Sintētisks A SIA`; after logout/login as user B, that company was not visible; after returning to A, it persisted. This proves the browser-to-staging authentication, write, reload and basic tenant-isolation path.
- Stripe billing controls remain disabled because this Preview has no staging-only Stripe Sandbox settings. CSV/PDF OCR, invoice/reconciliation, backup/restore and mobile require separate recorded execution before beta approval.

## 2026-12-22 staging database evidence

- Reviewed the active isolated staging database only. The original 10 authorization checks passed; the expanded 20-check audit exposed 5 gaps: authenticated non-DML table privileges (including TRUNCATE) on workspaces and billing, plus execute grants on all 3 Checkout RPCs to unprivileged roles. The RPCs were security invoker and the checkout table already denied unprivileged access, so this is defense-in-depth, not evidence of exploitation.
- Applied the permission-only `sql/access_hardening_v2.sql` migration on staging. No client records modified. Re-ran the expanded read-only audit: 20/20 passed. Existing owner SELECT policies and service-role writes preserved.
- Live database role-switch test using the two pre-existing synthetic accounts: owner could read its workspace; second account could not view it. Direct client writes and anonymous reads denied by grants. Test file `sql/test_staging_isolation.sql`.
- Live database Checkout RPC regression: service role can claim a lock, duplicate sequential claims are denied, correct-token session save and reuse work, wrong-token save/release are rejected and correct-token release works. The test runs in a rollback transaction. This is not a simultaneous real Stripe checkout test. See `sql/test_staging_checkout_lock.sql`.
- Advisor: one password-security warning (leaked password protection disabled). The documents bucket is not yet present in staging; signed upload/download lifecycle and direct Storage access tests remain pending. End-to-end Stripe Sandbox and production read-only audit remain unverified. No production changes, no live payments, no real financial records.

- Local Node regression suite after SQL/template updates: 78/78 passed, including four added permission-hardening source checks. GitHub CI and release-candidate Preview must still be verified at the new commit.

## 2026-12-22 document Storage review

- Read-only staging inspection: Storage RLS enabled on both buckets and objects, and zero Storage policies. The documents bucket does not yet exist; 0 registered documents and 0 stored objects. Expanded `sql/audit_storage.sql` returned 6/8 true (the 2 bucket configuration checks failed; empty inventory checks are not a live upload test).
- Hardened upload/download and workspace document registration: strict three-segment owner/company paths, UUID-format new object names, explicit non-overwrite upload tickets, actual Storage metadata size/MIME verification before registering or signing downloads, and immutable size/type for saved objects. Invalid requests no longer initialize the bucket.
- Local Node suite 82/82 passed, including malicious-path, wrong-company, missing-object and metadata-mismatch regression tests with mocked Storage. Verification against real Storage is still required; no claim of malware scanning, orphan cleanup or full abuse prevention.
- Storage dashboard required reauthentication; no bucket was created. Free organization plan identified. `BACKUP_RESTORE.md` specifies separate database/object backups and an isolated restore drill; no full backup or restore has been performed. No production changes.
## 2026-12-23 staging infrastructure verification

- The `launch-readiness` Preview at commit `9aed0b0` is READY. Its CI run completed successfully after `npm ci`, the high-severity production-dependency audit, and the 74-test regression suite.
- The Preview exposes only the staging Supabase URL and publishable key. Its branch-scoped environment has `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and a server-only `SUPABASE_SECRET`; it has no Stripe variables. Billing therefore remains disabled in staging.
- The read-only permission audit in `sql/audit_permissions.sql` was executed against `ejcrausartgysxehixfx`. All ten checks returned `true`; `workspaces` and `billing_accounts` have owner-only `SELECT` policies and direct client write privileges remain revoked.
- An unauthenticated request to the deployed workspace API returned `401`. Unauthenticated direct REST reads of `workspaces` and `billing_accounts` also returned `401`.
- Supabase has no performance or health advisor findings. Security advisor findings: `checkout_locks` has RLS with no client policy (expected for a server-only checkout-lock table) and leaked-password protection is disabled. The latter remains an open staging/Auth configuration action.
- A direct authenticated cross-user REST test could not be completed safely with the available management interfaces: manually writing Auth rows created an invalid Auth state and returned an Auth database error on password login. The two temporary users and their workspaces were removed immediately; no test rows remain. Use Supabase Auth Admin/API-created synthetic users, then repeat the two-user REST and browser isolation tests.

## 2026-12-23 staging document Storage configuration

- Created the `documents` bucket in the isolated staging project only. It is private, limited to 10 MiB, and permits only `image/jpeg`, `image/png`, and `application/pdf`.
- Re-ran `sql/audit_storage.sql`: 8/8 configuration and metadata checks passed. Storage RLS remains enabled and no direct-client Storage policies were added.
- An unauthenticated synthetic JPEG upload reached the bucket MIME validation but was rejected by Storage RLS (`403`); no object was created. This verifies the server-signed access model denies direct writes.
- Full authenticated upload, registered-metadata, signed-download, expiry and cross-user download tests remain open. They require a valid staging synthetic-user JWT or a server-issued upload ticket; deployment secret values are intentionally not retrievable through the connected environment interface.

## 2026-12-23 local restore drill

- On the Free-plan staging project, generated a full logical database dump, verified its SHA-256 digest, and restored the application schemas, Auth schema, Storage metadata and ACLs into a disposable local PostgreSQL 17 target. No production service, Live Stripe resource or customer data was used.
- Row counts matched for workspace, billing, checkout-lock, Auth and Storage metadata tables. The restored database passed `sql/audit_permissions.sql` and `sql/audit_storage.sql` with all checks true.
- The managed-only `supabase_vault` extension is unavailable in vanilla PostgreSQL, so it was excluded only from the local restore-test dump. The full source dump remains the recovery artifact for a managed Supabase target.
- Staging had zero Storage objects; this is a successful database/metadata drill, not proof that object bytes can be exported and restored. Repeat with a synthetic uploaded document and object manifest before beta approval. The local restore database and connection material are removed after verification; the temporary dump was moved to Trash for recoverable cleanup.

## 2026-12-23 staging document-cycle browser evidence

- The current `launch-readiness` deployment at commit `41e4125` was READY. The legacy `accountantos-chi` alias served an older Preview and returned a browser-auth `Failed to fetch`; it must not be used as current staging evidence.
- Created two auto-confirmed synthetic staging users and, as user A, created one synthetic company and uploaded a 1 KiB synthetic PDF through the deployed browser flow. The application displayed the stored document and PDF preview.
- After logout/login as user B, the document inbox showed `0 documents`; user A's document was not visible. This verifies the deployed Auth, workspace registration and browser-visible tenant-isolation path using synthetic data.
- The synthetic Storage object was deleted through the Storage UI. The two synthetic Auth users and their temporary workspace records were then removed; no synthetic document-cycle data remains.
- The live signed-download expiry, direct cross-user signed-download denial, and object-byte backup/restore manifest remain open gates. The UI isolation result is not a substitute for those API-level checks.
- Fixed a verified staging defect: email confirmation redirects were pinned to the stale Preview alias. `authReturnUrl` now derives from `window.location.origin`, with a regression test preventing the old fixed alias from returning.

## 2026-12-23 staging document API evidence

- Fixed a staging access blocker in the `accountantos` Vercel project: Preview deployments had Vercel Authentication enabled, which redirected unauthenticated visitors and API checks to Vercel SSO. With explicit approval, this protection was disabled for pre-production Preview only; production was not changed.
- Using two auto-confirmed synthetic staging users, the deployed `launch-readiness` Preview accepted a server-issued PDF upload ticket (`200`), uploaded and registered the synthetic PDF (`200`/ `200`), and returned an owner-only signed download (`200`). Fetching that signed URL returned `200`.
- The signed URL response declares `expiresIn: 600` (10 minutes). A separate authenticated request from the other synthetic user for the same object returned `403 Forbidden`; direct server-side cross-user denial is therefore verified.
- The test does not yet prove rejection after a full 600-second wait. The synthetic object and the two synthetic users remain only for the pending cleanup and Storage-byte restore-manifest drill; they must be deleted before any beta approval.

## 2026-12-23 staging document API cleanup

- The synthetic PDF was removed through the staging Storage UI; the bucket confirmed deletion of one file.
- The two synthetic test workspaces and their auto-confirmed Auth users were removed in one targeted staging transaction. The completion result returned successfully with no rows. No production project, production deployment, or real customer record was accessed.
- Object-byte backup/restore remains an open gate: the current immutable-document model intentionally has no delete-and-replace endpoint, so a destructive in-place "restore" would not be a valid proof. A future drill needs an isolated restore target plus an exported object manifest before beta approval.

## 2026-12-23 signed-download expiry evidence

- Created one additional auto-confirmed synthetic staging user and one minimal synthetic PDF only to verify the issued signed URL lifecycle. The URL fetched successfully immediately after issue (200) and, without being regenerated, returned 400 after a full 610-second wait. The ten-minute expiry is therefore verified in the deployed Preview.
- The PDF was removed through the staging Storage UI, which confirmed deletion of one file. Its workspace and synthetic Auth user were then deleted in one targeted staging transaction, which completed successfully with no returned rows.
- This closes the signed-download expiry gate. Object-byte backup and restore into a genuinely isolated target remains open; it was not represented as a successful restore merely by re-uploading to the same staging bucket.

## 2026-12-26 Stripe Sandbox cycle

Tested the launch-readiness Preview (e4a217d) with isolated staging Auth and one synthetic customer linked to a Stripe test clock. PR #15 was still open. These results do not validate its event ledger in the deployed API.

- Evaluation allowed one company and rejected a two-company write (403). Checkout returned a Stripe URL (200). The session was expired without submitting the hosted form.
- Created a separate Starter subscription through the Sandbox API. The initial EUR 19 invoice and first renewal were paid in test mode. The Preview reported active, allowed three companies, accepted the two-company write (200), refused duplicate Checkout (409) and issued a portal URL (200).
- A simulated renewal decline left an open invoice and past_due status. The Preview returned evaluation and blocked the same write (403). Paying that invoice with a successful test method restored active status and writes (200). Billing briefly lagged behind workspace access during recovery.
- Scheduled cancellation took effect at period end. Stripe and the Preview reported canceled. Workspace reads succeeded with a one-company limit and the two-company write returned 403.
- The synthetic staging user and workspace remain for repeat testing. Hosted checkout completion, portal interactions, and deployed PR #15 replay behavior remain unverified.
