# Staging setup

Apply `sql/api_limits_v1.sql` before deploying the authenticated API changes.
Set `aos.synthetic_user_id` to an existing synthetic UUID in the same SQL session
before running `sql/test_staging_api_limits.sql`. The test rolls back all counters.
Each verified user has separate fixed UTC minute quotas for checkout (5), portal (10),
billing (60), documents (60) and workspace (120). Reads and writes share a route quota.
Exhaustion returns 429 with Retry-After 60. Quota service failures return 503.
Invalid sessions, public config and Stripe webhooks are outside these counters.
Use edge controls separately for anonymous traffic. Roll back the API first and retain the counters.
Use existing accountantos preview deployments from launch-readiness; do not promote. A second Vercel project exists (accountantos-r95z), but its backend isolation is not verified. Do not delete either project.
Before authenticated testing, configure a separate Supabase project and Stripe test account/keys in Preview only. Verify project references independently; never copy production service credentials. Apply sql/setup.sql only to the new empty database. Restrict preview access. Verify two synthetic users cannot read each other's records.

For the current launch-readiness candidate, apply `sql/checkout_lock_v1.sql` to staging before its Preview deployment. It adds an additive, 24-hour per-user Checkout lock and RPCs used to prevent parallel Checkout sessions; it does not modify workspace, billing, or Auth records.

Apply `sql/access_hardening_v2.sql` after the checkout lock migration on existing staging environments. Run `sql/audit_permissions.sql` (all checks must pass) and `sql/test_staging_isolation.sql` against staging only, with the two synthetic users and one test workspace. Run `sql/test_staging_checkout_lock.sql` to verify the database lock and token checks with rollback (requires two synthetic users and no existing locks). The role-switch test exercises database RLS; it does not replace end-to-end Data API, Storage or Stripe Sandbox testing.

Preview must expose the staging `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. The browser fetches these safe values from `/api/config`; it must never have a hardcoded Supabase project reference.

## Document Storage gate
- In this staging project only, create a private `documents` bucket via the Storage API/dashboard (or let the server initialize it on the first valid upload). Set the 10 MiB limit and allow only `image/jpeg,image/png,application/pdf`. Do not add direct-client Storage policies; access is server-issued and signed.
- Run `sql/audit_storage.sql` before and after the synthetic document test. A missing bucket fails the first two checks. A zero-object database makes the integrity checks vacuously pass; this is not an upload/download test.
- Upload a harmless synthetic JPG, PNG and PDF with an authenticated test account that owns a company. Verify actual size/type match registered metadata, reload and reopen. Check another test account cannot retrieve the document, direct Storage requests are denied, and a signed download expires. Exercise invalid type/size, duplicate/replayed upload token and orphan handling. Do not upload client data.
- New object registration is checked against Storage metadata, and new paths must match the generated UUID filename format. Existing records must use canonical owner/company paths; review any legacy incompatible paths before rollout. MIME metadata validation is not file-content or malware scanning.
- Follow `BACKUP_RESTORE.md` before release; do not restore over shared staging or production.
## Smoke test
Import invoices CSV:
```csv
number,partner,total,date,direction
TEST-001,Synthetic SIA,121.00,2026-12-01,sale
TEST-002,Synthetic Supplier,60.50,2026-12-02,purchase
```
Import transactions CSV:
```csv
date,description,amount,reference,bankTransactionId
2026-12-03,Synthetic payment,60,TEST-001,test-1
2026-12-04,Synthetic payment,61,TEST-001,test-2
2026-12-05,Synthetic expense,-60.50,TEST-002,test-3
```
Approve both partial payments; verify zero balance, reject overpayment and wrong direction, reimport and verify duplicate prevention. Import a legacy invoice without direction, edit it explicitly, then approve. Verify persistence after reload and isolation with second user. Test synthetic PDF OCR, archive/restore, VAT export, and Stripe sandbox lifecycle. Record exact deployment SHA and results.
Status: runbook prepared; backend isolation and browser execution pending.
