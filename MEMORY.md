## 2026-12-01 — PR #228 Vitest module resolution

Exact baseline `81763ef2ac5a1f384381a6d7515a399e749a1314`: validation run 46641803453 failed only because the new semantic typography test could not import src/lib/utils.ts through Vite's unresolved Next.js @/ alias (661 existing tests passed; new suite never loaded; TypeScript passed). Use a relative import for the shared pure helper; no runtime style, tests, expectations, dependencies, or business rules changed. The existing Vitest suite must run unchanged. Exact shallow source artifact 15484389745 verified; local seven pure role-composition assertions, five guard tests, zero categorized inventory, E2E script syntax and diff check passed. Full npm install unavailable locally. Preserve the in-progress authenticated run 46641803456 because workflow concurrency cancels it if the PR head changes; collect its evidence before integrating this prepared successor. Do not transfer QA acceptance to the successor. No production, migration, merge, or new PR.

## 2026-12-01 — PR #228 runtime typography ownership and native select

Exact baseline `18766397d0b5c40e49443b8c3c5585715c273c7e`: validation 46638186560 PASS (661/661, build, PDFs and both source guards); authenticated run 46638186749 FAILED, downloaded artifact 15483988263 and inspected both results files. 66 failures (44 desktop/mobile and 22 tablet combinations) across 11 admin routes, all in token/typography phase; 41/41 product journeys PASS, no extra a11y findings reported, but incomplete route coverage is NOT accessibility certification. Examined representative desktop/mobile baseline captures and all 19 private reference images; executed project UI/UX Pro Max search. Keep references private.

Two independently reproduced causes using the exact candidate CSS in isolated Chromium: legacy utility layer overrides shared semantic labels/badges (label 12px/600 instead of 13px/500; badge 600 instead of 500); native single-select appearance:auto returns line-height normal instead of 17.5px. Fix the central cascade and cn composition, enforce one explicit role, preserve colors/layout/descendant and document styles, and replace native select arrow with theme-aware CSS while preserving the actual native element, keyboard and forced-colors fallback. Do not relax typography expectations. Improve bounded role/size/weight/line diagnostics and phase separation; include visible form controls in exact browser probes. No commercial behavior, database, credentials, deployment or merge changes.

Local isolated Chromium comparison passed six viewport/theme combinations (390/768/1440, light/dark), keyboard selection and forced colors fallback; pure class-composition assertions, TS parser, node syntax and five existing guard tests passed. Global source inventory still zero; full npm ci offline unavailable (uncached dependency). These are targeted reproductions, not exact authenticated successor certification. New Vitest cases and full CI/QA must pass on the successor. P1 visual acceptance remains open. Same consolidated draft PR #228 and human merge gate.

## 2026-12-01 — PR #228 authenticated findings and semantic-role enforcement

Baseline candidate `a4c86dcb3f3c0d230a33b631683383680dc46b98`: validation 46573832783 passed TypeScript and 658/659 unit tests; the failing source assertion still expected a local color class in HealthWidget after migration to shared Button. Its later CI steps did not run. Authenticated local QA 46573832814 passed 508 route/interface entries, 3,492 typography observations, and 41/41 commercial journeys on the isolated fixture. Inspected the 19 private reference images and representative real rendered QA captures, including desktop-light states and mobile Dashboard; private references remain outside GitHub. This is not a production visual acceptance.

Remaining visual findings: recommendation heading inconsistent with other Dashboard sections, detached recommendation action, empty contact suggestion widget leaving a floating drag handle. Resolve via shared heading/button/card, integrated footer and explicit Dashboard-only empty/loading state; preserve Inbox behavior. Visible-widget reorder preserves hidden configuration slots; drag handles remain accessible at tablet widths. Restore semantic task row keyboard interaction. Add focused tests and strengthen rendered coverage of widget headers, recent-deal identity, drag content and overlap.

Source audit identified 246 static conflicting/redundant typography fragments across 35 files. Normalize roles without changing commercial logic; resolve an additional double-role description in LostDealModal. Add centrally defined body emphasis and metadata emphasis, and enforce one explicit semantic role with no local size/weight/leading override. Preserve independent fixed-layout document boundary and original visual hardcode checks. Browser audit now verifies exact computed size, weight and line-height for rendered semantic roles, not just upper/lower bounds.

The local AST normalization was syntax-checked, but the integrated successor still requires exact-SHA TypeScript, tests, build, document regression, authenticated journeys, responsive screenshots and visual review. Keep PR #228 draft until evidence passes. P1 visual acceptance remains open. No production, database, migration or credential changes.

## 2026-12-01 — System-wide operational typography recovery

Owner request: re-audit and standardize the entire CRM after the Dashboard screenshot showed inconsistent typographic emphasis, missing recent-deal names and a detached chart disclosure. Baseline main: `af91f8472ee333310b4d5f8ef3e3570643e97f9f`. Branch: `design-system/central-semantic-core-typography-20261201`.

The correction preserves the Infodive identity, Inter, existing domain contracts, RBAC, databases and production. 110 operational TSX files were selected in the source audit for 1,729 decorative legacy class occurrences (counts are audit occurrences, not an independent number of bugs). Normalize weight, letter spacing, casing and compressed leading. Centralize semantic record, badge, heading, metric and action roles. Use 14px body/table/control, 12px metadata, 18px section heading, 24px metric, 24/28px page heading and 400/500/600 weights. The type scale no longer follows viewport geometry shrink. Fixed-layout proposal documents retain a separate typography boundary; the original global seven-category guard remains unchanged for them.

Dashboard: common widget titles and surfaces; shared actions; typed recent-deal projection using name/account_name; explicit empty and unavailable states, accessible row actions and responsive period selector; chart disclosure inside its layout. Do not alter commercial calculations or proposal documents. Extend source gate to reject operational local casing, tracking, heavy weights and compressed line heights; include computed-style checks in isolated authenticated route audit, and run existing commercial fixtures and product journeys on the same candidate.

Evidence: prior authenticated baseline screenshots and private Clinia references were reviewed in the preceding audit; UI/UX Pro Max design-system query executed as guidance, not brand replacement. Bulk replacement syntax checked with TypeScript parser locally; final integrated build, complete authenticated QA, responsive screenshots, keyboard/axe and PDF regression remain required on the exact new SHA. Do not mark this candidate visually accepted from source inspection. Human merge gate, no production deployment/migration, no private screenshots or production data in repository. Consolidated draft PR, not isolated Dashboard styling.

## 2026-11-30 — Service Desk modal accessibility completion

Baseline 97fa61c9ea1af1db14239092a4bddc44c76f65cc, run 46479067645 / artifact 15408496192: product result 41/41 and exact coverage PASS (zero missing, duplicate, unexpected or nonpassed); CI, PG16/17 and tenant isolation PASS. Authenticated route matrix failed only at Service Desk: four open-dialog color-contrast incomplete findings (description paragraph, overlap) and six closed-popup aria-valid-attr-value incomplete findings (aria-controls points to unmounted portal; desktop/mobile/tablet x light/dark). Two tablet route cases failed and eight additional findings recorded; downloaded both exact JSONs, 41 product checks with zero failures; matrix 462 check rows, 12 diagnostic entries including tablet failure wrappers. Inspected actual QA screenshots for all six closed layouts and all four existing open layouts and compared dialog structure to private reference 094130; queue and filters now primary, actions and dialog fit at tested sizes, no visible overlap or actual failed contrast ratio established. Prior 19 private references retained and reviewed in previous block; no visual equivalence or final acceptance claim.

Fix the UI, not axe: use explicit popup button aria-haspopup=dialog (no dangling aria-controls) and controlled Dialog with unchanged focus-restoration ref; concise accurate draft notice on the actual opaque semantic header surface. Preserve server actions, fields, errors, scope, tokens, queue-first layout and draft semantics. Factor existing creation-dialog keyboard/geometry/axe/capture into helper shared by desktop/mobile/tablet; verify valid closed popup IDREFs, visible labelled description on the actual surface, fit, isolation and restored focus, while keeping full WCAG checks and all 41 product journeys. No rule exclusion or coverage reduction. Existing UI/UX Pro Max output from baseline QA; no local full app or new visual acceptance claimed. Scope five files, same PR #226, no SQL/migration/production change, deploy, merge or backup. Exact successor QA required; don't widen scope.

## 2026-11-30 — Correct final QA exit and prioritize the Service Desk queue

Baseline b972dd098105907a1ccea34fe46fcd852b08cde5: exact run 46469395952 logs and downloaded artifact 15402234833 independently confirmed 41/41 product journeys, 458 authenticated route/state checks across four roles, zero failures in both results.json files; physical Storage/PostgREST 19/19; PostgreSQL 16/17 and CI/tenant isolation green. The job nevertheless returned 1: run-product-journeys.mjs still asserted length===39 after two added journeys. Replace stale scalar with explicit 41-name manifest (including each device/theme/family), enforce exact unique PASS identities, reject missing/duplicate/unexpected/nonpassed rows, persist coverage receipt and log; tests include original 39 subset and equal-count substitution. No test skipped or weakened.

Visual evidence: earlier 19 private Clinia references and exact b972dd09 desktop Service Desk screenshot reviewed. Actual full-width creation form and separate knowledge nav pushed queue and filters below initial viewport; use shared PageHeader actions, secondary knowledge action and primary Novo chamado dialog, queue first, shared Dialog/semantic tokens, scrollable content and fixed footer, focus isolation/restoration, preserve unsaved draft on close, clear only on confirmed creation and show failures inside the form. Existing data, SLA, permissions, storage and server actions unchanged. Extend existing authenticated desktop/mobile/theme matrix with real keyboard, geometry, axe, screenshot and restore-focus checks for the new dialog; product journey proves queue first, cancel/reopen preservation, actual create and existing downstream persistence. No new product capabilities, no migration edit or external write. Reference screenshots remain private. Supporting UI/UX Pro Max report was executed by baseline workflow; no new local full app run. Visual acceptance of successor requires exact new screenshots; prior approvals are not transferred. Same consolidated PR, human merge gate. No hosted migration, merge, deploy, backup or timer activation.

## 2026-11-30 — Repair both currency fixtures by named scenario

Exact c819fa2335b6520d882d7d01e4af4784193ca83f QA run 46466088000 completed 39/41, failures PRODUCT_QA_DEAL_FORM_VALUES and PRODUCT_QA_AUTOMATION_EVENT_AMOUNT_PERSISTED. Root cause confirmed directly in the two test bodies: the previous global first-occurrence replacement accidentally changed the unrelated ordinary opportunity fixture to R$1.5 million (expected R$15,000), while the automation fixture still entered 1,500,000 cents (R$15,000), below its R$1 million threshold. The prior correction was misapplied; do not claim a runtime defect or a passing successor. Fix precisely within named scenarios, use a shared explicit integer-cent helper, validate the rendered value and independently read back the persisted amount. Ordinary opportunity 1,500,000 cents = R$15,000; automation 150,000,000 cents = R$1,500,000. Preserve original expectations for opportunity/date, positive/negative rule conditions, actual task receipt and all remaining journeys. No product code, thresholds, database schema, workflow coverage or other tests changed. Three-file correction only in consolidated PR #226, no new PR; no production write, migration, deployment or merge. Exact successor QA must pass before release. Prior PG/CI successes are not successor proof.

## 2026-11-30 — Integrated candidate after authenticated QA

Exact baseline c1ef974d authenticated run 46462956240 completed: 40/41 product journeys passed, with real daily automation, Service Desk escalation and attachment, mailbox disconnect, reporting and recommendations all passing. Versioned migration registered once and replay safe, physical Storage/PostgREST 19/19. Sole product failure AUTOMATION_TASK_PERSISTED was traced to fixture input: ThemeCurrencyInput interprets the digits as cents; "1500000" is R$15,000 and cannot satisfy a >1,000,000 condition. Correct the test to enter 1.500.000,00 and assert rendered cents and persisted reais before checking the actual task, keeping the threshold and runtime unchanged. Add bounded status/reason diagnostics on task mismatch. This is a fixture correction supported by source inspection, not yet independently rerun on the new SHA. Integrate prepared eight-file legacy reconciliation successor 83c3880a into the same PR. Vercel production READY remains base 5e3bf3df (deployment dpl_Bk5Y4uFx32jY2DHPn4FCP8fVKDya); no new deployment requested. No hosted data change, migration, merge, timer activation or backup. Review exact successor gates, then resolve release sequence rather than add features.

## 2026-11-30 — Reversible legacy proposal repair candidate

Baseline c1ef974d: CI, PG16/17 and tenant isolation passed; authenticated QA still running at preparation. Hosted read-only review confirmed one affected tenant; 4 number groups, 6 version groups, 94 draft identifiers projected to change (4 also numbers), zero issued changes, no proposed deletion, all groups projected resolved. All duplicate numbers canonical 2026. Three cross-deal product links have no exact local match and remain excluded. Hosted proposal table has unique token, not unique number/version; observed only timestamp UPDATE trigger. Prepare operator-only psycopg script: explicit direct TLS target and active administrator, bounded read-only plan, exact digest/whole-scope snapshot recheck under locks, reject historical dependencies or unknown update triggers, private immutable receipts before commit, verify ambiguous commit, guarded identifier reversal only before cutover and further edits. No new database schema or repair executed. Tests added to existing PG gate using synthetic pre-cutover transaction forced to roll back, plus pure planner tests. Local container cannot resolve GitHub or run PostgreSQL; tests are not claimed executed. Preserve currently running QA HEAD; stage successor separately until current QA completes. Backup deferred, no hosted write, merge, deployment or external connection.

## 2026-11-30 — Microsoft 365 mailbox lifecycle and pagination

Continue PR #226 from b419169b3d48e698376e44a6cb2f6231f0ec01e6. PostgreSQL 16/17 each passed 656 checks, CI and isolation passed; authenticated QA still in progress at inspection. Replace the 30-message-only folder view with explicit previous/next 30-row pages using Microsoft Graph's opaque continuation query. Encrypted authenticated cursor expires after 15 minutes, scoped to the current CRM user, organization, mailbox connection nonce and exact known Graph folder; unrecognized provider destinations are not followed. Profile from delegated Graph /me is displayed, never inferred from the CRM user. Local mailbox disconnect clears the provider cookies and a connection nonce which refresh responses never recreate; CRM login stays active. Existing binding cookies must reconnect. Same-origin mutation check for send, suggestion refresh and mailbox operations. No external send, OAuth consent, real Graph access, webhook delivery, new DB migration, hosted change, deploy, merge or backup. Tests use synthetic provider responses and actual local no-provider authorization/disconnect; real Microsoft tenant acceptance remains necessary. Design System controls retained; private visual references not directly compared.

## 2026-11-30 — Internal Service Desk SLA escalation

Continue PR #226 from a2e046ed5ff8ba6f9a600061e53457bd182e6ab1. PostgreSQL 16 and 17 each passed 629 checks; CI and isolation passed; authenticated QA was still running. Implement a bounded manager-directed internal escalation queue for objectively overdue original SLA milestones on new/open/in-progress tickets. Explicit operator and recipient must be active admin/manager in the same organization. Plan read-only, execution rechecks current evidence and original target under parent ticket lock, one durable receipt per ticket/milestone, no duplicate event on replay; manager acknowledgement is idempotent and preserves SLA, ticket status and assignment. Historical escalation persists after resolution; acknowledgement is not contractual compliance or resolution. Exclude waiting, paused, reopened, unconfigured, already recorded or ambiguous milestones from automatic escalation; no new contract policy, automatic reassignment, external messages, scheduler activation or hosted changes. UI reuses existing list/detail/filter and tokens; visual acceptance not claimed. Dedicated CLI defaults to report mode and requires opt-in apply. Tests target scoped authorization, concurrent replay, stale plan, acknowledgement and actual browser persistence. No merge, deployment, hosted migration or backup.

## 2026-11-30 — Daily scheduled commercial automations

Baseline 9cbd9ab0a448305374578f02554b3050e5dc0160: both PostgreSQL gates passed 608 checks each, CRM validation and tenant isolation passed, browser gate was still running at inspection. Continue PR #226 with a bounded daily schedule for open opportunities, mandatory AND conditions, server time America/Sao_Paulo, no catch-up of previous days. Service-only read plan and per-deal execute RPC, current manager authorization, deal then rule lock, definition revision recheck, unique rule/deal/date receipt, atomic tasks, immutable execution history; a previous pending task prevents duplicate recurrence. Failed committed daily receipts are terminal for that day; missing/ambiguous responses can retry, returning the original receipt. Paused or stale plans defer without mutation. Report-only CLI by default; apply requires explicit flag and environment opt-in. No external timer installed, no hosted execution, migration, deploy, merge, or backup. Existing UI tokens and controls retained; not visual acceptance. Exact SHA gates required. Scheduling semantics and capacity limits are conservative implementation decisions, subject to business acceptance.

## 2026-11-30 — Conditional commercial automation and Service Desk SQL repair

Continue consolidated PR #226 on baseline 27ed3a828478e6a8199e7e4426c1a6aec95bbdaf. Exact CRM validation and isolation passed; both PostgreSQL jobs and authenticated QA failed during migration parsing because the attachment-path regex lost its end anchor and closing SQL string. Repair the exact malformed line and use callback-based replacements to preserve literal dollar sequences. No change to attachment policy. Expand existing transactional event runtime: up to five AND predicates on actual stage/value/probability, bounded typed values, explicit skip receipt, task priority and due date 0–365 calendar days from event in America/Sao_Paulo. Existing no-condition rules and immediate default tasks remain compatible. No OR, delayed execution, recurring scheduler, external delivery or rule-driven deal mutation. UI edits preserve the wizard and shared controls; editing preserves conditions, and activation remains explicit. Add PostgreSQL and browser scenarios for positive and negative cases and exact history. No hosted changes, merge, deploy or backup. New SHA gates and independent visual acceptance remain required.

## 2026-11-30 — Service Desk SLA review and attachment integrity

Continue the same consolidated PR #226 on baseline ab21570766dac70b62a153fea77c7e0c18849d9d. Previous exact CI completed 631 unit tests, build and WCAG, but diff check rejected a trailing blank line in COMMERCIAL_TRANSACTIONS.md; remove it. PostgreSQL and isolation passed; browser still running at inspection. Implement bounded operational assessment of original stored deadlines, public comment evidence and resolved event, manual review of waits/pauses/reopenings, explicit unavailable/unconfigured and filter. This is not contractual SLA certification or automatic escalation; preserve current assignment and no inferred pause policy. Harden attachment metadata replay using ticket lock and actor/path/metadata match; retain private Storage, verify real synthetic bytes in browser QA. No hosted changes, external sends, merge, deploy or backup. Existing UI tokens and controls retained, no visual approval. Exact successor gates required.

## 2026-11-30 — integridade de recomendações, assistente e IA externa
- Continuação da PR #226, sem nova PR. Base 5f98a60e: CI, PostgreSQL e isolamento verdes; QA autenticado 37/38 (relatório indisponível); Service Desk e Inbox passaram.
- Relatórios: preços/quantidades legados ausentes não são tratados como zero; ranking de produtos ganhos fica indisponível quando incompleto. Consulta inicial no servidor. Causa do erro anterior ainda requer confirmação no novo QA.
- Recomendações locais explícitas para oportunidades paradas há 14 dias ou com previsão vencida, respeitando proprietário, organização e papel. Aceite atômico com recibo, deduplicação e histórico; suporte somente leitura. Remove disparadores paralelos de tarefas no carregamento da tela e em ações do Pipeline. Não usa LLM.
- Assistente CRM lê indicadores agregados reais; remove histórico e insights fictícios, não envia consulta automaticamente, exige autorização de recurso e confirmação para pergunta externa. Modelo local de e-mail identificado como rascunho, sem envio.
- Rotas externas revisadas exigem allowlist CRM_ALLOW_EXTERNAL_AI_FEATURES, chave e modelo conforme adaptador; análise de oportunidade e conciliação bancária conservam flags independentes. Proposta deriva contexto mínimo da oportunidade autorizada, preserva opcionais e não envia preço ou cliente; geração de IA desmarcada por padrão. A aprovação para enviar dados, a escolha do provedor e o teste real continuam pendentes. Não ativar em produção por esta PR. Não é uma certificação integral de todos os usos de IA nem de textos comerciais de modelos antigos.
- Testes de contrato, concorrência/rollback/escopo no PG e jornada autenticada ampliados. Gates do novo SHA devem concluir antes de solicitar merge. Nenhum deploy, merge, migração hospedada, requisição real a provedor externo ou alteração de dados de produção. Backup adiado conforme decisão do proprietário.

### 2026-11-30 — Reporting, Inbox gate and Service Desk consolidation

3b6001c4 PostgreSQL and isolation PASS; complementary authenticated QA 36/36, automation journey PASS. Four Inbox navigation timeouts and CI import resolution failure. Server-render disconnected mailbox state after session/binding validation, defer suggestions until successful provider read; repair import and preserve established mocks. Include staged Service Desk and fix actual UUID calendar receipt. Reporting snapshot uses server authority, same scope as Pipeline and complete bounded results; dashboard and reports share calculations, true won dates and planned weighted forecast, no fixed growth, safe CSV. Hosted aggregate-only compatibility check: 30 deals, 105 product rows, no missing relevant numeric/date fields checked. No real Graph/AI call, hosted DML/DDL, deploy or merge. Tests required on exact new SHA; visual acceptance not established; backup deferred.

---

### 2026-11-30 — Service Desk operational candidate

Prior 3b6001c4 PG and tenant isolation passed; CI failed Vitest resolution of new integration-registration alias, corrected in this block. Hosted catalog-only review found 15 Service Desk tables and 16 v1 RPCs, private documents bucket, zero tickets/contracts/assets, but two historical migration versions missing from registry. Do not replay or mark them applied. Previous browser QA checked unavailable screen; isolated stack now installs exact module SQL and exercises real tickets, assignments, comments, time and knowledge links. Candidate adds scoped context/history reads, protects asset/contract relationships and preserves historic requester identity. No hosted write, live SLA monitoring or deployment; exact SHA and reference visual acceptance pending. Backup deferred.

---

### 2026-11-30 — Integration registration hardening and automation recovery

8ec08b15 CI/PG16/17 PASS (457 per version); authenticated route matrix PASS, complementary 35/36. Contract document, PDF and internal acceptance passed. Automation TIMEOUT without a phase identifier; fix clickable native checkbox and asynchronous committed-state check; log fixed phase identifier on failure. Staged Inbox 8d213c01 included. Integration records are metadata, not live connection; admin-only atomic registration RPC, explicit projections, no fake keys or connections, only paused webhook drafts. External runtime remains pending. No hosted migration or deploy. Exact new SHA required; reference screenshots not reviewed for this functional block.

---

### 2026-11-30 — Inbox/Office 365 candidate

Baseline 8ec08b15 CI SUCCESS, PG16/17 457/457 each; QA still executing at start. New candidate prepares scoped mailbox binding, actual folder/text reads, explicit atomic contact suggestion refresh, truthful Graph acceptance response and removal of fake folder counts/inert controls. Real Graph access/send not performed. Existing mailbox sessions need reconnect; only same Supabase identity. Limits: latest 30 per folder, no attachments/write controls/threaded reply, no automatic email-body AI. No hosted migration, deployment or merge. Exact-SHA certification and real integration acceptance required.

---

### 2026-11-30 — Contract recovery and automation runtime v1

Prior 33222d52 candidate: CI and both PG gates passed (420 each), authenticated QA 34/35 complementary journeys; CONTRACT_EDIT_PERSISTED failure. Exact artifacts 15378112950 and 15379661102 inspected. Potential premature textarea text match fixed by requiring saved viewer and closed editor, plus exact text receipt checks. Catalog-only hosted review found four legacy automations and schema mismatch (is_active/trigger_type vs browser enabled/trigger). New runtime code preserves legacy rules, explicitly activates only supported managed flows, records scoped task execution atomically on real deal events, provides genuine recent history and blocks unsupported actions. No migration or external execution on hosted systems, no new PR or merge. Scope restricted to immediate internal tasks; schedules, other actions, committed failure replay and external integration still pending. Exact-SHA certification required.

---

### 2026-11-30 — Consolidated contract candidate

Baseline 28aa7483 PG16/17 SUCCESS; CI failed TypeScript useContacts union, corrected in this block. Prior candidate acf85039 all three gates passed. Reconciled #207/#222 behavior without merging old Factory branches. Catalog/aggregate-only hosted review confirmed four unlinked draft contracts without text; no data modified. Candidate replaces unsafe read and write paths, mock editor/viewer, inert PDF and fake signature with scoped snapshot, atomic draft lifecycle, actual PDF and authenticated internal acceptance receipt. Backup deferred by owner; no hosted migration, release or external signing. Exact SHA gates pending. Service Desk, automation runtime, real integrations and post-sales service_contracts remain unresolved.

---

### 2026-11-30 — Release reconciliation and account integrity

Baseline c7d6230 PostgreSQL16/17 SUCCESS (349 each), CRM validation SUCCESS. Read-only aggregate hosted review: 24 checks, 21 zero; 4 duplicate proposal number groups (draft-only), 6 duplicate version groups (2 history/uncertain), 3 historical product links to another deal. No customer rows returned or modified. Security advisor returned 1 INFO and 3 WARN (mutable search_path, authenticated definer EXECUTE, leaked-password protection); require disposition. New candidate adds atomic account create/edit/import and child identity preservation, company extraction auth/bounds, opt-in email-body AI. Backup/restore and external consumer confirmation still absent. Same PR, no production writes or merge.

---

### 2026-11-30 — Proposal lifecycle/signature candidate

Baseline 254f9df6 all exact-SHA gates succeeded: [PG16/17 317 each](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46404350138), [CI](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46404350147), [QA](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46404350161). Recovered clean source artifact 15371547577 and verified HEAD/tree/fsck. Catalog-only inspection confirmed parent-scoped signature schema and public_token uniqueness. New candidate serializes lifecycle/public sign, records receipts, removes false-success and public overexposure, extends synthetic SQL/HTTP proofs. No hosted changes, no legal signature assurance, exact new SHA required.

---

### 2026-11-30 — Atomic proposal creation candidate

Baseline d04620c5 PG16/17 [46404045236](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46404045236) SUCCESS, 303 checks each. CI/QA pending when extending. Same PR now adds atomic scoped draft creation, persistent number counter, persisted PDF snapshot and legacy generator receipt-first ordering. No hosted changes or migration applied; status/public signature lifecycle remains pending. Exact-SHA certification required.

---

### 2026-11-30 — Repair of failed alternate-write candidate and deal analysis

Previous b7c168ff gates failed: [PG](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46400974717) and [QA](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46400973958) SQL delimiter syntax; [CI](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46400974153) two unresolved test imports. Source recovered and verified via artifact 15368879341. Metadata-only hosted review confirmed contact fields and risk_factors jsonb. This block repairs the known failures and adds scoped analysis opt-in and fenced persistence. No hosted changes or external inference. New exact-SHA gates required; proposals remain a release blocker.

---

### 2026-11-29 — PR #226 release and Storage recovery

Baseline d7f8297cd796e1767455b42f5c22e6b046ba90ed all succeeded: [CI](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46288232480), [PG16/17 226 each](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46288232469), [QA 491 + Storage 12](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46288232460). Verified original generated migration artifact 15321396468 checksum and source equality; canonical migration version 20261129171349 was not registered on hosted CRM at metadata inspection. Versioned candidate extended with pre-upload receipts, atomic link, definite orphan queue and bounded recovery; uncertain uploads never automatically removed. New exact SHA proof required. Read-only preflight and release runbook added. No hosted changes.

---

### 2026-11-29 — PR #226 schema compatibility and safety consolidation

Baseline d19414cf2a439f7c287a403f29bfae7d9ef33784: [PostgreSQL 172/172](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46284772505), [CI](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46284772501), [QA](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46284772534) SUCCESS. Read-only metadata audit identified real mismatches: scenarios and proposal_versions lack organization_id, proposals.created_by text, lead value absent, integer product quantity and direct/indirect billing constraint, sales order/document cascade and broad authenticated commercial DML. New candidate adapts those contracts and adds actual dual-schema test and local Storage proof. No hosted data rows read or changed. See docs/operations/COMMERCIAL_TRANSACTIONS.md.

---

### 2026-11-29 — PR #226 commission/history correction block

Baseline 53cd2ae24a3999233a75485ac42f0cdc8e323807: [PostgreSQL 118/118](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46281545190), [CI](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46281545191), [QA](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46281545112) all succeeded. Next candidate: commission snapshot and commit with private transition history, draft-only order/proposal deletion, document scope and pending cleanup receipt, paid zero preserved. No hosted changes; exact-SHA checks required.

---

### 2026-11-29 — PR #226 second functional integrity block

Baseline `77b2e15546d00373966775e0cbf353383ef98a10` CI [46279741663](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46279741663), PostgreSQL [46279741733](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46279741733) and authenticated QA [46279741662](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46279741662) SUCCESS. New candidate adds transactional duplication, remaps hierarchy and resets historical status; protects product mutations and order/installment writes. The same PR remains draft, with exact-SHA tests and migration compatibility required. No hosted change. See docs/operations/COMMERCIAL_TRANSACTIONS.md.

---

### 2026-11-29 — PR #226 transaction candidate

Intermediate CI [46278956013](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46278956013) SUCCESS at `3fe2234d7068670c5637765d5ba4068af7dcdf20`; authenticated QA [46278955689](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/46278955689) was in progress at continuation. Recovered exact checkout and verified tree `b899b2a826f2ec4dcfc57ff4599675d5b65e07a9`. New SQL candidate is additive and uses service-role-only SECURITY INVOKER RPCs, explicit current profile/tenant checks, row locks, transaction receipts and one relational transaction per conversion/order/invoice/goals operation. Application must not fall back to old multiple writes. No production migration or deploy. The new candidate requires its own real PG and authenticated QA. CLI-generated file is only a candidate; the hosted schema has not been inspected. See docs/operations/COMMERCIAL_TRANSACTIONS.md.

---

### 2026-11-29 — Internal CRM stabilization, consolidated candidate

Owner redirected the original B2B CRM to internal Infodive operation and authorized one substantial implementation block, not small PRs. Branch `codex/internal-crm-commercial-integrity-20261129` on main `5e3bf3dfcabba6200f02e53ffef0bce919e92675`. Lead/order conversion failures, fiscal extraction and confirmation, scoped management writes, error states in dashboards/reports and automation truthfulness addressed in code. Draft candidate; no release or hosted database changes authorized. Atomic multi-table transactions, concurrency/idempotency and remaining authorization, real vendor document validation, external integrations, automation engine and Service Desk remain open. Do not represent this source work as a complete operational certification. See docs/operations/INTERNAL_CRM_STABILIZATION.md.

---

### 2026-11-26 — Owner-authorized complementary product readiness (one consolidated block)

Base main `382cabde622c4712fb1b3a15e4ff63e7c49ef266`, branch `codex/issue-214-ux-recovery-product-readiness-20261126`. Previous #224 is merged and its exact tree verified. Owner cannot perform visual acceptance personally and explicitly authorized recommendations: complementary UI, integrated commercial journeys, reusable-base readiness. Scope and plan: `docs/ux/PRODUCT_READINESS_AUDIT.md`. Authorizes one cohesive candidate and draft PR, targeted UI and data-format compatibility fixes, isolated QA fixtures and real existing-action mutations on disposable backend, portability documentation/inventory. No hosted database, production deployment, external services, migrations, credentials, financial calculations, public token authorization or RBAC changes; no clone or new app. Require both prior gates plus complementary journey gate, direct screenshot review, independent persistence proof; maintain fail-closed outcomes. Human merge/release only; no fabricated personal acceptance.

---

### 2026-11-25 — Final audit QA recovery (PR #224)

## 25 November 2026 — expanded QA findings and repair

Candidate `7e91c86309072eae9e422113577cb6c24365feda`: CI [45685498591](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45685498591) SUCCESS. Authenticated QA [45685498757](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45685498757) FAILED: 28 route cases (26 base-layout/keyboard-stage exceptions, 2 tablet Pipeline axe findings), 451 recorded checks, 322 PNGs, [artifact 15056007774](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45685498757/artifacts/15056007774). All four profiles attempted; backend cleaned. No new acceptance.

- Base-layout groups multiple assertions; exact cause of all 26 exceptions is not yet proven. Theme-button focus and the disabled bell can cause Tab to leave the document. Use a real visible navigation anchor, actual Tab/Shift+Tab, visible target and focused/unfocused indicator comparison; separate diagnostic phases, preserve layout/drag-handle checks.
- Tablet Pipeline screenshot confirms clipped fifth-stage header. Retain stacked layout at tablet/narrow desktop, horizontal layout at xl; verify all five stage header bounds at 768px. Log sanitized tablet axe details without suppressing rules.
- Local Git clone again failed DNS for github.com. The owner requested checkout. Same-repository exact-branch CI produces a shallow source-only Git snapshot, without runner config, credentials, previous history or working data. The transport itself passed a disposable local Git exercise (extract, reset, fsck, exact SHA, clean status, no remote). Actual candidate artifact and local checkout still require verification. No claim of local application or browser execution.
- Scope UI/UX and QA only; no production, migrations, business logic, hosted services or automatic merge. Require both gates at the new SHA and review of new evidence.


---

### 2026-11-25 — Owner-authorized final integrated Design System / UI / UX audit

Owner requested a full post-merge review and consolidated correction block. Base main `63f02d5fb1aa910cb7bf3c0fa28829be049d4fca`, branch `codex/issue-214-ux-recovery-final-audit-20261125`. Scope: shared visual tokens/consumers, shell navigation/accessibility, and expanded real isolated QA, as documented in `docs/ux/FINAL_INTEGRATED_UX_AUDIT.md`. No features, server actions, persistence, pricing, RBAC, hosted database, secrets, deployment or automatic merge. Authorizes one cohesive candidate commit and draft PR. Preserve existing CI and authenticated tests; no weakening or suppressing axe. Require exact-head CI and QA, review final captures, record actual uncovered routes/states; no claim of complete product acceptance while unresolved. Prior evidence is baseline, not a new pass.

---

### 2026-11-25 — Final certification alignment (PR #223)

Exact candidate `dc506ab3a98b21c635f05ca38fa1f1d408ce2356`: [authenticated QA 45637913252](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45637913252) SUCCESS, 4 profiles, 320 recorded checks, 276 PNGs, results.json failures=[] on local-isolated. [Artifact 15034623338](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45637913252/artifacts/15034623338) has exact SHA provenance, 237/37/29/17 checks by profile, including the shared workspace layouts, directory views, research, Pipeline list and seeded proposal tab, opportunity inspector, goals, automation states and keyboard interactions. The 22 previous findings are resolved, including the unavailable Service Desk states. No claim of operational Service Desk, Office 365, CSV, or automation engine functionality.

[Technical CI 45637913288](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45637913288) failed exactly two legacy source assertions (496/498 passed). The Dashboard drag-handle invocation is now inside a brace-delimited route condition, and its enclosing widget's diagnostic identifier is now distinct from the shared KPI grid. Update the two assertions to verify the current equivalent contract, including the actual call, unique summary region and opacity restrictions on the shared component. No runtime, QA harness, style, data or business code changes in this final alignment. Keep both validation gates on the new exact SHA and require direct review of the final captures; never treat the previous green browser run as proof of a new build without verifying provenance. Human merge only.

---

### 2026-11-25 — Consolidated UI/UX QA repair (PR #223)

Exact candidate `7d2ab0946444fa3bbc6d79023a9d6af44eb8a79c`: [CI 45632843357](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45632843357) passed TypeScript and 497/498 tests; one outdated B4 source assertion still expected the old local Kanban gap. [Local authenticated QA 45632843388](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45632843388) compiled and attempted the full four-profile matrix; [artifact 15032347870](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45632843388/artifacts/15032347870) has results.json for all four profiles and 268 PNGs, 320 recorded checks (including failures). UI/UX Pro Max research ran and the disposable local stack was cleaned. No certification yet.

22 findings grouped into four causes: (1) two Dashboard mobile layout findings, with the actual two-column KPI grid visible in the screenshot but the dashboard draggable wrapper also marked `stats`; distinguish wrapper from shared grid, retaining the real responsive checks. (2) eight desktop Kanban contrast-overlap findings (all four profiles and both themes) where the fifth column header is partially clipped; use flexible column basis and central minimum width, wrap header content, preserve stages, scroll on narrower screens and assert all five headers fit at the audited desktop width. (3) four Leads research-dialog contrast-overlap findings, two multiline text elements in each theme/viewport; direct capture shows no obvious visual obstruction but axe remains incomplete. Use concise independently painted lines in an opaque header, retaining the warnings and keyboard behavior; require the unmodified axe rules to pass. (4) eight navigation failures for the two unavailable Service Desk pages; source review identified nonserializable Lucide component props crossing into a client component from an async server route. Use a shared client boundary that accepts description strings only, and explicitly verify the genuine unavailable state. No backend change or false availability.

Re-examined the actual candidate Dashboard, Kanban and lead-research screenshots. The UI is more compact, but cannot claim acceptance for the failing states. Retain all matrix/keyboard/contrast gates. Update source tests to require the new centralized Kanban geometry, not a hardcoded spacing string. All changes remain presentation-only, with no new features, permissions, API, data mutations, deployment or merge. Keep the PR Draft until exact corrected CI, isolated authenticated QA and visual review.

---

### 2026-11-25 — Consolidated validation recovery (PR #223)

Both exact-SHA runs for `a0fe3ec946220c5ebb4d69fe5d8a09597b6dff70` stopped before browser verification: [technical CI 45626825756](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45626825756) failed TypeScript with three TS2353 errors in Dashboard StatsWidget (the shared StatItem contract requires `description`, not `sublabel`); [isolated QA 45626825725](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45626825725) failed at application compilation. UI/UX Pro Max research completed, the disposable local stack was cleaned, and no new browser screenshots were produced. Correct all three field names while preserving displayed data and navigation.

To prevent another early interaction exception from obscuring the rest of the comprehensive UI/UX matrix, isolate exceptions within each route/viewport/theme combination for the local synthetic target only. Record the failed case, bounded diagnostic code and phase, capture authenticated synthetic evidence if available, and proceed to the next freshly navigated document. Any such failure remains a hard gate; no axe rules, assertion or real data requirement are removed. Remote-target failures retain the existing fail-fast behavior. Keep the existing UI scope and single draft PR. Re-reviewed the private reference montage and mobile baseline; no new visual acceptance is claimed until the exact corrected SHA builds, completes the real matrix, and its screenshots are examined.

---

### 2026-11-25 — Owner direction: one comprehensive UI/UX block (PR #223)

Owner: focus exclusively on UI/UX, stop breaking delivery into small handoffs; execute larger coherent blocks. Current branch is `ux/commercial-directory-journeys-20261125`, previous candidate `4885389b17e069436f562298c3ebdd93b89bb4be`, main `4e4e92cfdd712ae7d8bffe0c4b68088869f98029`. Continue this single draft PR. No new business functionality, server actions, persistence, integrations, hosted database, financial calculations, production deployment or automatic merge.

**Baseline and visual comparison:** reviewed all 19 private reference screenshots via montage, and 22 admin light desktop/mobile route captures each from certified baseline artifact 15000584964. The reference emphasizes one visual grammar and compact operational workspaces. The baseline has a consistent shell but vertically stacked KPI cards on mobile, mixed navigation patterns (single-column tab menus and hidden horizontal tabs), inconsistent directory table semantics, oversized disconnected inbox and unstructured unavailable Service Desk states. Opportunity detail already has a separate inspector; preserve that structure rather than inventing functions. Real baseline only covers the disconnected inbox, unavailable Service Desk and partially populated sales/proposal states. No private reference images are published. UI/UX Pro Max research is executed by the isolated QA workflow.

**Integrated presentation changes:** shared responsive two-column mobile StatsGrid, wrap metric values rather than truncate, same component in dashboard preserving navigation and metrics (remove decorative fixed +12.5% trend without inventing another); central compact header spacing and flexible filters; shared responsive workspace tabs for Goals, Sales, Settings and Integrations, without hidden tab options; compact neutral empty states and keyboard-accessible tables. Pipeline summary, filter/board/list navigation, table and named opportunity opening; Products reuse directory count/reset/list semantics; Activities, Contracts and Reports use labeled controls and table regions; opportunity proposal list uses shared filters, empty state, compact responsive rows and explicit keyboard action. Inbox disconnected screen and Service Desk unavailable states use the same visual language and retain real limitations. Preserve existing calculations, server calls and financial actions. Do not describe untested workflows as working.

**Previous candidate evidence:** [CI 45623103691](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45623103691) succeeded. [QA 45623103708](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45623103708) failed during the first Leads research dialog: one unresolved axe color-contrast overlap finding on the notice panel, then a 30s locator timeout because the test tried to query the background opener after it became inert. Artifact 15027331400 has only partial captures. Direct inspection of the actual research screenshot confirms opaque panel but a visually redundant nested notice. Simplify the notice to plain text on opaque dialog; acquire opener label before opening, keep actual focus restoration and all axe rules. Do not certify prior incomplete matrix.

**Acceptance:** exact new SHA CI and isolated authenticated QA, prior four-profile route matrix, all newly added shared layout checks, directory filters and list states including Products, Pipeline list and actual seeded proposal tab/filters, keyboard isolation and full axe. No test submits, sends, modifies commercial records or calls AI. Review captured before/after admin light/dark desktop/mobile screens; keep issue #214 open until actual visual review and scope signoff, document unavailable/untested routes. Only human merge when the candidate is certified.

---

### 2026-11-25 — Owner clarification: UI/UX ONLY (PR #223)

The owner explicitly narrowed the current program to appearance and experience, not feature implementation. Preserve existing business behavior, API requests, persistence, permissions and financial logic. The first candidate `367cc396` remains in immutable branch history; its CSV implementation, stale-record and CRUD changes are deferred and excluded from the final diff. Do not create or certify new business functions in this workstream.

This same PR retains the three directory screens' shared responsive summary (central compact density tokens), filter layout, result count, single empty state, card/list switching, accessible scrollable table and separately labeled row actions. The existing unavailable CSV capability is labeled unavailable instead of advertising a fake export. Existing research API payload and completion callback are preserved; the dialog is visually unified, keyboard-accessible and says clearly that the returned suggestions are not verified internet research or saved data. No request is sent in QA. Do not describe the existing research or export capability as operationally certified.

Prior candidate [CI 45619683961](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45619683961) passed TypeScript but failed one stale source assertion that required destructive hover colors for a reset-filter button. Reset is non-destructive: verify the actual shared neutral control and callback, retaining the other checks. [QA 45619684151](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45619684151) was skipped because its branch whitelist did not include this branch. Authorize only the exact `ux/commercial-directory-journeys-20261125` same-repository branch in the isolated QA workflow; no broadening to forks, hosted environments or secrets.

Re-reviewed existing desktop/mobile commercial screenshots from artifact 15000584964 and the private reference montage. Keep four KPI values but compact them into two columns on phones; retain semantic labels, predictable filter order, view switches and table affordances. No changes to functional scope. Require CI and the real browser QA to succeed on the same new SHA, inspect new screenshots and document remaining UX differences before human merge. Continue with the pipeline/opportunity/proposal presentation family after this block.

---

### 2026-11-25 — Commercial directories: responsive workflow and honest actions (issue #214)

#220 was merged; main `4e4e92cfdd712ae7d8bffe0c4b68088869f98029` has exactly the tree of the certified `a194f058`. [CI 45568190685](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45568190685) 483 tests, 0 categorized style debt; [isolated QA 45568190461](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45568190461) 236 checks, four profiles, no unresolved axe findings. The prior automation scope is certified as interface only; actual execution/persistence remains a separately disclosed functional blocker.

Authorized continuation of #214: one commercial-directory family block (Leads, Contatos, Empresas), preserving all server-side contracts and business behavior. Direct comparison of the authenticated admin baseline in artifact 15000584964 with the 19 private reference montage: on mobile four vertically stacked KPI cards obscure search and first records; the directory view switches are present, but list-state QA was absent. Source review also found stale initial lead state, unsafe nullable contact email search, a placeholder Export CSV action, company row click propagation, unnamed table action buttons and an "apply" lead-research button that merely logged data without persistence. No real customer production records were used.

Candidate: opt-in shared two-column mobile StatsGrid density with central padding token and wrap, shared result count and clear-filters recovery, one empty state, actual server-provided records, labeled scrollable tables with all columns and separate company detail action; non-destructive CSV export of ONLY already authorized filtered company fields, escaped against formula injection and no nested contact/tenant IDs. Research remains on the existing API as a read-only suggestion helper; no fake persistence or web verification claims and no external AI calls in QA. Existing delete actions retained with error feedback, no modifications to server services, APIs, database, migrations, permissions or financial calculations. Preserve default card views. No production deployment.

Gate: exact same-SHA CI incl 7-category zero-debt guard, PDF regression and browser synthetic preflight; isolated authenticated QA all profiles and themes, admin directory filter/list/empty/reset and actual file download scope, research open/close and focus without sending a request, current screenshots and direct visual review. Do not claim real CRUD/lead conversion/LLM integration has been certified by read-only tests. Future separate blocks cover pipeline/opportunity and proposal lifecycle. Human merge only; Draft until gates pass.

---

### 2026-11-25 — Automation modal focus isolation repair (PR #220)

The exact SHA `27c05dd7` passed [CI 45537744226](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45537744226): 482 tests, TypeScript, build, PDF render, synthetic WCAG and zero categorized style debt. [Authenticated QA 45537744548](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45537744548) completed the whole four-profile matrix, but FAILED 16 combinations: editor steps 1–3 and execution history × desktop/mobile × light/dark. All findings were the same axe `aria-hidden-focus` incomplete on the dashboard shell (aria-hidden true, inert false); no actual axe violations were reported in those diagnostics. Other exercised interactions, including opening, recipe prefill, filter independence, step navigation, adding/removing an action, Escape and return focus, completed. The research step ran successfully. The disposable local stack was cleaned.

Direct review of the sanitized artifact [14988516215](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45537744548/artifacts/14988516215), including all 20 new automation screenshots and the private reference montage, confirmed all six model cards and consistent three-step dialog hierarchy in both themes/viewports. The history dialog touched the edges on mobile; retain a semantic panel with the same viewport margin as the editor. The visual reference includes a canvas editor, but no canvas or execution engine is invented in this UI-only scope. No real execution or persistence is claimed.

Correction: use the existing `useDialogBackgroundInert` hook, already used by CommandBar, in both automation dialogs. The editor is mounted only while open; the execution summary follows its controlled open state. Preserve existing focus restoration, keyboard behavior and capability disclosure. Strengthen the real browser test for each editor step and execution summary: assert inert shell, attempt real background focus, exercise Tab/Shift+Tab, verify no focus escape and release inert after close. Verify history dialog viewport fit. Keep every axe rule enabled and fail on incomplete findings. No shared component policy changes, server actions, engine, hosted database, migration or production change. Exact new SHA CI, authenticated QA and screenshot review remain mandatory. Retain #220 Draft and the separately documented operational-engine blocker.

---

### 2026-11-25 — Automation integrity and capability disclosure

On `e7ec0041`, [CI 45536866831](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45536866831) passed all 480 tests / 39 suites, TypeScript, build, PDF rendering, 4/4 synthetic WCAG and the global zero-debt guard. The authenticated run 45536866870 was still in progress at the time of this review. Do not transfer those results to the next SHA.

P1 discovered by source inspection: HistorySheet manufactured four event records (email, task, SMTP error, stagnant trigger), showed 100% for no execution, and displayed a non-functional notification button. CRUD handlers also reported success when server actions returned `{success:false}`. Additionally the repository's `src/lib/automations.ts` legacy `checkAutomations` is a dummy function. The current repository does not establish operational automatic execution, and the isolated schema for automations/logs differs from some fields used by AutomationService. Do not infer working execution or production persistence from the existing read-only smoke.

Within the existing UX block, replace fabricated history with actual returned aggregate counters and an explicit unavailable-detail state, remove the nonfunctional CTA, use the existing accessible Dialog with focus restoration, make capability wording precise (configured status is not proof of execution), and guard successful mutation feedback on the explicit server result. A failed save leaves the draft open and gives an actionable error. Existing save/create/update/delete/toggle actions, tenant context, permissions and persistence code are unchanged. Retain the six recipes as initial templates, not guarantees of VIP/amount conditions. Test actual browser opening/closing of the summary, accessibility in all four combinations, and unit-level confirmed/rejected mutation outcomes. No mutation is performed in the real browser proof.

**Unresolved product blocker, outside UX scope:** independently establish the authoritative production-compatible storage contract and automation engine/execution log behavior before any claim of a fully functioning automation system. No migration, hosted database access, real execution, external messages, or deployment authorized in this UX task. Do not invent history or silently activate flows to make a test pass. Keep #220 Draft until exact candidate CI, real isolated QA, and visual review pass.

---

### 2026-11-25 — Post-merge UX reconciliation: automation workspace (PR #220)

The owner merged #221. main `cdf7a5ba05289c0fab81f85a8794e6c0fb24f07d` has exactly the tree of the certified `7305fdd` candidate. Evidence: [CI 45524688734](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45524688734), [authenticated QA 45524688814](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45524688814), 474 tests, 216 browser checks, zero in the seven original inventory categories, 171 locked modules, 132 token propagation checks and 16 PDF page renders. These are baseline results, not certification of the next revision.

Reconcile existing draft #220 with main through a two-parent non-destructive commit, using the newer certified main tree rather than copying older local Tailwind declarations. Most older #220 changes (two-level navigation, view toggle, report empty states, filters, opportunity inspector) are already present on main. Restore its missing B3 analytics/automation regression tests. The remaining carousel was directly observed in the authenticated admin light desktop/mobile screenshots from artifact 14980919488: clipped recipe options, fixed unsupported 42h savings, misleading 0% without runs, and workflow filtering coupled to the rule-based draft input. The 19 private reference images were inspected in the previous review and their montage again for this task; use their restrained hierarchy without copying visual assets or inventing a workflow engine. Local checkout is unavailable (DNS); the project UI/UX Pro Max script is wired into the isolated CI job, not claimed as completed before its output.

Candidate UX: saved workflows and actual execution counts first, a separate draft helper and independent filter/search, one full responsive library with all six existing recipes and direct entry from the page header. Remove duplicate library overlay; describe existing heuristic draft behavior accurately, not as LLM generation. Translate persisted IDs in display only. Use shared Dialog, Button, Input and Textarea in the three-step editor; label controls, retain focus, avoid mutating initial action objects before save, and preserve paused status on edit instead of silently enabling the flow. Creation still follows the original explicit activation path; no server actions, pricing, permissions, storage, or engine changed. Human merge only; no hosted database, credentials, production, or real automation execution.

Required gate: exact new SHA CI + isolated real browser (all four profiles and existing matrix; new read-only checks for independent inputs, filters, all six cards, editor prefill, all three steps, add/remove, Escape, focus and clipping), new screenshots, unchanged global zero-debt guard and independent PDF proof. Record visual differences and any failures; keep draft until verified. Do not treat this scoped reconciliation as closure of all product UX or issue #214.

---

### 2026-11-25 — DS12 full-inventory graduation candidate

The exact predecessor `60df4bbc` passed [CI 45521798757](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45521798757) (471/471 tests, TypeScript, build, synthetic WCAG, 112 locked modules, 189 changed UI files and no hardcode regressions), and [real isolated authenticated QA 45521799142](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45521799142) (4 profiles, 216 visual route checks, artifact 14981431026). Its measured inventory was 59 files / 180 categorized local decisions (179 web, 1 PDF), against the original 196 files / 5,536 decisions.

The final migration candidate reconciles all 59 identified residual source files, including shared primitives, dashboard/opportunity, public/portal/debug, operational modals and charts, settings, and proposal HTML/PDF. Each of the staged replacement sources was checked against the unchanged historical seven regex categories; the global inventory still must prove zero on the **published exact SHA**. New shared inventory traversal powers both the CI guard and the report. The global gate fails on any nonzero categorized local decision in src/app or src/components, with no exclusions; 59 additional files are locked. Central document band helper preserves its original angle and organization primary/accent arguments. Domain-specific user-editable brand, portal, and pipeline-stage default values move to named typed constants without changing persisted values. The print palette retains signature ink and PDF notes colors. Nonessential local gradients are replaced with semantic solid surfaces to avoid contrast ambiguity. This is a scoped source migration, not proof that every possible style syntax is inventoried, nor proof of visual acceptance.

**Required exact-candidate gates:** zero categorized decisions globally; TypeScript/tests/build; synthetic and isolated authenticated browser in four profiles, 22 routes and expanded interactive states across both themes/viewports; inspect real screenshots and token propagation, and independently render proposal outputs before claiming print parity. Preserve all existing functional actions, tenant permissions, calculations and signature workflows. Do not merge, deploy production, alter hosted Supabase, run migrations, change secrets or copy private reference assets. One DRAFT PR #221, human merge only. Prior PASS does not certify this new revision.

---

## 2026-11-24 — DS9 centralized proposal documents, source fidelity and authenticated gate

Published `aa7bafd6` on Draft PR #221. Same-SHA [CI 45510765757](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45510765757) SUCCESS (440/440 unit tests, TypeScript, build, four synthetic axe combinations, 103 strict migrated, 168 changed UI sources with zero hardcode regressions); measured residual debt: 75 files / 409 categorized occurrences, 376 web + 33 React-PDF. Base SHA `4acaa857` had passed 429 tests but [real authenticated QA 45508860943](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45508860943) FAILED only four desktop Lead/Contact form-description `color-contrast` incompletes (zero axe violations, all mobile combinations passed). Real screenshot confirmed mobile Contact form header unusually squeezed. Candidate replaces tracked tiny uppercase text with shared readable body typography and stacks contact header on mobile. **Await exact-SHA 45510765794 QA result** before any completion claim.

Separately staged (not yet published to PR) a print-safe color palette consolidation to 18 HTML/PDF proposal renderers. It moves 322 repeated raw print color literals into shared `src/design-system/proposal-document-colors.ts` without changing source values or tenant brand overrides; output visual parity requires actual PDF export comparison. Keep changes as a substantive same-PR family, never as a new app or micro-PR. No hosted DB, secrets, production or main merge. User still requires screenshot-based UX approval, including original private 19 references; historical P2 opportunity inspector layout gap open.

---

## 2026-11-24 — DS6 b4e5bd7a same-SHA QA and full axe target diagnostics

CI 45491164463 PASS; real local auth QA 45491164346 FAIL all four Partners states, only aria-valid-attr-value incomplete with noIdShadow. Fresh axe instance/reset did not fix. Source of axe-core 4.14 indicates noIdShadow is an unresolved aria-labelledby IDREF if any shadowRoot exists. Previous harness analyzed only node.target[0], possibly a shadow host/ancestor, not the actual failing child. Next read-only probe resolves complete target layers in memory and logs only safe ARIA attribute names, reference count/existence and sanitized tag; do not disclose selectors/IDs. No rule disabled or skipped. Keep PR #221 Draft and require same SHA full auth QA to localize actual node. No hosted DB/production/user records touched.

## 2026-11-24 — DS6 a208b6b0 QA root cause investigation

CI 45487106786 PASS; real auth QA 45487106841 FAIL all four Partners states only because axe-core 4.14 returns `aria-valid-attr-value` incomplete with key `noIdShadow` for attributeName `aria-labelledby`, despite actual dialog having ONLY aria-label, title/description mounted and read-only neutral-label probe also failing. Not proven that HTML ARIA is invalid. Existing E2E injected axe script repeatedly per audit into same Radix page. Candidate one-time axe load + reset per real audit (all WCAG rules remain enabled) and additional strictly redacted IDREF/AOM structural diagnostics; require same-SHA QA. No production/hosted DB/business logic change. PR #221 stays Draft.

## 2026-11-24 — DS6 root axe error isolated diagnostically without further UI guessing

Commit aa599f1b CI 45485021450 PASS (298 unit tests, 32 strict modules), but auth QA 45485021426 FAIL 4 combos only root `aria-valid-attr-value` incomplete (zero violations), despite non-empty single `aria-label` and ZERO IDREF attrs. Root title and description mounted; mobile Partners scroll passes. Two previous structural guesses eliminated IDREFs yet never resolved axe incomplete. Added QA-only bounded root-cause probe to log axe-core's allowlisted `messageKey` + attribute NAME, and compare original vs neutral literal label in a direct rule run; always restore attribute and DO NOT bypass main axe failure. Requires same-SHA CI/E2E evidence. PR #221 Draft; no prod/hosted DB or merge.

## 2026-11-24 — DS6 dialog ARIA repeat failure and standards-grounded alternative

SHA 4eea8f5a CI 45483291071 PASS, QA 45483291054 FAIL four combinations only on root dialog `aria-valid-attr-value` incomplete; prior mobile Partners scroll violation gone. Explicit CSS-safe IDREFs did not fix incomplete, disproving our earlier hypothesis as sufficient. WAI-ARIA allows direct accessible dialog name via aria-label; APG advises omitting describedby on complex multi-section dialog. New candidate uses direct dynamic label on DialogContent and omits IDREF attrs while preserving DialogTitle, DialogDescription and focus management; safe logs record only attribute names/direct-label boolean. Must re-run same-SHA full CI and authenticated QA. #221 DRAFT; no hosted DB, prod, merge.

## 2026-11-24 — DS6 real Partners scroll and dialog IDREF follow-up

At SHA d7e10385 CI 45481474035 PASS; local auth QA 45481473896 FAIL 4 combinations. Previous button-name violations fixed, but mobile Partners scroll region at [12,160,368,436] lacked focus and all combinations retained one root-dialog `aria-valid-attr-value` incomplete. Safe diagnostic proves one valid existing target each for aria-labelledby/describedby with mounted title/description; exact cause unresolved. Candidate adds named tab-focusable Partners scroll, unique CSS-safe useId-derived title/description targets explicitly wired on ViewDealModal DialogContent, keeps those elements present also when editing. No disabling axe/CI tests, no business logic or hosted DB/prod changes. Needs same-SHA CI and QA before claiming resolved. Draft PR #221; user requested autonomy.

## 2026-11-24 — DS6 Partners QA real defects

SHA 2a1a36d7 CI 45478409187 PASS, authenticated local QA 45478409438 FAIL all 4 theme/viewport combinations in Partners: unnamed inert ExternalLink-only button (WCAG `button-name`) and one `aria-valid-attr-value` incomplete associated with dialog. Candidate replaces decorative icon button with aria-hidden span, adds safe IDREF existence booleans for root cause. No bypass of axe; no business changes. Keep #221 DRAFT, repeat same-SHA CI+QA and visual checks.

## 2026-11-24 — DS6 historical B2/B4 source tests realigned

At SHA 81953310, CI 45478015290 failed only two source assertions that hardcoded obsolete classes in the *real* /pipeline UI: B2 expected bg-info and bg-success surfaces, B4 expected sm:w-80. The actual route was intentionally migrated to --stage-* semantics and --ds-kanban-column-width. Update tests to check semantic-stage source and shared width token, not revert working central design. Requires exact-SHA CI+authenticated browser recheck. No production, migrations, hosted DB or merge; PR #221 draft.

## 2026-11-24 — DS6 actual Pipeline board identity discovered

Commit 560836ba CI success 45477099906 (295 tests, 31 strict migrated) but QA 45477099853 failed `COMMERCIAL_STAGE_TOKEN_RENDERING_FAILED`. Actual source `src/app/(dashboard)/pipeline/client-page.tsx` renders Kanban in-place, independently from the separately migrated `KanbanBoard.tsx`, which is not imported by the live page. UI proof was therefore missing despite source tests; this is a real route integration defect. Corrective candidate maps actual DEFAULT_STAGES 5 accents/surfaces to tokens, adds data-qa-stage hooks and shared geometry variables, locks real route. Business actions unchanged. Must re-run same-SHA CI/local auth/visual QA; no prod/Supabase/main merge.

## 2026-11-24 — DS6 prepared Commercial family atop mobile Goals fixes

An unreferenced cohesive DS6 candidate was rebased on top of current DS5 mobile fix 2f13339d, without touching PR #221 while its exact-SHA QA is running. Six original Pipeline/Opportunity surfaces centralize 194 previously measured local style occurrences; Kanban stage styles are compiled from static semantic classes instead of `bg-${column.color}` strings. Strict guard includes those six components. Isolated real-browser checks validate each rendered stage token and audit/capture Partners and Clientes modals in desktop/mobile light/dark without writing data. Release candidate still requires new SHA CI, QA, reference comparison and human merge; no production, Supabase hosted, migrations or financial business actions.

## 2026-11-24 — DS5 real mobile QA findings

SHA 93bc4b95 CI 45472526721 SUCCESS but QA run 45472526797 attempt 1 failed before launch (Docker inbucket port 54324 busy). Same-SHA QA rerun attempt 2 reached real browser and exposed mobile P1: Commissions clipped second user card text (axe incomplete contrast), Statement horizontally scrollable table not keyboard-focusable (axe violation), and Seasonality sticky PageHeader subtitle overlap after scrolling (axe incomplete). Actual mobile screenshots from artifact inspected. Targeted responsive correction: replace horizontal cards by CSS grid, tabIndex/role/aria-label table region, and non-sticky page header below md breakpoint. No business actions/DB/prod changes. Full CI and four-profile browser QA must pass before publishing prepared Commercial commit 922543d5; branch #221 stays DRAFT.

## 2026-11-24 — DS5 actual final DRE contrast root cause

SHA 9d8956ae passed CI 45471381649 (292 tests). Full local authenticated QA 45471381437 failed only one Planning contrast node, with safe box [836,452,156,16]. Inspected actual planning QA screenshot: exactly `(-) Ineficiência Ramp-up` inside FinancialSummaryCard; container `opacity-80` was reducing text contrast. Removed the row opacity without changing DRE values or formulas; source test added. The other four nested Goals states including seasonality have passed their audit. Same-SHA CI/QA must re-run; no UX approval until zero failures and visual review. Commercial migration exists only as unreferenced candidate commit c4118ce8, not on #221 while Goals gate open.

## 2026-11-24 — Goals stateful QA progressed to two residual states

Commit 28cca4b0 CI 45470307615 SUCCESS (291 tests, 25 strict components); isolated QA 45470307748 FAIL only in Planning and Seasonality after previous failures in all five nested states. New real screenshot confirms fixed 12-col toolbar/5+7 financial layout, with DRE on the right; residual clipped three-way goal selector at half width and translucent funnel surfaces causing axe contrast incomplete. Targeted code correction gives full-span mode selector and monthly goal, solid semantic funnel surface, no decorative opacity overlay, responsive 3-metric grid. Safe diagnostics add quantized bounds for remaining p-contrast issue. No math/actions/data/RBAC/DB/production change. PR #221 Draft and same-SHA QA gate remain.

## 2026-11-24 — DS5 real Goals visual/axe defects from expanded QA

After bf69f1dd CI PASS, real isolated QA run 45468723316 FAIL in ALL five newly tested Goals sub-states. Logs: commissions contrast 2; campaigns contrast 3 + labels 2; planning contrast 40 + labels 7 + incomplete 5; seasonal chart labels 7 + incomplete 20; statement contrast 2. Actual desktop screenshot proves severe Planning layout bug: a free FilterBar occupies one grid column, displacing results, plus duplicated nested goal selector. Candidate fixes real grid hierarchy, labels, shared accessible chart disclosure, semantic text and transition sampling. No server actions/tenant/RBAC/DB/production modifications; #221 stays DRAFT; require same-SHA CI+QA and screenshot review.

## 2026-11-24 — nested Goals QA detects genuine WCAG issue

The fully automated four-role QA on commit d68b9e82 (run 45466924462) failed inside Commissions state with one axe WCAG violation, no incompletes. CI 45466924408 was green, but it does NOT prove UX. This candidate adds safe rule-identifier and numeric style logging, continues through all Goals tab audits before failing, and changes Commissions fixed desktop layout to a responsive focusable list. Requires same-SHA tests, actual evidence and P1 closure. PR #221 DRAFT; no hosted DB or production changes.

## 2026-11-24 — DS5 Goals stateful authenticated coverage

After the 9-component Goals family migration, added fail-closed real-browser checks for Commissions/Campaigns/Planning/Seasonality/Statement screens in four viewport/theme combinations, including actual computed SVG fill against --primary. Unit checks alone did not cover these nested tab states; a green default route smoke is insufficient. No mutation actions are triggered. Still requires same-SHA CI and authenticated isolated QA completion; PR #221 stays DRAFT.

## 2026-11-24 — DS5 Goals family continuation and chart correctness

Latest confirmed PR #221 commit 5f879207: CI 45463359093 SUCCESS (287 tests, four WCAG synthetic combinations, strict policy 16, no regressions), authenticated isolated QA 45463359105 SUCCESS (4 local roles, 192 route checks). Debt measured 168 UI files / 3,593 occurrences. Owner said "prossiga". Next Goals family cohesive candidate migrates nine remaining UI surfaces (simulation, input, progress/badge, financial charts, stat tile, campaigns and statement) onto semantic tokens with strict hardcode locks. Source identified a real SeasonalityChart bug: hsl(var(--border/primary/etc)) is incompatible with current OKLCH CSS variables; use var() directly. Preserve formulas and persistence. No public Clinia image, server actions, hosted Supabase, production or main merge touched. New SHA CI and actual visual QA remain release gates.

## 2026-11-24 — DS5 Goals family semantic conversion

The user continued the approved central DS migration after PR #221 SHA 8395895d passed CI 45432758424 and isolated authenticated QA 45432758930 (192 visual route checks, four real local roles). Exact measured baseline: 172 files/3,834 local style occurrences versus original 196/5,536. This subsequent block migrated GoalsTab, FinancialSummaryCard (DRE), CommissionsTab, and DistributionModal to centralized semantic tones, typography, radii and shadows; removed ineffective StatsGrid local color/gradient/border overrides; added pressed-state accessibility and strict per-module design hardcode guards. Local matching style occurrences in these four files decreased by 241 (66+62+56+57) to zero, subject to final SHA recount. No financial formulas, server actions, DB, RBAC, prod or hosted services changed. Same-SHA CI/isolated QA and visual acceptance must be independently verified before merge; #221 remains DRAFT.

## 2026-11-24 — DS4 strict QA toolchain separation

The CRM lockfile already includes axe-core 4.11.1; isolated QA requires 4.14.0. Symlinking pinned QA packages into root node_modules risks replacing a preexisting app dependency. Updated isolated installer and both QA runners to resolve pinned browser/axe modules by explicit external file paths from GITHUB_ENV, with NO root node_modules modification. Next/React/package-lock SHA256 integrity remains the release gate. Still pending exact-SHA CI+authenticated QA.

## 2026-11-24 DS4 persisted theme diagnosis

Local authenticated QA on `8baeb597` remained blocked by failed theme write before any storage error code was emitted. Added safe stage-only codes AUTH/CLIENT/TRANSPORT to theme Server Action, preserving requireSessionContext, trusted per-user ID predicate, no hostname/secrets/SQL logging. No bypass, no production DB actions. Exact-SHA retry pending.

## 2026-11-24 — DS4 theme write failure isolated and bounded server action scope

Head `34fb0b39` CI [45428977985](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45428977985) **SUCCESS**, reduced measured design debt to **172 files/3,834 occurrences**, with 12 strictly locked migrated components and zero hardcode regression. Isolated authenticated QA [45428977868](https://github.com/leandrosilveiradepaula/crm-infodive/actions/runs/45428977868) **FAIL**: the client actually received a failed personal-theme save (`saveState=failed`) when switching dark to light, so the theme state correctly rolled back but the feature is not operational. As a narrow correction to the existing design theme feature, the personal `updateUserTheme` Server Action now requires a verified returned updated row from the trusted user profile, omits root-layout revalidation that could race client theme state and throws on absent/mismatched write. QA captures bounded safe backend error code only on failure and verifies persistence after page reload. No hosted SQL, migrations, new RBAC or tenant theme storage; full same-SHA certification still pending.

## 2026-11-24 — DS4 theme toggle and diff QA root cause correction

Candidate `6b342382` CI had all compile/unit/synthetic-a11y checks green but failed git diff whitespace check (fixed in docs and two UI modules). Isolated authenticated QA caught `wantedDark=false, renderedDark=true` without a confirmed toast save error, indicating the toggle's internal state may diverge from the real DOM theme. ThemeProvider now derives its toggle from `document.documentElement.classList.contains('dark')`, records only a bounded save-state flag, retains the latest-request rollback and previous-theme restoration on a genuinely failed write. Runner logs safe `saveState` if stabilization times out, and still refuses to fake dark/light classes. No production/hosted DB/server action change, new exact-SHA gates pending. PR #221 remains DRAFT.

## 2026-11-24 — DS4 candidate first failing gates

First DS4 candidate `9b9ba175` failed CI only on 3 historical source-string contracts that expected Tailwind utility spellings rather than the new semantic equivalents; fix tests without weakening color/contrast requirements. Isolated authenticated QA also failed while toggling themes: waitForFunction could not observe the expected dark class. ThemeProvider now initializes user preference once per mounted provider (guard against stale revalidated server props), still reverts the latest failed persistent save and warns the user. QA now captures only bounded safe theme-failure diagnostics instead of bypassing the real UI. Both gates must be rerun and accepted on new exact SHA. PR #221 remains DRAFT, no production/Supabase hosted modifications.

## 2026-11-24 — DS4 centralized propagation and strict cross-family migration

User authorized moving beyond opportunity detail to make the central Design System genuinely functional in the original Infodive CRM. PR #221 head before work: `2891b5ec`. GitHub Actions CI on that SHA read **188 affected UI files and 5,168 local style occurrences**, source baseline 196/5,536. Work expands the semantic token core to legacy Tailwind font/radius/shadow classes, typed KPI tones, five workspace consumers, and twelve prominent high-debt components. Uncontrolled ThemeInput/ThemeSelect previously forced empty values; ThemeProvider optimistic preference could remain visually changed after DB failure; the org-default theme settings falsely reported save although updateOrgTheme ignores the theme. This block fixes client primitives and removes false success without database changes. Browser proof must alter a single token in a synthetic authenticated page, check its computed propagation in multiple routes/themes/viewports, restore, and audit WCAG. Locked migrated modules must have zero measured style hardcodes; remaining repo debt and visual QA remain open. No Supabase hosted writes, migrations, API changes or human merge authorized.

## 2026-11-24 — DS3.1 QA diagnostic before certification

PR #221 candidate `f882c704` CI PASS, isolated authenticated QA FAIL across four detail viewports/themes because the new contact summary had invalid nested `dl/dt/dd` semantics; axe rules `definition-list` and `dlitem`. The new compact section navigation did not emit section-navigation diagnostics; still requires same-SHA retest. A corrective block converts contact info to valid paragraph labels/values, retains non-fabricated business facts, makes the recorded estimated amount, probability and date visible in the top summary on mobile, and strengthens primary-tab interaction tests. No server action, SQL, hosted Supabase or production modifications. Final QA and visual accept remain PENDING.

## 2026-11-24 — DS3.1 compact opportunity information architecture

Owner authorized continuation on DRAFT PR #221 after technical CI+authenticated QA PASS at `37dfb820`. Screenshots of opportunity detail in desktop/mobile and light/dark were directly inspected with the private `093410(1).png` reference: navigation occupies two rows desktop and four rows mobile, and four KPI cards overwhelm real commercial details. The next cohesive block keeps all eight original tabs and existing backend/business behavior, instead presenting Resumo/Produtos/Propostas as direct tabs, five secondary destinations through an accessible More selector, and an Overview powered only by actual deal fields. All layout tokens are centralized. Contract tests and browser QA must validate all destinations, no overflow, keyboard focus, and 4-theme/viewport screenshots of main and secondary History on the exact SHA. Still no production or hosted Supabase, no auto merge, no claim of global visual acceptance.

## 2026-11-24 — DS3 opportunity inspector and financial reconciliation (work on #221)

Owner authorized continuation after technical local QA PASS at SHA `141c128a`. A real synthetic screenshot displayed value estimated R$ 15,000 while the sidebar displayed product-calculated value R$ 0. Code inspection confirmed separate sources: `deal.value` vs `calculateDealValue(deal.deal_products)`, and an unsafe automatic `updateDeal(value)` on detail fetch. Product mutations already explicitly persist totals; do not change the financial calculator or server actions. Current block must make opening details read-only, label values separately, flag mismatch and reorganize the existing original CRM opportunity inspector using semantic layout tokens. Capture desktop/mobile and light/dark for the exact SHA before accepting. Remote protected QA, visual reviewer signoff and global 196-file migration remain PENDING. No main merge/production/Supabase hosted operations authorized.

# MEMORY — CRM Infodive UX/UI source of truth

## 2026-11-23 — G1/DS2 shell and commercial workspace integration

The owner explicitly authorized the next task after #221: integrate the functional G1 branch #220 with the central semantic Design System, not resume per-module hand-picked colors. #220 head inspected at 6f722876e91ec9cc761888a0f9cb48245eded3cb: its conventional CI PASS but full isolated authenticated QA FAIL on /pipeline -> deal-detail (color contrast violation and aria-hidden-focus incomplete). Do NOT claim #220 is accepted. Preserve its legitimate icon-rail/contextual navigation and board/list pipeline work, and fix the source cause against DS tokens.

PR #221 is extended on its OWN branch rather than creating another micro-PR. Integration adds centralized nav widths/icon targets/header height/filter geometry, centrally configured deal-card progress gradients, Typography roles in shell and Pipeline, accessible close label and QA regions in ViewDealModal, and reuse of the isolated synthetic QA workflow from #220. No Supabase hosted project, business code, credentials, production or main merge touched. Full integrated QA and contrast still pending on the candidate until actual run results are observed.


## 2026-11-23 user directive — CENTRALIZED configurable Design System, not pixel-by-pixel cleanup

The owner explicitly rejected continuing ad hoc local Tailwind restyling. On candidate 6fd9d590, CI run 45239400879 measured 196 UI files and 5,536 categorized style occurrences (broader than the earlier owner estimate of ~106 files). These numbers count matching style tokens, not distinct visual defects. A legitimate result requires changing fonts, colors, radii, shadows, typography and gradients centrally once with automatic propagation to ALL migrated modules. Preserve the existing visual identity; never ask the agent to invent local colors or choose new contrast palettes per module. No framework switch, business logic edits, Supabase migrations, or production deploy.

Confirmed on main: Next 16/Tailwind 4. src/app/globals.css had a base semantic palette but no coherent type/gradient token system; ViewDealModal.tsx had local from-blue-50/to-white and from-blue-50/to-teal-50 gradients; root layout loaded Inter while globals.css used --font-geist-sans; OrganizationThemeSettings presents an org theme picker but updateOrgTheme did not persist a default choice, so the UI is NOT a functional theme configuration system. Do not claim it is.

New implementation program: docs/ux/DESIGN_SYSTEM_MIGRATION.md; central defaults in src/design-system/tokens.css; shared primitives; per-file debt reporter and CI guard. Core DS0 is not global UX acceptance; remaining route families require incremental conversion and same-SHA visual/functional QA. PR #220 remains separate draft. Future runtime tenant theme config is out of scope pending security/migration authorization.


Last updated: 2026-11-19. Repository-scoped continuity, not ChatGPT personal memory.

## Owner's fixed goal
Modernize the ORIGINAL Infodive CRM so every existing module shares one polished, clear, navigable enterprise experience inspired by the user-provided Clinia UI examples. The clinical imagery is a VISUAL/INTERACTION REFERENCE, not a request to copy that product or add clinical functionality. Do not replace Infodive with a new app, greenfield CRM, WhatsApp product or unrelated service.

The user will not evaluate every micro-change. The executing agent owns discovery, diagnosis, implementation and correction; ask the owner only for actual external gates (principally human merge, any cost or production-impacting authorization). Work autonomously in complete blocks.

## What happened and what NOT to repeat
- Issue #214; PRs #215, #216, #217 and #218 were merged. Main reached c04754c9fc9a2800f8cfb34a8db75ac92dd7ec78; Vercel production deployed that commit.
- B4 authenticated E2E #87 was successful with four test profiles and 172 visual/technical assertions, but coverage emphasized functionality, accessibility, responsiveness and component contracts; it did NOT measure perceived Clinia-reference fidelity or whole-product navigation.
- On 2026-11-19 the owner inspected the live CRM and rejected the UX result. Modules still differ in layout and controls, sidebar remains overloaded, visual hierarchy not unified. No blanket claim of UX completion is allowed.
- A successful build, screenshot existence, WCAG/axe PASS, or GitHub green workflow must never be relabeled "visual acceptance".
- The owner supplied 19 Clinia screenshots and ui-ux-pro-max-skill-main.zip and requested that they become reusable persistent inputs, not a document delegated back to the user.

## Source locations
- PRIVATE source files, accessible to authorized ChatGPT agents via Library: /CRM/UX Clinia - Referencias 2026-11-19 (19 PNG files + original ZIP).
- PUBLIC text contract: docs/ux/CLINIA_VISUAL_CONTRACT.md.
- Private-vs-public inventory: docs/ux/REFERENCE_MANIFEST.md.
- Implementation gates and progress: docs/ux/UX_RECOVERY_PLAN.md.
- Project skill: .agents/skills/crm-clinia-ux/SKILL.md. The official main UI/UX Pro Max skill is vendored as a separate project-local skill under .agents/skills/ui-ux-pro-max from a pinned upstream commit; this is NOT a global ChatGPT Skill installation.

## Product and boundaries
Next.js, Tailwind and shared components; original Infodive commercial entities and the existing Service Desk module. Preserve business rules, auth/RBAC, RLS, multitenancy, currencies/exchange rates, proposal/PDF generation, integrators and all live data. QA is isolated; no mutations in production. Keep source in existing repository. No hardcoded customer/clinic names, demo counts, brand substitutions or fake modules.

## User-provided visual direction
Compact icon rail; contextual navigation by area; restrained light surfaces with blue-gray neutrals; consistent page headers, filters, tables, cards, kanban and side panels; CRM list/board switch; detailed opportunity panel with separate activities/timeline tabs; 3-pane inbox where capability exists; internal chat patterns; statistics with contextual sub-navigation; visual workflow editor only if product engine exists. Use Clinia layout patterns, not logos, images, copyrighted UI assets, patient data or clinical-specific terminology.

## Real acceptance, not a counter
A route-family is complete only with: feature contract preserved; actual authenticated QA browser visual snapshots compared to reference; no critical layout/navigation divergence; functional regression PASS; accessibility/responsive PASS; explicit objective evidence and human merge gate. Overall UX remains NOT ACCEPTED until all scoped route families pass. The agent must track each route family separately; never reset or inflate progress.

## Next work AFTER this preparation PR is merged
The conditional G0–G5 execution authorization is already recorded at the top of docs/codex/CURRENT_TASK.md and activates only after PR #219 is merged humanly. Then complete baseline/audit, shell/navigation, commercial workspaces, operational workspaces, analytics/admin and final visual acceptance against original references. Do not reopen previously merged PRs, and do not start an unrelated application.
