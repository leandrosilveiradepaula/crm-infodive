# Varredura de código para a arquitetura (CRM Infodive)

Data: 2026-12-07. Branch: `lnss7/clean-architecture-sync`. Método: amostragem de arquivos reais, sem executar nada (nenhum comando, teste ou build foi rodado). Caminhos relativos à raiz do repositório. Nenhum segredo foi copiado. Onde digo "verificar" é porque não li o suficiente para afirmar.

Resumo de números: 82 migrations em `back/supabase/migrations`; 25 route.ts em `front/src/app/api/crm|auth|...` (49 route.ts no total em `front/src/app/api`); 23 api-clients; 29 services; 132 imports `@crm/back/(services|lib|api|utils)/` em 70 arquivos do front; 115 arquivos do front importam `@crm/back/contracts/`; 101 chamadas `createAdminClient()` dentro de `back/src/services`.

---

## 1. Stack e versões exatas

Versões instaladas vêm de `package-lock.json`; as faixas declaradas vêm dos `package.json`.

| Item | Declarado | Instalado (lock) | Evidência |
|---|---|---|---|
| Node | sem `engines`, sem `.nvmrc` | CI usa 22 | `.github/workflows/crm-validation.yml:24-26`; `@types/node ^20` em `package.json:21`. Vercel: versão não fixada no repo (`vercel.json:1-14` não define) |
| npm workspaces | `back`, `front` | | `package.json:5-8` |
| Next.js | `16.1.6` (fixo) | 16.1.6 | `front/package.json:53`; lock linha 12711 |
| React / React DOM | `19.2.3` (fixo) | 19.2.3 | `front/package.json:57-58`, `back/package.json:33` (back também depende de react) |
| TypeScript | `^5` | 5.9.3 | `package.json:25`; lock linha 15577 |
| Tailwind | `^4` + `@tailwindcss/postcss ^4` | 4.1.18 | `front/package.json:68,80`; lock linha 15105 |
| Supabase JS | `^2.93.2` | 2.93.2 | `back/package.json:27`, `front/package.json:37`; `@supabase/ssr ^0.8.0` |
| Vitest | `^3.2.4` | 3.2.4 | `package.json:26`; lock linha 16044 |
| Playwright | **não é dependência do projeto** | `playwright-core` 1.64.1 instalado em diretório isolado pelo script de QA | `front/scripts/install-isolated-browser-qa.mjs:20` (`playwright-core 1.64.1`, `axe-core 4.14.0`) |
| iron-session | `^8.0.4` | 8.0.4 | `back/package.json:31`, `front/package.json:49` |
| PDF no servidor | `@react-pdf/renderer ^4.3.2` | 4.3.2 | `back/package.json:25` (usado em `back/src/pdf/`) |
| PDF no navegador | `jspdf ^4.0.0` | 4.0.0 | `front/package.json:50` (usado em `front/src/utils/pdfGenerator.ts`) |
| Leitura de PDF | `pdf-parse ^1.1.1` | 1.1.1 | back e front |
| Excel | `exceljs ^4.4.0` e `xlsx ^0.18.5` | 4.4.0 / 0.18.5 | back e front (duas libs de planilha coexistem; `xlsx` 0.18.5 é a última do npm e tem avisos de segurança conhecidos, verificar) |
| DOCX | `docx ^9.6.1` | 9.6.1 | `front/package.json:45` (só no front) |
| PPTX | `pptxgenjs ^4.0.1` | 4.0.1 | `front/package.json:56` (só no front) |
| Validador de schema | **nenhum** | zod 4.3.6 só como dependência transitiva | `grep from 'zod'` em `back/src` e `front/src`: 0 ocorrências; não está em nenhum package.json |
| IA | `@google/genai ^1.38` e `@google/generative-ai ^0.24.1` (duas SDKs no back e no front) | | `back/package.json:23-24`; mas a chamada real usa `fetch` direto à API REST | `back/src/lib/external-ai-policy.ts:72` |
| Estado/dados no front | `@tanstack/react-query ^5.90.20`, `zustand ^5.0.10` | | `front/package.json:38,65` |
| Outros no front | Radix UI, `@dnd-kit` e `@hello-pangea/dnd` (duas libs de drag and drop), `framer-motion`, `recharts ^3.7`, `sonner` | | `front/package.json` |
| Python | scripts de verificação SQL | psycopg 3.2.10 no CI | `.github/workflows/crm-tenant-security-postgres.yml:45` |

Pontos de atenção: front declara `@crm/back: "*"` (`front/package.json:16`) e o back expõe subpaths via `exports` (`back/package.json:6-16`). Front lista `@google/genai`, `@react-pdf/renderer`, `exceljs`, `iron-session`, `pdf-parse`, `saxes`, `xlsx` que também estão no back (duplicação de dependências com a mesma versão).

---

## 2. Padrão de camadas real

### Fluxo documentado (AGENTS.md:31-41)
`componente -> front/src/api-clients/<domínio>.ts -> front/src/app/api/crm/<domínio>/route.ts -> back/src/api/<domínio>.ts -> back/src/services/<X>Service.ts -> Supabase`.

### Fluxo real (fiel) para os domínios `crm/*`
1. Componente chama função do api-client. Ex.: `front/src/api-clients/leads.ts:6-12` chama `callDomainApi<Lead[]>(ENDPOINT, 'getLeads')`.
2. `callDomainApi` é um RPC genérico: sempre `POST` JSON `{ op, args }` com `credentials: 'same-origin'` (`front/src/api-clients/rpc-client.ts:7-26`). Existe variante multipart `callDomainFormApi` (`rpc-client.ts:28-52`). Não há REST por recurso: o nome da operação é uma string.
3. `route.ts` é adaptador fino de 8 linhas: `runWithNextContext(() => handleLeadsApi(request), request)` (`front/src/app/api/crm/leads/route.ts:6-8`; idem `crm/sales/route.ts:6-8`). `runWithNextContext` (`front/src/lib/next-request-adapter.ts:53-104`) monta um `BackendRequestContext` (cookies, headers) em AsyncLocalStorage para o back, que não depende de `next/headers`.
4. O handler do back registra funções exportadas num registry e `createDomainRpcHandler` faz o despacho (`back/src/api/leads.ts:32-38`; `back/src/api/rpc-handler.ts:34-99`). Só `POST`; `op` precisa existir no registry (`rpc-handler.ts:76`); chama `fn(...args)` com os argumentos do cliente **sem nenhuma validação de schema** (`rpc-handler.ts:84-85`).
5. Handler chama `requireSessionContext()` ou `requirePermission('<perm>')` e depois o service (`back/src/api/leads.ts:12-15`).
6. Service usa `createAdminClient()` e filtra por `organization_id` ou chama RPC SQL `crm_*` (`back/src/services/LeadService.ts:7-17`, `:93-95`).

### Onde vaza (violações do padrão)
- **Front importa `services`/`lib`/`utils` do back fora de `route.ts`** (a camada de UI deveria só ver `contracts`): `front/src/app/layout.tsx:6` (`ThemeService`), `front/src/app/portal/[id]/page.tsx:3` (`DealRoomService.fetchPublicRoomData`), `front/src/app/(dashboard)/goals/page.tsx:2` e `inbox/page.tsx:6-7` (`auth-server`, `mail-binding`), `front/src/app/auth/callback/route.ts:3-5` (`utils/supabase/server`, `auth-server`, `mail-binding`), `front/src/middleware.ts:4` (`session-options`). São Server Components/rotas, então não vai para o bundle do navegador, mas pula a camada api-client e handler.
- **Rotas que não são adaptadores finos e contêm regra/orquestração**: as 9 rotas `front/src/app/api/gemini/*`, `assistant`, `email/*`, `emails/connect`, `customers/import`, `proposals/*`, `sales/alerts`, `sales/reconcile` importam entre 2 e 6 módulos do back cada. Exemplo: `front/src/app/api/gemini/analyze-deal/route.ts:21-99` faz autenticação, flag de IA, validação de entrada, chamada `admin.rpc('crm_deal_analysis_snapshot')`, montagem do prompt, validação da resposta do modelo e `admin.rpc('crm_commit_deal_analysis')` dentro do `route.ts` (inclui `createAdminClient` direto, `:4,42`). Isso contradiz AGENTS.md:38 e AGENTS.md:39.
- **Contrato de resposta diferente nessas rotas**: usam `NextResponse.json({ error })` com status HTTP e não o envelope `{ok,data}` (`analyze-deal/route.ts:26,29,34,40,46,86,94,97`).
- **Regra de negócio no front (cálculo)**: ver seção 4. `front/src/utils/dealCalculations.ts:1` apenas reexporta de `@crm/back/contracts/dealCalculations` (bom: fonte única), mas o cálculo roda no navegador e o resultado é gravado pelo cliente (`front/src/components/pipeline/DealProductsTab.tsx:91-95`).
- **Tipos**: `front/src/types/*.ts` são reexports de `@crm/back/contracts/*` (ex.: `front/src/types/lead.ts:1`), então a regra "não duplique tipos" está sendo seguida na prática. Há ~40 reexports em `front/src/types`, `front/src/lib` e `front/src/utils` (camada de passagem sem valor próprio, mas sem duplicação).
- **Geração de documentos dividida**: PDF de proposta no servidor com `@react-pdf` (`front/src/app/api/proposals/generate-pdf/route.ts` + `back/src/pdf/`) e também no cliente com `jspdf`, `docx`, `pptxgenjs` (`front/src/utils/pdfGenerator.ts`, `front/src/utils/docx/*`, `front/src/hooks/useProposalPpt.ts`). Duas fontes de render para a mesma proposta (verificar se o conteúdo/preço vêm do mesmo cálculo).
- **Handlers do back misturam responsabilidades**: `back/src/api/sales.ts:1-23` importa `createAdminClient` e `node:module`, valida whitelist de campos e status no próprio handler (`:56-90`) em vez de no service/contrato; `back/src/api/pipeline.ts:4` também importa `createAdminClient`.
- **Services com acesso a dados direto e sem repositório**: 101 usos de `createAdminClient()` em 22 services; não há camada de repositório. O padrão "service chama `supabase.from(...)` ou `supabase.rpc('crm_*')`" é uniforme.

---

## 3. Acesso a dados

- **Cliente usado: `service_role` em praticamente tudo.** `createAdminClient()` cria `createClient` com `SUPABASE_SERVICE_ROLE_KEY` e `persistSession:false` (`back/src/lib/supabase/admin.ts:12-29`). O próprio comentário diz que ele ignora RLS e que o isolamento deve ser explícito com `.eq('organization_id', ...)` (`admin.ts:4-10`). `getAdminDb()` é só um alias (`back/src/lib/supabase/context.ts:12-14`).
- **Cliente com JWT do usuário existe mas não é usado**: `getUserScopedDb(accessToken)` está definido (`context.ts:20-41`) e `grep` não encontra nenhum chamador em `back/src` ou `front/src`. O único uso de cliente com sessão do usuário é `utils/supabase/server.ts` (SSR/`createServerClient`) em `back/src/lib/mail-connect.ts:2` e `front/src/app/auth/callback/route.ts:3` (fluxo OAuth de e-mail). O middleware repassa o JWT em `X-Supabase-Token` (`front/src/middleware.ts:39-43`), mas o código de autorização o ignora.
- **`organization_id` é aplicado manualmente, de três formas**:
  1. Query com `.eq('organization_id', organizationId)` onde `organizationId` vem de `requireSessionContext()`, que lê o perfil no banco, não do cookie (`back/src/lib/auth-server.ts:20-44`). Ex.: `LeadService.ts:9-12`, `:62-66`, `:73-77`.
  2. Insert que sobrescreve `organization_id` no objeto (`LeadService.ts:21-34`). Observação: `...lead` do cliente é espalhado (mass assignment) e depois `organization_id` é forçado; os outros campos do cliente passam sem whitelist.
  3. RPC SQL recebe `p_org`/`p_actor` e filtra dentro da função (`crm_close_deal_atomic`, `crm_commercial_transactions.sql:107-178`, usa `WHERE ... organization_id=p_org`).
- **A organização vem do perfil, não do cookie**: `requireSessionContext` ignora `session.organizationId` e relê `profiles.organization_id` e `status` a cada requisição (`auth-server.ts:27-44`; comentário `:12-19`). Isso adiciona 1 query por request; `requirePermission` faz outra query (`server-authorization.ts:82-87` chama `requireSessionContext` e depois `requireActiveRoleForPermission`, que consulta `profiles` de novo, `:15-38`). Ou seja, 2 consultas a `profiles` antes de qualquer trabalho em toda mutação.
- **RLS é usado de fato no banco, mas como defesa em profundidade**, já que o app usa `service_role` (que ignora RLS):
  - Função `crm_internal.current_organization_id()` lê `profiles` por `auth.uid()` com `status='active'` (`back/supabase/migrations/20261026204500_crm_authoritative_tenant_rls.sql:36-47`); `get_jwt_org_id()` agora delega a ela (`:53-58`), isto é, não confia mais em `user_metadata`.
  - Policy `crm_verified_tenant_access` (`:129-131`) e policy RESTRICTIVE `crm_verified_tenant_boundary` (`:177-183`) criadas por loop em todas as tabelas com `organization_id`; policies de perfil em `:201-210`.
  - Escritas comerciais foram revogadas de `authenticated`: `REVOKE INSERT,UPDATE,DELETE... ON deals, deal_products, sales_orders, sales_order_items, sales_order_installments, documents, proposals, accounts FROM PUBLIC, anon, authenticated` (`20261129171349_crm_commercial_transactions.sql:930-932`).
  - RPCs `crm_*` e as funções do schema privado `crm_internal` têm `REVOKE ALL ... FROM PUBLIC, anon, authenticated` e `GRANT EXECUTE ... TO service_role` (ex.: `:38-39`, `:104-105`, `:177-178`). São `SECURITY INVOKER` com `SET search_path=''`.
  - Histórico de migrations antigas mostra RLS desligado e remendos (`20240129000005_disable_rls.sql`, `20260221300000_emergency_rls_patch.sql`, `20260224000000_definitive_tenant_isolation_retry.sql`); a RLS vigente é a de `20261026204500`.
  - Tabelas de recibos e eventos em `crm_internal` (`commercial_transaction_receipts`, `commission_events`, `storage_upload_intents`) são só do `service_role` (`...transactions.sql:13-23`, `:610-618`).
- **Risco de produção**: `docs/OPERATIONS.md:26-35` diz que o repositório tem 72 SQLs contra 55 versões no banco de produção (agora são 82 arquivos) e que as migrations `20261129171349...` e seguintes são "candidatas" ainda não aplicadas (cabeçalho do arquivo `...transactions.sql:1-3`: "NOT applied to hosted CRM"). Ou seja, parte do código TS já chama RPCs (`crm_convert_lead_atomic` em `LeadService.ts:93`) que dependem de migrations que podem não estar em produção. Decisão de arquitetura deve tratar a ordem de rollout.

---

## 4. Regras críticas: TS x SQL

### Valor da oportunidade (`deals.value`)
- Fórmula em TS: `calculateDealValue` em `back/src/contracts/dealCalculations.ts:25-67`. Soma `unit_price * quantity * multiplicador` (12 se `pricing_model === 'monthly'`, `:12-14,36`) de itens-raiz não opcionais e seus filhos (árvore `parent_id`); se a soma base for 0, usa o maior cenário entre raízes opcionais (`:56-66`); arredonda a 2 casas.
- **Quem calcula e grava é o navegador**: `DealProductsTab.tsx:91-95` calcula `calculateDealValue(newProducts)` e chama `updateDeal(deal.id, { value })`. Idem `:104,111,149,182,209,222`, `useDealProductsImport.ts:69`.
- **O SQL aceita o `value` enviado pelo cliente**: `crm_update_deal_atomic` só valida `value >= 0` e finito (`...transactions.sql:887`), sem recomputar a partir de `deal_products`. Após `won`, `value` fica congelado (`:898-905`, erro `CRM_DEAL_FINANCIAL_FROZEN`).
- **Divergência TS x SQL no fechamento**: `crm_close_deal_atomic` calcula o total de cada pedido como `sum(quantity*unit_price)` por distribuidor (`:155-157`), com o comentário "Optional-item and recurring-pricing policies are not silently redefined here" (`:153-154`). Ou seja, itens opcionais e preço recorrente mensal (x12) são tratados de modo diferente do `calculateDealValue`. Também `crm_create_order_atomic` exige `total_value == sum(quantity*unit_price)` (`:229-232`). Há risco de o valor da oportunidade, o total do pedido e o total da proposta divergirem.

### Preço por margem
- Só no front: `calculateSalesPriceFromCost(cost, margin)` = `cost / (1 - margin/100)`; se o denominador <= 0.001, usa `cost * 1.5` (`front/src/utils/productFinancialCalculations.ts:48-51`); inversa em `:53-55`; margem global em `:57-60`. Usado em `front/src/components/pipeline/ProductDetailsTable.tsx` (verificar linhas). Também lógica de moeda/USD em `front/src/components/pipeline/product-row/currencyPricingEdit.ts` e `importDealProductsHelpers.ts` (8 ocorrências de margem). Os testes `front/test/deal-currency-pricing-edit.test.ts` e `present-in-usd-core.test.ts` cobrem parte.
- No servidor: `margin` é apenas coluna gravada em `sales_order_items` (`...transactions.sql:163-164,236-237`) e validada só contra NaN/Infinity (`:223-226`); `validate_commercial_product` (`:412`) normaliza produto/moeda (`present_in_usd`, `exchange_rate`, `usd_cost`, `:545-547`). O servidor não recalcula preço a partir de custo e margem. Existe `back/src/services/dealProductCurrencyPayload.ts` e `back/src/contracts/dealProductCurrencyPayload.ts` (normalização de payload de moeda) e `back/src/contracts/product-mutation-validation.ts`.

### Comissão
- Cálculo em TS: `calculateDealCommission` em `back/src/contracts/commissionCalculator.ts:16-100`. Margem bruta por item = `(unit_price - cost) * quantity * multiplicador recorrente`; margem líquida = bruta x `(1 - commission_deduction/100)` com padrão de 21% (`:21`, `:39-40`); taxa por categoria (`hardware`/`software`/`services` via `categoryMap`, `:43-53`) vinda de `profiles.commission_rules` (campo `new` se `is_new_client`, senão `base`, `:58-70`), depois `commission_rate` legado, depois **2% de fallback silencioso** (`:77-80`). Retorna `appliedRate` como a taxa do último item (`:82,93`).
- **O mesmo cálculo roda em três lugares**: servidor (`back/src/services/GoalsCommissionsService.ts:305`), tela de pipeline (`front/src/app/(dashboard)/pipeline/pipelineHelpers.ts:91`), extrato (`front/src/components/goals/tabs/StatementTab.tsx:133`) e detalhe de produto (`ProductFinancialDetails.tsx:78`). Fonte única de código (importado de contracts), mas executado em cliente e servidor.
- **Fechamento da comissão (padrão snapshot + token + commit)**: o service pede `crm_commission_snapshot` (SQL devolve deal, produtos, regras e um `token` SHA-256 do snapshot, `...transactions.sql:620-639`), calcula o valor em TS (`GoalsCommissionsService.ts:275-311`) e chama `crm_commit_commission` com o token (`:313-320`). O SQL recomputa o snapshot, compara o token (`CRM_COMMISSION_STALE`, `:649-650`) e grava `commission_status`, `commission_value_final`, `commission_paid_at` mais evento de auditoria em `crm_internal.commission_events` (`:666-668`). **O SQL confia em `p_value` calculado no TS** (só valida não nulo e finito, `:659`). Cálculo no TS, atomicidade e concorrência no SQL.

### Fechamento (ganho) da oportunidade
- `crm_close_deal_atomic(p_org,p_actor,p_deal,p_evidence)` (`...transactions.sql:107-178`): papel admin/manager/vendedor; vendedor só no próprio deal (`:114-118`); idempotência por recibo em `crm_internal.commercial_transaction_receipts` (`:119-131`, replay com `replayed:true`); exige evidência documental existente com categoria `email_confirmacao`/`ordem_compra`/`proposta_assinada` (`:136-140`); valida produtos (`:146-152`); cria 1 `sales_orders` por distribuidor e copia itens (`:155-167`); marca `stage='won'`, `probability=100`, `won_at` (`:169`).

### Lista das funções SQL `crm_*` (public, executáveis só por `service_role`)
Fonte: `grep CREATE FUNCTION public.crm_*` nas migrations. Todas recebem `p_org` e `p_actor` (padrão), exceto as de service desk v1/v2 que usam `p_actor,p_organization`.

Comercial (`20261129171349_crm_commercial_transactions.sql`):
- `crm_convert_lead_atomic` (`:41`): lead -> conta + contato + deal em transação; valida CNPJ de 14 dígitos; lock advisory por CNPJ; recibo idempotente.
- `crm_close_deal_atomic` (`:107`): ver acima.
- `crm_create_order_atomic` (`:180`): pedido manual com chave de idempotência `p_request` e digest SHA-256 da intenção (`:201`); confere total x itens.
- `crm_link_invoice_atomic` (`:245`): vincula NF (caminho de storage com regex e número), cria parcelas, move status `nf_emitida`.
- `crm_apply_goals_atomic` (`:291`): distribui meta do cenário aos perfis da organização (pesos e trimestres); só admin/manager.
- `crm_duplicate_deal_atomic` (`:452`), `crm_mutate_deal_products` (`:498`; modos add/update/delete/reorder, até 5000 itens), `crm_update_sales_state` (`:566`; status de pedido/parcela), `crm_update_deal_atomic` (`:863`; whitelist de campos, congelamento financeiro pós-venda).
- `crm_commission_snapshot` (`:620`), `crm_commit_commission` (`:644`).
- `crm_delete_draft_order` (`:703`), `crm_delete_draft_proposal` (`:728`), `crm_detach_document_atomic` (`:767`), `crm_ack_document_cleanup` (`:815`), `crm_delete_empty_record` (`:834`), `crm_attach_document` (`:1097`).
- `crm_save_personal_scenario` (`:936`); `crm_reserve_storage_upload` (`:983`), `crm_abandon_storage_upload` (`:1033`), `crm_storage_maintenance_snapshot` (`:1052`), `crm_orphan_cleanup` (`:1077`): fila de intenção de upload e limpeza de órfãos.
- `crm_archive_user_atomic` (`:1133`), `crm_resolve_contact_suggestion` (`:1171`).
- `crm_deal_analysis_snapshot` (`:1256`), `crm_commit_deal_analysis` (`:1277`): mesmo padrão snapshot+token para a análise de IA.
- `crm_create_proposal_draft` (`:1316`), `crm_update_proposal_lifecycle` (`:1398`).
- `crm_save_account_atomic` (`:1552`), `crm_mutate_contact_atomic` (`:1744`), `crm_read_contracts` (`:1866`), `crm_mutate_contract_atomic` (`:1901`).
- `crm_read_automations` (`:2124`), `crm_mutate_automation` (`:2149`), `crm_plan_scheduled_automations` (`:2323`), `crm_execute_scheduled_automation` (`:2355`); trigger `crm_internal.execute_deal_automations` (`:2244`).
- `crm_ingest_mail_senders` (`:2431`), `crm_manage_integration_registration` (`:2473`).
- Service desk: `crm_sd_*` (v1 em `20261027123000_service_desk_crm_module.sql:575-890`; v2 e escalonamento em `...transactions.sql:2670-2907`; anexos em `20261027145000...sql:64-121`).
- `crm_reporting_snapshot` (`:2989`), `crm_activity_recommendations` (`:3059`), `crm_resolve_activity_recommendation` (`:3124`), `crm_proposal_ai_context` (`:3170`).

Demais migrations: `crm_read_pipeline_order`, `crm_save_pipeline_order` (`20261201170512...:17,35`; ordem do pipeline com revisão otimista), `crm_save_account_revisioned` (`20261201191102...:42`), `crm_preview_price_list`, `crm_import_price_list` (`20261202040317...:29,97`; importação de lista de preço de fornecedor), `crm_create_invitation_atomic`, `crm_redeem_invitation_atomic` (`20261206205532...:26,50`).

**Resumo TS x SQL**: transações, concorrência, idempotência, invariantes de integridade e congelamento pós-venda estão no SQL; a fórmula de valor, preço por margem e comissão estão no TS (contracts), executadas também no navegador; o SQL ora recalcula (soma de pedido), ora confia no valor enviado (`deals.value`, `p_value` de comissão).

---

## 5. Autorização

- **Matriz**: `back/src/contracts/permission-matrix.ts:8-36` define `ROLE_PERMISSIONS: Record<Role, Permission[]>` com 4 papéis: `admin`, `manager`, `vendedor`, `support`. Permissões no formato `recurso:ação` (`leads:view_all`, `deals:change_owner`, `settings:manage_users`, `goals:manage`, `documents:write`, `service_desk:access`, ...). `isKnownRole` e `roleAllowsPermission` (`:38-45`) são puros e compartilhados com o front (`front/src/lib/permission-matrix.ts`, `front/src/hooks/usePermissions.ts`, `front/src/components/auth/PermissionGate.tsx`) só para apresentação; o comentário diz que não dá autoridade ao navegador (`:3-7`). Tipos `Permission`/`Role` em `back/src/contracts/auth.ts`.
- **Checagem no servidor** (`back/src/lib/server-authorization.ts`): `requirePermission(permission)` autentica a sessão assinada, relê o perfil ativo na mesma organização e confere a matriz (`:82-87`, `:15-55`); `requireAuthorizedActor` devolve também `admin` e `role` (`:61-75`). Falha lança `Error('Forbidden: server-side permission required')`, convertida em HTTP 403 só por regex na mensagem (`rpc-handler.ts:26`).
- **Onde é chamada**: no início de cada função exportada do handler: `back/src/api/leads.ts:13,18,23,28`, `sales.ts:44,55,101,112`, `pipeline.ts:38,44,55`, `GoalsCommissionsService.ts:53,86,98,114,186,238`. Leituras usam `requireSessionContext()` (qualquer perfil ativo) sem permissão (`leads.ts:8`, `pipeline.ts:22,27,50`).
- **Lacuna provável a verificar**: `getLeads` não checa `leads:view_all` e `LeadService.getLeads` filtra só por organização (`LeadService.ts:7-17`), de modo que um `vendedor` (que não tem `leads:view_all`, `permission-matrix.ts:28-34`) recebe todos os leads. Existe `back/src/lib/commercial-read-scope.ts` para outras leituras (`sales.ts:17`), então o escopo por dono é aplicado em parte do domínio e não em outras. Precisa de decisão: onde o escopo de leitura por papel mora (matriz TS x SQL).
- **Papel dentro do SQL (segunda camada, duplicada)**: `crm_internal.require_commercial_actor(p_org,p_actor,p_roles text[])` lê `profiles` com `status='active'` e `FOR SHARE` e levanta `CRM_ACTOR_DENIED` (SQLSTATE 42501) se o papel não estiver na lista (`...transactions.sql:25-37`). As listas de papéis são literais no SQL: `ARRAY['admin','manager','vendedor']` (`:49,114,187,251,570,867`) e `ARRAY['admin','manager']` para metas e comissão (`:301,624`). Regra de dono: vendedor só atua em deals próprios (`:116,196,253,578,878`). Hoje a matriz TS e as listas SQL precisam ser mantidas em sincronia à mão; não há teste que as compare (verificar em `back/test/server-admin-rbac.test.ts`).
- **Papel `support`** não consta nas listas SQL comerciais, então não executa nenhuma RPC comercial; acessa só service desk (`permission-matrix.ts:35`).
- **Auditoria**: `back/src/lib/admin-audit.ts` e `back/src/services/AuditService.ts`; eventos de comissão em `crm_internal.commission_events`.
- **Middleware** autentica apenas "tem sessão iron-session": `front/src/middleware.ts:24-31` (401 JSON para `/api/*`, redirect `/login` para páginas), injeta `X-User-Id` e `X-Supabase-Token` (`:37-43`). `requireUserId` confere o header com a sessão (`auth-server.ts:47-53`). Rotas públicas definidas em `front/src/lib/public-routes.ts` (reexporta `back/src/contracts/public-routes.ts`). Arquivo ainda chama-se `middleware.ts` (Next 16 passou a preferir `proxy.ts`; verificar aviso de deprecação no build). O regex do `matcher` está dentro de string simples com `\.` (`:54`; verificar se o escape funciona como esperado).

---

## 6. Contrato de erro e de validação de entrada (hoje)

Há **pelo menos 4 formatos de resposta** convivendo:
1. **Envelope RPC** (`back/src/api/rpc-handler.ts:86-96`): sucesso `{ ok:true, data }` HTTP 200; erro `{ ok:false, error:string }` com status por `classifyErrorStatus`. Cabeçalho `Cache-Control: private, no-store` sempre. O cliente lança `new Error(payload.error || 'Falha na requisição (status)')` (`rpc-client.ts:22-24`): o erro chega à UI como string, sem código.
2. **Retorno `{ success, data|error }` dentro do `data`** (handlers de vendas e comissões): `back/src/api/sales.ts:27-36` devolve `{ success:true, data }` ou `{ success:false, error:'Não foi possível processar a operação de vendas.' }` com HTTP 200 e erro genérico. Resultado final no cliente: `{ok:true, data:{success:false,error}}`. O front precisa checar `success` além de `ok`.
3. **Handlers que lançam** (`back/src/api/leads.ts`): o service lança `Error('Não foi possível salvar o lead.')` e o RPC handler transforma em HTTP 400 por padrão (`rpc-handler.ts:29`).
4. **Rotas fora do RPC** (`gemini/*`, `assistant`, `email/*`, `auth/login`): `{ error: string }` com status HTTP real (`analyze-deal/route.ts:26,29,40`), ou `{ ok:false, error }` no login (`back/src/api/auth.ts:42,61`).

Classificação de status: por `error.status` numérico se existir, senão por regex da mensagem (`^(Unauthorized|Não autenticado|Sessão|Authentication required)` -> 401; `^(Forbidden|Acesso negado|Sem permissão|Permissão)` -> 403; resto -> **400**, inclusive falha inesperada de banco) (`rpc-handler.ts:12-32`). Só vira 500 se o erro lançado não for objeto. Não há 404/409/422 semânticos nesse caminho (409 aparece só em rotas fora do RPC, `analyze-deal/route.ts:86-89`).

**Erros de domínio do SQL**: o SQL levanta mensagens `CRM_*` (ex.: `CRM_DEAL_DENIED`, `CRM_COMMISSION_STALE`); `back/src/lib/commercial-rpc-errors.ts:1-98` mapeia ~85 códigos para texto pt-BR e devolve `fallback` genérico para qualquer outro (`:95-98`), nunca expondo texto cru do Postgres. Os códigos não chegam ao cliente, só a mensagem em português; a UI não consegue diferenciar por código (por exemplo, `STALE` para reabrir o registro). Erros de integração e IA usam classes próprias (`AiPayloadError` com status 400/413, `external-ai-policy.ts:12-14`; `DistributorOrderInputError`, `InvoiceExtractionError`).

**Validação de entrada**:
- **Sem biblioteca de schema.** Validação artesanal por handler/serviço: whitelist de chaves e enum inline em `sales.ts:56-90`; `typeof`, comprimento e regex UUID em `auth-server.ts:10,23`; limites de bytes e JSON em `external-ai-policy.ts:16-37`; validação do JSON do modelo à mão em `analyze-deal/route.ts:57-69`.
- Módulos puros de validação em `back/src/contracts/*-validation.ts` (`product-mutation-validation.ts`, `goal-mutation-validation.ts`, `reconciliation-validation.ts`, `price-list-import.ts`) usados também no front.
- **O RPC handler repassa `args` do cliente como argumentos da função sem checar aridade nem tipo** (`rpc-handler.ts:84-85`), e o tipo do registry é `(...args: never[])` (`:3`). Portanto cada função exportada precisa validar o próprio input; vários services só normalizam texto (`LeadService.ts:21-34`) e deixam o banco recusar.
- **O SQL é a validação mais forte**: whitelist de chaves JSONB, checagem de NaN/Infinity, limites (5000 itens, 1000 parcelas), `CHECK`s e erros nomeados (`...transactions.sql:53-57,191-194,217-228`).
- Mensagens ao usuário em pt-BR, texto livre; não há `code`, `field`, `details` padronizados.

---

## 7. Sessão e autenticação

- **iron-session 8** com cookie `crm_iron_session`, `httpOnly`, `sameSite:'lax'`, `secure` só em produção (`back/src/lib/session-options.ts:13-23`). Segredo vindo de `getSessionSecret()` (`back/src/lib/session-secret.ts`; sem `SESSION_SECRET` o middleware responde 500, `docs/OPERATIONS.md:71`). `SessionData = { userId?, organizationId?, isLoggedIn }` (`session-options.ts:3-7`). Não define `ttl`/`maxAge` do cookie de sessão (usa padrão da lib; verificar expiração real).
- **Acesso à sessão desacoplado do Next**: `getSession()` adapta um `BackendRequestContext` (cookies get/set) ao formato que o iron-session espera (`back/src/lib/session.ts:7-40`); o contexto é fornecido por AsyncLocalStorage (`back/src/lib/request-context.ts`) e preenchido por `runWithNextContext` (`front/src/lib/next-request-adapter.ts`). Se `next/headers` não estiver disponível, cai num contexto reservado criado a partir do `Request` (`:94-103`).
- **Login** (`back/src/api/auth.ts:40-122`): valida e-mail/senha por tamanho; `supabase.auth.signInWithPassword` com a anon key e `persistSession:false` (`:46-55`); busca `organization_id,status` do perfil com cliente admin (`:72-74`); resgate de convite se o perfil estiver ativo e sem organização (`:79-84`); recusa se o perfil não estiver ativo ou sem organização (`:85-90`); destrói a sessão antiga e grava `userId`, `organizationId`, `isLoggedIn` (`:94-101`); apaga cookies de e-mail/OAuth anteriores (`:106-113`); grava o **access token JWT do Supabase em cookie httpOnly `crm_access_token`** por 7 dias (`:114-119`). Mensagens de erro iguais para credenciais inválidas (evita enumeração de usuário, `:42,65-67`).
- **Perfil carregado a cada requisição, não no login**: `requireSessionContext` consulta `profiles` (`id`, `organization_id`, `status`) com cliente admin a cada chamada (`auth-server.ts:27-44`) e só confia em `session.userId` + UUID (`:23`). Papel: `resolveActiveProfileRole` lê `profiles.role,status,organization_id` (`server-authorization.ts:15-38`). Rota `GET /api/auth/me` devolve o perfil completo via `UserService.getUserProfile` (`front/src/app/api/auth/me/route.ts:7-19`), que o front usa para `PermissionGate`/`usePermissions`.
- O JWT do Supabase fica guardado mas **não é usado para autorizar nada** hoje (só `X-Supabase-Token` no middleware e o fluxo OAuth de e-mail). O refresh do JWT não é tratado (`autoRefreshToken:false`); a sessão do app vale pelo cookie iron-session e pela situação do perfil no banco, não pela validade do JWT (verificar o que acontece depois de 7 dias/expiração do JWT para fluxos que o usam).
- Convites: `back/src/lib/invitation-onboarding.ts`, RPCs `crm_create_invitation_atomic`/`crm_redeem_invitation_atomic`; exige confirmação de e-mail ativa no Auth de produção (`docs/OPERATIONS.md:20`).
- Outros cookies: `crm_provider_token`, `crm_refresh_token`, `crm_mail_binding`, `crm_mail_intent` (integração Microsoft/e-mail, `auth.ts:106-111`, `back/src/lib/mail-binding.ts`).

---

## 8. Testes e CI

### Testes (Vitest 3.2.4; configs em `back/vitest.config.ts` e `front/vitest.config.ts`)
- **Back** (`back/test`, ~36 arquivos `.test.ts` + 1 Python): segurança e tenant (`auth-tenant-boundary`, `server-admin-rbac`, `profile-self-edit-rbac`, `commercial-read-scope`, `session-and-security`), transações (`commercial-integrity`, `contact-suggestion-atomic`, `contract-workspace-atomic`, `automation-runtime-atomic`, `admin-write-receipts`, `account-revision-contract`), cálculo (`recurring-pricing`, `proposal-export-pricing`, `proposal-pricing-groups`, `price-list-import`, `supplier-cost-references`), integrações (`mail-graph`, `mail-binding`, `mail-cursor`, `integration-registration`), IA e telemetria (`external-ai-policy`, `operational-telemetry`), runners (`scheduled-automations-runner`, `service-desk-escalation-runner`), convites (`invitation-onboarding`, `invitation-real`, que roda contra Auth local) e `back/test/test_legacy_proposal_reconcile.py`. Os testes com mock do admin client dependem de `vi.mock` de `./admin` (`context.ts:9-10`).
- **Front** (`front/test`, ~55 arquivos): rotas (`routes/auth-and-crm-routes.test.ts`, `routes/mail-ai-and-sales-routes.test.ts`, `routes/middleware.test.ts`, `external-ai-route-boundaries.test.ts`), UI com Testing Library/jsdom (`ui/components-behavior.test.tsx`, `ui/hooks-runtime.test.tsx`), cálculo (`deal-currency-pricing-edit`, `present-in-usd-core`, `recurring-pricing-ui`) e uma grande família `design-system-*.test.ts`, `b2/b3/b4-*.test.ts`, `final-integrated-ux-audit.test.ts`, `workspace-presentation-contract.test.ts` e similares. AGENTS.md:80 reconhece que muitos desses herdados leem arquivo-fonte para conferir strings (proibido para novos); pelo nome, essa família de testes parece ser a maior parte do front (verificar abrindo uma amostra).
- **E2E** (`test/e2e`, scripts `.mjs`, **não é Playwright Test**): `run-authenticated-smoke.mjs` (`npm run test:e2e`, `package.json:16`), `run-product-journeys.mjs`, `run-component-a11y.mjs` (axe-core), `run-proposal-document-render.mjs` (renderiza PDF real e confere com `pdftotext`/`pdftoppm`), `verify-vercel-preview.mjs`, `prepare-qa-preview.mjs`, `provision-qa-auth.mjs`; fixtures SQL sintéticas em `test/fixtures/sql/QA_*.sql`; apoio local em `test/e2e/local-qa/`.
- **Scripts Python de verificação SQL** em `back/scripts/verify_crm_*_pg.py` (rodam contra Postgres descartável).

### CI (`.github/workflows`, Node 22, actions fixadas por SHA)
- `crm-validation.yml`: em push para `main` e PR para `main`/`preview/**`: `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `python3 back/test/test_legacy_proposal_reconcile.py`, `npm run build`, render real de propostas (instala poppler), preflight de a11y WCAG com navegador isolado, e checagens `git diff --check`, guarda de tokens do design system e `lint:design-system` contra o merge-base (`:15-74`).
- `crm-e2e-local.yml`: sobe Supabase local efêmero (CLI v2 fixada), aplica fixtures e **cada migration versionada comercial, de pipeline, de integridade de conta, de ACL de catálogo e de lista de preços**, provisiona 4 usuários Auth e 2 tenants, verifica PostgREST/DML e Storage privado, faz `npm run build` e audita páginas reais (4 papéis, matriz de 22 rotas, mobile/desktop, tema claro/escuro), exige evidência de jornadas de produto por SHA (`:29-275`).
- `crm-commercial-transactions.yml`: Postgres (matriz de versões) roda `back/scripts/verify_crm_commercial_transactions_pg.py` (rollback real, replay concorrente, tenant e ACL) (`:27-70`).
- `crm-tenant-security-postgres.yml`: Postgres 16 + `verify_crm_tenant_hardening_pg.py` (RLS real com claims forjadas e negações entre organizações) (`:24-50`).
- `crm-service-desk-postgres.yml`: Postgres 16 + `verify_crm_service_desk_pg.py`.
- `crm-invitation-security.yml`: Auth local com confirmação de e-mail + `npx vitest run test/invitation-real.test.ts` (`:36-88`).
- **Deploy**: Vercel (`vercel.json:1-14`): `framework: nextjs`, `npm ci`, build `npm --workspace=front run build`, saída `front/.next`; deploy automático só para `main` e `preview/**` (`git.deploymentEnabled`). Não há migration automática no pipeline (migrations são manuais, `docs/OPERATIONS.md:43-53`). `next.config.ts` existe em `front/` (não lido).
- Não há teste de contrato que compare a matriz TS com as listas SQL, nem teste que garanta que `route.ts` é adaptador fino, nem cobertura exigida (nenhum limiar visto).

---

## 9. Convenções de nomes observadas

- **Diretórios/pacotes**: `back` (`@crm/back`, TypeScript puro, `"type":"module"`) e `front` (`@crm/front`); import entre eles por subpath de `exports` (`@crm/back/contracts/lead`, `@crm/back/api/leads`, `@crm/back/lib/auth-server`, `@crm/back/services/ThemeService`).
- **Handlers (`back/src/api/*.ts`) e api-clients (`front/src/api-clients/*.ts`)**: nomes em kebab-case minúsculo, um por domínio (`price-lists.ts`, `service-desk.ts`, `deal-room.ts`) e `handle<Domínio>Api` exportado (`handleLeadsApi`, `handleSalesApi`). Rota correspondente `front/src/app/api/crm/<domínio>/route.ts`. Operações são funções verbo+objeto em camelCase (`getLeads`, `convertLeadToDeal`, `updateInstallmentStatusAction`; sufixo `Action` sobrou de Server Actions antigas, `sales.ts:110`).
- **Services**: `PascalCaseService.ts` (`LeadService`, `GoalsCommissionsService`, `ServiceDeskService` com subpasta `service-desk/`), em geral classe com métodos `static` (`LeadService.ts:6`), mas `GoalsCommissionsService.ts` exporta funções soltas; assinatura `(userId, organizationId, ...)` ou `(organizationId, id, ..., userId)` sem padrão (compare `LeadService.updateLead(userId, id, organizationId, ...)` com `SalesService.updateSalesOrder(organizationId, id, updates, userId)`, `sales.ts:91`). Dois arquivos em `services/` não seguem o padrão (`dealProductCurrencyPayload.ts`).
- **Contracts (`back/src/contracts`)**: mistura de estilos de arquivo: camelCase (`dealCalculations.ts`, `commissionCalculator.ts`, `proposalDisplayValues.ts`), kebab-case (`permission-matrix.ts`, `price-list-import.ts`, `product-mutation-validation.ts`) e substantivo simples (`lead.ts`, `deal.ts`). Contêm tipos **e** funções puras de negócio (cálculos), além de `database.ts` (tipos gerados do Supabase).
- **Lib (`back/src/lib`)**: kebab-case (`auth-server.ts`, `server-authorization.ts`, `operational-telemetry.ts`, `external-ai-policy.ts`).
- **Banco**: tabelas em snake_case, plural (`deals`, `deal_products`, `sales_orders`, `sales_order_items`, `sales_order_installments`, `account_contacts`, `account_branches`, `audit_logs`, `profiles`); colunas em snake_case (`organization_id`, `owner_id`, `commission_deduction`, `commission_value_final`, `is_new_client`, `unit_price`); status e valores de enum **em português ou inglês misturados** (`pedido_gerado`, `nf_emitida`, `entregue`, `comissao_paga`, papel `vendedor`, `Convertido`/`Perdido` com maiúscula nos leads, versus `won`/`lost`/`qualification` nos deals) (`...transactions.sql:93,160,169`; `sales.ts:74-81`). Schema privado `crm_internal`. Funções públicas `crm_<verbo>_<objeto>[_atomic|_v1|_v2]`; parâmetros `p_org`, `p_actor`, `p_deal`; erros `CRM_<ÁREA>_<CAUSA>` (`...transactions.sql:33`).
- **TS e JSON**: contratos TS usam snake_case espelhando as colunas (`contact_name`, `organization_id`); camelCase aparece em estruturas internas e JSON de IA (`healthScore`, `riskFactors`, `analyze-deal/route.ts:61-79`), em `SessionData` (`organizationId`) e em um campo JSONB (`"dueDate"` em parcelas, `...transactions.sql:269`). Ou seja, o mapeamento snake/camel é inconsistente na fronteira.
- **Migrations**: `<AAAAMMDDHHMMSS>_<descricao_snake_case>.sql`; as de 2024-01 a 2026-04 têm nomes de remendo (`fix_`, `emergency_`, `surgical_`, `backfill_`); as de 2026-10 em diante usam prefixo `crm_` e são idempotentes (`CREATE OR REPLACE`), com `BEGIN;`/timeouts locais (`...transactions.sql:4-6`). Duplicidade de versão: `20240129000060_add_show_sku_on_proposal.sql` e `20240129000060_fix_deal_products_schema.sql` têm o mesmo prefixo. Há pulos grandes de data (`20260804...` para `20261026...`).
- **Idioma**: código e arquivos em inglês; textos de interface e mensagens de erro em português do Brasil (AGENTS.md:64; `commercial-rpc-errors.ts`); mas valores de domínio e papéis em português (`vendedor`, `pedido_gerado`) e `deal.stage` em inglês.
- **Telemetria**: operações nomeadas em `operationalNames` (`operational-telemetry.ts:3-11`, formato `domínio.ação`), logs JSON `crm.api`/`crm.error` sem PII (`:20-22`, `:57-63`); chamadas `logOperationalError('sales.orders.create', error)` seguem `domínio.entidade.ação` (`sales.ts:48`). `observeApi` só é usado nas rotas fora do RPC; o RPC handler apenas loga erro (`rpc-handler.ts:91`), então não há métrica de sucesso/latência por operação RPC.

---

## Achados que mais pesam para decisões de arquitetura

1. Back usa `service_role` em 100% dos services (101 ocorrências); RLS é defesa em profundidade, e a segurança real é `organization_id` manual + `requirePermission` + checagem de papel dentro das RPCs SQL.
2. Já existe um padrão forte e reaproveitável: RPCs `crm_*_atomic` (SECURITY INVOKER, só `service_role`, `p_org`/`p_actor`, recibos idempotentes, snapshot+token). Decidir se todo novo fluxo crítico segue esse padrão.
3. Valor da oportunidade e preço por margem são calculados no navegador e o servidor aceita o `value` do cliente; no fechamento o SQL recalcula diferente (`sum(quantity*unit_price)`, sem opcionais nem recorrência). Risco de divergência de valores.
4. Comissão: fórmula em TS compartilhado (contracts), executada no cliente e no servidor; o SQL só valida snapshot e grava o `p_value` recebido; fallback silencioso de 2% e dedução padrão de 21%.
5. Autorização duplicada: matriz TS (`permission-matrix.ts`) e listas de papéis literais no SQL, sem teste de paridade; leituras (`getLeads`) sem escopo por papel.
6. Sem validação de schema: o RPC handler repassa `args` do cliente sem checar tipo; sem zod. Validação artesanal em cada handler/service.
7. Contrato de erro fragmentado em 4 formatos; status por regex na mensagem; erro inesperado vira 400; códigos `CRM_*` são traduzidos para texto e não chegam ao cliente como código.
8. Camadas vazam: ~25 `route.ts` fora de `crm/*` contêm lógica e chamam admin client; Server Components importam services direto; todas as telas usam RPC com `op` string (não REST), difícil de cachear/observar.
9. Rollout de banco é risco: migrations comerciais ainda "candidatas" e repositório não bate 1:1 com produção (`docs/OPERATIONS.md:26-35`).
10. Testes: base de testes de segurança e SQL é boa (Postgres real no CI), mas boa parte dos testes do front lê fonte; E2E é script próprio com `playwright-core` isolado, não Playwright Test.
