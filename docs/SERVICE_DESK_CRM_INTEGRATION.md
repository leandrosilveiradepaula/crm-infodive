## 2026-11-30 — Internal Service Desk SLA escalation

Continue PR #226 from a2e046ed5ff8ba6f9a600061e53457bd182e6ab1. PostgreSQL 16 and 17 each passed 629 checks; CI and isolation passed; authenticated QA was still running. Implement a bounded manager-directed internal escalation queue for objectively overdue original SLA milestones on new/open/in-progress tickets. Explicit operator and recipient must be active admin/manager in the same organization. Plan read-only, execution rechecks current evidence and original target under parent ticket lock, one durable receipt per ticket/milestone, no duplicate event on replay; manager acknowledgement is idempotent and preserves SLA, ticket status and assignment. Historical escalation persists after resolution; acknowledgement is not contractual compliance or resolution. Exclude waiting, paused, reopened, unconfigured, already recorded or ambiguous milestones from automatic escalation; no new contract policy, automatic reassignment, external messages, scheduler activation or hosted changes. UI reuses existing list/detail/filter and tokens; visual acceptance not claimed. Dedicated CLI defaults to report mode and requires opt-in apply. Tests target scoped authorization, concurrent replay, stale plan, acknowledgement and actual browser persistence. No merge, deployment, hosted migration or backup.

## 30 November 2026 — Operational SLA review and attachment receipt integrity

The candidate evaluates the stored original deadlines against the first two CRM public comment timestamps and the first recorded transition to resolved. Internal notes are not public communication; these indicators do not prove delivery, recurring update compliance or contract fulfillment. Waiting, reopening, recorded pauses and terminal cases lacking resolution evidence require manual review. The server supplies the assessment timestamp, and the list can filter attention or unconfigured SLA; existing assignment remains the manual escalation path. No automatic task creation, deadline rewriting, pause compensation, external notifications or scheduler is enabled. New definition of communication/update is an operational convention pending contract-policy confirmation. Missing rules remain unconfigured.

Attachment metadata registration now serializes on the scoped ticket, returns the original receipt for identical actor/path/metadata, rejects conflicting replay or MIME extension mismatch, and preserves one history event. Existing private signed upload and metadata verification are retained. Browser QA is extended to upload actual synthetic bytes and read them back from local Storage, verify metadata and deny cross-tenant path access. SQL alone is not a content scanner; upload reservation/orphan recovery and malware scanning remain pending. No hosted migration, data change, external message, deployment, merge, backup work, or visual acceptance. Exact successor gates required.

## 30 November 2026 — catalog reconciliation and operational candidate

A read-only inspection of the authoritative CRM Supabase found the private Service Desk schema (15 tables), all 16 v1 RPCs, and the private documents bucket already present. The two historical migration versions 20261027123000 and 20261027145000 were **not present in the hosted migration registry**. This supersedes the older "not applied" text below: the installed objects exist, but their migration lineage is not reconciled. Do not replay or mark them applied merely from the object count. Review exact definitions, ACL and migration history before any production release. The hosted aggregate counts of tickets, service contracts and customer assets were all zero. No hosted records or DDL were changed.

The unpublished canonical candidate 20261129171349 now requires the existing Service Desk baseline and adds v2 workspace, account context, ticket detail and assignment RPCs, using the same active CRM roles and tenant. It reads real comments, worked time, events, attachment metadata, accessible linked articles and stored SLA deadlines. Technical staff can claim/release their own assignments; managers/admins can assign other active eligible staff. Existing history links remain immutable; archived requester profiles no longer block ticket state changes by authorized current staff. Post-sales scope guards preserve contracts and assets within the authoritative customer and reject cross-tenant links; deletion of a referenced contract is refused. Customer asset serial/license fields are not projected into Service Desk. Direct post-sales writers must be reconciled before release. Legacy v1 callers remain; new workspace has explicit bounded results (1000 tickets, 5000 customers, 200 entries per detail history section, 500 staff/articles), with a query error rather than silent truncation at these limits. Pagination is still required for larger histories.

The isolated PostgreSQL and real Supabase browser gates install the exact two historical migrations only in pristine disposable databases, then test the unpublished extension. The earlier browser matrix only proved the unavailable screen; the new journey must create a linked ticket, assign, transition, record time/comment, publish/link knowledge and verify scoped committed receipts. No live support contract, user notification, data import, service-level monitoring, pause calculation, escalation, attachment malware/content scanning or external system is activated. Acceptance of the new code is not established until exact-SHA gates succeed. No backup work, hosted migration, deployment or merge.

---

# CRM #200 / Service Desk #12 — Shared CRM module integration

## Architectural authority

**CRM Supabase `mpmhmjepmmpxbsmekldf` is the only production source of truth.**
Service Desk is an embedded CRM module; it does not own Supabase Auth,
profiles, companies, contracts, organizations, passwords or independent tenancy.

- Identities: `auth.users` + active `public.profiles` on CRM.
- Customers: `public.accounts` IDs, never copied.
- Contracts: `public.service_contracts` IDs and their account+organization.
- Tenant authority: server-rechecked CRM profile; DB function
  `crm_internal.current_organization_id()` for user-scoped RLS.
- Module data: `service_desk.*` in the **same** PostgreSQL database.
- Host: CRM Next.js route `/service-desk`; no Service Desk Vercel or key.
- External isolated QA DB `jbswryivihaxcrhnzkpl` remains paused and is not an operational dependency.

## Candidate deliverables and protection

`supabase/migrations/20261027123000_service_desk_crm_module.sql` is **not
applied**. Its preflight explicitly rejects missing CRM table/function contracts
or existing module schema. It never modifies `public.service_contracts`.
The module schema is private with RLS enabled and no `anon`/`authenticated`
table grants. The only public-facing entrypoints are **service-role-only**
reviewed RPCs; Next.js server actions first verify CRM session and current
profile role and organization and then invoke those RPCs. Database triggers
revalidate active requester, assignee, client, contract and tenant, including
when privileged callers bypass RLS. The ticket transitions are explicitly
enumerated with old-status compare-and-swap and preserve the eight states
and 37 transitions from the original Service Desk schema. Comments and
append-only worked-time records are now written through CRM-owned RPCs,
not via a second Supabase.

This is an additive **first integration slice**, not a claim that
legacy Service Desk's full SLA automation, attachment
upload/download, all ticket administration, reporting and every old UI screen
have already been ported.
Tables for these areas are namespace-isolated but operations beyond
tickets remain disabled pending their own reviewed authorization.

## Pre-production acceptance and rollback

1. Review migration against current live CRM schema, ensure backup and
   explicitly approve applying CRM production migration in a separate gate.
   No mass replay of old Service Desk `public` migrations.
2. Run `npm ci && npx tsc --noEmit && npm test && npm run build` on PR SHA.
   Run dedicated disposable PostgreSQL 16 negative tests after CI fixture
   and full SQL parser verification; passing source tests alone is not E2E.
3. Validate the same CRM Supabase Auth identities, cross-org RLS, profile
   revocation, client and contract lookup, create/list/transition tickets,
   conflict on stale status and existing CRM regressions.
4. Require Vercel exact-SHA Preview and authenticated browser evidence on
   this CRM build before human production merge.
5. Only after approved schema and functional Preview: human merge/cutover,
   release observation, and optional reversible retirement of old QA project.
   No autonomous production migration, env cutover or deletion.

**Rollback:** remove embedded route from next code release, leave additive
module tables isolated until an explicit reviewed data decision; avoid
automatic destructive DDL. Keep CRM's prior production artifact reference.

**Factory certification:** this candidate does not set
`product_ready=true`, does not revive F6/PR #10 and does not claim the
Factory executed the code itself. The legacy lineage remains historical
evidence; new CRM integration needs its own SHA, CI and browser receipts.

## Knowledge editorial candidate

The single CRM-backed knowledge domain now includes `service_desk.knowledge_articles`, append-only `knowledge_article_versions`, and ticket/article relationships. Draft → review → publication → archival transitions mirror the old Service Desk graph. Publication requires an authoritative CRM `admin` or `manager`; ordinary support staff can maintain their own drafts. Revisions enforce compare-and-swap, and `private` visibility remains restricted to author or managers. Any public visibility is **tenant-scoped**, never anonymous. All actions use the existing CRM server session and `service_role`-only RPCs; no secondary memberships or identity are introduced.

## Private CRM Storage attachment integration

The CRM already owns the **private** `documents` Supabase Storage bucket. A second
Supabase Storage project or new public bucket is not required. The additive,
separately gated migration
`20261027145000_service_desk_private_attachments.sql` extends attachment
metadata in `service_desk.ticket_attachments`, with immutable rows, a
ticket-and-organization-bound object key, and service-role-only RPCs.

Upload order: server-side CRM session/profile verification → ticket scoped
authorization RPC → short-lived path-scoped signed-upload token → browser
upload directly to CRM private Storage → server revalidates actor/ticket
and verifies Storage object size and MIME → scoped database registration.
No Next.js action receives file bytes, preventing 1 MB Server Action body
limits and Vercel function payload limits. Failed metadata registration
is fail-closed; an orphaned Storage object may require dedicated
reconciliation rather than unsafe automatic deletion. Downloads use
a fresh CRM authorization check and a 60-second signed URL, never
a public Storage URL. Signed URLs cannot be immediately revoked after
issuance and must be treated as bearer credentials.

**Critical production gates:** the CRM database schema and both versioned
migrations must be explicitly approved before execution. The Preview cannot
meaningfully validate the module until an approved isolated testing database
contains these schemas; no production migration, forced Preview, or fake browser
evidence has been performed. The code does not create or change Storage buckets.
