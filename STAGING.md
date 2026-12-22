# Staging setup
Use existing accountantos preview deployments from launch-readiness; do not promote. A second Vercel project exists (accountantos-r95z), but its backend isolation is not verified. Do not delete either project.
Before authenticated testing, configure a separate Supabase project and Stripe test account/keys in Preview only. Verify project references independently; never copy production service credentials. Apply sql/setup.sql only to the new empty database. Restrict preview access. Verify two synthetic users cannot read each other's records.

For the current launch-readiness candidate, apply `sql/checkout_lock_v1.sql` to staging before its Preview deployment. It adds an additive, 24-hour per-user Checkout lock and RPCs used to prevent parallel Checkout sessions; it does not modify workspace, billing, or Auth records.

Apply `sql/access_hardening_v2.sql` after the checkout lock migration on existing staging environments. Run `sql/audit_permissions.sql` (all checks must pass) and `sql/test_staging_isolation.sql` against staging only, with the two synthetic users and one test workspace. Run `sql/test_staging_checkout_lock.sql` to verify the database lock and token checks with rollback (requires two synthetic users and no existing locks). The role-switch test exercises database RLS; it does not replace end-to-end Data API, Storage or Stripe Sandbox testing.

Preview must expose the staging `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. The browser fetches these safe values from `/api/config`; it must never have a hardcoded Supabase project reference.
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
