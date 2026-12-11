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
