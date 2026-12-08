# Conciliação: contexto, OPERATIONS e AGENTS contra o PRD

Data: 2026-12-07. PRD analisado: `prd.md` (draft). Insumos: `contexto-para-prd.md`, `docs/OPERATIONS.md`, `AGENTS.md`. Também considerados: `backlog-release-2.md` e as decisões posteriores ao contexto (Campanhas, Planejamento financeiro e exportações ficam; toda IA vai para a release 2; pode reescrever código, mas não do zero).

Este arquivo lista só lacunas e contradições. O que o PRD já cobre bem não aparece, exceto na seção final. Os IDs de projeto, as chaves e os e-mails dos insumos foram omitidos de propósito. "Projeto antigo" é o Supabase de antes da migração de 2026-12-07.

Totais: 9 alta, 14 média, 6 baixa (29 lacunas).

---

## Severidade ALTA

### A1. "Separação real entre back e front" não tem requisito
- **Origem:** contexto §2, objetivo 3. AGENTS §1 e §2.
- **O que o PRD tem:** NFR-10 (uma fonte por regra, calculada no back) e o §7 ("não muda a stack"). Nenhum dos dois define o que é separação real.
- **O que falta:**
  - Definir o que "real" significa aqui: só fronteira de código dentro do monorepo, ou back implantável à parte (o que exigiria rever o NFR-17 de custo e o §7).
  - Critério testável. Sugestões: o front não importa `services/` nem `lib/` do back, só `contracts/`; `route.ts` é adaptador fino; lógica de negócio ausente em componente e em rota; tipos não duplicados no front.
  - Verificação automática, como regra de lint de fronteira ou teste de dependências no CI.
- **Onde encaixar:** novo NFR em §5.3 (ex.: NFR-18 "Fronteira back/front"). Esclarecer o §7. Possível SM novo.

### A2. A checklist de correção das más práticas não existe no PRD
- **Origem:** contexto §2, objetivo 4 e §3 (lista de problemas de quem mantém). OPERATIONS §2.
- **O que o PRD tem:** os problemas aparecem espalhados na coluna "Ajustar" do §4.0 e em FRs isolados. Não há artefato rastreável.
- **O que falta:** um catálogo "má prática, evidência, FR/NFR que corrige, critério de aceite, teste", para virar épico e histórias. Itens vindos dos insumos que ainda não têm linha própria:
  - três regras de valor e fallback ×1,5;
  - tabelas fora das migrations;
  - migration que desliga RLS;
  - versões duplicadas de migration;
  - escritas só com sessão;
  - `createLead` com campo livre e chave admin;
  - falta de limite de requisições;
  - testes que só fazem grep;
  - chave vazada;
  - funções SECURITY DEFINER;
  - DML direta;
  - propostas duplicadas;
  - perfil sem organização.
- **Onde encaixar:** novo apêndice ou §4.17 "Checklist de correção" com rastreabilidade. Citar no §0 como entregável.

### A3. Qualidades de interface sem critério verificável
- **Origem:** contexto §2 objetivo 2 e §3 ("interface poluída, muitos botões, cara de front genérico de IA"). Preferência do dono por sistema enxuto. AGENTS §5.
- **O que o PRD tem:** NFR-13 (usar tokens e DESIGN.md) e SM-4 (nenhuma tela de mentira). Nenhum mede "limpa", "menos botões" ou "sem cara genérica".
- **O que falta:**
  - Critérios observáveis, por exemplo: teto de ações visíveis por tela, ações de linha só no `RowActionsMenu`, uma ação primária por tela, revisão do dono contra o protótipo.
  - Mapa tela mantida → tela do protótipo. Telas que ficaram sem equivalente no design de origem (candidatas: Campanhas, Planejamento financeiro, Pedidos e NF) precisam de decisão de desenho. Não verifiquei isso: os arquivos de design estão fora do escopo de leitura.
  - Dizer que o `tokens.css` precisa ser reescrito para refletir o DESIGN.md. Hoje o NFR-13 manda usar os tokens atuais, que são de outro visual.
  - Os elementos removidos (botões sem ação, abas vazias) estão no PRD, mas não há critério geral de "menos".
- **Onde encaixar:** ampliar NFR-13. Novo SM de interface. Épico de design com a lista tela a tela.

### A4. "Banco remodelado com boas práticas" foi reduzido a "reproduzível"; NFR-8 contradiz a remodelagem
- **Origem:** contexto §2 objetivo 3 e §4. OPERATIONS §3. AGENTS §4 ("nunca edite uma migration já aplicada").
- **Contradição:** o NFR-8 exige zero diferença entre o banco criado pelas migrations e o schema de produção. Remodelar implica diferença. O PRD também não diz qual produção é a referência (projeto antigo ou novo).
- **O que falta:**
  - Escopo da remodelagem: constraints, FKs, índices, tipos, nomenclatura, papéis e permissões claros (contexto §4), colunas obrigatórias como `organization_id`.
  - Critério explícito de que nenhuma migration deixa tabela sem RLS no estado final e de que não há versão duplicada. Teste sugerido: consulta ao catálogo do Postgres, não grep.
  - Reformular o NFR-8: ou equivalência com produção antes da remodelagem e diff conhecido depois, ou um baseline novo mais um plano de conciliação.
  - Estratégia de aplicação em produção. O OPERATIONS proíbe `db push`, `db reset` e replay do diretório, e proíbe inserir registro de migration à mão. Reproduzir o schema do zero (NFR-7) exige baseline ou squash e reparo do histórico por humano. O PRD não descreve isso. O AGENTS também proíbe editar migration aplicada, então a correção da migration que desliga RLS precisa de migration nova ou de uma exceção documentada.
- **Onde encaixar:** NFR-7, NFR-8, novo NFR de modelagem, §6 (restrições) e passo 2 do §8.3.

### A5. Estado real do banco e do código em produção ainda é desconhecido, e o PRD cobre só parte
- **Origem:** OPERATIONS §3 e §4. Contexto §5 (banco migrado hoje para outro projeto; "estado das migrations precisa ser conferido").
- **O que o PRD tem:** §6 cita `crm_commercial_transactions` e `crm_invitation_security`, e diz que o projeto novo precisa ser conferido.
- **O que falta:**
  - A `commercial_transactions` não foi aplicada e o código atual depende das RPCs dela. Pode haver código quebrado em produção agora. O PRD não pede um diagnóstico imediato, só de leitura: `migration list`, preflights (`READY_FOR_REHEARSAL`) e `/api/health` autenticado.
  - `crm_account_integrity` e `crm_supplier_price_lists` estão sem registro de aplicação e não aparecem no PRD.
  - As migrations de Service Desk têm objetos em produção sem versão no histórico (não reaplicar, não inserir registro).
  - Como o banco foi movido para o projeto novo: se auth, storage e dados vieram juntos, e qual ambiente a Vercel aponta hoje.
  - Ordem de deploy: migration primeiro, conferência (histórico, grants, RLS) e só depois o código. O §6 diz "migrations pendentes primeiro" sem esse roteiro nem a janela com pausa de escritores.
- **Onde encaixar:** §6, passo 1 do §8.3 (nova história "diagnóstico read-only"), NFR-9.

### A6. Perfil sem `organization_id` e divergência entre `auth.users` e `profiles` não aparecem no PRD
- **Origem:** OPERATIONS §2.
- **Por que importa:** perfil sem organização é negado pelo RLS (usuário trancado para fora). O FR-1 liga conta Microsoft a "Usuário cadastrado e ativo". Se o vínculo ou o perfil estiver inconsistente, alguém não entra no cutover.
- **O que falta:**
  - Backfill ou conciliação antes do cutover para a Microsoft.
  - Restrição de banco que impeça o problema (`organization_id` obrigatório, vínculo `auth.users`/`profiles`).
  - Migração dos papéis existentes: o §2 do PRD aposenta `manager` e `support`, mas nenhum passo converte dados e policies que os usam.
  - Teste comportamental do mapeamento Microsoft → perfil.
- **Onde encaixar:** FR-1, FR-3, FR-4, NFR-9. Passo novo antes do 3 do §8.3.

### A7. Funções `SECURITY DEFINER` (aviso do Advisor) sem requisito
- **Origem:** OPERATIONS §2.
- **O que o PRD tem:** só NFR-1 (RLS e grants mínimos). Função `SECURITY DEFINER` contorna RLS; as RPCs comerciais dependem disso.
- **O que falta:** NFR com inventário das funções e justificativa de cada uma. Também: `search_path` fixo, `EXECUTE` revogado de `anon` e `public`, filtro por organização dentro da função e teste de que um usuário de outra organização é recusado. Critério de aceite: Advisor sem alerta crítico.
- **Onde encaixar:** NFR-1 ou novo NFR. SM-5.

### A8. Revogação de DML direta nas tabelas comerciais sem requisito
- **Origem:** OPERATIONS §2. AGENTS §3.
- **O que o PRD tem:** "grants mínimos" (NFR-1) e verificação de papel nas rotas (NFR-2). Não exige que `authenticated` e `anon` percam INSERT, UPDATE e DELETE nas tabelas comerciais, com escrita só pelo back.
- **O que falta:**
  - O requisito em si.
  - Levantamento prévio de integrações externas e scripts antigos que escrevem direto, porque vão parar.
  - Sequência: revogar depois que o código passar a escrever só pelo back.
  - Teste que tenta escrever com o papel `authenticated` e falha.
- **Onde encaixar:** NFR-1 e NFR-2. Passo no §8.3 logo depois do banco reproduzível.

### A9. Chave vazada e projeto antigo: prazo errado e escopo incompleto
- **Origem:** contexto §3 e §5. OPERATIONS §2.
- **Contradição:** o NFR-5 diz "antes da entrega" (fevereiro), mas o §8.3 põe a segurança urgente no passo 1. O projeto antigo continua no ar com a chave pública.
- **O que falta:**
  - Prazo imediato, não de release. Dono e data.
  - Escopo completo: gerar chave nova ou desativar/pausar o projeto antigo; atualizar `SUPABASE_SERVICE_ROLE_KEY` na Vercel; remover as refs `refs/pull/*` e as visualizações em cache pelo suporte do GitHub; considerar cópias externas.
  - Confirmar qual projeto a chave vazada pertence e o que a rotação significa depois da migração para o projeto novo.
- **Onde encaixar:** NFR-5 (reescrever), passo 1 do §8.3, nova história de segurança imediata. Ver também M12 (impacto e prevenção).

---

## Severidade MÉDIA

### M1. Convites: destino do fluxo e da migration não decidido
- **Origem:** OPERATIONS §2 e §3 (`crm_invitation_security` exige zero convites pendentes e confirmação de e-mail ativa; PR #238 já na branch).
- **Lacuna:** o FR-4 troca convite por cadastro com e-mail Microsoft. O PRD não diz se o fluxo de convite continua (por quanto tempo), se a migration é aplicada ou superada, nem registra as pré-condições (zero convites pendentes, confirmação de e-mail, pausa de emissão e resgate). Se a migration não for aplicada, o código de convites já merged fica dependente de uma RPC inexistente.
- **Onde encaixar:** FR-4, §6, nova pergunta em §10.

### M2. NFR-1 ("não usa a chave que ignora RLS") conflita com a arquitetura atual e com o AGENTS
- **Origem:** AGENTS §3 (filtrar por `organization_id` da sessão) e OPERATIONS §5 (scripts usam a chave de serviço).
- **Lacuna:** o NFR-1 muda o modelo de acesso (JWT do usuário em vez de chave de serviço com filtro manual). É grande, não está no Mapa (§4.0) e pode afetar o prazo e a regra "não refazer do zero". Falta decidir o modelo-alvo: RLS como defesa em profundidade ou como controle principal. Falta dizer como ficam as operações administrativas e os scripts, e atualizar o AGENTS §3 se a regra mudar.
- **Onde encaixar:** NFR-1, §4.0 (linha Banco), AGENTS.

### M3. Módulos fora da release 1: PRD só fala de interface e menu, não de rotas, APIs, storage e código
- **Origem:** backlog-release-2. OPERATIONS §6 (Service Desk no mesmo Supabase e no bucket privado `documents`). Preferência do dono pela opção mais segura.
- **Lacuna:** só a IA tem "inalcançável pela interface e pelas rotas" (FR-36). Service Desk, omnichannel, gamificação, integrações e contratos legais "saem da interface e do menu". Falta exigir que rotas e handlers respondam recusando (404/403), que as tabelas retidas mantenham RLS e que as policies dos anexos privados continuem valendo.
- **Onde encaixar:** §4.16 e NFR-1.

### M4. Backup: escopo e dependência com agendador
- **Origem:** OPERATIONS §1 e §4 (sem PITR; `db dump` não inclui auth nem storage).
- **Lacuna:**
  - O NFR-16 exige backup só "antes de migration de limpeza". O OPERATIONS exige antes de toda migration em produção.
  - Não cobre auth nem storage (anexos, NFs, documentos).
  - Não define RPO/RTO nem quem restaura.
  - A P8 aponta "backup diário por script", que precisa de um agendador. A P7 trata o agendador como opcional e o NFR-17 proíbe custo novo. As três se contradizem sem decisão conjunta.
- **Onde encaixar:** NFR-16, P7 e P8 (decidir juntas), passo 1 do §8.3.

### M5. Agendador e scripts de operador
- **Origem:** OPERATIONS §5 ("nenhum timer ativo", cron/VPS não documentado).
- **Lacuna:**
  - `crm-storage-maintenance` (uploads órfãos; ambíguos acima de 24h exigem conciliação manual) não tem dono nem frequência no PRD.
  - `crm-legacy-proposal-reconcile` precisa ser preservado, já que o NFR-9 depende dele.
  - `crm-service-desk-escalations` e `crm-scheduled-automations` perdem sentido com a retirada.
  - O PRD não diz quais scripts ficam, quais saem e como se opera (modo relatório, `--apply`, variáveis, host confiável).
- **Onde encaixar:** §4.16, FR-37, nova NFR operacional.

### M6. Propostas duplicadas: sequência e decisões
- **Origem:** OPERATIONS §2 e §5.
- **O que o PRD tem:** NFR-9 e FR-16 (unique no banco).
- **Lacuna:**
  - O índice único só pode entrar depois da correção, senão a migration falha. A ordem não está escrita.
  - Há 2 propostas emitidas entre as duplicadas por versão. Alguém precisa decidir qual vale.
  - A correção exige janela com pausa de escritores, ensaio fora de produção (a homologação não serve para teste destrutivo), DSN direta com TLS e plano e recibos fora do repo.
  - Numeração atômica para impedir nova duplicidade por concorrência.
- **Onde encaixar:** FR-16, NFR-9, §8.3.

### M7. Ambientes, configuração externa e OPERATIONS.md desatualizado
- **Origem:** OPERATIONS §1 e §6. AGENTS §8 (atualizar o OPERATIONS ao mudar algo de produção).
- **Lacuna:**
  - O OPERATIONS ainda trata o projeto antigo como produção. Falta definir os ambientes depois da migração (produção, homologação, QA antigos a apagar) e atualizar o arquivo.
  - Configuração do Auth (provider Azure, confirmação de e-mail, expiração), variáveis da Vercel (`SESSION_SECRET`, `NEXT_PUBLIC_SITE_URL`) e o ambiente `crm-ui-qa` do GitHub vivem fora do repo e não são reproduzíveis.
  - O PRD exige banco reproduzível, mas não ambiente reproduzível nem runbook de cutover para o projeto novo.
- **Onde encaixar:** nova NFR (§5.4) e história de documentação operacional.

### M8. Login Microsoft e e-mail dependem de consentimento ainda não validado
- **Origem:** OPERATIONS §6 (consentimento de admin do tenant não validado; usuários com cookie antigo precisam reconectar). Contexto §4.
- **Lacuna:** FR-1 e FR-33 assumem o consentimento pronto. O PRD não registra o risco, não define quais escopos o login pede (somente `User.Read` basta para entrar) e não trata a reconexão de quem tem cookie antigo. Falta também dizer como a recusa de conta de fora do tenant é aplicada de fato (aplicativo restrito ao tenant e checagem no servidor).
- **Onde encaixar:** FR-1, FR-33, §10 (nova pergunta ou pré-condição).

### M9. Decisões de negócio pendentes do OPERATIONS que não estão na lista de perguntas
- **Origem:** OPERATIONS §8 ("não implemente nada destes itens sem decisão do dono").
- **Lacuna:** a P1, a P3 e a P9 cobrem comissão, IA e validade. Ficam de fora:
  - política de compras e liquidação financeira (afeta o ciclo "distribuidor pagou" dos FR-20 a FR-23);
  - transferência de carteira de dono inativo (o FR-4 já fixa um comportamento);
  - na P1, a diferença entre simulador e liquidação;
  - convenção de SLA (Service Desk já fora da release; registrar no backlog);
  - envio e assinatura legal de contratos (idem).
  Também falta dono e data para cada pergunta.
- **Onde encaixar:** §10 e backlog-release-2.

### M10. Regras do AGENTS que deveriam ser NFR e gate de CI
- **Origem:** AGENTS §6, §9 e §10.
- **Lacuna:** só testes (NFR-11) e design-system (NFR-13) viraram requisito. Faltam, como critério de pronto:
  - `npm run lint && typecheck && test && build` passando;
  - TypeScript estrito sem `any`, `@ts-ignore` ou `eslint-disable` sem justificativa;
  - sem `catch {}` vazio, sem `console.log` e sem TODO sem dono;
  - dependências na mesma versão em back e front;
  - workflows genéricos e actions fixadas por SHA;
  - um assunto por PR.
  Falta também um mecanismo automático que force isso. O código será editado pela IA do Leandro, que não é desenvolvedor.
- **Onde encaixar:** §5.3 (novo NFR "Qualidade de código e CI"), §6.

### M11. Governança e propriedade: repo oficial, Vercel, Supabase novo e Entra
- **Origem:** contexto §1 e §5 (repo oficial na conta do Leandro, banco em nova conta). OPERATIONS §2 e §6. AGENTS §9 (merge e deploy sempre humanos).
- **Lacuna:** o §6 do PRD só diz que o Leandro continua mexendo e que tudo entra por PR. Falta:
  - quem é dono de cada conta e de cada acesso (GitHub, Vercel, Supabase novo, app no Entra);
  - como o trabalho do dono chega ao repo oficial e quem faz o merge;
  - proteção da `main` e revisão obrigatória;
  - risco de regressão das regras estruturais (fonte única, fronteira, RLS) por mudanças paralelas;
  - ações do GitHub (suporte para as refs de PR) que só o dono do repo oficial pode pedir.
- **Onde encaixar:** §6, nova seção de governança.

### M12. Vazamento da chave: impacto e prevenção de recorrência
- **Origem:** contexto §3 (chave pública no Git de março a dezembro de 2026). AGENTS §3. OPERATIONS §2.
- **Lacuna:**
  - Ninguém avalia se houve acesso indevido durante a exposição (logs do projeto antigo, dados de clientes e implicação de LGPD).
  - Não há controle preventivo: scanner de segredo no CI, proteção de push e checagem de que `NEXT_PUBLIC_` só leva valores públicos.
  - O NFR-5 só diz "nenhum segredo no repositório".
- **Onde encaixar:** NFR-5, novo NFR de prevenção, §10 (pergunta sobre LGPD).

### M13. Prazo de fevereiro de 2027 sem marcos nem critério de corte
- **Origem:** contexto §4 (prazo, "um mês antes do plano anterior"). Preferência do dono por enxuto.
- **Lacuna:** o §8.3 tem ordem, não datas. Há cerca de dois meses úteis para segurança, banco, login Microsoft, fontes únicas e design de todas as telas. Falta cronograma por marco, critério do que cai se atrasar (o NFR-13 de design em todas as telas é o candidato óbvio) e data-limite para as respostas de P1 e P2, que sustentam SM-3.
- **Onde encaixar:** §8.3 e §10.

### M14. Limite de requisições com escopo menor que o problema
- **Origem:** contexto §3 ("não há limite de requisições"). Preferência do dono pela opção mais segura.
- **Lacuna:** o NFR-3 cobre só login, link público e assinatura. Falta decidir se vale para as demais rotas, ao menos as de escrita e exportação. Na Vercel, o limite em memória do processo não é compartilhado entre instâncias; o `[ASSUMPTION]` "no próprio app ou no banco" precisa escolher o banco para funcionar.
- **Onde encaixar:** NFR-3.

---

## Severidade BAIXA

### B1. Proteção contra senhas vazadas
- **Origem:** OPERATIONS §2.
- **Lacuna:** o PRD não menciona. Se o login por senha for desligado (FR-1), o item perde sentido, mas até lá a proteção está desligada. Decidir entre ativar (verificar se o plano atual oferece) ou registrar "não aplicável após o cutover", com data. O Advisor também deve ficar sem esse alerta.
- **Onde encaixar:** FR-1 e NFR-5.

### B2. Limites que falham de forma segura
- **Origem:** OPERATIONS §7 (5.000 contratos, 1.000 pedidos, 5.000 deals, 1.000 tickets; relatórios até 50.000 linhas e 3 MB).
- **Lacuna:** o PRD tem limites de importação (1.000 contas, 500 linhas), mas nenhum NFR diz que a operação acima do limite é recusada com mensagem, nunca devolvida parcial. Isso pesa mais quando painel e planejamento passam a ser calculados no servidor.
- **Onde encaixar:** NFR-12.

### B3. Observabilidade e saúde
- **Origem:** OPERATIONS §4 (`/api/health` autenticado: 200, 401/403, 503; filtro `crm.api` nos logs). AGENTS §3.
- **Lacuna:** o PRD só mantém `/api/health` (§4.16). Falta requisito sobre telemetria operacional sem dado de cliente, proibição de `console.log` e verificação pós-deploy.
- **Onde encaixar:** §5.4.

### B4. Código de módulos retirados contra "sem código morto"
- **Origem:** AGENTS §6. Preferência do dono por enxuto.
- **Contradição:** o FR-36 deixa o código de IA no repositório, e o §4.16 não diz o que acontece com o código de Service Desk e outros módulos retirados. O AGENTS proíbe código morto. Decidir remover tudo o que não tem dados e manter só o que protege dados retidos, ou aceitar a exceção por escrito.
- **Onde encaixar:** FR-36, §4.16, SM-C1.

### B5. Idioma da interface e dos documentos
- **Origem:** AGENTS §5 (textos em português do Brasil, código em inglês).
- **Lacuna:** o PRD não declara. Vale uma linha em NFR-13 ou NFR-15. A Proposta ao cliente também precisa de idioma definido.
- **Onde encaixar:** NFR-13.

### B6. Texto da P1 sugere que Campanhas estavam fora
- **Origem:** decisão posterior ao contexto (Campanhas ficam).
- **Inconsistência:** a P1 pergunta "Campanhas voltam?" e o FR-39 mantém Campanhas na release 1. Reescrever como "Campanhas entram no cálculo da comissão?". Aproveitar para confirmar que a retirada do PDF gerado no navegador (FR-17) é aceitável diante de "exportações ficam".
- **Onde encaixar:** §10 P1, FR-17.

---

## O que já está bem coberto

Não precisa de ação, só de rastreabilidade na checklist (A2):
- Login Microsoft e papéis (FR-1 a FR-4).
- Fonte única de valor e comissão (FR-15, FR-29, NFR-10, SM-3).
- Mass assignment e entrada validada (FR-8, NFR-4).
- IA fora da release 1 (FR-36).
- Remoção de telas de mentira (§4.16, SM-4).
- Testes de comportamento no lugar de grep (NFR-11).
- Prazo e reescrita sem refazer do zero (§6).
- Campanhas e Planejamento financeiro mantidos (FR-39, FR-40).

## Limites desta conciliação

- Não li o inventário de funcionalidades, os arquivos de design nem o código. Os pontos A3 (cobertura do design) e M2 (como o back acessa o banco hoje) dependem de verificação.
- Os estados de produção vêm do OPERATIONS (observados até 2026-12-06) e podem estar defasados.
