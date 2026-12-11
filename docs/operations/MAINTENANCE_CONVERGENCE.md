# Production maintenance convergence register

## Owner decision — 2026-12-11

Maintain the existing CRM on `main` in parallel with the separately developed clean architecture. This maintenance work must not edit, merge, retarget, deploy or alter permissions of `lnss7/clean-architecture-sync`. Future convergence is a planned behavior-level reconciliation, not an unconditional merge or cherry-pick of old infrastructure. The new architecture's PRD and business rules will be the target contract; verify applicability before porting. Human merge remains mandatory.

Baseline observed 2026-12-11: shared ancestor `7306d623e85430fcd1695fe05c31085e251024ad`, production `2738da23334e44172d5813465ad76c03d770072e`, clean architecture snapshot `66187a1b6af6218bd20e95cf5c19d363da0332f9` (previous comparison: 39 production-only commits, 94 new-architecture-only commits). Vercel canonical production alias READY at the production SHA. VPS report PASS at 12:46:12 UTC on that exact SHA after synchronization, timer active, all five operational counters zero. No production database or Vercel configuration changes in this block.

## Reconciled candidate scope (not yet merged)

- Original resident PR #334: create and duplicate deal receipt confirmation (nonempty identifier, tenant equality, new ID distinct from source, safe nonnegative integer product count); preserve commercial fields and existing RPC error messages. Distributor query errors and missing/malformed arrays must not appear as empty results. Preserve actual valid empty lists. Correct Vitest tuple expansion by using named test-case objects.
- Original resident PR #362: contract PDF must return 404 only for invalid identifiers or confirmed access denials, 502 for transport/unknown RPC failure or invalid projection, 409 for invalid document text/size or inconsistent acceptance, 500 for rendering failure, 200 for valid private PDF. Add a typed denial distinction in ContractService rather than matching translated text in the route. Preserve session, tenant, ownership, privacy headers and no-provider-call behavior. Verify structured correlated telemetry by inspecting actual JSON event strings; do not serialize spy argument arrays and match escaped JSON. Add regressions for unexpected permission errors, null/false/wrong-ID receipts and actor denial.
- Do not change price, exchange rates, roles, SQL, architecture, UI, providers, dependency versions or budgets. Preserve original agent branches and receipts; only supersede #334 and #362 after this consolidated candidate is independently certified. This is a manual owner-directed continuation and not an agent-controller execution receipt.

## Additional verified defect in the same commercial block

The current main editor entry point directly queried a deal with service-role by ID and organization but did not apply the owner restriction used by the pipeline and ProposalService. It also read the owner profile without an organization predicate. Reuse the existing readCommercialScope helper (central deals:view_all permission) to enforce the same read scope, canonical ID, tenant, owner and nested product identity. Scope distributor branches and contacts to their organization. Current hosted column metadata confirms the relevant tenant/parent columns exist. Tests exercise owners, admin/manager, inactive/foreign/unknown profiles, no-row and malformed/foreign receipts, relation errors, invalid ID and actual query predicates with mocked DB adapter. No role change or new UI; the code continues to use the current server action. This closes an additional confirmed reader gap relevant to #251; do not close the whole issue based only on this patch.

## Inventory — 39 production-exclusive commits at baseline

The following inventory is a traceable reconciliation queue, not an assertion that each correction still needs to be ported. Review source and destination tests per PR; record one of: equivalent already present, adapt behavior/test, intentionally out of release scope, unresolved. Review security and financial semantics first. Preserve historical data and isolation; do not port legacy Supabase/VPS plumbing into the new architecture by default.

| Commit | PR | Subject | Convergence status |
|---|---|---|---|
| `946c77cd6f20` | [#239](https://github.com/leandrosilveiradepaula/crm-infodive/pull/239) | CRM — auditoria administrativa transacional e remoção de caminhos legados (#239) | Pending behavior parity review |
| `900309461a41` | [#240](https://github.com/leandrosilveiradepaula/crm-infodive/pull/240) | CRM — auditoria transacional de integrações e importações de fornecedores (#240) | Pending behavior parity review |
| `a414c3e42975` | [#241](https://github.com/leandrosilveiradepaula/crm-infodive/pull/241) | CRM — segurança de leitura e consulta confiável da auditoria (#241) | Pending behavior parity review |
| `7c3cca3d5cd8` | [#242](https://github.com/leandrosilveiradepaula/crm-infodive/pull/242) | fix(crm): impedir novos registros de auditoria sem organização (#242) | Pending behavior parity review |
| `f3389ec9136d` | [#243](https://github.com/leandrosilveiradepaula/crm-infodive/pull/243) | fix(crm): Integridade funcional de contratos e automacoes (#243) | Pending behavior parity review |
| `a84c2c3a2c7c` | [#245](https://github.com/leandrosilveiradepaula/crm-infodive/pull/245) | fix(crm): Operacao, integracoes e limites de IA (#245) | Pending behavior parity review |
| `415f0eb8305c` | [#246](https://github.com/leandrosilveiradepaula/crm-infodive/pull/246) | CRM — Fronteiras administrativas e contexto de tenant (#246) | Pending behavior parity review |
| `e4852c525941` | [#244](https://github.com/leandrosilveiradepaula/crm-infodive/pull/244) | fix(crm): Integridade dos fluxos comerciais (#244) | Pending behavior parity review |
| `d92b5ed5dddd` | [#249](https://github.com/leandrosilveiradepaula/crm-infodive/pull/249) | fix(crm): Integridade funcional de contratos e automacoes (#249) | Pending behavior parity review |
| `c119e6051e67` | [#250](https://github.com/leandrosilveiradepaula/crm-infodive/pull/250) | fix(crm): Integridade dos fluxos comerciais (#250) | Pending behavior parity review |
| `531966374fe0` | [#253](https://github.com/leandrosilveiradepaula/crm-infodive/pull/253) | CRM — Integridade dos fluxos comerciais (#253) | Pending behavior parity review |
| `c7a4421aa36a` | [#259](https://github.com/leandrosilveiradepaula/crm-infodive/pull/259) | fix(crm): Operacao, integracoes e limites de IA (#259) | Pending behavior parity review |
| `d41ffd473f63` | [#263](https://github.com/leandrosilveiradepaula/crm-infodive/pull/263) | fix(crm): Integridade dos fluxos comerciais (#263) | Pending behavior parity review |
| `a9befc8b55f7` | [#264](https://github.com/leandrosilveiradepaula/crm-infodive/pull/264) | fix(crm): Integridade funcional de contratos e automacoes (#264) | Pending behavior parity review |
| `2cb9da452e88` | [#265](https://github.com/leandrosilveiradepaula/crm-infodive/pull/265) | CRM — Operacao, integracoes e limites de IA (#265) | Pending behavior parity review |
| `7f1db2a26c87` | [#283](https://github.com/leandrosilveiradepaula/crm-infodive/pull/283) | fix: native Responses source audit (draft only) (#283) | Pending behavior parity review |
| `8c828bd5f528` | [#289](https://github.com/leandrosilveiradepaula/crm-infodive/pull/289) | fix: native Responses source audit (draft only) (#289) | Pending behavior parity review |
| `c817052e5d7e` | [#293](https://github.com/leandrosilveiradepaula/crm-infodive/pull/293) | fix: native Responses source audit (draft only) (#293) | Pending behavior parity review |
| `2436b430f919` | [#294](https://github.com/leandrosilveiradepaula/crm-infodive/pull/294) | fix: native Responses source audit (draft only) (#294) | Pending behavior parity review |
| `1a9baf322d90` | [#295](https://github.com/leandrosilveiradepaula/crm-infodive/pull/295) | fix: native Responses source audit (draft only) (#295) | Pending behavior parity review |
| `92b0c05436e0` | [#282](https://github.com/leandrosilveiradepaula/crm-infodive/pull/282) | fix: enforce consistent contact-account reads (#282) | Pending behavior parity review |
| `7cbda43a2618` | [#300](https://github.com/leandrosilveiradepaula/crm-infodive/pull/300) | fix: native Responses source audit (draft only) (#300) | Pending behavior parity review |
| `50dc736212c0` | [#312](https://github.com/leandrosilveiradepaula/crm-infodive/pull/312) | fix(crm): Integridade funcional de contratos e automacoes (#312) | Pending behavior parity review |
| `55d7076044a3` | [#313](https://github.com/leandrosilveiradepaula/crm-infodive/pull/313) | CRM — Operacao, integracoes e limites de IA (#313) | Pending behavior parity review |
| `9edc6992e09e` | [#314](https://github.com/leandrosilveiradepaula/crm-infodive/pull/314) | fix(crm): Integridade funcional de contratos e automacoes (#314) | Pending behavior parity review |
| `382bf8ca892c` | [#315](https://github.com/leandrosilveiradepaula/crm-infodive/pull/315) | CRM — Operacao, integracoes e limites de IA (#315) | Pending behavior parity review |
| `e92802f6dc90` | [#316](https://github.com/leandrosilveiradepaula/crm-infodive/pull/316) | fix(crm): Integridade funcional de contratos e automacoes (#316) | Pending behavior parity review |
| `1478ce6f84db` | [#317](https://github.com/leandrosilveiradepaula/crm-infodive/pull/317) | CRM — Operacao, integracoes e limites de IA (#317) | Pending behavior parity review |
| `54274ae37d9f` | [#318](https://github.com/leandrosilveiradepaula/crm-infodive/pull/318) | fix(crm): Integridade funcional de contratos e automacoes (#318) | Pending behavior parity review |
| `6a01971e9a3e` | [#325](https://github.com/leandrosilveiradepaula/crm-infodive/pull/325) | fix(crm): Integridade funcional de contratos e automacoes (#325) | Pending behavior parity review |
| `6ccdb91c5ebb` | [#339](https://github.com/leandrosilveiradepaula/crm-infodive/pull/339) | fix(crm): Operacao, integracoes e limites de IA (#339) | Pending behavior parity review |
| `6b6e41826215` | [#340](https://github.com/leandrosilveiradepaula/crm-infodive/pull/340) | CRM — Operacao, integracoes e limites de IA (#340) | Pending behavior parity review |
| `5304c765a133` | [#341](https://github.com/leandrosilveiradepaula/crm-infodive/pull/341) | fix(crm): Operacao, integracoes e limites de IA (#341) | Pending behavior parity review |
| `689ac814197c` | [#342](https://github.com/leandrosilveiradepaula/crm-infodive/pull/342) | CRM — Operacao, integracoes e limites de IA (#342) | Pending behavior parity review |
| `f53c53692b25` | [#343](https://github.com/leandrosilveiradepaula/crm-infodive/pull/343) | fix(crm): Operacao, integracoes e limites de IA (#343) | Pending behavior parity review |
| `e26dc985068e` | [#344](https://github.com/leandrosilveiradepaula/crm-infodive/pull/344) | CRM — Operacao, integracoes e limites de IA (#344) | Pending behavior parity review |
| `73d1526906a4` | [#345](https://github.com/leandrosilveiradepaula/crm-infodive/pull/345) | CRM — Operacao, integracoes e limites de IA (#345) | Pending behavior parity review |
| `78c3e124b824` | [#349](https://github.com/leandrosilveiradepaula/crm-infodive/pull/349) | CRM — Operacao, integracoes e limites de IA (#349) | Pending behavior parity review |
| `2738da23334e` | [#359](https://github.com/leandrosilveiradepaula/crm-infodive/pull/359) | fix(crm): Operacao, integracoes e limites de IA (#359) | Pending behavior parity review |

## Gate

CI general, PG16/17, real local authenticated QA on exact candidate; no skipped gates represented as passes. After owner merge, verify Vercel READY canonical alias and VPS report PASS on exact main. Preserve all 64 unassigned historical audit records and deferred full backup. No reattribution or production DDL/DML. Record final merge SHA and evidence in this register when the candidate is integrated.
