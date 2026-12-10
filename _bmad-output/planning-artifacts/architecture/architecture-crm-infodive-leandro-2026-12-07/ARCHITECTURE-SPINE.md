---
name: 'CRM Infodive — release 1'
type: architecture-spine
purpose: build-substrate
altitude: initiative
paradigm: 'Clean Architecture leve em camadas (controller → service → domain / repository → Postgres com RLS)'
scope: 'Sistema inteiro da release 1 (brownfield): back, front, banco, autenticação, arquivos, ambientes'
status: final
created: '2026-12-07'
updated: '2026-12-08'
binds: [FR-1..FR-41, NFR-1..NFR-22]
sources:
  - _bmad-output/planning-artifacts/prds/prd-crm-infodive-leandro-2026-12-07/prd.md
  - _bmad-output/planning-artifacts/prds/prd-crm-infodive-leandro-2026-12-07/addendum.md
  - _bmad-output/planning-artifacts/inventario-funcionalidades.md
  - docs/OPERATIONS.md
  - AGENTS.md
  - code-sweep.md
companions: []
---

# Architecture Spine — CRM Infodive, release 1

## Design Paradigm

Clean Architecture leve, em camadas, sobre o monorepo atual. A dependência aponta só para dentro. Interfaces e injeção de dependência só existem onde um teste precisa trocar a implementação.

| Camada | Onde fica | Responsabilidade | Barreira de segurança |
| --- | --- | --- | --- |
| Contracts | `back/src/contracts/` | Tipos, schemas `zod` e códigos de erro compartilhados com o front | — |
| Controller | `back/src/api/` | Adapta a requisição: valida a entrada, lê a sessão, chama o service, devolve o envelope | Schema `zod` estrito; sessão válida |
| Service | `back/src/services/` | Caso de uso: orquestra o domain e os repositories | Matriz de permissões (FR-3) e dono do registro |
| Domain | `back/src/domain/` | Regras puras: valor, preço, Comissão, alertas, Painel | — (sem I/O) |
| Repository | `back/src/repositories/` | Único acesso ao Postgres e ao bucket | Organização e usuário vêm da sessão, nunca do cliente |
| Banco | Postgres (Railway) | Dados, constraints, funções atômicas | RLS por organização; papel `crm_app` sem `BYPASSRLS` |

```mermaid
flowchart TD
  FE[front: componentes e api-clients] -->|só tipos e schemas| C[back/src/contracts]
  FE -->|HTTP /api/crm/*| R[front route.ts: adaptador fino]
  R --> API[back/src/api: controller]
  API --> C
  API --> S[back/src/services]
  S --> D[back/src/domain]
  S --> REPO[back/src/repositories]
  S --> C
  REPO --> DB[(Postgres no Railway)]
  REPO --> B[(Railway Bucket)]
  D -.->|proibido| REPO
  D -.->|proibido| DB
```

## Invariants & Rules

### AD-1 — Camadas e direção de dependência [ADOPTED]

- **Binds:** all; NFR-10, NFR-18
- **Prevents:** regra de negócio em componente ou rota; o front acoplado aos services do back; o domain acoplado ao banco.
- **Rule:** o front importa do back só `@crm/back/contracts`. `route.ts` só faz `runWithNextContext(() => handleXApi(request), request)`. Server Components buscam dados pelo mesmo caminho de API, nunca importando services. `domain/` não importa `repositories/`, driver de banco, Next nem React. O CI barra violações com `no-restricted-imports` do ESLint.

### AD-2 — Fonte única das regras de dinheiro em TS [ADOPTED]

- **Binds:** FR-11, FR-13, FR-15, FR-27, FR-29, FR-30, FR-41; NFR-10, NFR-19
- **Prevents:** valor calculado no navegador e aceito pelo banco; o SQL e o TS calculando de jeitos diferentes.
- **Rule:**
  - Valor da oportunidade, preço por margem, Comissão, Comissão prevista, alertas de Pedido e métricas do Painel são funções puras em `back/src/domain/`.
  - O cliente nunca envia valor monetário calculado. Ele envia Itens e parâmetros, e o service calcula.
  - Funções SQL só garantem atomicidade, constraints e o registro de quem agiu. Elas gravam o valor recebido do service e não contêm regra de negócio.
  - Grandezas com dono no domain (lista fechada): valor da oportunidade, total da Proposta, total do Pedido, Parcelas, preço por margem, Comissão, Comissão prevista, métricas do Painel, progresso de Campanha, projeções do Cenário de planejamento e Metas distribuídas por ele. Grandeza nova entra nesta lista antes de existir.
  - Repository não calcula agregado monetário em SQL (`SUM` de dinheiro): ele lê as linhas e o domain soma.
  - Escrita de valor calculado lê o registro com `SELECT ... FOR UPDATE` dentro da transação do caso de uso (AD-17) e confere a coluna `revision`. Revisão diferente da enviada pelo cliente responde `CRM_CONFLICT` (409).
  - Mudança em regra de dinheiro exige teste de caracterização (NFR-19) passando.

### AD-3 — Dinheiro em centavos inteiros [ADOPTED]

- **Binds:** domain inteiro; FR-11, FR-15, FR-27, FR-29
- **Prevents:** erro de centavos com ponto flutuante; arredondamentos diferentes por tela.
- **Rule:**
  - No domain, todo valor monetário é inteiro em centavos, e todo percentual é inteiro em pontos-base (21% = 2100).
  - O arredondamento acontece numa única função do domain (meio para cima, até a caracterização provar outra regra).
  - No banco, dinheiro é `numeric(14,2)` com coluna de moeda (`BRL` | `USD`), nunca `float`.
  - A conversão entre centavos e `numeric` acontece só no repository.

### AD-4 — Acesso a dados com RLS de verdade [ADOPTED]

- **Binds:** todos os repositories; NFR-1, NFR-2, NFR-20, NFR-21
- **Prevents:** isolamento dependente de filtro manual; chave privilegiada usada pelo app.
- **Rule:**
  - O app conecta como `crm_app`, sem `BYPASSRLS` e sem ser dono das tabelas.
  - Toda operação roda numa transação aberta por um único helper (`withActor`), chamado pelo service (AD-17). O helper faz `select set_config('app.organization_id', $1, true), set_config('app.user_id', $2, true)`: o terceiro argumento `true` limita o valor à transação, para não vazar pela conexão reaproveitada do pool.
  - As políticas leem `NULLIF(current_setting('app.organization_id', true), '')::uuid`; sem contexto, nenhuma linha passa.
  - O cliente Drizzle bruto não é exportado de `back/src/db/`; só o helper entrega a `tx`.
  - Repository não aceita `organization_id` nem `user_id` como parâmetro vindo do controller.
  - Funções `SECURITY DEFINER` são exceção inventariada (NFR-20), com `search_path` fixo e conferência do ator.

### AD-5 — Papéis do Postgres [ADOPTED]

- **Binds:** banco, deploy, scripts; NFR-1, NFR-5, NFR-21
- **Prevents:** o app com poderes de dono; scripts e app compartilhando credencial.
- **Rule:**

| Papel | Usado por | Poderes |
| --- | --- | --- |
| `crm_migrator` | só humano, para aplicar migrations | dono do schema |
| `crm_app` | app na Vercel | DML com RLS; sem DDL |
| `crm_public` | rotas do Link público da proposta | só `EXECUTE` nas funções do Link público (ler por token, assinar) |
| `crm_ops` | scripts de operador e migração de dados | `BYPASSRLS`; nunca configurado no app |
| `crm_backup` | cron de backup | só leitura, `BYPASSRLS` (o `pg_dump` falha sob RLS sem ele) |

  Cada papel tem senha própria em variável de ambiente. `anon` e `public` não existem como caminho de acesso.
  Os papéis são criados por um script de bootstrap versionado (`back/db/bootstrap-roles.sql`), separado das migrations, porque o `pg_dump` não leva papéis. Confirmado em 2026-12-08: o usuário padrão do Railway é superusuário e cria papéis com `BYPASSRLS`.

### AD-6 — Identidade e papel do Usuário [ADOPTED]

- **Binds:** FR-1, FR-2, FR-3, FR-4; NFR-9, NFR-22
- **Prevents:** perder o dono dos registros ao trocar de provedor de login; papel vindo de fonte não confiável.
- **Rule:**
  - O login é pelo Better Auth com o provedor Microsoft, com `tenantId` igual ao GUID do tenant da Infodive (nunca `common`). O callback confere `tid` igual a esse GUID.
  - `profiles.id` é o identificador estável do Usuário e é o que todas as tabelas referenciam.
  - O vínculo com o login fica em `profiles.auth_user_id` e no `oid` da Microsoft. No primeiro login, o vínculo é feito pelo e-mail (claim opcional `email` configurada no Entra, comparada sem diferenciar maiúsculas) de um perfil já cadastrado pelo Admin e ainda sem `oid`; depois disso, o reconhecimento é só pelo `oid`, e mudar o e-mail na Microsoft não troca o perfil.
  - Login sem perfil ativo é recusado.
  - O papel (`admin` | `vendedor` | `operacoes`) mora só em `profiles.role`. Ele é lido do banco a cada requisição e nunca vem de claims do provedor, de cookie ou do cliente.

### AD-7 — Matriz de permissões única [ADOPTED]

- **Binds:** FR-3, NFR-2; todos os services e o menu
- **Prevents:** a lista de papéis no TS e no SQL divergindo; botões escondidos como única proteção.
- **Rule:**
  - A matriz do FR-3 é declarada uma vez em `back/src/domain/` (pura) e consultada pelo service antes de qualquer leitura ou escrita.
  - O menu e as ações do front recebem do back a lista de permissões da sessão; o front não tem uma matriz própria.
  - Onde uma política RLS ou função do banco precisa saber o papel, ela lê `profiles.role`. Um teste de paridade garante que banco e matriz concordam.

### AD-8 — Contrato da API [ADOPTED]

- **Binds:** todos os controllers e api-clients; NFR-4, NFR-12
- **Prevents:** os 4 formatos de erro atuais; status HTTP deduzido por regex; campos extras gravados.
- **Rule:**
  - Toda entrada passa por um schema `zod` estrito, definido em `contracts/`.
  - Toda resposta é `{ ok: true, data }` ou `{ ok: false, error: { code, message } }`.
  - `code` é uma constante `CRM_*` estável, que define o status HTTP numa tabela única. `message` vem em pt-BR.
  - Erro inesperado vira `CRM_INTERNAL` com status 500 e é registrado em `operational-telemetry`.
  - Toda escrita autenticada confere `Origin`.

### AD-9 — Banco novo, migrations e mudança de schema [ADOPTED]

- **Binds:** NFR-7, NFR-8, NFR-9, NFR-22; todo schema
- **Prevents:** produção divergente do repositório; schema alterado fora de migration.
- **Rule:**
  - O schema é declarado com Drizzle em `back/src/db/schema/`, e o `drizzle-kit generate` gera SQL versionado em `back/db/migrations/`. Nunca se usa `drizzle-kit push`.
  - As migrations do Supabase são arquivadas fora da pasta aplicável e não são reaplicadas.
  - Toda tabela de dado da Organização tem `organization_id NOT NULL` e política RLS.
  - Toda tabela tem `id uuid`, `created_at` e `updated_at` (`timestamptz`).
  - Nomes em inglês, `snake_case`, tabelas no plural. Exceção: as tabelas do Better Auth ficam no schema Postgres `auth`, com os nomes que ele gera; nenhuma tabela de negócio referencia essas tabelas, só `profiles.auth_user_id`.
  - Só humano aplica migration em banco hospedado, como `crm_migrator`. Agente aplica só no Postgres local ou no do CI.
  - O CI cria o banco do zero e roda as conferências do NFR-8 consultando o catálogo do Postgres.

### AD-10 — Banco novo limpo e seed [ADOPTED]

- **Binds:** NFR-9, NFR-22, FR-1, FR-4
- **Prevents:** dado de teste levado para produção; cadastro inicial feito à mão e diferente por ambiente.
- **Rule:**
  - Não há migração de dados: o banco atual só tem dados de teste (decisão do dono em 2026-12-08).
  - Um seed idempotente em `back/db/seed/` cria a Organização Infodive e os 6 perfis (nome, e-mail, papel), sem `ms_oid`, a partir de um arquivo fora do repositório. Ele roda como `crm_ops`, pelo humano, em homologação e produção.
  - Correção de dados futura segue o NFR-9: script com `plan`, `apply`, `verify` e `rollback`.

### AD-11 — Arquivos [ADOPTED]

- **Binds:** FR-5, FR-13, FR-17, FR-18, FR-22, FR-25
- **Prevents:** arquivo acessível sem autorização; caminhos de upload diferentes por módulo.
- **Rule:**
  - Arquivos ficam num Railway Bucket privado, acessado pelo SDK S3 só no repository.
  - Download e upload usam URL pré-assinada válida por 5 minutos, emitida por service depois de checar a permissão. O CORS do bucket libera só os domínios do app.
  - O bucket não tem versionamento: apagar arquivo é exclusão lógica no banco, e o objeto só é removido pelo backup seguinte ao prazo de retenção.
  - A chave do objeto começa pela `organization_id`.
  - Documentos gerados (PDF, DOCX, PPTX, Excel) são produzidos só no servidor, com uma biblioteca por formato: `@react-pdf/renderer`, `docx`, `pptxgenjs`, `exceljs`.

### AD-12 — Link público da proposta [ADOPTED]

- **Binds:** FR-18, FR-19; NFR-3
- **Prevents:** a página pública usando credencial do app ou expondo dado interno.
- **Rule:**
  - As rotas públicas conectam como `crm_public` e só chamam as funções do Link público.
  - O token é aleatório (≥ 128 bits), guardado como hash, e expira.
  - A resposta pública é um contrato próprio em `contracts/`, sem custo, margem nem dados de outros registros.

### AD-13 — Limite de requisições [ADOPTED]

- **Binds:** NFR-3
- **Prevents:** limites diferentes por rota; dependência de serviço pago.
- **Rule:**
  - Um único helper de limite usa uma tabela de contadores no Postgres, com janela fixa por chave (IP, token ou conta).
  - Os valores ficam numa tabela de configuração única no código.
  - Excesso responde `CRM_RATE_LIMITED` (429).

### AD-14 — E-mail do Outlook [ADOPTED]

- **Binds:** FR-7, FR-33
- **Prevents:** o CRM com acesso ao e-mail de quem não pediu; token de e-mail em cookie.
- **Rule:**
  - O login pede só `openid profile email`.
  - O acesso ao e-mail (`offline_access`, `Mail.Read`, `Mail.Send`) é um consentimento separado. O token fica na tabela de contas do Better Auth, criptografado (opção de criptografia de tokens do Better Auth; se a versão não tiver, o repository criptografa com chave de ambiente antes de gravar).
  - Desconectar apaga o token do banco. A revogação do consentimento na Microsoft é feita pelo próprio Usuário em myapps; a tela informa isso.
  - O conteúdo do e-mail não é gravado.

### AD-15 — IA desligada [ADOPTED]

- **Binds:** FR-36
- **Prevents:** chamada a IA externa na release 1.
- **Rule:** nenhuma rota alcançável chama IA. O código de IA que sobrar fica atrás de `external-ai-policy.ts`, com as flags desligadas, e não há botão de IA na interface.

### AD-16 — Ator da requisição [ADOPTED]

- **Binds:** AD-4, AD-6; toda rota autenticada
- **Prevents:** login que lê `profiles` sem contexto e nunca vincula; histórias contornando o helper para ler o perfil.
- **Rule:**
  - Uma única função `resolve_actor(auth_user_id, oid, email)`, `SECURITY DEFINER` e inventariada (NFR-20), devolve `profile_id`, `organization_id` e `role`, e faz o vínculo do primeiro login (AD-6).
  - Ela é o único acesso a `profiles` fora do contexto de organização. Todo o resto passa por `withActor`.
  - O Better Auth usa a mesma conexão `crm_app`, mas só toca as tabelas do schema `auth`.

### AD-17 — Transação por caso de uso e auditoria [ADOPTED]

- **Binds:** FR-38; AD-2, AD-4; todos os services de escrita
- **Prevents:** um caso de uso dividido em várias transações; escrita sem auditoria; auditoria gravada só como intenção.
- **Rule:**
  - O service abre uma transação por caso de uso com `withActor` e repassa a `tx` a todos os repositories. Repository não abre transação.
  - Funções SQL atômicas são chamadas dentro dessa mesma `tx`.
  - Toda escrita grava um evento de auditoria na mesma `tx`, com schema fixo em `contracts/` (`action`, `entity`, `entity_id`, `actor_id`, `before`, `after`). Um gatilho genérico nas tabelas de negócio recusa escrita sem contexto de ator.

### AD-18 — Máquinas de estado [ADOPTED]

- **Binds:** FR-16..FR-25 (Proposta, Pedido, Parcela), FR-12 (Oportunidade)
- **Prevents:** a assinatura pelo Link público e o cancelamento pelo vendedor vencendo os dois; status mudado por caminhos diferentes.
- **Rule:**
  - As transições permitidas de cada entidade são uma tabela pura no domain.
  - Toda mudança de status grava com `UPDATE ... WHERE id = :id AND status = :from`. Zero linhas afetadas responde `CRM_CONFLICT` (409).

### AD-19 — Repetição segura [ADOPTED]

- **Binds:** AD-8; fechamento, conversão em Pedido, assinatura, pagamento de Comissão, envio de e-mail
- **Prevents:** clique duplo ou nova tentativa de rede criando dois Pedidos ou pagando a Comissão duas vezes.
- **Rule:** as escritas listadas aceitam o cabeçalho `Idempotency-Key`. A chave e a resposta ficam numa tabela por organização por 24 horas, e a mesma chave devolve a mesma resposta.

## Consistency Conventions

| Concern | Convention |
| --- | --- |
| Nomes de código | Inglês; arquivos `kebab-case.ts`; services `XService`; repositories `XRepository`; funções do domain como verbos (`calculateDealValue`) |
| Textos de interface | pt-BR |
| IDs | `uuid` v4 gerado no banco |
| Datas | `timestamptz` no banco; ISO 8601 em UTC no contrato; exibição e cálculo de período no fuso `America/Sao_Paulo` |
| Dinheiro no contrato | Centavos inteiros + `currency` |
| Erros | Envelope do AD-8; nunca lista vazia no lugar de erro |
| Logs | Só via `operational-telemetry.ts`; sem dado pessoal nem segredo; `console.log` não entra em commit |
| Configuração | Variáveis de ambiente validadas por schema na inicialização; toda variável nova em `.env.example` com valor fictício |
| Auditoria | AD-17; tabela sem UPDATE e sem DELETE para `crm_app` |
| Testes | Vitest para domain, service e controller; integração contra Postgres real (local ou CI); E2E dos fluxos UJ-1 a UJ-3 com Playwright |
| Design | Cores, tipografia e raios só de `front/src/design-system/tokens.css`; ações de linha no `RowActionsMenu` |

## Stack

| Name | Version |
| --- | --- |
| Node.js | 22 LTS |
| Next.js | 16.1.6 (do repositório) |
| React | 19.2.3 (do repositório) |
| TypeScript | 5.9.3 (do repositório) |
| Tailwind CSS | 4.1.18 |
| Drizzle ORM | 0.45.x |
| drizzle-kit | 0.31.x |
| pg | 8.23.x |
| Better Auth | 1.7.x (+ `@better-auth/drizzle-adapter` 1.7.x) |
| zod | 4.x |
| @vercel/functions | 3.x (`attachDatabasePool`) |
| @aws-sdk/client-s3 | 3.x (Railway Bucket) |
| exceljs | 4.4.x |
| Vitest | 3.2.4 (do repositório) |
| PostgreSQL (Railway) | 18.x (produção em 18.7), a mesma em todos os ambientes, inclusive local e CI |
| Vercel | plano Pro, Fluid compute |
| Railway | Hobby (sobe para Pro se precisar) |
| Backblaze B2 | conta existente |

## Structural Seed

```mermaid
flowchart LR
  U[Usuários] -->|HTTPS| V[Vercel: Next.js app]
  CL[Cliente da proposta] -->|HTTPS| V
  V -->|OIDC| M[Microsoft Entra ID - tenant Infodive]
  V -->|Graph API, consentimento separado| G[Microsoft Graph Mail]
  V -->|TCP + pool, crm_app / crm_public| P[(Postgres - Railway)]
  V -->|S3, URL pré-assinada| BK[(Railway Bucket)]
  CR[Railway cron] -->|pg_dump + cópia do bucket| B2[(Backblaze B2)]
  CR --> P
  CR --> BK
```

| Ambiente | App | Banco | Arquivos |
| --- | --- | --- | --- |
| Local | `next dev` | Postgres em container | MinIO em container ou bucket de homologação |
| CI | GitHub Actions | Postgres descartável (service container) | mock S3 |
| Homologação | Vercel (preview) | Postgres Railway próprio | Bucket próprio |
| Produção | Vercel (produção) | Postgres Railway próprio | Bucket próprio |

As funções da Vercel (`iad1`) e o Postgres do Railway (US East) ficam na mesma região. A Vercel alcança o Postgres pelo TCP Proxy público do Railway, com TLS.

Domínios: produção em `crm.infodive.com.br`; homologação em `crm-homolog.infodive.com.br`, ligado à branch `homolog`. As URLs de retorno no Entra são `https://<domínio>/api/auth/callback/microsoft` e `http://localhost:3000/api/auth/callback/microsoft`.

Variáveis de ambiente (nomes fixos; valores só no gerenciador de senhas, na Vercel e no Railway; `.env.example` com valores fictícios):

| Variável | Papel / uso | Onde fica |
| --- | --- | --- |
| `DATABASE_URL` | `crm_app` | Vercel |
| `DATABASE_URL_PUBLIC` | `crm_public` (Link público) | Vercel |
| `DATABASE_URL_MIGRATOR` | `crm_migrator` (migrations) | só na máquina do humano |
| `DATABASE_URL_OPS` | `crm_ops` (seed e scripts) | só na máquina do humano |
| `DATABASE_URL_BACKUP` | `crm_backup` | cron no Railway |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION` | Railway Bucket (local: MinIO) | Vercel e cron |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | sessão | Vercel |
| `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` | login Microsoft | Vercel |
| `TOKEN_ENCRYPTION_KEY` | token de e-mail, se o Better Auth não criptografar | Vercel |
| `B2_ENDPOINT`, `B2_BUCKET`, `B2_KEY_ID`, `B2_APP_KEY` | backup | cron no Railway |
| `SEED_FILE` | caminho do JSON do seed, fora do repositório | só na máquina do humano |

As senhas dos papéis são geradas pelo humano (`openssl rand -base64 32`) e passadas ao `bootstrap-roles.sql` como variáveis do `psql`; nunca ficam em arquivo do repositório. A URL do superusuário `postgres` só é usada para o bootstrap.

```text
back/
  src/
    contracts/      # tipos, schemas zod, códigos de erro
    api/            # controllers + rpc-handler
    services/       # casos de uso
    domain/         # regras puras (dinheiro, permissões, alertas)
    repositories/   # acesso ao Postgres e ao bucket
    db/schema/      # schema Drizzle
    lib/            # sessão, telemetria, config
  db/migrations/    # SQL gerado pelo drizzle-kit
  scripts/migrate-r1/
front/src/
  app/api/crm/<domínio>/route.ts
  api-clients/
  components/
  design-system/tokens.css
```

## Capability → Architecture Map

| Área (PRD) | Vive em | Governado por |
| --- | --- | --- |
| Login, sessão, equipe (FR-1..FR-4) | Better Auth + `services/` de equipe | AD-6, AD-7 |
| Valor, Itens, fechamento (FR-11..FR-15) | `domain/` + `services/` de oportunidade + função atômica de fechamento | AD-2, AD-3 |
| Comissão, Metas, Planejamento (FR-26..FR-29, FR-39..FR-41) | `domain/` + `services/` | AD-2, AD-3, AD-7 |
| Propostas e Link público (FR-16..FR-19) | `services/` + rotas públicas | AD-11, AD-12, AD-13 |
| Pedidos, NF, Parcelas (FR-20..FR-25) | `domain/` (alertas) + `services/` | AD-2, AD-11 |
| Painel (FR-30, FR-31) | `domain/` + `services/` | AD-2, AD-7 |
| E-mail (FR-7, FR-33) | `services/` de e-mail | AD-14 |
| Auditoria (FR-38) | `services/` + `repositories/` (mesma transação) | AD-17 |
| Banco e migração (NFR-7..NFR-9, NFR-22) | `db/schema`, `db/migrations`, `scripts/migrate-r1` | AD-9, AD-10, AD-5 |
| Segurança (NFR-1..NFR-4, NFR-20, NFR-21) | todas as camadas | AD-4, AD-5, AD-8, AD-13 |

## Deferred

- **Desenho das tabelas (ERD)**: fica para as histórias de banco. O schema Drizzle é a fonte quando existir.
- **Upgrade de Next, React, TypeScript e Vitest** para as versões mais novas: fora desta release, salvo bloqueio técnico.
- **Agendador de automações por tempo**: release 2. A infraestrutura de cron do Railway, já usada para o backup, serve quando chegar a hora.
- **Retenção dos backups no B2**: definida na configuração do backup (o bucket B2 é criado agora, então já é compatível com S3).
- **Política de câmbio USD/BRL** (P11): segue o comportamento atual, coberto pela caracterização.
- **Fluxo exato do Better Auth para vincular o primeiro login ao perfil**: na história do FR-1, respeitando o AD-6 e o AD-16.
- **Observabilidade além de logs** (métricas, alertas): os logs da Vercel e do Railway bastam para 6 usuários.
