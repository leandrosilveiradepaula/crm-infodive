# Internal CRM — consolidated functional stabilization

Baseline: main 5e3bf3dfcabba6200f02e53ffef0bce919e92675. Prior UI/UX evidence is a baseline, not certification of this candidate. Scope: Infodive internal B2B operation; preserve the existing design system and business features.

## Candidate changes
- Lead conversion checks persisted lead and tenant, CNPJ presence and existing account, uses recorded value (0 if absent) instead of 10,000; does not mark converted before related writes succeed. Rejects explicit errors and conflicting final status. Existing account requires manual reconciliation; this is not a new merge policy.
- Sales conversion checks actor, salesperson ownership, linked tenant, distributors and product values. Rejects repeat conversion with existing orders and any reported insertion failure. Manual order creation validates request fields and linked entities. Status writes are constrained.
- Invoice import validates XML structure and fiscal fields or readable DANFE with valid access-key check digit, date and total. No fabricated fallback. Analysis is read-only; confirmation re-parses bytes, checks existing invoice and performs conditional link. Storage access scoped to linked records. Separate document-copy failure surfaced.
- Goals, campaigns, distributions and commission settlement receive explicit permission and validated/scoped payloads. Proposed policy: admin/manager manage goals and commission; seller may close an owned opportunity. Validate with product owner before release. Commission settlement computes the existing formula on persisted data; no new commission percentage or formula authorized. Simulator versus settlement formula still needs business reconciliation.
- Dashboard/report errors propagate to an unavailable state; no artificial zero metrics on database failure. Automation compatibility stub returns false rather than claiming an execution.
- Keep previous CI and isolated authenticated QA; add specific regression cases. Test-only fixture supplies a real schema field required by the report query.

## Release blockers / remaining work
- Separate PostgREST operations are NOT atomic. Lead, order, installments and goal distribution can partially persist or race. A reviewed PostgreSQL transaction design, row locking/uniqueness, migration and real rollback/concurrency tests are required. A duplicate preflight check is not an idempotency guarantee.
- Invoice storage and relational writes cannot share a SQL transaction. Explicit error handling does not guarantee rollback or removal after an ambiguous save. Existing invoice replacement and financial reconciliation need a deliberate procedure. Validate actual authorized vendor XML/DANFE and boleto formats; extraction is not SEFAZ signature validation.
- Review all remaining action-level roles, ownership checks, transitions and payloads; no claim of exhaustive security audit. Do not change financial rates or commercial rules without evidence.
- Real email, signing, Service Desk, integrations, automation runtime, operational backup/restore and hosted environment verification not completed. Keep main and production unchanged. No private screenshots or customer data published.
- Keep one draft PR and perform follow-up on that branch. No merge or production migration while blockers remain. Verify new commit CI/isolated QA independently of prior PASS.
