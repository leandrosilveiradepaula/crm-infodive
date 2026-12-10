# Operação e produção

Informações que **não estão no código** e que alguém precisa saber antes de publicar uma release ou mexer no banco de produção. Os estados abaixo foram observados até 2026-12-06. Confirme no Supabase antes de agir; não confie neste arquivo como verdade atual.

## 1. Ambientes

| Ambiente | Onde | Observação |
| --- | --- | --- |
| Produção | Supabase `mpmhmjepmmpxbsmekldf` (PostgreSQL 17, plano Free) e Vercel, a partir da `main` | Sem PITR; não há backup comprovado |
| Homologação | Supabase `crm-homologacao` | Ativo; não reutilize para testes destrutivos |
| QA antigo | Supabase `lwpjiufsetnpjuoyline` (inativo), `jbswryivihaxcrhnzkpl` (pausado) | Não usar |
| Testes automatizados | Supabase local / Postgres descartável no CI | Único lugar onde agentes podem aplicar migration |

## 2. Pendências críticas em produção

- [ ] **Rotacionar a `service_role` de produção.** A chave do projeto `mpmhmjepmmpxbsmekldf` ficou exposta em scripts públicos de março a dezembro de 2026. Em 2026-12-07 o histórico foi reescrito e a chave não está mais em nenhuma branch, mas as refs de Pull Request (`refs/pull/*`) do GitHub e possíveis cópias externas ainda a contêm. Ações:
  - gerar uma chave nova no Supabase e desativar a antiga;
  - atualizar `SUPABASE_SERVICE_ROLE_KEY` na Vercel;
  - pedir ao suporte do GitHub que remova as refs de PR e as visualizações em cache.
- [ ] **Confirmação de e-mail** precisa estar ativa no Auth de produção antes da migration de convites (seção 3).
- [ ] **Propostas duplicadas** (observado em 2026-11-30): 4 grupos com número repetido (8 rascunhos) e 6 grupos com versão repetida (100 propostas, 2 emitidas), numa só organização. Ainda não existe unique em número/versão. A correção é feita com `back/scripts/crm-legacy-proposal-reconcile.py` (seção 5) e não foi executada.
- [ ] **Perfil ativo sem `organization_id`**: será negado pelo RLS; não houve backfill. Há também divergência entre `auth.users` e `profiles`.
- [ ] **Avisos do Supabase Advisor**: proteção contra senhas vazadas desligada e funções `SECURITY DEFINER` a revisar.
- [ ] **Revogação de escrita direta (DML)** nas tabelas comerciais: antes de aplicar, levante integrações externas ou scripts antigos que escrevem direto nas tabelas, porque eles vão parar de funcionar.

## 3. Estado das migrations

> **Nota (história 3.1 — fundação do banco novo):** As migrations legadas do Supabase foram arquivadas sem alteração de conteúdo em `back/supabase/migrations-archive/` (fora do caminho aplicável) e o schema novo versionado com Drizzle nasceu em `back/src/db/schema/` e `back/db/migrations/` (com papéis em `back/db/bootstrap-roles.sql`). **A produção atual no Supabase não é alterada por essa mudança**; nada do app passa a usar o banco novo até os épicos de porte e o cutover humano no Épico 11.

> **História 3.2 — perfis e ator no banco novo:** `0002_profiles_actor_rls` cria `profiles`, o vínculo de identidade `resolve_actor` e os grants por coluna; também revoga DELETE de `organizations` para `crm_app`. `profiles` tem RLS sem FORCE: seu dono `crm_migrator` resolve o primeiro login sem contexto exclusivamente pela função `resolve_actor` (AD-16), com `search_path` fixo e EXECUTE apenas para `crm_app`. `crm_ops` mantém a exceção operacional de DML e `crm_backup`, a de leitura. A aplicação atual, incluindo `requireSessionContext`, permanece no Supabase; nenhuma migration nova foi aplicada em ambiente hospedado.

> **História 3.4 — auditoria transacional no banco novo:** `0003_audit_events` cria a trilha com FORCE RLS, leitura por Admin da Organização e inserção com ator/Organização derivados do contexto. `crm_app` e `crm_ops` não podem alterar, excluir nem truncar eventos. O repository de perfis grava criação/edição na mesma transação; mudança de e-mail registra os endereços anterior e posterior, sem nomes nem identificadores do provedor. `resolve_actor` registra o primeiro vínculo com flags, pela policy restrita ao dono `crm_migrator`, sem instalar settings de ator. Um gatilho invoker em `profiles` e `organizations` exige contexto válido; `crm_ops` é exceção para seed/operação humana, e `crm_migrator` para migrations/backfills e o vínculo pré-contexto do AD-16, sem mudar grants/RLS. `admin-audit.ts` continua no Supabase, com os registros legados de tentativa, até o porte dos domínios; a leitura legada foi substituída na história 4.6; a atomicidade nova não foi ativada no app atual. Agentes só aplicam esta migration no Postgres local/CI, nunca em banco hospedado.

> **História 3.5 — idempotência e contadores no banco novo:** `0004_request_protection` cria `idempotency_keys` por Organização, ator e operação, com resposta JSON integral e validade de 24 horas; também cria `rate_limit_counters` com janelas fixas e chaves HMAC, sem IP/token em claro. Ambas são infraestrutura, com FORCE RLS e sem o gatilho de ator/auditoria das tabelas de negócio. `rate_limit_counters` é uma exceção global à coluna `organization_id`: o limite de login antecede a sessão; seu contexto é o escopo + hash, local à transação. O pool/Drizzle bruto continua privado. `crm_app` não altera respostas e só exclui linhas expiradas do próprio escopo; pode incrementar contadores do escopo instalado pelo helper. `crm_ops` tem leitura/DELETE para manutenção global; `crm_backup` só leitura e `crm_public` nenhum DML. Nenhum desses papéis pode truncar as tabelas. A migration não cria SECURITY DEFINER.

Operações portadas declaram `idempotency: { authorize }` em `declareRpcOperation`, recebem a tx como primeiro argumento do handler e exigem `Idempotency-Key` (1–200 caracteres alfanuméricos, ponto, hífen, dois-pontos ou sublinhado). `authorize` verifica sessão e permissão a cada chamada, inclusive replay, e devolve um Actor de `resolveActor`. A ação, sua auditoria e a resposta são confirmadas juntas; um savepoint desfaz escritas antes de guardar erros 4xx tipados. Erros inesperados/500 não são guardados. Mudança do corpo com a mesma chave responde `CRM_CONFLICT`; chaves expiradas permitem nova execução. O cliente deve conservar a mesma chave nas tentativas de uma ação e gerar outra para uma nova ação. Não use este mecanismo para envolver escritas do Supabase ou efeitos externos: eles não participam da tx do banco novo. Os domínios atuais seguem no caminho legado; o porte declara suas operações críticas (AD-19).

O helper `enforceLoginRateLimit` está pronto para a história 4.1, antes do login Microsoft, sem alterar o login Supabase atual. `enforcePublicTokenRateLimit` fica para o porte do link/assinatura no épico 7. A fonte única `RATE_LIMITS` define login 10/15 min por IP, proposta 60/h por token e assinatura 5/h por token. O incremento confirma em tx independente antes de recusar com 429, para não desfazer tentativas negadas. A rotação da janela vem do relógio do Postgres.

**Retenção:** os helpers removem expirados do escopo usado. Um humano deve programar a manutenção global com `crm_ops` ao ativar esses caminhos, ao menos a cada hora; nenhum agendamento foi instalado. As únicas instruções necessárias são `DELETE FROM public.idempotency_keys WHERE expires_at <= statement_timestamp()` e `DELETE FROM public.rate_limit_counters WHERE expires_at <= statement_timestamp()`. Contadores expiram 24h após o início da janela, e respostas 24h após sua criação; a validade lógica independe dessa remoção física. Agentes só testam no Postgres local/CI, nunca executam essa manutenção em banco hospedado.

> **História 3.7 — arquivos privados no bucket S3:** `0005_stored_files` cria `public.stored_files` com FORCE RLS por Organização, gatilho `require_actor_context('organization_id')` e grants mínimos (sem `DELETE` nem `TRUNCATE` para `crm_app`; exclusão pelo app é apenas lógica). O repository S3 (`back/src/repositories/storage-bucket-repository.ts`) usa `@aws-sdk/client-s3` e `@aws-sdk/s3-request-presigner` apenas no servidor, emitindo URLs pré-assinadas de 5 minutos (PUT assinando `Content-Type` e `Content-Length`, GET após confirmação por `HEAD` com registro `active`) e chave prefixada por `organization_id`. O `DocumentService.ts` e `storage-upload-intent.ts` continuam no Supabase até o porte dos domínios (Épicos 4–10); nenhuma migration ou operação de bucket foi executada em ambiente hospedado. Agentes só testam no Postgres e MinIO locais/CI.

**História 4.3 — permissões:** a fonte única do FR-3 fica em `back/src/domain/permission-matrix.ts`; `/api/auth/me` devolve as permissões do perfil atual e o menu consome essa lista. `0006_permission_file_delete` restringe também no RLS a exclusão lógica de arquivos ao Admin. Arquivos herdam o escopo do registro pai via `resolveParent` no service: sem consulta confiável, acessos que exigem dono ou Oportunidade ganha são recusados. O autor do upload não substitui o dono do registro. As RPCs `require_commercial_actor` arquivadas e os domínios Supabase continuam legados até os épicos de porte; a migration nova só é aplicada no Postgres local/CI por agentes.

**História 4.6 — consulta da auditoria:** `POST /api/crm/audit` consulta `audit_events` com filtros de período, pessoa e ação, cursor estável e máximo de 100 eventos por página, usando `audit:view`, `withActor` e RLS. O índice existente por Organização/período é reutilizado, sem migration nova. A API projeta somente nome/ID do ator, data, ação e tipo/ID do registro; não devolve snapshots, e-mails, IP ou identificadores do provedor. As operações antigas `settings.getAuditLogs/createAuditLog` foram retiradas da API. A tela e a aba de Configurações usam esse contrato seguro. `requireRequestActor` é o ponto único de integração e falha fechado com `CRM_UNAUTHENTICATED` até a história 4.2 ligá-lo à sessão Better Auth; a tela só fica utilizável depois dessa integração. Nenhuma sessão Supabase é convertida em Actor do banco novo.

> **História 4.1 — login Microsoft com Better Auth:** `0007_better_auth_schema` cria o schema `auth` (dono `crm_migrator`) e as 4 tabelas do Better Auth (`auth."user"`, `auth.session`, `auth.account`, `auth.verification`), sem `organization_id`, sem colunas de papel/permissão e sem gatilho `require_actor_context` (são escritas antes de existir ator); também adiciona `public.profiles.last_login_at` (`timestamptz`, anulável) e atualiza `public.resolve_actor` (`CREATE OR REPLACE`, mantendo-a como única `SECURITY DEFINER` do inventário) para gravar `last_login_at` atomicamente em cada login confirmado (nunca em tentativas recusadas; `crm_app` só lê essa coluna, sem grant de `UPDATE`). Todas as tabelas `auth.*` têm `ENABLE` + `FORCE ROW LEVEL SECURITY` com policy exclusiva para `crm_app` e grants mínimos (`SELECT, INSERT, UPDATE, DELETE` para `crm_app`/`crm_ops`, `SELECT` para `crm_backup`, zero acesso para `crm_public`/`PUBLIC`, sem `TRUNCATE`). O login por senha e o convite por senha foram removidos; o adaptador `/api/auth/[...all]` delega para `back/src/api/auth.ts`, aplica `enforceLoginRateLimit` (10 tentativas / 15 min por IP confiável), valida `tid` contra `MS_TENANT_ID` (GUID, nunca `common`) e chama `public.resolve_actor`. Agentes só aplicam esta migration no Postgres local/CI, nunca em banco hospedado.

> **História 4.2 — sessão segura e logout real:** a sessão Better Auth expira em 8 horas de inatividade (janela deslizante de 5 min) com teto absoluto de 7 dias a partir da criação, sem cache de cookie (`cookieCache: { enabled: false }`) e com atributos `HttpOnly`, `SameSite=Lax` e `Secure` em produção/HTTPS. `requireRequestActor` (`back/src/lib/request-actor.ts`), `requireSessionContext`, `/api/auth/me` (`back/src/api/session.ts`, preservando `permissions`), `/api/auth/logout` (apaga a sessão no Postgres e redireciona para o logout do tenant na Microsoft) e `front/src/middleware.ts` passaram integralmente para Better Auth + `resolve_actor` (papel e status lidos do banco a cada requisição; usuário arquivado tem todas as sessões removidas na requisição seguinte). A migration `0009_resolve_actor_record_login` substitui `public.resolve_actor(text, uuid, text)` por `public.resolve_actor(text, uuid, text, boolean DEFAULT false)` (mantendo-a como única `SECURITY DEFINER` do inventário, dona `crm_migrator`, `search_path = ''` e mesmos `REVOKE`/`GRANT`): `p_record_login = false` (usado em `requireRequestActor`) faz leitura pura sem `FOR UPDATE` e sem alterar `profiles.last_login_at`, enquanto `p_record_login = true` (usado nos hooks de login confirmado do Better Auth) grava `last_login_at = now()`. `iron-session`, `crm_iron_session`, `crm_access_token` e `X-Supabase-Token` foram removidos (`SESSION_SECRET` permanece apenas para selar o cursor de paginação de e-mail em `mail-cursor.ts`).

O repositório **não bate 1:1** com o histórico do banco de produção. Havia 72 SQLs no repo contra 55 versões registradas. As migrations históricas que faltam **não podem** ser reaplicadas em massa. Nunca rode `supabase db push`, `db reset` nem replay do diretório inteiro contra produção.

Para verificar: `supabase migration list --linked` ou `select version from supabase_migrations.schema_migrations order by 1`.

| Migration | Último estado conhecido |
| --- | --- |
| `20261026204500_crm_authoritative_tenant_rls` | Aplicada |
| `20261027123000_service_desk_crm_module` / `20261027145000_service_desk_private_attachments` | Objetos existem em produção, mas as versões **não** estão no histórico. Não reaplique e não insira o registro à mão |
| `20261129171349_crm_commercial_transactions` | **Não aplicada** em 2026-11-30, sem registro posterior. O código atual depende das RPCs dela. Verifique antes do próximo deploy |
| `20261201170512_crm_pipeline_configuration` | Aplicada (2026-12-01) |
| `20261201191102_crm_account_integrity` | Sem registro de aplicação. Verifique |
| `20261201232602_crm_product_catalog_acl` | Aplicada (2026-12-02) |
| `20261202040317_crm_supplier_price_lists` | Substitui a `20261202030323`, que nunca foi aplicada. Sem registro de aplicação. Verifique |
| `20261206205532_crm_invitation_security` | **Não aplicada.** Precisa entrar **antes** do código dos convites (PR #238). Exige zero convites pendentes e confirmação de e-mail ativa |

> **História 4.5 — identidade da Organização:** `0008_organization_settings` amplia `organizations` com dados institucionais, cores, `logo_file_id` e revisão. O Admin salva esses campos uma vez via `withActor`, com auditoria na mesma transação e conflito em revisão desatualizada; o RLS e os grants restringem atualização aos campos editáveis por Admin da Organização. O logo usa upload pré-assinado e confirmação por `HEAD` da 3.7; apenas arquivo ativo, de imagem, categoria `logo` e da própria Organização pode ser vinculado. A tela usa o contrato de `contracts/organization.ts`; leituras legadas de outros domínios permanecem até seus portes. As operações novas reutilizam `requireRequestActor` e ficam fechadas com `CRM_UNAUTHENTICATED` até a 4.2 integrar a sessão Better Auth; nenhuma sessão Supabase fabrica Actor. A lista da equipe e o último login pertencem à 4.4 (`/api/crm/team`), que consome a coluna da 4.1. Agentes só aplicam esta migration no Postgres local/CI, nunca em banco hospedado.
>
> **História 5.1 — Contas, Filiais e Documentos na base nova:** `0011_accounts_and_branches` cria `public.accounts`, `public.account_branches` e `public.account_documents` com `FORCE ROW LEVEL SECURITY`, grants mínimos para `crm_app`, gatilho `require_actor_context`, FKs `ON DELETE RESTRICT` (sem cascata) e `revision` em `accounts` para `CRM_CONFLICT`. Operações edita somente campos de faturamento (`cnpj`, `ie`, `zip`, `street`, `number`, `complement`, `neighborhood`, `city`, `state`, `payment_terms`) em Contas e Filiais existentes, também com restrição de colunas por gatilho invoker no banco; só Admin exclui Contas sem vínculos (removendo filiais e `account_documents` e aplicando exclusão lógica nos `stored_files` na mesma transação). Documentos usam o bucket via `FileStorageService` da 3.7; confirmação, vínculo e auditoria compartilham a mesma transação. A tela de Contas consome `/api/crm/customers` no banco novo com o ator da sessão Better Auth da 4.2; os dados das Contas atuais só chegam à base nova no seed do épico 11. Contatos e seus seletores permanecem no legado até a 5.2; a importação será portada na 5.3. Agentes só aplicam esta migration no Postgres local/CI, nunca em banco hospedado.

> **História 5.4 — Leads com contrato estrito:** `0010_create_leads` cria `public.leads` com FORCE RLS por Organização e papel (Admin vê e edita toda a Organização e exclui apenas Leads sem vínculos, bloqueando `Convertido`; Vendedor lê, cria e edita apenas os próprios Leads; Operações não tem acesso), grants mínimos por coluna para `crm_app` e gatilho `leads_actor_context` (`require_actor_context('organization_id')`). As operações `getLeads`, `createLead`, `updateLead` e `deleteLead` em `/api/crm/leads` passam a usar schemas `zod` estritos, `withActor`, auditoria na mesma transação (`lead.created`, `lead.updated`, `lead.deleted`) e `requireRequestActor` com a sessão Better Auth da 4.2; a etapa `'leads'` foi registrada em `portfolio-transfer.ts` para transferir apenas Leads abertos (`Novo`, `Qualificado`) no arquivamento de usuário. A conversão legada (`convertLeadToDeal`) continua no Supabase até a Story 6.2, então Leads criados no banco novo só convertem depois da 6.2. Agentes só aplicam esta migration no Postgres local/CI, nunca em banco hospedado.

**História 9.1 — regras de comissão no banco novo:** `0013_commission_rules` cria regras por Vendedor, categoria e classificação `new`/`base` (valor de domínio, sem vínculo com a tabela de Contas da 5.1), em pontos-base. A tabela usa FORCE RLS, apenas Admin da Organização lê/escreve pelo app, grants por coluna e o gatilho de ator existente. `/api/crm/commission-rules` usa a matriz `commission_rules:*`, revisão para conflito de edição e auditoria na mesma transação. O cálculo novo em `domain/commission.ts` usa centavos e intermediários inteiros, arredondando apenas os totais finais, meio para cima (empates negativos afastam de zero); o adaptador legado preserva os valores subcentavo congelados na 1.3 até o porte do front na 9.2. A migração dos JSONs `profiles.commission_rules` do Supabase legado pertence ao cutover humano do Épico 11; nenhum dado hospedado foi lido ou alterado nesta história.

## 4. Como aplicar uma migration em produção

Só um humano faz isso, numa janela combinada:

1. Backup: `supabase db dump`. Ele não inclui `auth` nem `storage`, e não há PITR no plano atual.
2. Pause quem escreve: integrações e os scripts de operador da seção 5. Para a migration de convites, pause também a emissão e o resgate de convites.
3. Preflight, que só lê:
   - `back/supabase/preflight/commercial_transactions.sql` (metadados; precisa retornar `READY_FOR_REHEARSAL`);
   - `back/supabase/preflight/commercial_data_review.sql` (contagens).
4. Aplique **somente** a migration da vez.
5. Confira o histórico (`schema_migrations`), os grants e o RLS. Só depois publique o código.
6. Saúde: `/api/health`, autenticado como admin, deve responder `200` (sem sessão: `401`/`403`; dependência fora: `503`). Abrir `/login` não prova nada. Logs da Vercel: filtre por `crm.api`.

## 5. Scripts de operador (`back/scripts/`)

Todos rodam em **modo relatório** por padrão. Para escrever, é preciso `--apply` **e** `<PREFIXO>_ALLOW_APPLY=true`, além de `SUPABASE_SERVICE_ROLE_KEY` injetada, `<PREFIXO>_TARGET_URL` idêntica a `NEXT_PUBLIC_SUPABASE_URL`, `<PREFIXO>_ORG` (UUID da organização) e `<PREFIXO>_ACTOR` (UUID de um admin/manager ativo). Opcionalmente, `<PREFIXO>_LIMIT` (de 1 a 100, padrão 25).

| Script | Prefixo | Função |
| --- | --- | --- |
| `crm-scheduled-automations.mjs` | `CRM_AUTOMATION_` | Automações diárias: rodam depois do horário configurado (America/Sao_Paulo), sem backfill, com um recibo por regra/deal/dia |
| `crm-service-desk-escalations.mjs` | `CRM_SD_ESCALATION_` (+ `_RECIPIENT`) | Escalonamento de SLA vencido para gestor |
| `crm-storage-maintenance.mjs` | `CRM_STORAGE_MAINTENANCE_` | Limpeza de uploads órfãos/ambíguos. Uploads ambíguos com mais de 24h exigem conciliação manual |
| `crm-legacy-proposal-reconcile.py` | `CRM_LEGACY_REPAIR_` | Corrige as propostas duplicadas. Subcomandos `plan`, `apply`, `verify` e `rollback`. Exige DSN direta com TLS `verify-full` e plano revisado; guarde plano e recibos fora do repo (permissão 0600) |

**Agendamento:** nenhum timer está ativo em produção. Quando for ligar, use um host confiável, comece em modo relatório e só ative `--apply` depois de conferir os recibos. A configuração de cron/VPS não está documentada.

## 6. Configuração externa (fora do repo)

- **Contrato RPC (história 3.3):** configure `SITE_URL` com a única origem HTTP/HTTPS do ambiente, sem caminho, query ou fragmento. Os POST de `/api/crm/*` conferem `Origin` contra essa variável validada, sem inferir a origem de `Host`. Homologação precisa de domínio fixo; previews por branch com outra origem serão recusados. Sem configuração válida, a API falha sem executar a operação.

- **Proteção de requisições (história 3.5):** `CRM_REQUEST_HASH_SECRET`, servidor apenas, tem no mínimo 32 caracteres e precisa ser igual em todas as instâncias e estável durante a validade das respostas (24h). Trocá-la invalida a correlação das chaves e reinicia limites; uma rotação exige janela humana que respeite esse prazo. `CRM_TRUSTED_PROXY` aceita `none` (padrão) ou `vercel`. Só configure `vercel` atrás desse ingresso; o helper lê exclusivamente `x-vercel-forwarded-for`, sem fallback para `x-forwarded-for`/`x-real-ip`, e normaliza um único IPv4/IPv6 válido. Sem proxy confiável, ou sem IP válido, o limite de login falha fechado com `CRM_RATE_LIMITED`; um header enviado pelo cliente não habilita confiança. A integração do helper fica para 4.1. Referência do cabeçalho: [Vercel Request headers](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for).

- **Vercel (produção):** as variáveis de `.env.example`. Sem `SESSION_SECRET` o middleware responde 500. `NEXT_PUBLIC_SITE_URL` precisa ser a origem real. IA externa só funciona com `GEMINI_API_KEY`, `CRM_GEMINI_MODEL` e a respectiva flag `CRM_ALLOW_EXTERNAL_*=true`; todas estão desligadas por padrão.
- **Microsoft Entra (login e e-mail):** um app só, com `MS_TENANT_ID`, `MS_CLIENT_ID` e `MS_CLIENT_SECRET` e a URL de retorno `<BETTER_AUTH_URL>/api/auth/callback/microsoft`, usada pelo login e pela conexão do e-mail. O login pede só `openid profile email`. A conexão do e-mail (história 10.4) pede, quando o Usuário clica, as permissões delegadas `offline_access`, `Mail.Read` e `Mail.Send`; os tokens ficam criptografados com `BETTER_AUTH_SECRET` em `auth.account` (`provider_id = 'microsoft-mail'`), e trocar esse segredo obriga todos a reconectar. Desconectar apaga a linha; o consentimento é revogado pelo próprio Usuário em myapps.microsoft.com. O consentimento no tenant real ainda não foi validado. `AZURE_CLIENT_ID` e `AZURE_CLIENT_SECRET` não são mais lidas.
- **Service Desk:** usa o mesmo Supabase do CRM e o bucket privado `documents`. Não tem Vercel nem chave próprios.
- **GitHub:** o environment `crm-ui-qa` e as variáveis/secrets `CRM_B4_*` eram do workflow removido. Podem ser apagados nas configurações do repositório.

## 7. Limites que falham de forma segura

Acima destes volumes a operação é recusada, em vez de devolver uma lista parcial: 5.000 contratos, 1.000 pedidos, 5.000 deals, 1.000 tickets; relatórios até 50.000 linhas e 3 MB; automação diária até 5.000 oportunidades abertas.

## 8. Decisões de negócio pendentes

Não implemente nada destes itens sem decisão do dono:

- regras de comissão: arredondamento, elegibilidade e diferença entre simulador e liquidação;
- política de compras e liquidação financeira;
- envio e assinatura legal de contratos;
- validade da proposta;
- transferência de carteira de dono inativo;
- convenção de SLA do Service Desk;
- política de envio de dados de cliente para IA externa.

**História 5.5 — catálogo na base nova:** a migration `0012_catalog` cria `products`, `cost_price_lists` e `cost_price_list_items`, com FORCE RLS, gatilho de ator, grants por coluna e FKs compostas por Organização. A própria lista é o histórico imutável: `crm_app` tem somente SELECT/INSERT no histórico e nos itens, sem UPDATE/DELETE/TRUNCATE. O Admin mantém produtos e importa até 500 linhas; os outros papéis só consultam. O conteúdo canônico (fabricante, moeda e linhas) recebe SHA-256 persistente com unique por Organização; nome da tabela, nome do arquivo e consentimento de criação não mudam a identidade do conteúdo. O `Idempotency-Key` da confirmação conserva a resposta por tentativa, além dessa deduplicação permanente. Custos são `numeric(14,2)`, calculados em centavos inteiros: a entrada textual com até quatro casas é arredondada em meio para cima, e valores que resultariam em zero centavo são recusados. BRL/USD permanecem separados; listas sem custo não apagam referências anteriores. As RPCs legadas de tabela de custo deixam de ser chamadas pelo app. Agentes não aplicam essa migration em banco hospedado.

> **História 5.2 — Contatos dentro da Conta:** `0014_contacts_within_accounts` cria `public.contacts` com Conta obrigatória, FKs sem cascata, RLS por Organização e papel, grants mínimos, gatilho de ator, revisão e um Contato principal por Conta. O CRUD em `/api/crm/contacts` usa Better Auth, a matriz `contacts:*` e auditoria transacional; o checador de vínculos impede excluir Conta com Contatos. A edição fica na aba Contatos da Conta; `/contacts` redireciona para Contas. O editor de aprovação de sugestões de e-mail foi retirado e a aprovação fica desabilitada até a 10.6, preservando listar/rejeitar/ignorar no legado. Seletores do funil mantêm leitura legada até a 6.1. Nenhum banco hospedado foi acessado.

> **História 5.3 — importação de Contas por planilha:** sem migration. Só Admin (`clients:import`) importa até 1.000 linhas pela operação `importAccounts`, numa transação por arquivo com savepoint por linha e auditoria. CNPJ é obrigatório (CPF é recusado); CNPJ já cadastrado atualiza apenas as colunas preenchidas. O app deixa de chamar a RPC legada `crm_save_account_revisioned`.
