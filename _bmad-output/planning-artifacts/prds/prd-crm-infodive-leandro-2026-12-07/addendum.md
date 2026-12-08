# Addendum do PRD — insumos para a arquitetura

Complementa o `prd.md` da release 1. Aqui ficam questões técnicas que o PRD exige resolver, mas cuja solução cabe ao `bmad-architecture`. Nada aqui é decisão tomada; são os pontos que a arquitetura precisa decidir e registrar.

## 1. Onde mora a fonte única das regras (NFR-10, FR-15, FR-29)

As regras críticas hoje vivem em dois lugares:

- funções SQL `crm_*_atomic`, que garantem atomicidade (fechamento, conversão, `crm_commit_commission`, aplicar Metas);
- TypeScript, ou TS (`calculateDealValue`, `commissionCalculator.ts`, `computeProductFinancialMetrics`).

Se o TS calcular e o SQL recalcular, a divergência volta. Opções a decidir:

- **A. A regra mora no SQL.** O TS só chama a função e exibe o resultado, inclusive para prévia (Comissão prevista, valor no funil).
- **B. A regra mora no TS.** O TS calcula e passa o valor pronto para a função SQL. A função só valida e grava, na mesma transação.

Em qualquer opção, os testes de caracterização (NFR-19) rodam contra a implementação escolhida.

## 2. Baseline das migrations e aplicação em produção (NFR-7, NFR-8, NFR-9)

Restrições:

- o `docs/OPERATIONS.md` proíbe `db push`, `db reset`, reaplicar o diretório em produção e inserir registro de migration à mão;
- o `AGENTS.md` proíbe editar migration já aplicada.

Pontos a decidir:

- **Decidido pelo dono (2026-12-07): banco novo do zero.** A produção da release 1 é um projeto Supabase novo, criado só pelas migrations do schema-alvo, com os dados migrados por script (NFR-22). A arquitetura decide: como as migrations do schema-alvo são organizadas (conjunto novo, que substitui o histórico); o que acontece com a pasta de migrations antiga (arquivar fora da pasta aplicável); como a regra do `AGENTS.md` sobre "nunca editar migration aplicada" e o `docs/OPERATIONS.md` são atualizados para o novo histórico; e o desenho da migração de dados, incluindo `auth.users` e Storage, para não quebrar o vínculo dos perfis com a identidade Microsoft.
- **Migration que desliga RLS:** como corrigir sem editar a migration aplicada. Por exemplo, com uma migration nova que restaura o RLS, ou com a exceção documentada no baseline.
- **Duas migrations com a mesma versão** (`20240129000060`) e o arquivo "REVIEW ONLY" na pasta aplicável.
- **Service Desk:** existe em produção sem versão no histórico, e as tabelas dele ficam na release 1 sem uso.
- **Origem dos dados:** o banco atual, na conta da empresa. O projeto antigo está pausado desde 2026-12-07. O inventário da origem (§6 do PRD) vem antes de desenhar a migração.

## 3. Chave que ignora RLS e exceções (NFR-1)

Hoje o back usa `service_role` em todo acesso a dados, e o isolamento depende de `.eq('organization_id')`. A arquitetura decide:

- como as requisições do Usuário passam a usar o JWT dele, com RLS valendo;
- a lista fechada de exceções que continuam com chave de serviço: scripts de operador, rotinas de sistema e o Link público da proposta (que não tem usuário). Cada exceção precisa de justificativa e teste.

## 4. Identidade Microsoft (FR-1, FR-4)

- Provider: Supabase Auth com Azure/Entra, restrito ao tenant da Infodive.
- Vínculo da identidade Microsoft ao `profiles` existente pelo identificador imutável (`oid`/`sub` do tenant), sem criar usuário novo e sem perder `owner_id` de Oportunidades, Metas e `commission_rules`.
- Ordem do cutover: vincular os 6, confirmar que entram e só então desligar a senha.
- O fluxo de convite e a migration `crm_invitation_security` (PR #238) ficam sem função depois do cutover. É preciso decidir se a migration ainda é aplicada ou se é substituída pelo cadastro direto do Admin.
- Consentimento do admin do tenant para os escopos do Graph usados pelo e-mail (FR-33). Hoje isso não foi validado.

## 5. Migração de papéis (FR-3)

- Converter `profiles.role`: `manager` vira `admin`, e os `support` são revistos um a um.
- Revisar as funções SQL e as políticas RLS que citam papéis. Exemplo: `crm_preview_price_list` aceita só `admin` e `vendedor`.
- Operações precisa da permissão de editar Pedido, NF e Parcelas, que hoje vem de `deals:edit`.
- Um teste por função `crm_*_atomic`, cobrindo cada papel novo, permitido e recusado.

## 6. Fronteira back/front (NFR-18)

- O front importa só `@crm/back/contracts`. O mecanismo pode ser `exports` no `package.json` do back e/ou regra de lint de fronteira, e o CI falha se houver violação.
- Os cerca de 25 re-exports de uma linha saem.
- `route.ts` fica restrito a `runWithNextContext(() => handleXApi(request), request)`.

## 7. Limite de requisições sem custo (NFR-3)

Opções: tabela de contadores no Postgres com janela deslizante, ou limite em memória por instância (fraco em serverless). A arquitetura escolhe e registra a escolha.

## 8. Outros pontos levantados nas revisões

- **Origem da requisição:** hoje só as rotas de e-mail conferem `Origin`, e o RPC genérico confia em `SameSite=lax`. A conferência precisa valer para toda escrita (NFR-4).
- **Auditoria:** precisa ser transacional e não pode ser alterada (FR-38). Hoje a auditoria grava a intenção.
- **Contrato de erro único** para todas as rotas (NFR-12).
- **Dependências:** há duas bibliotecas Excel (`xlsx` e `exceljs`) e SDKs do Google sem uso.
- **Câmbio USD/BRL** (P11): como o código converte hoje precisa ser coberto pelos testes de caracterização.
