# Inventário de funcionalidades — CRM Infodive

Data: 2026-12-07

Base para o PRD do produto enxuto. Tudo abaixo vem da leitura do código em `front/` e `back/`. O que não consegui confirmar está marcado como "não verificado". Contagens de linhas são aproximadas.

**Panorama técnico.** O monorepo tem dois pacotes npm. `back` não é um servidor: é uma biblioteca (`@crm/back`) que o `front` (Next.js 16) importa direto. Cada rota `front/src/app/api/crm/<domínio>/route.ts` repassa a um handler RPC de `back/src/api/<domínio>.ts` (`{op, args}`). Todo acesso a dados usa a chave `service_role` do Supabase, com `organization_id` filtrado à mão. As regras críticas (fechamento de venda, conversão de lead, comissão, contratos, automações) estão em funções SQL `crm_*_atomic`, principalmente na migration `20261129171349_crm_commercial_transactions.sql` (3.222 linhas).

**Papéis** (`back/src/contracts/permission-matrix.ts`): `admin`, `manager`, `vendedor` (aparece como "sales" na UI) e `support`. Vendedor só enxerga as oportunidades próprias. Support só acessa clientes e Service Desk.

## Tabela-resumo

| Módulo | No menu? | Faz | Sugestão |
|---|---|---|---|
| dashboard | Sim (Visão geral) | KPIs e widgets do funil | SIMPLIFICAR |
| pipeline | Sim (Comercial) | Kanban de oportunidades, produtos, fechamento | MANTER (núcleo) |
| leads | Sim | Cadastro e conversão em conta+contato+oportunidade | SIMPLIFICAR |
| customers | Sim ("Empresas") | Contas, filiais, documentos, pós-venda | MANTER |
| contacts | Sim | Contatos das contas e sugestões vindas do e-mail | FUNDIR com customers |
| activities | Sim | Tarefas, calendário, recomendações | SIMPLIFICAR |
| contracts | Sim | Contratos em texto, aceite interno, PDF | SIMPLIFICAR |
| sales | Sim (Receita) | Pedidos, NF, parcelas, comissões | MANTER |
| sales-orders | Não | Redirect para `/sales?tab=orders` | REMOVER |
| products | Sim | Catálogo de produtos | MANTER |
| price-lists | Sim | Importa tabela de custo de fornecedor | FUNDIR com products |
| proposals (menu) | Sim | Página vazia que manda para o Pipeline | REMOVER |
| proposals (editor/export) | Não (via oportunidade) | Editor, PDF, DOCX, PPTX | SIMPLIFICAR |
| proposals públicas | Não | Link público com assinatura | MANTER |
| reports | Sim | Relatórios, gráficos, CSV | FUNDIR com dashboard |
| goals | Sim (Metas) | Metas, regra de comissão, campanhas, planejamento, extrato | SIMPLIFICAR |
| goals-commissions | Não | Redirect para `/goals` | REMOVER |
| inbox | Sim (Operação) | Ler e enviar e-mail Outlook | SIMPLIFICAR |
| e-mail (Graph) | Não (infra) | OAuth e chamadas Graph | SIMPLIFICAR |
| automations | Sim | Regras que criam tarefas | SIMPLIFICAR |
| service-desk | Sim | Helpdesk com SLA e base de conhecimento | REMOVER do MVP (decisão do dono) |
| integrations | Sim (Administração) | Registro de integrações, chaves, webhooks | REMOVER |
| settings | Sim | Organização, equipe, funil, auditoria | SIMPLIFICAR |
| portal | Não | Sala do cliente, somente leitura | FUNDIR com proposta pública |
| gamification | Não | Ranking, sem tela | REMOVER |
| omnichannel | Não (aba na oportunidade) | Timeline de mensagens, é mock | REMOVER |
| handover | Não (botão na oportunidade) | Checklist técnico de entrega | FUNDIR com pedidos/pós-venda |
| assistente IA (Gemini) | Ícone no topo | Chat e utilitários de IA | SIMPLIFICAR |
| login/auth | Não | E-mail+senha, convite | MANTER |
| design-preview / debug | Não | Catálogo visual / redirect | REMOVER |

## Módulos

### dashboard
- **Faz:** nove widgets (indicadores, receita de 6 meses, funil, tarefas, recentes, desempenho por responsável, saúde, ações sugeridas, sugestões de contatos). Há filtro por trimestre. Está no menu.
- **Regras** (`back/src/contracts/analytics.ts`):
  - A taxa de ganho é ganhos/(ganhos+perdidos).
  - Estagnada é oportunidade aberta com mais de 14 dias na etapa.
  - O score de saúde é uma heurística: `min(conversão/30*10,10)*0.4 + max(10−ciclo/10,0)*0.3 + max(10−estagnadas/abertas*20,0)*0.3`.
  - O trimestre vem de `won_at`, `lost_at` ou `expected_close_date`, no fuso America/Sao_Paulo.
  - Vendedor vê só o que é seu (`crm_reporting_snapshot`, escopo `own`).
- **Tabelas:** deals e deal_products (via RPC), activities.
- **Integrações:** nenhuma.
- **Qualidade:**
  - Cerca de 800 linhas no front e 120 no back.
  - O `page.tsx` calcula métricas no servidor, mas o client ignora `initialMetrics` e `initialTasks` e recalcula tudo.
  - O layout dos widgets não é persistido (reseta a cada carga).
  - "Ações Sugeridas (IA)" são regras SQL, não IA.
  - Teto de 5.000 oportunidades no snapshot.
- **Sugestão:** SIMPLIFICAR. Cinco widgets bastam, e o cálculo deve ficar só no servidor.

### pipeline
- **Faz:** kanban com cards e lista. O modal da oportunidade tem abas (Resumo, Produtos, Propostas, Parceiros, Clientes, Documentos, Comunicações, Histórico). Fecha como ganha (wizard) ou perdida (motivo). Está no menu.
- **Regras:**
  - Cinco etapas fixas: qualification, proposal, negotiation, won, lost (`pipeline-order.ts`). As probabilidades 30/50/75/100/0 estão hard-coded em `pipeline/client-page.tsx`. Settings só reordena as colunas.
  - Vendedor vê só as próprias oportunidades (`DealService.getPipelineData`). Criar ou editar exige `deals:create/edit`. Excluir só funciona em registro "vazio" (`crm_delete_empty_record`).
  - Não se cria nem se move direto para won/lost: `createDeal` bloqueia. O ganho passa por `crm_close_deal_atomic`, que exige:
    - evidência documental (e-mail de "de acordo", PO ou proposta assinada);
    - ao menos um produto válido.
  - O fechamento gera um pedido por distribuidor com total = Σ qtd × preço. O faturamento é da Infodive se `billing_type='direct'`, senão do distribuidor.
  - Valor da oportunidade (`dealCalculations.ts`):
    - soma itens não opcionais com seus filhos;
    - se der zero, usa o cenário opcional mais caro;
    - mensal multiplica por 12.
  - **Divergência:** o SQL do fechamento ignora opcionais e recorrência.
  - Linha de produto (`productFinancialCalculations.ts`): preço = custo/(1−margem%), com fallback ×1,5 se a margem for ≥ ~100%. Há moeda USD, `present_in_usd`, pacotes (`parent_id`), distribuidor por item e importação (Excel, PDF ou imagem via Gemini).
- **Tabelas:** deals, deal_products, accounts, account_contacts, documents, deal_rooms, proposals, sales_orders, project_handovers, activities, profiles.
- **Integrações:** Gemini (extração de itens, análise da oportunidade, tudo desligado por padrão).
- **Qualidade:**
  - Maior cluster do front: cerca de 8.600 linhas em 55 arquivos (`ViewDealModal` 428, `useDealModalController` 320, `DealProductsTab` 383, `ProductDetailsTable` 375).
  - Regra no componente: probabilidades e `computePipelineMetrics`. A comissão "garantida" usa as regras do usuário logado para todas as oportunidades visíveis, o que erra para gerente.
  - O filtro de trimestre usa só `expected_close_date`, enquanto os relatórios usam `won_at` nas ganhas.
  - `RiskRadar` e `DealDoctorFinal` não foram lidos a fundo (não verificado).
- **Sugestão:** MANTER como núcleo. SIMPLIFICAR a edição de produtos (USD, pacotes, opcionais) conforme o uso real.

### leads
- **Faz:** lista e cards, formulário, conversão e enriquecimento por IA. Está no menu.
- **Regras:**
  - Status: Novo, Qualificado, Convertido, Perdido.
  - A conversão (`crm_convert_lead_atomic`) cria conta, contato e oportunidade numa transação idempotente.
  - Permissões: `leads:create/edit/delete`. Vendedor não exclui. Manager e admin veem tudo; `getLeads` não filtra por dono.
- **Tabelas:** leads (criada só no fixture de QA, não nas migrations), accounts, account_contacts, deals.
- **Integrações:** Gemini `enrich` (gera hipóteses; o resultado não é salvo).
- **Qualidade:**
  - Cerca de 1.000 linhas.
  - **A lista nunca atualiza** após criar, editar, excluir ou converter: `useState(initialLeads)` sem refresh em todo o módulo.
  - `onEnrichSubmit` é uma função vazia.
  - `createLead` espalha `...lead` no insert, sem lista de campos permitidos.
- **Sugestão:** SIMPLIFICAR. Corrigir a atualização da lista, tirar o enriquecimento, e avaliar se lead vira só uma etapa do pipeline.

### customers (Empresas)
- **Faz:** CRUD de contas com contatos e filiais, documentos, importação em lote (Excel com mapeamento por Gemini), leitor de cartão CNPJ por IA e aba de pós-venda (ativos e contratos de serviço). Está no menu.
- **Regras:**
  - Gravação com bloqueio otimista (`aggregate_revision`, `crm_save_account_revisioned`).
  - Importação de até 1.000 empresas, uma transação por empresa.
  - `relationship_type` (Distribuidor, Fabricante etc.) alimenta as listas do pipeline.
  - Exclusão só de registro vazio.
  - Normaliza caixa, CNPJ, CEP e telefone.
- **Tabelas:** accounts, account_contacts, account_branches, documents, customer_assets, service_contracts.
- **Integrações:** Gemini (importação e parser, opt-in).
- **Qualidade:**
  - Cerca de 3.400 linhas.
  - Escrita de ativos e contratos de serviço usa a permissão `clients:view_all` (que é de leitura). Upload de documento da conta usa `deals:edit`.
  - Criar, editar e excluir conta só exigem sessão no handler (a checagem de papel pode estar na RPC, não verificado).
- **Sugestão:** MANTER. Aba de pós-venda fica sujeita à pergunta 12.

### contacts
- **Faz:** lista de contatos, formulário, parser de assinatura de e-mail por IA e fila de "sugestões" geradas a partir dos remetentes da caixa de entrada (aprovar vincula a uma conta, rejeitar, ignorar para sempre). Está no menu.
- **Regras:** `crm_resolve_contact_suggestion` lê o e-mail da sugestão persistida, não do cliente. Mutações via `crm_mutate_contact_atomic`.
- **Tabelas:** account_contacts, contact_suggestions, contact_blacklists.
- **Integrações:** Gemini `parse-signature`, Microsoft Graph (origem das sugestões).
- **Qualidade:**
  - Cerca de 950 linhas, mais o `ContactSuggestionsWidget` (328), que aparece no Inbox e no Dashboard.
  - Handlers só com `requireSessionContext`.
  - `SignatureParserModal` tem comentários de desenvolvimento soltos (linhas 69–74).
- **Sugestão:** FUNDIR com customers (mesma tabela). Manter sugestões de contatos só se o Inbox ficar.

### activities
- **Faz:** lista e calendário de tarefas, modal e painel de "sugestões". Está no menu.
- **Regras:** prioridade low/medium/high/urgent. As sugestões vêm de `crm_activity_recommendations` com a fonte `commercial_rules_v1`, que cobre apenas as regras `past_close_date` e `stagnant_stage`. Aceitar vira atividade e há prazo de expiração.
- **Tabelas:** activities, ai_activity_suggestions, deals, accounts.
- **Integrações:** nenhuma (apesar do rótulo "IA").
- **Qualidade:**
  - Cerca de 1.700 linhas.
  - Todos os papéis veem e apagam todas as atividades da organização, enquanto o pipeline filtra por dono.
  - Colunas camelCase com aspas (`"dueDate"`, `"assignedTo"`).
- **Sugestão:** SIMPLIFICAR. Lista e calendário bastam. Renomear o painel de sugestões ("regras"), pois não é IA.

### contracts
- **Faz:** contratos em texto (tipos service, nda, sales), versão com hash, "aceite interno" e PDF. Está no menu. Também abre pela oportunidade (`ContractBuilder`).
- **Regras:**
  - Edição só em rascunho, com `version_token` (SHA-256).
  - O aceite registra usuário, data e hash. A UI diz que não é assinatura do cliente nem certificado.
  - O tipo declara sent/viewed/declined, mas nenhum fluxo muda a situação além de draft→signed.
- **Tabelas:** contracts (e `service_contracts`, que é outro conceito, em customers).
- **Integrações:** nenhuma (PDF com `@react-pdf/renderer`).
- **Qualidade:** cerca de 700 linhas. Há dois "contratos" (legal e de serviço) e duas telas de assinatura diferentes (contracts e proposals).
- **Sugestão:** SIMPLIFICAR. Decidir se contrato fica como anexo da oportunidade (pergunta 12).

### sales
- **Faz:** abas Dashboard, Pedidos, Parcelas e Comissões. Está no menu. Sobe NF-e (XML ou DANFE PDF), extrai número e boletos, cria parcelas. Tem alertas de risco e conciliação bancária.
- **Regras:**
  - Status do pedido: `pedido_gerado → nf_emitida → entregue → cliente_pagou → distribuidor_pagou → comissao_paga`. Pagamento: pending/paid/partial. Comissão: pending/paid.
  - Anexar NF leva automaticamente a `nf_emitida` (`crm_link_invoice_atomic`).
  - Exclusão só de pedido em rascunho.
  - Alertas (`api/sales/alerts`):
    - `pedido_gerado` há ≥3 dias (alto se >7);
    - `nf_emitida` há ≥5 dias sem entrega;
    - parcela vencida;
    - inatividade ≥10 dias.
  - Criar ou editar exige `deals:edit`.
  - Formulário de pedido Ingram (Excel, no máximo 8 itens) gerado no fechamento (`DistributorOrderService`).
- **Tabelas:** sales_orders, sales_order_items, sales_order_installments, documents, deals, profiles.
- **Integrações:** Gemini para conciliação e análise de alerta (`CRM_ALLOW_EXTERNAL_BANK_RECONCILIATION`, opt-in); `pdf-parse`.
- **Qualidade:**
  - Cerca de 3.900 linhas (`InstallmentsTab` 415, `OrdersTab` 325, `SalesOrderDetails` 309).
  - Erros viram a mesma mensagem genérica, mascarando o motivo.
  - Alertas e conciliação são regras em rotas do front.
  - A aba Comissões duplica o Extrato de metas.
- **Sugestão:** MANTER. Fundir comissões em um só lugar.

### sales-orders
- **Faz:** `permanentRedirect('/sales?tab=orders')`. Fora do menu.
- **Sugestão:** REMOVER.

### products
- **Faz:** catálogo (nome, categoria, subcategoria, marca, descrição, SKU, ícone, mostrar SKU na proposta), com duplicar. Está no menu.
- **Regras:** o catálogo não guarda preço nem custo (isso é por oportunidade). Criar exige nome, marca e SKU, com categoria padrão "Hardware". Na matriz, `manager` **não** tem permissões de produto, mas `vendedor` pode criar, editar e excluir.
- **Tabelas:** products.
- **Integrações:** nenhuma.
- **Qualidade:** cerca de 750 linhas. É um dos módulos mais limpos (validação por lista de campos).
- **Sugestão:** MANTER.

### price-lists
- **Faz:** importa planilha de fornecedor (SKU, nome, categoria, custo) com pré-visualização e confirmação. Alimenta a "referência de custo" na linha de produto. Está no menu.
- **Regras:**
  - Até 500 linhas, moeda BRL ou USD, e pode criar produtos novos (`allowNew`, exige `products:create`).
  - Idempotente por `request_id`. O histórico é imutável.
  - A RPC aceita só `admin` e `vendedor` (`crm_preview_price_list`).
- **Tabelas:** crm_price_list_batches, crm_price_list_items, products.
- **Integrações:** nenhuma.
- **Qualidade:**
  - Cerca de 800 linhas. A página tem 193 linhas de lógica em `page.tsx` com `'use client'`.
  - Cinco ações legadas continuam registradas e só devolvem "desabilitado" (`importPriceListAction`, `saveTemplateAction`, `getTemplateAction`, `deletePriceListAction`).
  - A migration traz o comentário "REVIEW ONLY".
- **Sugestão:** FUNDIR com products como aba "Importar custos". Remover as ações legadas.

### proposals (menu)
- **Faz:** `proposals/page.tsx` é só um estado vazio ("Crie propostas no Pipeline"). Está no menu.
- **Sugestão:** REMOVER do menu.

### proposals (editor e exportação)
- **Faz:** editor de proposta por oportunidade em `/pipeline/proposals/editor/[dealId]`, com seções (capa, visão geral, hardware, software, investimento, diferenciais, confidencialidade, notas), histórico de versões e envio.
- **Regras:**
  - Sempre nasce rascunho, com número sequencial (`get_next_proposal_number`).
  - Ciclo via `crm_update_proposal_lifecycle` (`allow_signature`). Só se exclui rascunho.
  - IA opcional gera resumo e curadoria de especificações.
- **Tabelas:** proposals, proposal_signatures, deal_products, app_settings (cores).
- **Integrações:** Gemini (`proposal`, `specs`), opt-in.
- **Qualidade:**
  - Maior cluster do sistema: cerca de 10.800 linhas, somando front, PDF do back e rotas.
  - **Quatro caminhos de exportação:**
    - PDF no servidor (`@react-pdf`);
    - PDF no cliente (jsPDF + `modern-screenshot`);
    - DOCX (`docx`, 833 linhas);
    - PPTX (`pptxgenjs`).
  - Código morto: `useProposalGenerator`, `useProposalIntelligence`, `ProposalTemplateSelector` e `TemplateCard` (~540 linhas, sem importador).
  - CRUD de proposta duplicado em `api/pipeline.ts` e `api/proposals.ts`. O payload tem nomes duplos (`content`/`content_json`, `products`/`products_json`).
  - Textos e marca "Infodive" fixos nas páginas.
- **Sugestão:** SIMPLIFICAR: um template, um formato (PDF no servidor) e o link público. Dropar DOCX, PPTX e jsPDF salvo necessidade confirmada.

### proposals públicas
- **Faz:** `/proposals/public/[token]` sem login. O cliente vê a proposta e assina (desenhar, digitar ou enviar imagem).
- **Regras:**
  - Token hex de 16 a 32 caracteres (`public-routes.ts`).
  - `sign_proposal` guarda nome, e-mail, empresa, cargo, IP, user-agent e hash do certificado (SHA-256). É idempotente, exige aceite dos termos e só vale se `allow_signature` estiver ligado.
- **Tabelas:** proposals, proposal_signatures.
- **Integrações:** nenhuma.
- **Qualidade:** cerca de 800 linhas (página 293, `SignatureModal` 236, `SignaturePad` 175). **Sem rate limit.** O IP vem de `x-forwarded-for` sem validação.
- **Sugestão:** MANTER. Adicionar limite de tentativas e expiração.

### reports
- **Faz:** filtros (ano, trimestre, vendedor, status, faturamento, busca), KPIs, funil, desempenho por vendedor, previsão de 3 meses, motivos de perda, top 5 produtos e CSV. Está no menu.
- **Regras:**
  - A previsão pondera o valor pela probabilidade, no mês de `expected_close_date`.
  - O funil mostra só a distribuição atual, sem taxa histórica.
  - O ranking de produtos some se algum item ganho estiver sem preço ou quantidade.
  - O CSV neutraliza fórmulas (`reportCsvCell`).
- **Tabelas:** as mesmas do dashboard (`crm_reporting_snapshot` com produtos).
- **Qualidade:**
  - Cerca de 1.000 linhas.
  - Duplica a base de cálculo do dashboard.
  - Cerca de 390 linhas mortas: `charts/ConversionFunnel`, `LossReasonChart`, `ProductAnalysis`, `SalesPerformance` e `RevenueForecast` duplicam `ReportsCharts.tsx` e ninguém os importa.
- **Sugestão:** FUNDIR com dashboard (aba "Análises").

### goals (Metas)
- **Faz:** cinco abas: Metas de vendas, Regras de comissão, Campanhas, Planejamento financeiro (cenários de custo, margem e equipe) e Extrato de comissões. Está no menu.
- **Regras:**
  - Escrever exige `goals:manage` (admin e manager). Vendedor vê só os próprios dados.
  - Comissão (`commissionCalculator.ts`):
    - margem = (preço − custo) × qtd, ×12 se mensal;
    - líquida = margem × (1 − dedução), com **dedução padrão de 21%**;
    - alíquota por categoria (hardware, software, serviços), com taxa "nova" e "base" por cliente;
    - **fallback de 2,0%** se não houver regra.
  - Marcar comissão como paga congela o valor (`crm_commit_commission`, com token de versão).
  - Aplicar um cenário distribui as metas por pesos (`crm_apply_goals_atomic`).
  - As campanhas não entram no cálculo.
- **Tabelas:** profiles (`monthly_goal`, `yearly_goal`, `quarterly_goals`, `commission_rules` em JSON), campaigns (só no fixture), scenarios, deals, deal_products.
- **Integrações:** nenhuma.
- **Qualidade:** cerca de 3.700 linhas. `planningCalculations.ts` (240) está no front. A página não tem gate de papel.
- **Sugestão:** SIMPLIFICAR: manter metas, regra e extrato. Planejamento financeiro e campanhas são candidatos a sair.

### goals-commissions
- **Faz:** redirect permanente para `/goals`. O item "Metas" do menu casa as duas rotas.
- **Sugestão:** REMOVER a rota.

### inbox
- **Faz:** caixa Outlook do usuário (pastas, 30 mensagens por página, leitura em texto, resposta e envio), conexão Office 365 e desconexão. Está no menu.
- **Regras:**
  - Só texto (HTML nunca é renderizado). Envio só de texto, para um destinatário, e a resposta é "aceito, entrega não confirmada".
  - Estado de conexão em cookies. A atualização de sugestões grava remetentes via `crm_ingest_mail_senders`.
  - As rotas de POST exigem origem igual (`requireSameOriginMailRequest`).
- **Tabelas:** contact_suggestions, contact_blacklists. **Nada de e-mail é gravado no banco.**
- **Integrações:** Microsoft Graph.
- **Qualidade:**
  - Cerca de 1.260 linhas.
  - O e-mail não se vincula a oportunidade ou contato.
  - "Desconectar" só limpa cookies, sem revogar na Microsoft.
- **Sugestão:** SIMPLIFICAR. Se o Outlook já resolve, manter só a conexão e as sugestões de contato.

### e-mail (Microsoft Graph)
- **Faz:** `back/src/lib/mail-*.ts` e `api/email/*` (page, message, send, sync, disconnect, connect).
- **Regras:**
  - OAuth pelo provider `azure` do Supabase, com escopo `Mail.Read Mail.Send User.Read offline_access` (`mail-connect.ts`).
  - O callback valida `userId` igual ao da sessão CRM.
  - Os tokens ficam em cookies httpOnly (acesso 1 h, refresh 30 dias). Há um HMAC de vínculo com `SESSION_SECRET` (`mail-binding.ts`).
  - A renovação chama o endpoint `common` da Microsoft com `AZURE_CLIENT_ID` e `AZURE_CLIENT_SECRET`.
  - Cursores de paginação são selados (`mail-cursor.ts`). O caminho Graph é validado por prefixo `/me/`.
- **Qualidade:** cerca de 550 linhas, muitas num estilo compacto sem espaços. Cobertura de teste razoável (`mail-graph`, `mail-binding`, `mail-cursor`).
- **Sugestão:** SIMPLIFICAR junto com o Inbox.

### automations
- **Faz:** receitas prontas (seis), construtor, ativar/pausar, histórico por execução. Está no menu.
- **Regras:**
  - O runtime só aceita gatilhos `deal_created`, `deal_moved`, `time_based` e a ação `create_task` (`crm_mutate_automation`, linha ~2069 da migration).
  - Controle de versão por `revision` (hash). Salvar deixa a regra desligada. Evita tarefa duplicada se a anterior do mesmo fluxo está pendente.
  - O disparo por tempo precisa de um script externo (`back/scripts/crm-scheduled-automations.mjs`). **Não encontrei cron em `vercel.json` nem nos workflows** (não verificado se roda em produção).
- **Tabelas:** automations, automation_logs (só no fixture), email_templates, activities.
- **Integrações:** nenhuma.
- **Qualidade:**
  - Cerca de 1.560 linhas.
  - `contracts/automation.ts` declara 10 gatilhos e 7 ações (enviar e-mail, notificar, mover, atribuir…) que não existem no runtime. `automation-presentation.ts` traz rótulos para eles.
  - `getTemplates` e `email_templates` não têm tela.
  - `parseDraftIntent` finge interpretar texto, mas só copia o prompt.
- **Sugestão:** SIMPLIFICAR. Reduzir os tipos ao que roda hoje. Confirmar com o dono se "criar tarefa" justifica o módulo.

### service-desk
- **Faz:** tickets (lista e detalhe), criação por conta e contrato, comentários, apontamento de horas, anexos privados e base de conhecimento. Está no menu.
- **Regras:**
  - Status: new, open, in_progress, waiting_customer, waiting_third_party, resolved, closed (tabela de transições).
  - SLA por calendário e versão de regra, com marcos first_response, update e resolution, e pausas.
  - Escalonamento por script (`crm-service-desk-escalations.mjs`).
  - Acesso: `service_desk:access` (admin, manager, support; vendedor fora). Reconhecer escalonamento: admin e manager.
- **Tabelas:** schema próprio `service_desk` (17 tabelas) e service_contracts.
- **Integrações:** nenhuma.
- **Qualidade:**
  - Cerca de 1.500 linhas de TS e mais de 1.100 de SQL.
  - Código coerente e testado (workflow de CI próprio), mas é um produto à parte, sem ligação com oportunidade ou pedido.
  - Escalonamento depende de agendador externo (não verificado).
- **Sugestão:** REMOVER do MVP. Se o suporte da Infodive usa de fato, separar como produto próprio.

### integrations
- **Faz:** abas Integrações (cartão Microsoft 365 e "registros de outros provedores") e API/Webhooks. Está no menu.
- **Regras:**
  - Só permite marcar registro como desconectado.
  - **Criar chave de API sempre lança erro** ("Emissão indisponível: nenhum endpoint de API foi habilitado"). Não há endpoint público.
  - Webhook só nasce pausado, e **não há dispatcher** (nenhum código de envio).
  - Ações administrativas gravam intenção de auditoria (`requireAuditedAdminAction`).
- **Tabelas:** integrations, api_keys, webhooks.
- **Qualidade:** cerca de 400 linhas, praticamente estrutura vazia. Duplica o botão "Conectar Office 365" do Inbox.
- **Sugestão:** REMOVER. A conexão Microsoft fica no Inbox.

### settings
- **Faz:** sete abas: Geral, Identidade, Perfil, Funil, Equipe, Segurança, Auditoria. Está no menu.
- **Regras:**
  - Convite por link: o token é o UUID da linha de `invitations`, o cadastro exige e-mail confirmado e login com o mesmo token. Papéis `admin`, `manager`, `vendedor`, `support`.
  - Arquivar usuário transfere oportunidades para um novo dono (`crm_archive_user_atomic`).
  - Auditoria exige `audit:view`. O funil só reordena.
  - O tema vem de duas camadas (usuário e organização).
- **Tabelas:** profiles, invitations, app_settings, pipeline_stages, audit_logs.
- **Qualidade:**
  - Cerca de 1.500 linhas no front e 800 no back.
  - Botão "Alterar Logo" sem ação.
  - A aba Segurança é só texto ("indisponível").
  - "Último acesso" mostra `updated_at`, que não é login.
  - Usuários têm dois caminhos de leitura e de atualização (`getUsers`/`getUserProfiles`, `updateUserProfile`/`updateUserAction`).
  - Geral e Identidade salvam o mesmo objeto de organização.
  - `sales` na UI vs `vendedor` no banco, com tradução em vários pontos.
- **Sugestão:** SIMPLIFICAR. Equipe, Funil, Auditoria e dados da empresa ficam. Segurança e logo saem até existirem de verdade.

### portal (sala do cliente)
- **Faz:** `/portal/[token]`, somente leitura: título, empresa, previsão, valor, produtos e contato do responsável. O link é gerado no card financeiro da oportunidade.
- **Regras:** token hex de 32 caracteres. `get_deal_room_by_token` roda como RPC com service role. Mostra "expirou ou inválido", mas a política de expiração não foi verificada.
- **Tabelas:** deal_rooms.
- **Qualidade:** cerca de 400 linhas. Sem interação (nem aprovar, nem comentar). **Sem rate limit.**
- **Sugestão:** FUNDIR com a proposta pública (um único link do cliente).

### gamification
- **Faz:** nada visível. Existe `getLeaderboard`, o cliente `api-clients/gamification.ts` e a rota `/api/crm/gamification`, sem nenhuma tela chamando.
- **Tabelas:** user_scores, user_badges, gamification_badges. **Nenhuma migration do repo cria essas tabelas.** O gatilho `handle_deal_won_gamification` só aparece em migrations que o revogam.
- **Qualidade:** cerca de 130 linhas de código morto.
- **Sugestão:** REMOVER.

### omnichannel
- **Faz:** aba "Comunicações" da oportunidade, com filtros WhatsApp/e-mail.
- **Qualidade:** `SmartTimeline.tsx` (207 linhas) é **mock**: três mensagens fixas ("Leandro Silveira", "Marcos (CTO)", "Proposta Lenovo ISG") e "enviar" só acrescenta ao estado local. As tabelas `omnichannel_*` existem só nos tipos. Não há integração com WhatsApp.
- **Sugestão:** REMOVER.

### handover
- **Faz:** botão "Passagem técnica" na oportunidade ganha, com checklist de cinco itens (licenças, hardware, credenciais, onboarding, documentação) e termo de aceite em PDF (jsPDF).
- **Regras:** status pending, in_progress ou completed; vira completed sozinho quando todos os itens estão marcados.
- **Tabelas:** project_handovers (sem migration no repo).
- **Qualidade:**
  - Cerca de 330 linhas.
  - Os handlers usam só `requireSessionContext`, até para criar.
  - `technical_lead_id` existe no banco, mas a UI nunca o preenche.
  - `createHandover` não valida que a oportunidade é da organização.
- **Sugestão:** FUNDIR com pedidos/pós-venda ou virar modelo de tarefas nas automações.

### assistente de IA (Gemini)
- **Faz:**
  - Chat no ícone do topo (`/api/assistant`), que recebe só métricas agregadas.
  - Nove rotas `/api/gemini/*`: `analyze-deal`, `enrich`, `extract`, `models`, `parse-company`, `parse-signature`, `proposal`, `specs` e `suggest-activities`.
- **Regras** (`external-ai-policy.ts`):
  - Tudo é opt-in por ambiente: `CRM_ALLOW_EXTERNAL_AI_FEATURES` (lista), `CRM_ALLOW_EXTERNAL_DEAL_ANALYSIS`, `CRM_ALLOW_EXTERNAL_BANK_RECONCILIATION`.
  - Um modelo fixo (`CRM_GEMINI_MODEL`), sem fallback ou retry. Limites de texto, mídia e tokens por recurso, resposta JSON validada.
  - O chat exige `confirmExternal`. A análise de oportunidade grava saúde e tendência na oportunidade (`crm_commit_deal_analysis`).
- **Integrações:** Gemini (REST direto).
- **Qualidade:**
  - Cerca de 2.300 linhas.
  - `models` não tem chamador.
  - `generateFollowUpEmail` (`AIEmailDrafter`) é modelo de texto local, não IA. `suggest-activities` não chama IA.
  - O `package.json` lista duas SDKs Google (`@google/genai`, `@google/generative-ai`) sem nenhum import.
  - Qualquer papel autenticado pode chamar (só `requireSessionContext`).
- **Sugestão:** SIMPLIFICAR. Candidatos a ficar: extração de itens de cotação e leitura de CNPJ. O resto sai.

### login/auth (inclui Microsoft)
- **Faz:** `/login` com e-mail e senha (Supabase `signInWithPassword`). Cadastro só com convite.
- **Regras:**
  - Sessão Iron Session (`crm_iron_session`, httpOnly, sameSite lax).
  - Cada requisição relê `profiles` (ativo e com organização) em `requireSessionContext`.
  - O convite só é resgatado se o perfil estiver ativo e sem organização.
  - **Não existe login com Microsoft.** O Azure serve só para a caixa de e-mail.
- **Tabelas:** profiles, invitations.
- **Qualidade:**
  - Cerca de 950 linhas.
  - O JWT do Supabase vai para o cookie `crm_access_token` (7 dias), e o middleware o copia para `X-Supabase-Token`, **que nenhum código lê**.
  - O logout destrói a sessão e apaga cookies, sem `signOut` no Supabase.
  - Senha mínima de 6 caracteres. Sem rate limit.
- **Sugestão:** MANTER. Remover o cookie e o header mortos.

### design-preview e debug
- **Faz:** `/design-preview` é um catálogo estático do design system (111 linhas, exige login, fora do menu). `/debug` redireciona para `/api/health`, que só admin com `audit:view` acessa.
- **Sugestão:** REMOVER ambos. O health fica como rota.

## Duplicações e sobreposições
- **sales × sales-orders:** `sales-orders` é só redirect. Mas há dois caminhos para criar pedido: fechamento da oportunidade (por distribuidor) e `createSalesOrder` manual na aba Pedidos.
- **goals × goals-commissions:** a rota extra é redirect. O problema real é outro: há **duas fontes de "comissão paga"**. `sales_orders.commission_status` (aba Comissões de Vendas, permissão `deals:edit`) e `deals.commission_status` (Extrato de Metas, `goals:manage`, com valor congelado). Podem divergir.
- **inbox × email × omnichannel:** Inbox é real (Graph), omnichannel é mock e "Comunicações" na oportunidade não mostra e-mail real. O botão de conectar existe em três lugares (Inbox, Integrações, `settings/ConnectEmailButton`), e as rotas se dividem em `/api/email/*` e `/api/emails/connect`.
- **contacts × customers:** a mesma tabela `account_contacts` é editada em Contatos, no formulário da empresa, na aba Clientes da oportunidade e no widget de sugestões. A oportunidade ainda guarda papéis e notas de contato em colunas próprias e em `custom_fields.stakeholders`.
- **dashboard × reports × sales/DashboardTab × cabeçalho do pipeline:** quatro lugares calculam KPIs. Os trimestres usam critérios diferentes (`expected_close_date` no pipeline, `won_at`/`lost_at` nos relatórios).
- **Propostas:** CRUD duplicado em `pipeline.ts` e `proposals.ts`; quatro formatos de exportação; menu vazio. Contrato, proposta e contrato de serviço são três "documentos comerciais" distintos.
- **Valor da oportunidade:** `calculateDealValue` (opcionais, recorrência) vs fechamento SQL (Σ qtd × preço) vs `computeProductFinancialMetrics` (sem recorrência). Três definições.
- **"IA" sem IA:** painel de sugestões da atividade, widget `ai_actions`, `AIEmailDrafter` e `parseDraftIntent`.
- **Upload de documentos:** o mesmo bloco copiado em `pipeline.ts`, `customers.ts` e `sales.ts`.
- **Configurações:** marca em `app_settings` e tema em `ThemeService`; Geral e Identidade salvam o mesmo objeto.

## Más práticas transversais encontradas

**Arquitetura**
- O `front` importa `@crm/back/...` direto em páginas e rotas. Não há fronteira de serviço, só uma pasta.
- Cerca de 25 arquivos de `front/src/types` e `front/src/lib` são re-exports de uma linha (ex.: `lib/gemini.ts`).
- Regra de negócio em rota do front: `api/sales/alerts`, `api/sales/reconcile`, `api/proposals/public`, `api/gemini/analyze-deal`, `api/email/sync` (usam `createAdminClient` direto).
- Contratos de erro misturados: `throw`, `{success,error}` e listas vazias silenciosas (`getAccounts` devolve `[]` em erro, e a tela parece vazia). Vendas troca todo erro por uma frase genérica.
- Duas consultas de `profiles` por mutação (`requireSessionContext` + `requirePermission`).
- Dependências sem uso: `@google/genai`, `@google/generative-ai`, `zustand`, `@tanstack/react-query`, `@supabase/ssr` e `@supabase/supabase-js` no front. Há dois pacotes de Excel (`xlsx` e `exceljs`) e duas libs de drag-and-drop. O `xlsx` 0.18.5 tem vulnerabilidades conhecidas no npm (não verificado neste repo).
- Arquivos inteiros no estilo compacto, sem espaços (`AutomationService`, `mail-graph`, `service-desk-client`), ao lado de código formatado.
- Cerca de 25 dos 49 testes do front são de governança do design system. O README do design system cita PR e baseline: processo pesado para um produto enxuto.

**Banco e migrations**
- As migrations **não reproduzem o schema**. `leads`, `automations`, `automation_logs`, `campaigns`, `documents`, `email_templates`, `deal_quotes` e `proposal_versions` só existem em `test/fixtures/sql/QA_SUPABASE_COMMERCIAL_SCHEMA.sql`. `project_handovers`, `omnichannel_*`, `user_scores`, `gamification_badges`, `purchase_orders` e `organization_settings` não são criadas em lugar nenhum do repo.
- Histórico de remendos: `20240129000005_disable_rls.sql` ("EMERGENCY", desliga RLS em 5 tabelas), `emergency_rls_patch`, `emergency_repair_documents`, `surgical_schema_correction`, `definitive_tenant_isolation_retry`, e `add_catalog_description` seguida de `remove_catalog_description`.
- Duas migrations com a mesma versão `20240129000060`.
- Migration única de 3.222 linhas; `get_proposal_by_public_token` redefinida três vezes.
- `20261202040317_crm_supplier_price_lists.sql` começa com "REVIEW ONLY" dentro da pasta de migrations aplicáveis.
- Regra de negócio dividida entre SQL e TS, com divergência (valor do pedido, ver acima).
- Colunas camelCase com aspas em `activities`.
- Tipos gerados (`contracts/database.ts`, 3.114 linhas) misturados com contratos escritos à mão.

**Segurança**
- Nenhum rate limit no repositório (login, cadastro, proposta pública, assinatura, portal).
- Autorização irregular: muitos handlers de escrita só chamam `requireSessionContext` (contacts, activities, accounts, handover, criar e excluir proposta, contratos). A checagem pode estar nas RPCs SQL, não verificado em todas. `clients:view_all` e `deals:edit` são usadas para escrever em ativos e documentos de conta.
- Isolamento por tenant depende de `.eq('organization_id')` em cada query, porque `service_role` ignora RLS (`lib/supabase/admin.ts`).
- Mass assignment em `LeadService.createLead`.
- O menu não filtra por papel (`Sidebar` não usa permissões) e `PermissionGate` nunca é usado. O usuário `support` vê Metas, Integrações e Configurações e só descobre o bloqueio no servidor.
- Só as rotas de e-mail checam `Origin`. O RPC genérico confia em `SameSite=lax`.
- Senha mínima de 6; token de convite é o UUID da linha.
- Segredos: não encontrei valores no código. As variáveis aparecem só por nome (`SESSION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`). Não abri arquivos `.env`.

**Login Microsoft**
- Não há SSO. O Azure é usado apenas para e-mail.
- Dois caminhos de token: OAuth via Supabase (callback `/auth/callback`) e renovação direta em `login.microsoftonline.com/common` com `AZURE_CLIENT_*`. O mesmo app Azure precisa estar configurado nos dois lugares.
- Tokens vivem em cookies do navegador (refresh por 30 dias), não no banco. Não há sincronização em segundo plano, e trocar de navegador exige reconectar.
- Desconectar não revoga a autorização na Microsoft (a UI avisa).
- O escopo `Mail.Send` dá permissão de envio ao CRM.

**Front**
- Botões sem ação: "Alterar Logo" (`settings/client-page.tsx`) e `onEnrichSubmit` vazio em leads. O sino de notificações está desabilitado.
- Lista de leads sem refresh após mutação. Exclusão com `confirm()` nativo.
- `price-lists/page.tsx` e `proposals/page.tsx` sem separação servidor/cliente.
- Regra de negócio em componentes (probabilidades de etapa, `computePipelineMetrics`, `planningCalculations`, margem com fallback ×1,5).
- Marca e textos "Infodive", e o formulário Ingram, fixos no código, apesar do modelo multiempresa.
- Código morto: gamification, SmartTimeline (mock), `PermissionGate`, `/api/gemini/models`, gráficos duplicados, `useProposalGenerator` e afins.

## Perguntas para o dono
1. O produto é só da Infodive ou multiempresa? Isso define se `organization_id`, convites e tema por organização continuam.
2. O Service Desk é usado hoje? Ficamos sem ele no MVP ou o separamos como produto próprio?
3. O e-mail precisa estar dentro do CRM, ou basta o Outlook e as sugestões de contato?
4. Quais usos de IA geram valor real (extração de itens, CNPJ, análise de oportunidade)? Há contrato e política de dados (LGPD) para enviar dados de clientes ao Gemini?
5. Qual é o formato de proposta final? Precisa de DOCX e PPTX, ou PDF e link público bastam? A assinatura online é obrigatória?
6. O portal do cliente deve existir separado da proposta pública?
7. Qual é a fonte da verdade da comissão: pedido ou oportunidade? Dedução de 21% e taxa de 2% são regras reais? Campanhas devem afetar a comissão?
8. Itens opcionais e recorrentes (mensal ×12) devem entrar no total do pedido? Hoje o fechamento os ignora.
9. Papéis: o gerente deve editar produtos? Vendedor pode excluir produtos? Vendedor deve ver leads e atividades de todos? O que o `support` pode ver?
10. O Planejamento financeiro (cenários, custos, headcount) é parte do CRM?
11. O formulário de distribuidor é só Ingram (8 itens)? Há outros distribuidores?
12. Pós-venda (ativos, contratos de serviço) e contratos legais continuam? Contrato é anexo da oportunidade ou módulo?
13. As etapas do funil e as probabilidades devem ser configuráveis de verdade?
14. Quais automações além de "criar tarefa" são necessárias? Existe agendador em produção para as automações por tempo e para os escalonamentos?
15. Alguma integração externa (API, webhook) está em uso real? Se não, removemos?
16. Gamification, omnichannel e handover: confirma a remoção?
17. As migrations devem ser refeitas como baseline limpa? Isso exige decidir o que fazer com os dados de produção.
18. Quer login com Microsoft (SSO) para a equipe, além do e-mail?
