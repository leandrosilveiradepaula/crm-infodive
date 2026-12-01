# CRM internal operational readiness and correlation

Follow-up to issue #23, based on PR #229 HEAD 063bda02684a5ae5727fe32dc1c8281a518081fd. Keep the pending Pipeline release independent; this candidate assumes its versioned RPC has been applied. No new public route, external provider, credentials, schema migration, customer-data logging or paid observability service.

## Runtime contract

- `GET /api/health` uses the existing authenticated middleware plus a fresh server-side `audit:view` permission check (admin). Anonymous access is rejected by middleware (401); other profiles or unconfirmed authorization are denied (403). A successful permission check does not guarantee readiness.
- Two parallel, read-only, tenant-scoped probes: bounded opportunity read (an empty tenant is valid), and the actual versioned `crm_read_pipeline_order` RPC using the verified actor. Each probe has a shared 4-second abort signal; authorization precedes the probes and has the original failure behavior. 200 only if both probes confirm, otherwise 503. Response includes only readiness and two statuses. Do not treat it as third-party health, restore verification or exhaustive schema audit.
- For 14 existing HTTP handlers (mail, assistant, sales, proposal and contract document routes), plus readiness, record one structured `crm.api` event: fixed operation name, fresh UUID request ID, response status or exception, and elapsed milliseconds. Preserve returned response/cookies/headers and rethrow existing exceptions. No payloads, raw exception messages, tenant/customer IDs, user IDs, dynamic paths, token or credential values. A response body is never consumed by instrumentation. No status is changed by logger/header failures.
- Runtime log retention and request volume depend on hosting. Use existing Vercel logs, without claiming persistent traces or an external log drain. Dashboard/Server Action operations not wrapped by this scope. Middleware rejections do not reach route instrumentation. HTTP 202 for email still means provider acceptance, not delivery. No automatic external request is made by readiness.

## Operator checks and alerts

1. Verify the deployed SHA and alias in Vercel and the exact SHA in the VPS report; keep the VPS in report mode. The public `/login` is only an app reachability check, not database readiness.
2. From the authorized administrator's existing browser session, open `/api/health`. A 403 means authorization could not be confirmed, not that the database is healthy. A 503 indicates a failed readiness probe; inspect deployment/migration history, Supabase status and the scoped operation log. Never share cookies or service credentials to run the probe.
3. In Vercel runtime logs for the exact deployment, filter `crm.api`, group by operation/status and inspect 5xx/exception volume. Search the generated request UUID to correlate a response with its event. HTTP status and duration measure request outcomes, not durable commercial/automation receipts.
4. Initial alert policy proposal (not installed): investigate any repeated readiness failure over 2 checks and a burst of 5 or more 5xx/exception events from one operation in 5 minutes; assess baseline traffic before changing thresholds. Existing VPS aggregate reports and application transaction receipts remain authoritative for automations and storage. No new timer/alert receiver or plan upgrade enabled by this change.
5. If application rollback is needed, select the previously approved app deployment; do not roll back data, expand ACLs or remove receipts. Prior full backup/restore remains unproved. Review migration and actual rollback separately.

## Gate

Require full CI and same-SHA isolated QA with 43 named journeys, including readiness 200, seller 403, anonymous 401, safe projection/no-cache and request correlation. Unit cases cover RPC/schema mismatch, database failure, cross-tenant result, empty data, permission failure and telemetry failure/preservation of binary/Set-Cookie responses. Real external mailbox delivery and production-authenticated checks remain separate. No claim of Sentry, distributed tracing or activated alerts.
