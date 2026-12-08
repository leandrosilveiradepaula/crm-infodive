# Contexto para o PRD — CRM Infodive (brownfield)

Respostas do dono (Lns7_) às perguntas iniciais do PRD, consolidadas em 2026-12-07. Todos os itens foram confirmados pelo dono.

## 1. Quem usa e em que negócio; quem é o Leandro

- **Negócio:** Infodive, integradora de TI que vende hardware, software e serviços B2B. O ciclo inclui lead, oportunidade, proposta, pedido ao distribuidor (Ingram), nota fiscal, parcelas e comissão.
- **Usuários:** time interno pequeno, de uso só interno; o CRM não é vendido para fora. São 6 pessoas: 2 Admin (Beto e Lisi), 3 Vendedores e 1 Operações (Juci). Confirmado pelo dono.
- **Leandro:** colega do dono e autor deste CRM. **Não é desenvolvedor de software:** construiu o sistema ao longo do tempo pedindo tudo para IAs. O repositório oficial está na conta dele (`leandrosilveiradepaula/crm-infodive`). Ele continua mexendo no código com a IA dele, e o `AGENTS.md` existe justamente para que essa IA siga uma linha profissional.
- **Dono deste trabalho:** Lns7_, desenvolvedor de software. Ele assumiu limpar, rearquitetar e enxugar o sistema e conduz o planejamento pelo BMAD.

## 2. O que motivou o PRD

- O CRM virou uma "bola de neve", mas **já tem o coração do negócio pronto**: as regras de venda, proposta, pedido, faturamento e comissão. Reescrever do zero custaria muito tempo.
- **Decisão:** este código passa a ser a **base**. O plano anterior de reescrever do zero (projeto `CRM-Infodive`, em Spring Boot e Railway) fica **quase esquecido**. Dele aproveitamos o design visual e consultamos regras pontualmente; o PRD dele não é a fonte principal.
- **Objetivos do PRD:**
  1. Decidir o que **fica**, o que é **simplificado**, o que é **fundido** e o que **sai**.
  2. Aplicar o **design próprio** (do projeto CRM-Infodive) a uma interface mais limpa, com menos botões e menos funcionalidades.
  3. Servir de base para a arquitetura-alvo: banco remodelado com boas práticas, login Microsoft, separação real entre back e front, segurança.
  4. Gerar épicos e histórias, incluindo uma checklist de correção das más práticas.

## 3. O que mais incomoda

**Para quem usa:**
- Interface poluída, com muitos botões e funcionalidades, e com cara de "front genérico de IA".
- Telas que parecem funcionar e não funcionam: dados falsos (omnichannel), páginas vazias (menu Propostas), integrações que não integram e gamificação sem tela.

**Para quem mantém:**
- Sem arquitetura: regra de negócio duplicada e divergente. Um exemplo: o valor da oportunidade é calculado de três formas diferentes.
- Banco mal organizado: o schema não pode ser recriado pelas migrations, uma migration desliga o RLS, há versões duplicadas e tabelas que não aparecem em migration nenhuma.
- Segurança:
  - a chave `service_role` de produção ficou pública no Git (o histórico já foi limpo, mas a chave ainda precisa ser rotacionada);
  - escritas que só exigem sessão;
  - `createLead` aceita qualquer campo enviado pelo cliente e grava com a chave admin;
  - não há limite de requisições.
- Testes que só fazem grep em código e YAML e que não testam comportamento.
- Excesso de documentação gerada por IA, que já foi removida.

## 4. O que precisa existir e ainda não existe

- **Login com Microsoft (Entra ID / Microsoft 365).** Hoje o login é só e-mail e senha com convite. O Azure é usado apenas para conectar a caixa de e-mail (Graph).
- **Banco modelado e reproduzível:** migrations que criem todo o schema do zero, RLS em todas as tabelas e papéis e permissões claros.
- **Design novo aplicado** em todas as telas que ficarem.
- **Fonte única** para cada regra de negócio: valor da oportunidade, comissão e métricas.
- **Prazo: fevereiro de 2027** (confirmado pelo dono). É um mês antes do que o plano anterior previa.

## 5. Estado atual e materiais

**Estado em 2026-12-07:**
- Repositório limpo e reorganizado em monorepo `back/` (domínio) e `front/` (Next.js 16).
- CI enxuto; o histórico do Git foi reescrito para remover a chave vazada.
- O banco foi migrado hoje para **outro projeto Supabase** (nova conta). O projeto antigo `mpmhmjepmmpxbsmekldf` ainda está no ar e precisa ter a chave desativada ou ser pausado. O estado das migrations no projeto novo precisa ser conferido.

**Leitura obrigatória (neste repo):**
- `_bmad-output/planning-artifacts/inventario-funcionalidades.md`: inventário módulo a módulo, com sugestão de manter, simplificar, fundir ou remover, duplicações, más práticas e perguntas ao dono. **Principal insumo.**
- `docs/OPERATIONS.md`: ambientes, estado das migrations, pendências críticas, scripts de operador, configuração externa e decisões de negócio pendentes.
- `AGENTS.md`: regras de arquitetura e desenvolvimento do repo.

**Referência secundária (outro projeto, só consultar):**
- `/Users/lns7_/Projetos/CRM-Infodive/_bmad-output/planning-artifacts/ux-designs/ux-CRM-Infodive-2026-11-13/DESIGN.md` e `EXPERIENCE.md`: **o design a aplicar** aqui. Telas estáticas e protótipo na mesma pasta.
- `/Users/lns7_/Projetos/CRM-Infodive/_bmad-output/planning-artifacts/prds/prd-CRM-Infodive-2026-11-13/prd.md`: PRD do plano anterior. Use só para consultar regras e o processo de venda redesenhado em 01/12. **Não é a fonte principal**, e a stack dele (Spring Boot e Railway) não vale aqui.
- `/Users/lns7_/Projetos/CRM-Infodive/_bmad-output/planning-artifacts/perguntas-pendentes.md`: dúvidas já levantadas com os chefes.

## Como o dono trabalha

- Português do Brasil, direto e informal.
- Na dúvida, escolher a opção **mais segura contra ataques e vazamentos**.
- Não quer gastar além do necessário com infraestrutura.
- Prefere o sistema **enxuto e limpo** a muitas funcionalidades.
