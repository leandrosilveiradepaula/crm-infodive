# Conciliação: inventário x PRD x backlog da release 2

Data: 2026-12-07. Insumo: `inventario-funcionalidades.md`. Comparado com `prd.md` e `backlog-release-2.md`.

Ignorado de propósito (adiado ou removido por decisão do dono): IA inteira, Service Desk, omnichannel, gamificação, integrações/API/webhooks, contratos legais, pós-venda, automação por tempo, cálculo por IA na importação/CNPJ.

Convenções: "Origem" é a seção do inventário. "Encaixe" sugere o FR/NFR existente a ajustar ou um item novo. Itens marcados (inferência) não estão escritos no inventário. Saem de combinar o inventário com as decisões do PRD.

Total: 46 lacunas. Alta: 7. Média: 26. Baixa: 13.

---

## Severidade ALTA

### L-01. Nenhuma salvaguarda de regressão para o "coração" que não pode quebrar
- Origem: Panorama técnico; pipeline (Regras); goals (Regras); Duplicações ("Valor da oportunidade").
- Falta no PRD: o PRD diz que a regra "já funciona" e manda preservá-la. O NFR-11 pede testes de comportamento, mas não exige capturar o comportamento ATUAL antes de refatorar. Valor da oportunidade, preço por margem, fechamento, total do Pedido e comissão têm três definições de valor e regra dividida entre SQL e TS. Sem "golden tests" ou comparação com dados reais, a unificação (FR-15, FR-29) pode mudar valores sem ninguém notar. O SM-3 só compara os números entre telas. Não compara com o que o sistema calcula hoje.
- Severidade: alta.
- Encaixe: novo NFR (testes de caracterização). Antes de mexer em FR-11, FR-13, FR-15 e FR-29, congelar as saídas atuais com casos reais. Recalcular os Pedidos e comissões existentes e listar as diferenças. Complementa o NFR-11 e o SM-3.

### L-02. FR-13 muda o total do Pedido, e isso contradiz "preservar o fechamento"
- Origem: pipeline (Regras, "Divergência"); Duplicações ("Valor da oportunidade").
- Falta no PRD: hoje o SQL do fechamento gera Pedido com Σ qtd × preço. Ele ignora opcionais e recorrência. O FR-13 manda o Pedido usar o FR-15, que preserva o funil (não opcionais, mensal ×12). Aplicado, o total do Pedido muda. Isso muda parcelas, NF, formulário Ingram e a base da comissão. O P2 pergunta ao dono, mas não define o comportamento enquanto não há resposta. O texto diz "preservar" e "unificar" ao mesmo tempo.
- Severidade: alta.
- Encaixe: FR-13 e FR-15. Definir o padrão provisório, por exemplo "Pedido continua Σ qtd × preço; item opcional e recorrência ×12 só entram após a resposta do P2". Exigir que o fechamento mostre ao Vendedor a diferença entre o valor da oportunidade e o do Pedido. Registrar no P2 que o impacto é no Pedido, e não só no painel.

### L-03. Onde mora a "fonte única": SQL ou TS?
- Origem: Panorama técnico; Más práticas (Banco: "regra dividida entre SQL e TS"); pipeline (Divergência).
- Falta no PRD: as regras críticas (fechamento, conversão, comissão, `crm_commit_commission`, aplicar metas) são funções SQL `crm_*_atomic`. Elas precisam ser atômicas. O NFR-10 e o FR-15 dizem "uma regra no back, em TS". Se o TS calcular e o SQL recalcular, a divergência volta. O PRD não decide qual é a fonte nem como a outra camada a consome.
- Severidade: alta.
- Encaixe: NFR-10 (acrescentar a decisão: a fonte é a função SQL e o TS a chama, ou o TS calcula e passa o valor ao SQL). Registrar como decisão para a etapa de arquitetura.

### L-04. Arquivar usuário transfere oportunidades, mas a comissão segue "o dono da oportunidade"
- Origem: settings (Regras: `crm_archive_user_atomic`); goals (Regras).
- Falta no PRD: o FR-4 transfere Leads e Oportunidades abertas ao novo dono. O FR-29 calcula a comissão pelas regras do dono da Oportunidade. Se a transferência incluir oportunidades ganhas com comissão pendente, a comissão passa para outra pessoa ou usa as alíquotas dela. (inferência sobre o alcance da transferência. O inventário não diz se oportunidades ganhas entram.)
- Severidade: alta.
- Encaixe: FR-4 e FR-29. Dizer que Oportunidades ganhas e comissões pendentes não mudam de beneficiário. Guardar o beneficiário da comissão no Pedido, ou congelar as regras do dono na hora do ganho. Teste: arquivar vendedor com comissão pendente.

### L-05. Duas fontes de "comissão paga": falta migrar o histórico
- Origem: Duplicações (goals x goals-commissions); sales (Qualidade); goals (Regras: `crm_commit_commission`).
- Falta no PRD: o FR-29 cria um único registro de "paga" por Pedido. Hoje existem `deals.commission_status` (Extrato de Metas, valor congelado) e `sales_orders.commission_status` (aba Comissões). Podem divergir. Nada diz como converter o que já foi pago ou congelado ao nível da oportunidade para o nível do Pedido. Uma oportunidade pode gerar vários Pedidos. O valor congelado precisa ser repartido sem alterar o total. Sem isso há risco de pagar duas vezes ou perder o histórico. O NFR-9 não cobre esse caso.
- Severidade: alta.
- Encaixe: FR-29 e NFR-9. Exigir script de migração com reconciliação (soma por oportunidade antes e depois), relatório de divergências e desfazer. Também decidir qual das duas fontes vence quando divergirem hoje.

### L-06. Renomear os papéis exige migrar dados e funções SQL, não só a matriz TS
- Origem: Papéis; price-lists (Regras: "a RPC aceita só admin e vendedor"); settings (Regras; Qualidade: "sales" vs "vendedor"); Segurança (checagem nas RPCs).
- Falta no PRD: o FR-3 fala de uma matriz única no back. O inventário mostra checagens de papel dentro das RPCs SQL, por exemplo `crm_preview_price_list` com `admin` e `vendedor`. Operações é papel novo e não tem `deals:edit`, permissão que hoje libera criar e editar Pedido, NF e parcelas. Faltam: migração de `profiles.role` (manager vira admin; o que fazer com usuários `support`), revisão das funções SQL e políticas RLS que citam papéis, e o fim do alias `sales`/`vendedor` na UI. O NFR-9 não cobre migração de papéis.
- Severidade: alta.
- Encaixe: FR-3 e FR-4 (critério de aceite), NFR-2 e NFR-9. Teste por função `crm_*_atomic`: cada papel novo, permitido e negado.

### L-07. Migração das identidades existentes para o login Microsoft
- Origem: login/auth (Regras; "Não existe login com Microsoft"); settings (convite); Login Microsoft (dois caminhos de token).
- Falta no PRD: hoje os 6 usuários existem como contas Supabase com e-mail e senha, e `profiles` está ligado a elas. O FR-1 e o FR-4 falam em "vincular ao e-mail Microsoft". Faltam: como ligar a identidade Microsoft ao perfil existente sem criar usuário novo (isso quebraria dono de oportunidade, metas e regras de comissão); vincular por identificador imutável do tenant e do usuário e não só pelo e-mail; o destino da tabela `invitations` e das regras do PR #238 (e-mail confirmado, convite só para perfil ativo sem organização, token = UUID da linha). (inferência: o risco de perder o vínculo depende de como o Supabase liga identidades.)
- Severidade: alta.
- Encaixe: FR-1 e FR-4 (aceite: os 6 usuários entram e mantêm seus dados). Acrescentar o passo ao §8.3, item 3.

---

## Severidade MÉDIA

### L-08. Regras do valor da oportunidade que o FR-15 não lista
- Origem: pipeline (Regras, `dealCalculations.ts`).
- Falta no PRD: o FR-15 descreve só "não opcionais, mensal ×12". Faltam duas regras: os itens filhos de pacote somam com o pai, e, se o total der zero, usa-se o cenário opcional mais caro. Quem implementar pela descrição do PRD perde essas regras.
- Severidade: média.
- Encaixe: FR-15 (listar as regras atuais em critérios de aceite) e L-01.

### L-09. Fórmula do preço e limite da margem
- Origem: pipeline (Regras, `productFinancialCalculations.ts`).
- Falta no PRD: o FR-11 diz "calculado do custo e da margem". O código usa margem sobre o preço: preço = custo/(1−margem%). Isso não é markup. Também faltam o limite (margem ≥ ~100% não é válida) e o que o sistema mostra nesse caso. O PRD só retira o fallback ×1,5.
- Severidade: média.
- Encaixe: FR-11 (fórmula e validação explícitas).

### L-10. Moeda USD sem regra de câmbio
- Origem: pipeline (Regras: USD, `present_in_usd`); price-lists (BRL ou USD).
- Falta no PRD: o FR-11 e o FR-34 aceitam BRL e USD. Nenhum diz como somar itens em moedas diferentes no valor da oportunidade, no Pedido, no painel e na comissão. Também não diz de onde vem a taxa nem se ela fica congelada no ganho. O inventário não descreve isso. Lacuna do próprio inventário.
- Severidade: média.
- Encaixe: FR-11 e FR-15, mais [FALTA: regra de câmbio]. Adicionar à lista de perguntas ao dono.

### L-11. Comissão: o PRD descreve o fallback de 2% como "mínimo", e é outra coisa
- Origem: goals (Regras, `commissionCalculator.ts`).
- Falta no PRD: o inventário diz "fallback de 2,0% se não houver regra". O FR-27 e o P1 falam em "mínimo de 2%". Um piso e um fallback dão resultados diferentes. Faltam também: margem = (preço − custo) × qtd, ×12 se mensal; líquida = margem × (1 − dedução); as regras ficam em `profiles.commission_rules` (JSON por usuário), mas o FR-27 fala em regra configurada pelo Admin sem dizer se é por Vendedor ou global; como a Conta é classificada como "nova" ou "base" (não está no Glossário); versão da regra no `crm_commit_commission`.
- Severidade: média.
- Encaixe: FR-27, FR-29 e P1 (corrigir a palavra, listar a fórmula atual como critério de aceite, definir onde a classificação nova/base fica). Ligar a L-01.

### L-12. Comissão prevista na oportunidade sem requisito
- Origem: pipeline (Qualidade: comissão "garantida"); UJ-1 do PRD.
- Falta no PRD: a UJ-1 diz que o sistema "mostra a comissão prevista" ao ganhar. O FR-29 só calcula a comissão por Pedido. A comissão "garantida" mostrada no funil hoje usa as regras de quem está logado. O PRD corrige a causa, mas não tem FR para a exibição na oportunidade nem no cabeçalho do funil.
- Severidade: média.
- Encaixe: novo FR curto em §4.4/§4.7 ou critério no FR-29 (a prévia usa o mesmo cálculo e as regras do dono).

### L-13. Quem marca a comissão como paga, e quando ela é elegível
- Origem: sales (Regras: ciclo `…cliente_pagou → distribuidor_pagou → comissao_paga`); goals (Regras: `goals:manage`).
- Falta no PRD: contradição interna. A tabela de papéis (§2) dá a Operações "marcação de comissão paga". A UJ-3 e o FR-27/FR-28 colocam o Admin como quem marca. O FR-3 reserva ao Admin as regras de comissão. Hoje marcar paga exige `goals:manage` no extrato e `deals:edit` na aba de Vendas. Também falta a condição de elegibilidade: a comissão só vale depois de qual status do Pedido? (o P1 pergunta "quem é elegível", mas só em aberto.)
- Severidade: média.
- Encaixe: FR-28, FR-29, §2 e FR-3. Escolher um papel e uma condição de status.

### L-14. Critério único de período, probabilidades e fuso
- Origem: dashboard (Regras: trimestre por `won_at`/`lost_at`/`expected_close_date`, fuso America/Sao_Paulo); pipeline (Qualidade: filtro só por `expected_close_date`; probabilidades 30/50/75/100/0 no componente); Duplicações (dashboard x reports x pipeline).
- Falta no PRD: o FR-10 cria o filtro de período e o FR-30 usa as fontes únicas FR-15 e FR-29. Nenhum define qual data decide o trimestre, nem o fuso. Hoje funil e relatórios discordam. As probabilidades e `computePipelineMetrics` estão no componente, e o NFR-10 não os lista. A previsão ponderada depende da probabilidade.
- Severidade: média.
- Encaixe: FR-10, FR-30 e NFR-10 (acrescentar "critério de período" e "probabilidade por etapa" à lista). SM-3 pode incluir a comparação de trimestre.

### L-15. Definições dos indicadores do painel não foram carregadas
- Origem: dashboard (Regras); reports (Regras, Qualidade).
- Falta no PRD: o FR-30 lista nomes de indicadores. Faltam as regras existentes: taxa de ganho = ganhos/(ganhos+perdidos); score de saúde (heurística com pesos 0,4/0,3/0,3); previsão ponderada pela probabilidade no mês de `expected_close_date`; teto de 5.000 oportunidades no snapshot, que trunca em silêncio; ranking de produtos que some se um item ganho estiver sem preço ou quantidade. O PRD também não diz se o score de saúde fica (o inventário diz "cinco widgets bastam").
- Severidade: média.
- Encaixe: FR-30 (lista de indicadores com fórmula e decisão manter/sair) e NFR-12 (limite visível, não silencioso).

### L-16. Fechamento: atomicidade, idempotência, exclusão e reabertura
- Origem: pipeline (Regras: `crm_close_deal_atomic`, `crm_delete_empty_record`); sales (exclusão só de rascunho).
- Falta no PRD: o FR-13 não exige que o ganho seja atômico e idempotente (clique duplo não pode gerar Pedidos repetidos). Só o FR-9 (conversão de lead) tem essa cláusula. Também faltam: exclusão de Oportunidade só enquanto "vazia"; o que acontece ao reabrir uma Oportunidade ganha ou perdida, ou ao cancelar um Pedido com comissão paga (o inventário não trata disso, e o PRD também não: [FALTA: regra de reabertura e cancelamento]).
- Severidade: média.
- Encaixe: FR-13 e FR-14 (critérios) e uma pergunta nova ao dono.

### L-17. Proposta assinada: imutabilidade e exclusão
- Origem: proposals (editor: "só se exclui rascunho"; ciclo `crm_update_proposal_lifecycle`); proposals públicas (`sign_proposal`).
- Falta no PRD: o FR-16 e o FR-18 criam versões e assinatura. Não dizem o que acontece se o Vendedor editar depois da assinatura. A proposta assinada é Evidência de fechamento, e o hash precisa continuar valendo. Também falta "só se exclui rascunho".
- Severidade: média.
- Encaixe: FR-16 e FR-18 (proposta enviada ou assinada é imutável; mudança gera nova versão e novo link; exclusão só de rascunho).

### L-18. O que o link público expõe, entropia do token e portais antigos
- Origem: portal (Regras, Qualidade); proposals públicas (Regras: token hex de 16 a 32 caracteres).
- Falta no PRD: o FR-19 funde o portal ao link, mas não lista os campos visíveis ao cliente. O portal hoje mostra valor e produtos. Nenhum custo, margem ou comissão pode aparecer. Não há exigência de tamanho mínimo do token (16 hex = 64 bits). Links de portal já entregues a clientes (`deal_rooms`) continuam ativos? A política de expiração do portal "não foi verificada".
- Severidade: média.
- Encaixe: FR-18 e FR-19 (lista de campos, token mínimo de 128 bits) e NFR-3. Desativar os tokens antigos do portal.

### L-19. Documentos e evidência de fechamento
- Origem: Duplicações ("Upload de documentos" copiado em 3 arquivos); customers (Qualidade: upload com `deals:edit`); Más práticas de banco (`documents` só no fixture); pipeline (aba Documentos).
- Falta no PRD: o FR-13 exige Evidência (e-mail "de acordo", PO ou proposta assinada), mas nada diz como anexá-la. Faltam: um único fluxo de upload; tipos e tamanho aceitos; armazenamento privado com acesso temporário; permissão de escrita correta (hoje `deals:edit` e `clients:view_all` servem de permissão de documento); a tabela `documents` nas migrations.
- Severidade: média.
- Encaixe: FR-5, FR-13 e NFR-2/NFR-7 (ou um novo FR "Documentos").

### L-20. Ciclo do Pedido: transições e o pagamento ao distribuidor
- Origem: sales (Regras: status `pedido_gerado … comissao_paga`, `crm_link_invoice_atomic`).
- Falta no PRD: o FR-20 lista os estados. Não define as transições permitidas (pular estados, voltar) nem se `cliente_pagou` deriva das Parcelas ou é manual. O Glossário define Parcela só como valor a receber do cliente. O estado `distribuidor_pagou` não tem FR para registrar o pagamento ao distribuidor.
- Severidade: média.
- Encaixe: FR-20 e FR-23.

### L-21. Conciliação bancária: o PRD diz que "sai do front" e não a cobre
- Origem: sales (Resumo, Integrações, Qualidade: "alertas e conciliação são regras em rotas do front"); Backlog (IA inclui conciliação bancária).
- Falta no PRD: o mapa (§4.0) diz que a conciliação sai do front, e o backlog a lista dentro de IA. Não há FR. Não está claro se existe uma conciliação sem IA hoje que Operações usa. Ou some em silêncio, ou é trabalho que o PRD não prevê.
- Severidade: média.
- Encaixe: confirmar com o dono, depois FR-23 (conciliação manual) ou adicionar ao backlog como item próprio.

### L-22. Regras das automações que existem e não estão no FR-37
- Origem: automations (Regras, Qualidade).
- Falta no PRD: o FR-37 diz "ao criar ou mover, criar Atividade". Faltam as regras atuais: não duplicar tarefa se a anterior do mesmo fluxo está pendente (o mapa §4.0 diz preservar, o FR não o diz); salvar deixa a regra desligada; controle de versão por `revision`; histórico por execução (`automation_logs`, só no fixture); quem pode criar e ativar. As receitas prontas (seis) precisam ser revisadas, porque parte pode depender de tempo.
- Severidade: média.
- Encaixe: FR-37 e NFR-7 (tabelas).

### L-23. Auditoria: precisa ser transacional e imutável
- Origem: settings (Regras: auditoria `audit:view`); integrations (`requireAuditedAdminAction`); histórico git (#238 "auditoria transacional").
- Falta no PRD: o FR-38 lista os eventos e quem consulta. Não preserva a regra recém-entregue de gravar a auditoria na mesma transação da ação. Também não diz que o log não pode ser editado nem apagado, nem por Admin.
- Severidade: média.
- Encaixe: FR-38.

### L-24. Usuário arquivado com sessão aberta
- Origem: login/auth (Regras: `requireSessionContext` relê `profiles` a cada requisição).
- Falta no PRD: o FR-1 recusa o login do arquivado, mas não diz que a sessão ativa dele cai na hora. Hoje isso é garantido porque cada requisição relê o perfil. Ao trocar para login Microsoft e rever a sessão (FR-2), essa propriedade pode se perder.
- Severidade: média.
- Encaixe: FR-2 e FR-4 (critério de aceite com teste).

### L-25. Matriz de permissões incompleta
- Origem: Papéis; leads (Regras: vendedor não exclui); products (Regras); sales (`deals:edit`); goals (página sem gate de papel); questão 9.
- Falta no PRD: o FR-3 não define: o que Operações vê de Contas, Contatos e Documentos (os Pedidos e NF referenciam Conta e documento); o que Operações e Vendedor veem no painel (FR-30 só trata Vendedor e Admin); se o Vendedor vê os próprios Pedidos e o status da comissão (o FR-28 exige); quem cria e ativa Automações; se Vendedor exclui Lead; quem exporta CSV (hoje restrito ao Admin no FR-31).
- Severidade: média.
- Encaixe: FR-3 (transformar em tabela papel x recurso x ação) e NFR-2 (um teste por linha da tabela).

### L-26. Catálogo só do Admin x importação de cotação do Vendedor
- Origem: products (Regras: `vendedor` cria/edita/exclui hoje); price-lists (Regras: `allowNew` cria produto novo, exige `products:create`; RPC aceita admin e vendedor).
- Falta no PRD: o FR-3 tira do Vendedor a criação de produto. Na UJ-1 o Vendedor importa a cotação, e os itens podem não existir no catálogo. Não diz se a importação cria produto, quem aprova, nem se o Vendedor consegue seguir sem esperar o Admin.
- Severidade: média.
- Encaixe: FR-12 e FR-34, mais FR-3. Possível pergunta ao dono.

### L-27. Verificação de origem (CSRF) só existe no e-mail
- Origem: Más práticas (Segurança: "Só as rotas de e-mail checam Origin. O RPC genérico confia em SameSite=lax").
- Falta no PRD: nenhum NFR cobre isso. O NFR-2 e o NFR-4 tratam de papel e campos.
- Severidade: média.
- Encaixe: NFR-2 ou NFR-4 (toda mutação por cookie valida a origem; teste).

### L-28. NFR-1 não trata as exceções que exigem chave de serviço
- Origem: Panorama técnico; Más práticas (Segurança: isolamento por `.eq` e `service_role`; arquitetura: regra em rotas com `createAdminClient`).
- Falta no PRD: o NFR-1 diz "não usa a chave que ignora RLS". O Link público, as funções `crm_*_atomic` chamadas pelo servidor e os scripts de automação precisam de algum acesso privilegiado. A sessão é Iron Session própria, e não JWT do Supabase. Faltam a lista das exceções permitidas, o modelo de acesso que substitui o atual e a viabilidade de aplicar RLS com essa sessão. (inferência: a dificuldade técnica não está no inventário.)
- Severidade: média.
- Encaixe: NFR-1 (lista de exceções com justificativa e teste) e decisão de arquitetura.

### L-29. Tabelas em escopo sem migration: o PRD diz "pelo menos oito" e não nomeia
- Origem: Más práticas (Banco: tabelas só no fixture ou em lugar nenhum).
- Falta no PRD: o NFR-7 não lista as tabelas. Em escopo na release 1: `leads`, `automations`, `automation_logs`, `campaigns`, `documents`, `proposal_versions`, `project_handovers`, `email_templates` (sem tela). Sem uso confirmado: `deal_quotes`, `purchase_orders`, `organization_settings`. Também colunas camelCase com aspas em `activities`, cuja renomeação mexe em dados.
- Severidade: média.
- Encaixe: NFR-7 (anexar a lista com decisão por tabela: criar, descartar ou investigar) e o roteiro de migração (NFR-9).

### L-30. Tabelas dos módulos removidos x "nenhuma diferença" com produção
- Origem: gamification (tabelas fora das migrations); omnichannel (tabelas só nos tipos); service-desk (schema próprio, 17 tabelas); Backlog (tabelas com dados não são apagadas).
- Falta no PRD: o §4.16 mantém as tabelas com dados. O NFR-8 exige zero diferença entre as migrations e produção. As tabelas sem migration (gamificação, omnichannel) que existam em produção quebram o critério. As do Service Desk continuam nas migrations e precisam de RLS e acesso revogado ao app (NFR-1).
- Severidade: média.
- Encaixe: NFR-7, NFR-8 e §4.16 (como entram no baseline, com acesso bloqueado, ou ficam fora do diff).

### L-31. Estratégia de baseline e migrations já aplicadas
- Origem: Más práticas (Banco: migrations "EMERGENCY", versões duplicadas `20240129000060`, `get_proposal_by_public_token` redefinida 3 vezes, `20261202040317` "REVIEW ONLY"); Pergunta 17.
- Falta no PRD: a pergunta 17 do inventário (refazer como baseline limpa?) não vira decisão nem pergunta. Não se pode reescrever migrations já aplicadas sem coordenar o histórico no banco hospedado. A migration de tabela de custo (FR-34) está marcada "REVIEW ONLY" dentro da pasta aplicável, e o PRD não diz se foi aplicada.
- Severidade: média.
- Encaixe: NFR-7/NFR-8 (decisão: baseline nova mais marcação de histórico, ou migrations corretivas) e §6. Nova pergunta P11. Resolver a migration do FR-34 antes do FR-34.

### L-32. Caminhos manuais dos FR-6 e FR-12 podem ser trabalho novo
- Origem: customers (Faz: importação com mapeamento por Gemini); pipeline (Regras: importação Excel, PDF ou imagem via Gemini); price-lists.
- Falta no PRD: o FR-36 afirma que toda tarefa com IA tem caminho manual (FR-6, FR-12). O inventário não confirma que o mapeamento manual de colunas nem a leitura de itens de cotação em Excel existam sem IA. Se não existirem, são funcionalidades novas, e não "manter". Também não está dito o formato da cotação (de qual distribuidor).
- Severidade: média.
- Encaixe: FR-6, FR-12 e FR-36. Marcar como NOVO no §4.0 e [FALTA: layout da planilha de cotação].

### L-33. Propriedades de segurança do e-mail Graph não listadas
- Origem: e-mail (Regras); contacts (Regras: `crm_resolve_contact_suggestion` lê o e-mail persistido); Login Microsoft (dois caminhos, endpoint `common`, escopo `Mail.Send`).
- Falta no PRD: o FR-33 pede um único ponto de conexão. Faltam as garantias existentes: o callback valida que o `userId` bate com a sessão; HMAC de vínculo do token; cursor selado; caminho Graph validado por prefixo `/me/`. Falta também o endpoint `common` da Microsoft, que não combina com o FR-1 (só o tenant da Infodive). O escopo `Mail.Send` dá ao CRM envio de e-mail. A sugestão de contato precisa continuar lendo o e-mail da sugestão guardada, e não do cliente.
- Severidade: média.
- Encaixe: FR-1, FR-7 e FR-33 (critérios de aceite), e P6 (se o e-mail sair, tudo isso some junto).

---

## Severidade BAIXA

### L-34. Passagem técnica: dados existentes e nível do vínculo
- Origem: handover (Regras, Qualidade).
- Falta no PRD: o FR-25 move o checklist para o Pedido. Hoje ele é por oportunidade ganha (`project_handovers`, sem migration no repo). Uma oportunidade com vários Pedidos gera vários checklists, e os registros existentes precisam ser convertidos. Faltam também validar a organização na criação e o status pending/in_progress/completed com conclusão automática.
- Severidade: baixa.
- Encaixe: FR-25 e NFR-7/NFR-9.

### L-35. Dependências sem uso, duplicadas e código morto
- Origem: Más práticas (Arquitetura: dependências, ~25 re-exports); reports (390 linhas mortas); Más práticas (Front: `PermissionGate`, `/api/gemini/models`).
- Falta no PRD: o NFR-6 só trata vulnerabilidades. Não há critério para dependências sem uso (`zustand`, `@tanstack/react-query`, `@supabase/ssr`, `@supabase/supabase-js` no front, as duas SDKs Google), pacotes duplicados (`xlsx` e `exceljs`, duas libs de drag-and-drop), re-exports de uma linha, gráficos duplicados de relatórios e `PermissionGate`. O SM-C1 pede cuidado ao apagar, mas ninguém é dono da limpeza.
- Severidade: baixa.
- Encaixe: NFR-6 (acrescentar higiene de dependências) ou novo NFR de manutenção.

### L-36. Contrato de erro, formato e duas consultas de perfil
- Origem: Más práticas (Arquitetura: contratos de erro misturados, duas consultas de `profiles`, arquivos compactos, tipos gerados misturados).
- Falta no PRD: o NFR-12 cobre "não mostrar sucesso falso nem lista vazia no lugar de erro". Não padroniza o contrato de erro (throw, `{success,error}` e lista vazia) nem trata o formato do código e os tipos gerados misturados com os escritos à mão.
- Severidade: baixa.
- Encaixe: NFR-12 (contrato único de erro) e NFR-11/lint.

### L-37. Cookie e header de token mortos
- Origem: login/auth (Qualidade: `crm_access_token` 7 dias, `X-Supabase-Token` que ninguém lê); Más práticas (Segurança: senha mínima 6, convite).
- Falta no PRD: o FR-2 pede que nenhum token fique legível por JS, mas não manda remover o cookie e o header. A remoção está no inventário como sugestão do módulo.
- Severidade: baixa.
- Encaixe: FR-2 (critério: sem `crm_access_token` nem `X-Supabase-Token`).

### L-38. Sino de notificações desabilitado e `confirm()` nativo
- Origem: Más práticas (Front: sino desabilitado; exclusão com `confirm()` nativo).
- Falta no PRD: o FR-35 e o SM-4 cobrem "Alterar logo" e telas falsas em geral. O sino desabilitado e a confirmação nativa não aparecem. Os alertas do FR-24 não dizem por qual canal chegam ao usuário.
- Severidade: baixa.
- Encaixe: SM-4/NFR-13 (itens explícitos) e FR-24 (onde o alerta aparece).

### L-39. Exclusão "só de registro vazio" fora da Conta
- Origem: pipeline e customers (Regras: `crm_delete_empty_record`).
- Falta no PRD: o FR-5 cobre Conta e o FR-20 cobre Pedido em rascunho. Oportunidade, Lead e Contato não têm regra de exclusão no PRD.
- Severidade: baixa.
- Encaixe: FR-5, FR-8 e FR-13 (e FR-38 para registrar a exclusão).

### L-40. Leads: dono, exclusão e conversão em Conta existente
- Origem: leads (Regras, Qualidade).
- Falta no PRD: o FR-8 diz que o Vendedor vê só os próprios Leads. O inventário mostra que `getLeads` não filtra por dono. O PRD não diz quem é o dono de um Lead criado por Admin, nem quem fica com a Oportunidade ao converter. Também não diz que Vendedor não exclui, nem o que fazer quando a Conta do Lead já existe (o FR-3 deixa o Vendedor ver todas as Contas justamente para evitar duplicata).
- Severidade: baixa.
- Encaixe: FR-8 e FR-9.

### L-41. Papéis e notas de contato duplicados na oportunidade
- Origem: Duplicações (contacts x customers: `custom_fields.stakeholders` e colunas próprias).
- Falta no PRD: o FR-5 une a edição de Contatos. Os papéis e notas guardados na oportunidade (colunas próprias e `custom_fields.stakeholders`) não entram. Podem divergir do cadastro, ou sumir sem aviso.
- Severidade: baixa.
- Encaixe: FR-5 (decidir: migrar para o Contato ou manter só na oportunidade).

### L-42. Filtros do relatório e visão de Operações no painel
- Origem: reports (Faz: filtros ano, trimestre, vendedor, status, faturamento, busca); sales (aba Dashboard).
- Falta no PRD: o FR-30 junta painel e relatórios e perde, sem decidir, os filtros de status, faturamento e busca. A aba Dashboard de Vendas (KPIs de pedidos e parcelas) não tem equivalente para Operações.
- Severidade: baixa.
- Encaixe: FR-30.

### L-43. Detalhes do catálogo de produtos
- Origem: products (Faz, Regras).
- Falta no PRD: o FR-34 não cita duplicar produto, o indicador "mostrar SKU na proposta", a categoria padrão "Hardware" e a regra de que o catálogo não guarda preço nem custo (é por oportunidade).
- Severidade: baixa.
- Encaixe: FR-34.

### L-44. Proteção de dados pessoais além da IA
- Origem: Pergunta 4 (LGPD); proposals públicas (guarda IP e user-agent); contacts.
- Falta no PRD: o P3 só trata o envio ao Gemini (release 2). O CRM guarda dados pessoais de contatos e de quem assina o link (IP, user-agent). Não há requisito de retenção, exclusão ou finalidade.
- Severidade: baixa.
- Encaixe: novo NFR (retenção e exclusão) ou pergunta ao dono.

### L-45. Como o Link público chega ao cliente
- Origem: proposals (editor: "histórico de versões e envio"); inbox.
- Falta no PRD: o FR-18 diz "Vendedor envia o Link". Não diz como. Se o P6 retirar o e-mail do CRM, o envio vira cópia manual do link.
- Severidade: baixa.
- Encaixe: FR-18 [FALTA: forma de envio]. Depende do P6.

### L-46. Abas da oportunidade sem decisão
- Origem: pipeline (Faz: abas Resumo, Produtos, Propostas, Parceiros, Clientes, Documentos, Comunicações, Histórico).
- Falta no PRD: o PRD trata Itens, Propostas e Documentos. Não diz o que acontece com Parceiros e Histórico. Comunicações (mock) sai por decisão do dono.
- Severidade: baixa.
- Encaixe: FR-10 ou FR-11 (lista de abas que ficam).

---

## Perguntas do inventário sem registro no PRD

- Pergunta 17 (baseline limpa das migrations): L-31.
- Pergunta 9 (o que o `support` vê): não se aplica, o papel some. Falta só a regra equivalente para Operações (L-25).
- Câmbio e reabertura/cancelamento (L-10, L-16): não estavam no inventário e não estão no PRD.
- Demais perguntas (1 a 8, 10 a 16, 18) estão respondidas pelas decisões do dono, cobertas pelos P1 a P10 ou adiadas no backlog.

## Consistência com o backlog

O backlog e o PRD (§4.16, §8.2) concordam nos itens adiados. Dois pontos pedem ajuste: a conciliação bancária (L-21) e o destino das tabelas dos módulos removidos (L-30).
