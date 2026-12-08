# Digest de insumos para o PRD brownfield: CRM Infodive

Fontes: `inventario-funcionalidades.md` (abreviado "INV") e `docs/OPERATIONS.md` (abreviado "OPS"). Só consta o que os documentos dizem. O INV vem de leitura de código (2026-12-07). O OPS reflete o estado observado até 2026-12-06 e se declara não confiável como verdade atual.

## 1. Visão do produto

- CRM comercial (B2B, venda de TI com distribuidores) feito como monorepo de dois pacotes: `back` é uma biblioteca (`@crm/back`) importada pelo `front` (Next.js 16); não há servidor separado (INV, Panorama técnico).
- Fluxo central: lead, conta/contato, oportunidade no pipeline, proposta, fechamento com evidência, pedido por distribuidor, NF/parcelas, comissão e metas (INV, pipeline, leads, sales, goals).
- Usuários: equipe comercial da Infodive (vendedor, gerente, admin) e suporte; clientes externos acessam proposta pública e portal por link (INV, Papéis; proposals públicas; portal).
- Negócios/organizações: o INV trata o produto como "enxuto" e levanta se é só da Infodive ou multiempresa (INV, Perguntas 1). Há marca "Infodive" e formulário Ingram fixos no código "apesar do modelo multiempresa" (INV, Front). Há tenancy por `organization_id` (INV, Panorama técnico). Os documentos não nomeiam outras organizações clientes.
- Domínio de negócio: distribuidores (ex.: Ingram), fabricantes, cotações em BRL/USD, margem, comissão (INV, pipeline, customers, sales).
- Ambientes: produção (Supabase + Vercel, a partir da `main`), homologação, testes locais/CI (OPS, 1).
- O INV classifica cada módulo como MANTER / SIMPLIFICAR / FUNDIR / REMOVER, para um "produto enxuto" (INV, Tabela-resumo).

## 2. Papéis e permissões

- Papéis (`permission-matrix.ts`): `admin`, `manager`, `vendedor` (aparece como "sales" na UI) e `support` (INV, Papéis; settings).
- Vendedor vê só as oportunidades próprias; no dashboard o escopo é `own` (INV, Papéis; dashboard; pipeline).
- Support acessa só clientes e Service Desk (INV, Papéis). Na prática vê Metas, Integrações e Configurações no menu e só descobre o bloqueio no servidor (INV, Segurança).
- Permissões citadas:
  - `deals:create/edit`: criar e editar oportunidade (INV, pipeline), pedido (sales), upload de documento da conta (customers).
  - `leads:create/edit/delete`: vendedor não exclui; manager e admin veem todos os leads (INV, leads).
  - `goals:manage`: admin e manager; vendedor vê só os próprios dados (INV, goals).
  - `products:create`: exigida para criar produtos na importação de tabela de custo (INV, price-lists).
  - `service_desk:access`: admin, manager, support; vendedor fora. Reconhecer escalonamento: admin e manager (INV, service-desk).
  - `audit:view`: auditoria e `/api/health` (admin) (INV, settings; design-preview e debug).
  - `clients:view_all`: é de leitura, mas usada para escrever ativos e contratos de serviço (INV, customers).
- Produtos: `manager` não tem permissões de produto, mas `vendedor` pode criar, editar e excluir (INV, products).
- Tabela de custo: a RPC aceita só `admin` e `vendedor` (INV, price-lists).
- Criar chave de API/webhook exige ação administrativa auditada (`requireAuditedAdminAction`) (INV, integrations).
- Atividades: todos os papéis veem e apagam todas as atividades da organização (INV, activities).
- Divergências de autorização:
  - Muitos handlers de escrita só chamam `requireSessionContext` (contacts, activities, accounts, handover, criar/excluir proposta, contratos); a checagem pode estar nas RPCs, "não verificado em todas" (INV, Segurança).
  - O menu não filtra por papel e `PermissionGate` nunca é usado (INV, Segurança).
  - Qualquer papel autenticado chama as rotas Gemini (INV, assistente de IA).
  - A página de Metas não tem gate de papel (INV, goals).
- Convite: papéis `admin`, `manager`, `vendedor`, `support`; arquivar usuário transfere oportunidades para novo dono (INV, settings).

## 3. Domínios e módulos funcionais

Legenda de status: pronto, parcial, quebrado, legado/morto, conforme inferido do INV (o documento não usa esses rótulos, então a classificação é minha a partir do texto). Sugestão do INV entre colchetes.

### 3.1 Dashboard [SIMPLIFICAR] (INV, dashboard)
- Nove widgets: indicadores, receita de 6 meses, funil, tarefas, recentes, desempenho por responsável, saúde, ações sugeridas, sugestões de contato. Status: pronto/parcial.
- Filtro por trimestre; taxa de ganho = ganhos/(ganhos+perdidos); estagnada = aberta >14 dias na etapa; score de saúde heurístico.
- Lacunas: o client ignora `initialMetrics`/`initialTasks` e recalcula; layout dos widgets não persiste; "Ações Sugeridas (IA)" são regras SQL; teto de 5.000 oportunidades no snapshot.

### 3.2 Pipeline / Oportunidades [MANTER, núcleo] (INV, pipeline)
- Kanban e lista; modal com abas (Resumo, Produtos, Propostas, Parceiros, Clientes, Documentos, Comunicações, Histórico). Status: pronto, com partes questionáveis.
- Cinco etapas fixas: qualification, proposal, negotiation, won, lost. Probabilidades 30/50/75/100/0 hard-coded; Settings só reordena colunas.
- Ganho via `crm_close_deal_atomic`: exige evidência documental (e-mail de "de acordo", PO ou proposta assinada) e ao menos um produto válido. Gera um pedido por distribuidor. Faturamento da Infodive se `billing_type='direct'`, senão do distribuidor.
- Não se cria nem move direto para won/lost. Exclusão só de registro vazio.
- Valor da oportunidade: soma de itens não opcionais com filhos; fallback para o cenário opcional mais caro; mensal ×12. Linha de produto: preço = custo/(1−margem%), fallback ×1,5. Moeda USD, pacotes (`parent_id`), distribuidor por item, importação de itens (Excel/PDF/imagem via Gemini).
- Lacunas: três definições de valor (ver 5); comissão "garantida" usa regras do usuário logado (erra para gerente); filtro de trimestre usa só `expected_close_date`; maior cluster do front (~8.600 linhas); `RiskRadar` e `DealDoctorFinal` não verificados.

### 3.3 Leads [SIMPLIFICAR] (INV, leads)
- Lista/cards, formulário, conversão em conta+contato+oportunidade (`crm_convert_lead_atomic`, idempotente). Status Novo, Qualificado, Convertido, Perdido. Status geral: parcial/quebrado.
- Lacunas: a lista nunca atualiza após criar/editar/excluir/converter; `onEnrichSubmit` vazio; enriquecimento por IA não salva; `createLead` com mass assignment; tabela `leads` só existe no fixture de QA, não nas migrations.

### 3.4 Clientes/Empresas [MANTER] (INV, customers)
- CRUD de contas, contatos e filiais; documentos; importação em lote de até 1.000 empresas (Excel com mapeamento por Gemini); leitor de cartão CNPJ por IA; aba de pós-venda (ativos e contratos de serviço). Status: pronto.
- Bloqueio otimista (`aggregate_revision`). `relationship_type` (Distribuidor, Fabricante etc.) alimenta o pipeline. Normaliza caixa, CNPJ, CEP e telefone. Exclusão só de registro vazio.
- Lacunas: permissões trocadas (`clients:view_all` para escrita; `deals:edit` para upload); criar/editar/excluir conta só exigem sessão no handler (a RPC pode checar, não verificado). Pós-venda sujeito a decisão (INV, Pergunta 12).

### 3.5 Contatos [FUNDIR com customers] (INV, contacts)
- Lista, formulário, parser de assinatura de e-mail por IA, fila de sugestões geradas dos remetentes do Outlook (aprovar vincula a conta, rejeitar, ignorar para sempre). Status: pronto/parcial.
- Lacunas: handlers só com `requireSessionContext`; comentários de desenvolvimento soltos no `SignatureParserModal`; a mesma tabela `account_contacts` é editada em quatro lugares.

### 3.6 Atividades/Tarefas [SIMPLIFICAR] (INV, activities)
- Lista e calendário, modal, painel de "sugestões" (`crm_activity_recommendations`, fonte `commercial_rules_v1`, só regras `past_close_date` e `stagnant_stage`; aceitar vira atividade; expira). Prioridade low/medium/high/urgent. Status: pronto.
- Lacunas: rotulada "IA" mas é regra; todos os papéis veem e apagam tudo; colunas camelCase com aspas.

### 3.7 Contratos (legais) [SIMPLIFICAR] (INV, contracts)
- Contratos em texto (service, nda, sales), versão com hash SHA-256 (`version_token`), "aceite interno" (usuário, data, hash) e PDF. Edição só em rascunho. Status: parcial.
- Lacunas: não é assinatura do cliente nem certificado; estados sent/viewed/declined declarados mas sem fluxo; dois conceitos de "contrato" (legal e de serviço) e duas telas de assinatura (contratos e propostas).

### 3.8 Vendas / Receita (pedidos, NF, parcelas, comissões) [MANTER] (INV, sales)
- Abas Dashboard, Pedidos, Parcelas, Comissões. Upload de NF-e (XML/DANFE PDF), extração de número e boletos, parcelas, alertas de risco, conciliação bancária. Status: pronto.
- Status do pedido: `pedido_gerado`, `nf_emitida`, `entregue`, `cliente_pagou`, `distribuidor_pagou`, `comissao_paga`. Pagamento: pending/paid/partial. Anexar NF leva a `nf_emitida`. Exclusão só de rascunho.
- Alertas: `pedido_gerado` há ≥3 dias (alto se >7); `nf_emitida` há ≥5 dias sem entrega; parcela vencida; inatividade ≥10 dias.
- Formulário de pedido Ingram (Excel, máx. 8 itens) gerado no fechamento.
- Lacunas: erros viram mensagem genérica; alertas e conciliação como regras em rotas do front; aba Comissões duplica o Extrato de Metas; dois caminhos de criação de pedido (fechamento e manual).
- `sales-orders` é só redirect [REMOVER] (INV, sales-orders).

### 3.9 Produtos [MANTER] e Tabelas de custo [FUNDIR com produtos] (INV, products; price-lists)
- Catálogo (nome, categoria, subcategoria, marca, descrição, SKU, ícone) com duplicar; não guarda preço nem custo. Status: pronto, "um dos módulos mais limpos".
- Importação de planilha de fornecedor (SKU, nome, categoria, custo): até 500 linhas, BRL/USD, pode criar produtos novos, idempotente por `request_id`, histórico imutável, alimenta "referência de custo".
- Lacunas: cinco ações legadas só devolvem "desabilitado"; migration com comentário "REVIEW ONLY"; `page.tsx` de 193 linhas com `'use client'`.

### 3.10 Propostas [SIMPLIFICAR] (INV, proposals)
- Item de menu `proposals` é página vazia [REMOVER]. Editor por oportunidade (`/pipeline/proposals/editor/[dealId]`) com seções (capa, visão geral, hardware, software, investimento, diferenciais, confidencialidade, notas), histórico de versões, envio; sempre nasce rascunho com número sequencial; ciclo via `crm_update_proposal_lifecycle`; IA opcional (resumo, curadoria de specs).
- Lacunas: maior cluster do sistema (~10.800 linhas); quatro caminhos de exportação (PDF servidor, PDF cliente jsPDF, DOCX, PPTX); ~540 linhas de código morto; CRUD duplicado em `pipeline.ts` e `proposals.ts`; payload com nomes duplos; marca fixa; três "documentos comerciais" distintos (contrato, proposta, contrato de serviço).

### 3.11 Proposta pública e assinatura [MANTER] (INV, proposals públicas)
- `/proposals/public/[token]` sem login; cliente assina (desenhar, digitar, imagem). Guarda nome, e-mail, empresa, cargo, IP, user-agent e hash SHA-256; idempotente; exige aceite de termos; só vale com `allow_signature`. Status: pronto.
- Lacunas: sem rate limit; IP via `x-forwarded-for` sem validação; sem expiração (INV sugere limite e expiração).

### 3.12 Portal do cliente [FUNDIR com proposta pública] (INV, portal)
- `/portal/[token]` somente leitura (título, empresa, previsão, valor, produtos, contato do responsável); link gerado no card financeiro da oportunidade. Status: parcial.
- Lacunas: sem interação, sem rate limit; política de expiração não verificada.

### 3.13 Relatórios [FUNDIR com dashboard] (INV, reports)
- Filtros, KPIs, funil, desempenho por vendedor, previsão de 3 meses ponderada, motivos de perda, top 5 produtos, CSV (com neutralização de fórmulas). Status: pronto.
- Lacunas: duplica a base do dashboard; ~390 linhas mortas; funil sem taxa histórica; ranking de produtos some se item ganho sem preço/quantidade.

### 3.14 Metas e Comissões [SIMPLIFICAR] (INV, goals)
- Cinco abas: Metas de vendas, Regras de comissão, Campanhas, Planejamento financeiro (cenários), Extrato de comissões. Status: parcial.
- Comissão: margem=(preço−custo)×qtd (×12 se mensal); líquida = margem×(1−dedução), dedução padrão 21%; alíquota por categoria (hardware, software, serviços) e por cliente (taxa "nova" e "base"); fallback 2,0%. Marcar paga congela o valor (`crm_commit_commission`). Aplicar cenário distribui metas por pesos.
- Lacunas: campanhas não entram no cálculo; duas fontes de "comissão paga" (`sales_orders.commission_status` e `deals.commission_status`) que podem divergir; `planningCalculations.ts` no front; `campaigns` só no fixture. `goals-commissions` é redirect [REMOVER].

### 3.15 Inbox / E-mail (Outlook via Microsoft Graph) [SIMPLIFICAR] (INV, inbox; e-mail)
- Pastas, 30 mensagens por página, leitura em texto, resposta e envio (texto, um destinatário), conexão/desconexão Office 365. Nada de e-mail é gravado no banco. Status: parcial.
- Lacunas: e-mail não vincula a oportunidade/contato; "desconectar" só limpa cookies, sem revogar; botão de conectar em três lugares; HTML nunca é renderizado (só texto).

### 3.16 Automações [SIMPLIFICAR] (INV, automations)
- Seis receitas, construtor, ativar/pausar, histórico. Runtime aceita só gatilhos `deal_created`, `deal_moved`, `time_based` e a ação `create_task`. Salvar deixa a regra desligada. Evita tarefa duplicada. Status: parcial.
- Lacunas: contratos declaram 10 gatilhos e 7 ações que não existem; `getTemplates`/`email_templates` sem tela; `parseDraftIntent` finge interpretar; disparo por tempo depende de script externo e não há cron em `vercel.json`/workflows (OPS confirma: nenhum timer ativo).

### 3.17 Service Desk [REMOVER do MVP, decisão do dono] (INV, service-desk)
- Tickets, comentários, apontamento de horas, anexos privados, base de conhecimento. Status ticket: new/open/in_progress/waiting_customer/waiting_third_party/resolved/closed. SLA por calendário com marcos first_response/update/resolution e pausas; escalonamento por script. Schema próprio `service_desk` (17 tabelas). Status: pronto e testado, mas produto à parte, sem ligação com oportunidade ou pedido.

### 3.18 Integrações (registro, API keys, webhooks) [REMOVER] (INV, integrations)
- Só marcar registro como desconectado. Criar chave de API sempre falha ("Emissão indisponível"). Webhook nasce pausado e não há dispatcher. Status: estrutura vazia. Duplica o botão Conectar Office 365 do Inbox.

### 3.19 Configurações / Equipe / Auditoria [SIMPLIFICAR] (INV, settings)
- Sete abas: Geral, Identidade, Perfil, Funil, Equipe, Segurança, Auditoria. Convite por link; arquivar usuário transfere oportunidades; auditoria exige `audit:view`. Status: parcial.
- Lacunas: "Alterar Logo" sem ação; aba Segurança é só texto "indisponível"; "Último acesso" mostra `updated_at`; dois caminhos de leitura/atualização de usuários; Geral e Identidade salvam o mesmo objeto; `sales` na UI vs `vendedor` no banco.

### 3.20 Login/Auth [MANTER] (INV, login/auth)
- E-mail+senha (Supabase `signInWithPassword`); cadastro só com convite; sessão Iron Session (httpOnly, sameSite lax); cada requisição relê `profiles` (ativo e com organização). Status: pronto.
- Lacunas: sem login Microsoft/SSO; JWT no cookie `crm_access_token` (7 dias) copiado para `X-Supabase-Token`, que ninguém lê; logout sem `signOut` no Supabase; senha mínima 6; sem rate limit.

### 3.21 Handover / passagem técnica [FUNDIR com pedidos/pós-venda] (INV, handover)
- Checklist de cinco itens (licenças, hardware, credenciais, onboarding, documentação) e termo de aceite em PDF (jsPDF) em oportunidade ganha; status pending/in_progress/completed. Status: parcial.
- Lacunas: handlers só com `requireSessionContext`; `technical_lead_id` nunca preenchido; `createHandover` não valida a organização da oportunidade; tabela `project_handovers` sem migration no repo.

### 3.22 Módulos legados/mortos [REMOVER]
- Gamification: sem tela; tabelas não criadas por nenhuma migration do repo (INV, gamification).
- Omnichannel: `SmartTimeline` é mock (mensagens fixas); sem integração WhatsApp; tabelas `omnichannel_*` só nos tipos (INV, omnichannel).
- `design-preview` e `/debug`: remover; `/api/health` fica (INV, design-preview e debug).

### 3.23 Assistente de IA (Gemini) [SIMPLIFICAR] (INV, assistente de IA)
- Chat no topo (recebe só métricas agregadas) e nove rotas `/api/gemini/*`. Candidatos a ficar: extração de itens de cotação e leitura de CNPJ. Status: parcial.
- Lacunas: `models` sem chamador; `generateFollowUpEmail` e `suggest-activities` não usam IA; duas SDKs Google sem uso; qualquer papel autenticado chama.

## 4. Integrações externas e flags

- **Gemini (REST direto):** extração de itens, análise de oportunidade, enriquecimento de lead, parser de CNPJ/empresa/assinatura, resumo e specs de proposta, conciliação bancária, chat. Um modelo fixo (`CRM_GEMINI_MODEL`), sem fallback/retry, limites por recurso, resposta JSON validada. Política em `external-ai-policy.ts` (INV, assistente de IA).
- **Flags (todas desligadas por padrão):** `CRM_ALLOW_EXTERNAL_AI_FEATURES` (lista), `CRM_ALLOW_EXTERNAL_DEAL_ANALYSIS`, `CRM_ALLOW_EXTERNAL_BANK_RECONCILIATION`; chat exige `confirmExternal`; chave `GEMINI_API_KEY` (INV, assistente de IA; OPS, 6).
- **Microsoft 365 / Graph:** OAuth via provider `azure` do Supabase, escopos `Mail.Read Mail.Send User.Read offline_access`; tokens em cookies httpOnly (acesso 1 h, refresh 30 dias); renovação direta no endpoint `common` com `AZURE_CLIENT_ID`/`AZURE_CLIENT_SECRET`; `Mail.Send` dá permissão de envio ao CRM; consentimento do admin do tenant não validado (INV, e-mail; Login Microsoft; OPS, 6).
- **Supabase:** Postgres, Auth, Storage (bucket privado `documents`), `service_role` em todo acesso a dados (INV, Panorama; OPS, 6).
- **Vercel:** hospedagem; `SESSION_SECRET` ausente faz o middleware responder 500; `NEXT_PUBLIC_SITE_URL` precisa ser a origem real (OPS, 6).
- **PDF/documentos:** `@react-pdf/renderer` (servidor), jsPDF + `modern-screenshot` (cliente), `docx`, `pptxgenjs`, `pdf-parse`, Excel (`xlsx` e `exceljs`) (INV, proposals; sales; Más práticas).
- **Distribuidor Ingram:** formulário de pedido em Excel, máx. 8 itens (INV, sales).
- **Inexistentes/vazias:** API pública e webhooks sem dispatcher; WhatsApp não integrado; sem SSO Microsoft (INV, integrations; omnichannel; Login Microsoft).
- **Pagamentos:** o INV não cita gateway de pagamento. Há conciliação bancária e boletos extraídos de NF, mas sem integração bancária descrita.
- **Agendadores externos (scripts):** automações por tempo e escalonamento do Service Desk; nenhum timer ativo (INV, automations; OPS, 5).

## 5. Concerns transversais

**Segurança** (INV, Segurança; OPS, 2)
- Chave `service_role` de produção exposta em scripts públicos (março a dezembro de 2026); rotação pendente. Refs de PR do GitHub e cópias externas ainda podem conter a chave (OPS, 2).
- Sem rate limit no repositório (login, cadastro, proposta pública, assinatura, portal).
- Autorização irregular em handlers de escrita; só rotas de e-mail checam `Origin`; RPC genérico confia em `SameSite=lax`.
- Senha mínima de 6; token de convite = UUID da linha; proteção contra senhas vazadas desligada no Supabase Advisor (OPS, 2).
- Mass assignment em `LeadService.createLead`. Funções `SECURITY DEFINER` a revisar (OPS, 2).

**Multi-organização / tenant**
- Isolamento depende de `.eq('organization_id')` em cada query, pois `service_role` ignora RLS (INV, Segurança). Rotas do front usam `createAdminClient` direto (INV, Arquitetura).
- Perfil ativo sem `organization_id` é negado pelo RLS, sem backfill; há divergência entre `auth.users` e `profiles` (OPS, 2).
- Marca "Infodive" e formulário Ingram hard-coded contrariam o modelo multiempresa (INV, Front).
- Migration histórica "EMERGENCY" desligou RLS em 5 tabelas e há `definitive_tenant_isolation_retry`; a `20261026204500_crm_authoritative_tenant_rls` está aplicada (INV, Banco; OPS, 3).

**Auditoria**
- Aba de auditoria exige `audit:view`; ações administrativas gravam intenção de auditoria (INV, settings; integrations). A migration de segurança de convites (`crm_invitation_security`) ainda não foi aplicada em produção (OPS, 3).
- `automation_logs` só existe no fixture (INV, automations).

**LGPD / dados pessoais**
- Dados de clientes (conta, contato, CNPJ, e-mail) podem ir ao Gemini nos fluxos habilitados; "política de envio de dados de cliente para IA externa" é decisão de negócio pendente (OPS, 8; INV, Pergunta 4).
- Proposta pública guarda IP, user-agent, nome, e-mail, cargo da pessoa que assina (INV, proposals públicas).
- Contatos sugeridos são ingeridos dos remetentes do Outlook (INV, contacts; inbox).
- Os documentos não citam retenção, consentimento, exportação/exclusão de titular nem encarregado (DPO).

**Financeiro**
- Três definições de valor da oportunidade: `calculateDealValue` (opcionais e recorrência), fechamento SQL (Σ qtd×preço, ignora opcionais e recorrência) e `computeProductFinancialMetrics` (sem recorrência) (INV, Duplicações).
- Duas fontes de "comissão paga" que podem divergir (INV, Duplicações).
- Regras de comissão (dedução 21%, fallback 2%, campanhas) a confirmar; arredondamento, elegibilidade e diferença simulador/liquidação são decisões pendentes (INV, goals; OPS, 8).
- Política de compras e liquidação financeira pendente (OPS, 8). Validade da proposta pendente (OPS, 8).
- Margem com fallback ×1,5 em regra de componente (INV, Front).

**Operação / produção** (OPS)
- Plano Free, sem PITR, sem backup comprovado (OPS, 1).
- Propostas duplicadas em produção (4 grupos com número repetido, 6 com versão repetida; 100 propostas, 2 emitidas), sem unique; correção por script ainda não executada (OPS, 2).
- Nenhum agendador ativo; configuração de cron/VPS não documentada (OPS, 5).
- Revogação de DML direto nas tabelas comerciais ainda por fazer e pode quebrar integrações/scripts antigos (OPS, 2).
- Health: `/api/health` autenticado como admin (OPS, 4).

**Migrations divergentes** (INV, Banco e migrations; OPS, 3)
- Repo tem 72 SQLs contra 55 versões registradas em produção; não reaplicar em massa; nunca `db push`, `db reset` ou replay contra produção (OPS, 3).
- `20261129171349_crm_commercial_transactions` não aplicada (2026-11-30), e o código atual depende das RPCs dela (OPS, 3).
- `20261206205532_crm_invitation_security` não aplicada; deve entrar antes do código dos convites (PR #238); exige zero convites pendentes e confirmação de e-mail ativa (OPS, 3).
- `20261201191102_crm_account_integrity` e `20261202040317_crm_supplier_price_lists` sem registro de aplicação; Service Desk existe em produção sem versão no histórico (OPS, 3).
- Tabelas ausentes das migrations: `leads`, `automations`, `automation_logs`, `campaigns`, `documents`, `email_templates`, `deal_quotes`, `proposal_versions` (só no fixture); `project_handovers`, `omnichannel_*`, `user_scores`, `gamification_badges`, `purchase_orders`, `organization_settings` (em lugar nenhum) (INV, Banco).
- Migration única de 3.222 linhas; duas migrations com a mesma versão `20240129000060`; `get_proposal_by_public_token` redefinida três vezes; arquivo "REVIEW ONLY" na pasta aplicável.

**Qualidade/arquitetura geral** (INV, Más práticas)
- `front` importa `@crm/back` direto; ~25 re-exports de uma linha; regra de negócio em rotas e componentes; contratos de erro mistos (throw, `{success,error}`, lista vazia silenciosa); dependências sem uso; ~25 de 49 testes do front são de governança do design system; código morto em vários módulos.

## 6. Restrições operacionais de OPS relevantes para requisitos

- Estados são de 2026-12-06 e devem ser confirmados no Supabase antes de agir (OPS, topo).
- Migrations em produção: só humano, em janela combinada; backup (`supabase db dump`, sem `auth`/`storage`), pausar escritores, preflight (`commercial_transactions.sql` precisa retornar `READY_FOR_REHEARSAL`), aplicar uma por vez, conferir histórico/grants/RLS e só então publicar o código (OPS, 4).
- Agentes só aplicam migration em Supabase local ou Postgres descartável do CI (OPS, 1; AGENTS.md).
- Scripts de operador rodam em modo relatório por padrão; escrever exige `--apply`, `<PREFIXO>_ALLOW_APPLY=true`, `SERVICE_ROLE_KEY` injetada, URL-alvo idêntica, UUID da organização e UUID de ator admin/manager; limite 1 a 100 (padrão 25) (OPS, 5).
- Scripts: automações diárias (após o horário configurado, America/Sao_Paulo, sem backfill, um recibo por regra/deal/dia); escalonamento de SLA; manutenção de storage (uploads ambíguos >24h exigem conciliação manual); reconciliação de propostas legadas (`plan`/`apply`/`verify`/`rollback`, DSN direta com TLS `verify-full`) (OPS, 5).
- Ligar agendamento: host confiável, começar em modo relatório, só ativar `--apply` após conferir recibos (OPS, 5).
- Limites que falham de forma segura (recusam, não devolvem parcial): 5.000 contratos, 1.000 pedidos, 5.000 deals, 1.000 tickets; relatórios até 50.000 linhas e 3 MB; automação diária até 5.000 oportunidades abertas (OPS, 7).
- Configuração externa: variáveis de `.env.example` na Vercel; IA externa exige `GEMINI_API_KEY` + `CRM_GEMINI_MODEL` + flag `CRM_ALLOW_EXTERNAL_*=true`; Entra com callback registrado e permissões delegadas; usuários com cookie antigo precisam reconectar o e-mail; Service Desk usa o mesmo Supabase e o bucket privado `documents` (OPS, 6).
- Pré-requisito de produção para convites: confirmação de e-mail ativa no Auth (OPS, 2, 3).
- Itens da seção 8 (decisões de negócio pendentes) não podem ser implementados sem decisão do dono (OPS, 8): regras de comissão (arredondamento, elegibilidade, simulador vs liquidação); política de compras e liquidação financeira; envio e assinatura legal de contratos; validade da proposta; transferência de carteira de dono inativo; convenção de SLA do Service Desk; política de dados de cliente para IA externa.
- Itens de limpeza no GitHub: environment `crm-ui-qa` e variáveis `CRM_B4_*` podem ser apagados (OPS, 6).

## 7. Perguntas em aberto e ambiguidades para o dono do produto

Do INV, Perguntas 1 a 18, e do OPS, 8, agrupadas por tema.

**Escopo e modelo de negócio**
1. Produto só da Infodive ou multiempresa? Define se `organization_id`, convites e tema por organização continuam (INV, P1).
2. Service Desk é usado hoje? Fica fora do MVP ou vira produto próprio? Qual a convenção de SLA? (INV, P2; OPS, 8)
3. Gamification, omnichannel e handover: confirma a remoção? (INV, P16)
4. Alguma integração externa (API, webhook) está em uso real? Se não, remover? (INV, P15)
5. O Planejamento financeiro (cenários, custos, headcount) pertence ao CRM? (INV, P10)
6. Pós-venda (ativos, contratos de serviço) e contratos legais continuam? Contrato é anexo da oportunidade ou módulo? (INV, P12)

**Comissão e financeiro**
7. Fonte da verdade da comissão: pedido ou oportunidade? Dedução de 21% e taxa de 2% são regras reais? Campanhas afetam a comissão? Arredondamento, elegibilidade, simulador vs liquidação? (INV, P7; OPS, 8)
8. Opcionais e recorrentes (mensal ×12) entram no total do pedido? Hoje o fechamento os ignora (INV, P8).
9. Política de compras e liquidação financeira (OPS, 8).
10. O formulário de distribuidor é só Ingram (8 itens)? Há outros distribuidores? (INV, P11)

**IA, dados e conformidade**
11. Quais usos de IA geram valor real? Há contrato e política de dados (LGPD) para enviar dados de clientes ao Gemini? (INV, P4; OPS, 8)

**Propostas e cliente externo**
12. Formato final da proposta: PDF e link público bastam, ou DOCX e PPTX são necessários? Assinatura online é obrigatória? Qual a validade da proposta? Como tratar envio e assinatura legal de contratos? (INV, P5; OPS, 8)
13. Portal do cliente deve existir separado da proposta pública? (INV, P6)

**Papéis e acesso**
14. Gerente edita produtos? Vendedor exclui produtos? Vendedor vê leads e atividades de todos? O que o `support` pode ver? (INV, P9)
15. Transferência de carteira de dono inativo: qual regra? (OPS, 8)
16. Quer login com Microsoft (SSO) para a equipe? (INV, P18)

**Funil, automações e e-mail**
17. Etapas e probabilidades do funil devem ser configuráveis de verdade? (INV, P13)
18. Quais automações além de "criar tarefa" são necessárias? Existe agendador em produção (automações por tempo, escalonamentos)? (INV, P14; OPS, 5)
19. O e-mail precisa estar dentro do CRM, ou o Outlook e as sugestões de contato bastam? (INV, P3)

**Banco e produção**
20. Refazer as migrations como baseline limpa? Isso exige decidir o que fazer com os dados de produção (INV, P17).

**Ambiguidades observadas nos próprios documentos (não são perguntas numeradas, mas pedem resolução)**
- O INV não define metas de negócio, métricas de sucesso, volume de usuários/organizações ou SLAs de disponibilidade; o PRD precisará obtê-las do dono.
- "Produto enxuto/MVP" é citado, mas o INV não define o que o dono considera MVP. As sugestões MANTER/SIMPLIFICAR/REMOVER são do autor do inventário, não decisões do dono, exceto Service Desk, marcado "decisão do dono" (INV, tabela-resumo).
- Dos itens "não verificado" (INV): checagens de papel nas RPCs, cron em produção, `RiskRadar`, `DealDoctorFinal`, política de expiração do portal, vulnerabilidades do `xlsx` 0.18.5.
- Estado real de produção das migrations críticas (`commercial_transactions`, `account_integrity`, `supplier_price_lists`) precisa de verificação antes de qualquer requisito que dependa delas (OPS, 3).
- Os documentos não mencionam LGPD explicitamente além da menção na pergunta 4; requisitos de retenção, consentimento e direitos do titular ficam em aberto.
