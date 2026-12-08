# Revisão do ARCHITECTURE-SPINE (CRM Infodive, release 1): adversarial e versões

Data da revisão: 2026-12-07. Alvo: `ARCHITECTURE-SPINE.md` (status draft) com `.memlog.md` e `code-sweep.md` como contexto. O spine não foi editado.

## Veredito

O spine está coerente no nível de camadas e papéis, mas deixa sem dono cinco contratos que as histórias vão preencher de formas incompatíveis: como o ator é resolvido antes do `SET LOCAL`, qual é a unidade de transação e de auditoria, quem protege o cálculo de dinheiro contra concorrência, quem muda estado (proposta, pedido, parcela) e como se evita duplicar uma escrita. Quanto às tecnologias, todas existem nas versões citadas, mas três afirmações não se confirmam (superusuário do Railway, e-mail no token da Microsoft, comportamento de revogação do consentimento) e há duas restrições novas (Railway Buckets sem versionamento; buckets antigos do B2).

Legenda de severidade: Alta = histórias de épicos diferentes conseguem cumprir todos os ADs e quebrar dado, segurança ou dinheiro. Média = gera retrabalho ou incompatibilidade, sem perda silenciosa de dado. Baixa = ajuste de redação.

---

# Parte 1. Lente adversarial

Formato de cada buraco: o par de unidades (história A e história B), como cada uma obedece os ADs ao pé da letra, onde as duas colidem, e a correção proposta (AD novo ou regra a apertar).

## A1. Quem resolve o ator antes do `SET LOCAL`? [Alta]

Par:
- História A (FR-1, login e primeiro vínculo): implementa o Better Auth com o adaptador Drizzle. O adaptador recebe uma instância Drizzle própria (é assim que o `drizzleAdapter(db, ...)` funciona) e lê/grava `user`, `session`, `account` e também procura o `profiles` pelo e-mail (AD-6).
- História B (qualquer módulo, por exemplo Leads): escreve o `LeadRepository` usando o helper transacional do AD-4, que faz `SET LOCAL app.organization_id` e `app.user_id` "com os valores da sessão".

Como cada uma obedece ao pé da letra:
- A usa o papel `crm_app`, sem `BYPASSRLS`, e não passa `organization_id` vindo do controller. Mas, para achar o perfil pelo e-mail ou pelo `oid`, precisa ler `profiles` antes de existir organização na sessão. Se `profiles` tem RLS por organização (AD-9 manda RLS em toda tabela de dado da Organização), a leitura devolve zero linhas e o login nunca vincula. A solução "óbvia" que A escolhe é abrir a conexão sem o helper, ou criar uma função `SECURITY DEFINER` por conta própria (o AD-4 permite, desde que inventariada).
- B obedece o AD-4 usando o helper. Mas nada impede B de importar o objeto `db` bruto do módulo de A.

Onde colide:
1. Há dois caminhos de acesso ao banco: o helper com contexto e a instância bruta do Better Auth. O AD-4 diz que "toda operação do repository" passa pelo helper, mas o adaptador do Better Auth não é repository.
2. As políticas RLS leem `app.organization_id` com `current_setting`. Fora de transação ou sem `SET LOCAL`, `current_setting('app.organization_id', true)` devolve vazio (string vazia, não `NULL`, depois que a variável já foi usada na sessão da conexão). Um `::uuid` nesse valor lança erro em vez de negar; uma política escrita de outro jeito por outra história pode, por engano, liberar tudo. Isso é comportamento padrão do Postgres e deve ser tratado com `NULLIF(current_setting(...,true),'')::uuid`.
3. `SET LOCAL x = $1` não aceita parâmetro de bind no protocolo estendido (usado pelo `pg`). O helper precisa de `select set_config('app.organization_id', $1, true)`. O spine escreve "`SET LOCAL`"; uma história que implemente literalmente concatenando a string abre injeção de SQL, e outra que use `set_config(..., false)` (sessão, não local) vaza o contexto entre requisições que reutilizam a conexão do pool. O Vercel com `attachDatabasePool` reutiliza conexões entre invocações, então esse vazamento é real.
4. O papel é lido "do banco a cada requisição" (AD-6), mas as políticas que precisam do papel leem `profiles.role` (AD-7). Uma política em `profiles` que consulta `profiles` recursa; uma política em outra tabela que faz subconsulta em `profiles` por linha custa caro. Cada história vai resolver isso de um jeito.

Correção proposta, AD novo "AD-16 — Contexto do ator e único ponto de entrada ao banco":
- O módulo `back/src/db` exporta apenas `withActor(session, fn)` e `withPublic(fn)`; o `db` e o `Pool` brutos não são exportados. ESLint `no-restricted-imports` barra o resto, e o adaptador do Better Auth recebe uma instância criada no mesmo arquivo, restrita às tabelas de autenticação.
- A resolução do ator é um passo único e nomeado: função `SECURITY DEFINER` `crm_internal.resolve_actor(auth_user_id)` devolvendo `profile_id`, `organization_id`, `role` e `active`. Ela entra no inventário do NFR-20, com `search_path` fixo, e é a única exceção para ler `profiles` antes do contexto. O vínculo do primeiro login (e-mail para `oid`) é outra função inventariada, `crm_internal.link_first_login(email, oid)`.
- O helper define `app.organization_id`, `app.user_id` e `app.role` com `set_config(name, value, true)` (nunca concatenação, nunca `false`), todos derivados do resultado de `resolve_actor` dentro da mesma transação. As políticas leem só essas três variáveis, nunca subconsultam `profiles`.
- Todas as políticas usam `NULLIF(current_setting('app.x', true), '')::uuid`; sem contexto, o resultado é `NULL` e a política nega.
- Teste de integração obrigatório no CI: conectado como `crm_app` sem contexto, um `SELECT` em cada tabela de dado devolve zero linhas; com contexto da organização B, não vê a organização A; duas transações seguidas na mesma conexão do pool não herdam contexto.
- Tabelas do Better Auth (`user`, `session`, `account`, `verification`) ficam declaradas como exceção explícita ao AD-9 (sem `organization_id`), com GRANT mínimo para `crm_app`.

## A2. Unidade de transação e auditoria na mesma transação [Alta]

Par:
- História A (Fechamento da oportunidade, FR-11..15): chama a função SQL atômica de fechamento, que grava pedidos, muda o estágio e registra o ator (AD-2: "funções SQL garantem atomicidade e o registro de quem agiu"). A auditoria é gravada dentro da função.
- História B (Edição de Itens da oportunidade ou de Contato): o service chama `DealRepository.update(...)` e depois `AuditRepository.record(...)`, cada um com sua própria transação aberta pelo helper (AD-4: "toda operação do repository roda numa transação aberta por um único helper").

Como cada uma obedece:
- A: atomicidade no SQL, auditoria na mesma transação (Convenções: "Auditoria gravada na mesma transação da ação, FR-38").
- B: cada repository usa o helper; a auditoria é de outro repository, mas "na mesma ação do service". Nada no spine diz que o service compartilha a transação entre repositories.

Onde colide:
- Em B, se a segunda transação falhar, a mudança fica gravada sem auditoria (viola FR-38); se a primeira falhar e a segunda for chamada num `finally`, grava auditoria de algo que não aconteceu.
- Em A a auditoria registra um formato de evento (JSON no SQL); em B outro (objeto TS). O formato do evento de auditoria (campos, antes/depois, ator) não é contrato em nenhum AD. A consulta de auditoria do Admin lê dois formatos.
- Um caso de uso que chama dois repositories (por exemplo, converter Lead em Conta, Contato e Oportunidade) ou um service que chama outro service abre N transações. O AD-4 define o escopo da transação como "operação do repository", não como "caso de uso".

Correção proposta, AD novo "AD-17 — Unidade de trabalho e auditoria":
- A transação é aberta no service, uma por caso de uso: `withActor(session, async (tx) => ...)`. Repositories recebem `tx` como primeiro parâmetro e nunca abrem transação própria. Service que chama service passa o mesmo `tx`.
- Auditoria: `AuditRepository.record(tx, event)` é obrigatória em todo caso de uso que escreve; o formato do evento é um schema `zod` em `contracts/` (`actor_id`, `action` do catálogo `CRM_AUDIT_*`, `entity_type`, `entity_id`, `before`, `after`, `occurred_at`). Funções SQL atômicas não escrevem auditoria por conta própria: recebem o `tx` do service, ou o service grava o evento logo depois dentro da mesma transação.
- Alternativa mais robusta (recomendada para 6 usuários e poucas tabelas): gatilho de auditoria genérico no banco para INSERT/UPDATE/DELETE em tabelas de dado, lendo `app.user_id`, mais evento semântico gravado pelo service. Assim nenhuma história esquece. O catálogo de ações auditáveis tem teste que falha quando uma tabela de dado não tem gatilho.
- Teste: forçar falha na gravação da auditoria e verificar que a escrita de negócio também reverte.

## A3. Dinheiro: cálculo no TS sem proteção de concorrência, e dois donos do "total" [Alta]

Par:
- História A (Itens da oportunidade): o service lê os itens, calcula o valor com `calculateDealValue` no domain e grava `deals.value` pela função SQL, que "só grava o valor recebido" (AD-2).
- História B (Fechamento e Pedidos, ou Comissão): o service lê o valor/itens, gera os pedidos por distribuidor, e a Comissão usa a taxa do Usuário.

Como cada uma obedece:
- Ambas calculam só no domain, em centavos e pontos-base (AD-3), sem aceitar valor do cliente, e gravam pelo repository.

Onde colide:
1. O padrão "snapshot + token + commit" existente (`crm_commission_snapshot`/`crm_commit_commission`, recibo e `CRM_COMMISSION_STALE`, code-sweep seção 4) desapareceu do spine. Sem ele, o service calcula sobre uma leitura que pode ficar velha. Dois vendedores, ou o vendedor e um e-mail do operador, alterando itens ao mesmo tempo produzem `deals.value` que não bate com a soma dos itens gravados. O fechamento congela esse valor.
2. O SQL atual calcula o total do pedido como soma simples de `quantity * unit_price` e exige que o total enviado bata (code-sweep). O domain calcula o valor da oportunidade com itens opcionais e preço recorrente x12. O AD-2 lista "valor, preço, Comissão, alertas, Painel", mas não o total do Pedido nem de Parcelas e da Proposta. Quem escrever o Pedido pode manter a soma simples (mais um cálculo) ou criar `calculateOrderTotal` com regra levemente diferente. Dois donos do conceito "valor".
3. Um `CHECK` no banco que recalcula o total é regra de negócio em SQL, o que o AD-2 proíbe; sem `CHECK`, a divergência entre `deals.value` e itens passa.
4. O Painel (AD-2: função pura no domain) precisa de dados agregados. Uma história de Painel pode fazer `SUM(...)` e `date_trunc('month', ...)` no repository por desempenho; outra calcula no domain. O fechamento do mês (fuso `America/Sao_Paulo`) fica em dois lugares.

Correção proposta (aperta o AD-2 e acrescenta regra no AD-17):
- Todo cálculo e gravação de valor derivado acontece na mesma transação, com `SELECT ... FOR UPDATE` na linha pai (oportunidade ou pedido) e coluna `revision` incrementada a cada mutação. O service relê itens dentro do lock, calcula e grava. Dispensa token, mas o requisito é o mesmo: leitura e escrita no mesmo bloqueio.
- Lista fechada de grandezas calculadas pelo domain, cada uma com um único módulo dono: valor da oportunidade, total do Pedido, valor de Parcela, total da Proposta, Comissão, Comissão prevista, meta atingida, métricas do Painel. Qualquer outra "soma de dinheiro" nova entra no domain antes de aparecer em tela.
- Repository devolve fatos (linhas), nunca agregados monetários nem recortes de período. O período é uma função `periodBounds(month, tz)` no domain.
- Teste de propriedade: para qualquer sequência de mutações de itens, `deals.value` é igual a `calculateDealValue(itens persistidos)`.

## A4. Máquinas de estado com dois caminhos de mutação [Alta]

Par:
- História A (Link público da proposta, FR-18/19): a rota pública chama a função `crm_public` "assinar" e muda o estado da Proposta para assinada (AD-12).
- História B (ciclo de vida da Proposta, internamente): o service de Propostas permite cancelar, reenviar ou revisar com o papel `crm_app` (equivale a `crm_update_proposal_lifecycle` do código atual).

Como cada uma obedece:
- A usa só função do Link público, token com hash, expiração, contrato próprio de resposta.
- B usa a matriz FR-3, o dono do registro, o helper com RLS.

Onde colide:
- O spine não declara as transições válidas nem quem pode fazê-las. Cliente assina enquanto o vendedor cancela: o último a escrever vence. O vendedor edita os itens de uma proposta já assinada (o valor muda depois da assinatura). A assinatura ocorre depois que o token expirou e foi renovado.
- A mesma classe de conflito aparece em Pedido (status e alertas, FR-20..25), Parcela (paga, vencida), Comissão (`comissao_paga` e o congelamento pós-venda do code-sweep) e Oportunidade (`won`, valor congelado). O código atual mistura valores em português e inglês e usa funções SQL diferentes por entidade.

Correção proposta, AD novo "AD-18 — Estados e transições":
- Para cada entidade com estado (Oportunidade, Proposta, Pedido, Parcela, Comissão, Convite), o domain declara uma tabela de transições `{ de, para, quem, evento }`, e o service é o único chamador.
- Toda mutação de estado é `UPDATE ... SET status = :to WHERE id = :id AND status = :from` (atualização condicional); zero linhas afetadas devolve `CRM_STATE_CONFLICT` (409). Isso vale também para as funções do Link público, que recebem o mesmo conjunto de transições permitidas para o ator "cliente".
- Estados congelados (proposta assinada, oportunidade ganha) tornam os campos financeiros imutáveis por `CHECK`/gatilho que só consulta a coluna de estado; não recalcula nada.
- Teste de paridade, como o do AD-7: o enum de estados e a tabela de transições do domain batem com o `CHECK` do banco e com as funções públicas.
- Valores de enum em inglês, em um único idioma (hoje há `pedido_gerado`, `nf_emitida`, `Convertido`, `won`).

## A5. Idempotência e reenvio [Alta]

Par:
- História A (Criar Pedido manual) e História B (Vincular NF e gerar Parcelas).

Como cada uma obedece:
- Ambas validam com zod, checam permissão, usam o helper e gravam na transação.

Onde colide:
- O código atual tem recibos idempotentes e digest da intenção em `crm_internal.commercial_transaction_receipts` (code-sweep). O spine não os menciona e o AD-2 reduz as funções SQL a "atomicidade, constraints e registro de quem agiu". Duplo clique, retry do navegador ou uma função da Vercel reexecutada geram dois Pedidos ou dois conjuntos de Parcelas. Uma história implementa o recibo, outra não; ou cada uma inventa sua chave.
- O front não tem regra sobre como gerar a chave.

Correção proposta, AD novo "AD-19 — Idempotência":
- Toda escrita que cria registro ou transiciona estado aceita o cabeçalho `Idempotency-Key` (uuid gerado no cliente a cada intenção). Tabela `idempotency_keys` (`organization_id`, `actor_id`, `key`, `operation`, `request_hash`, `response`), unique em `(organization_id, key)`, gravada na mesma transação da ação (AD-17). Repetição com o mesmo hash devolve a resposta original; mesma chave com hash diferente devolve `CRM_IDEMPOTENCY_CONFLICT` (422).
- Retenção definida (por exemplo 7 dias) na configuração, não por história.

## A6. Escopo de leitura por dono (próprios x todos) e papéis [Média]

Par:
- História A (lista de Leads/Oportunidades): service filtra por dono para o vendedor com `WHERE owner_id = actor`.
- História B (Painel e Metas): a leitura passa pelo repository de métricas, só com RLS por organização.

Onde colide:
- O AD-4 garante isolamento por organização; o AD-7 diz que o service consulta a matriz "antes de qualquer leitura ou escrita", mas não diz que o filtro por dono é um parâmetro obrigatório do repository. O code-sweep já achou o caso (`getLeads` devolve tudo ao vendedor). Em B, vendedor vê totais de toda a organização, ou outro vendedor vê a Comissão de colega.
- O spine define 3 papéis (`admin`, `vendedor`, `operacoes`), enquanto o código atual tem 4 (`admin`, `manager`, `vendedor`, `support`). O AD-10 diz que "papéis" são transformados no script de migração, mas não diz a regra de mapeamento nem quem aprova; as listas de papéis literais no SQL atual (`manager`) continuam existindo até alguém reescrevê-las.

Correção proposta (aperta AD-7):
- O domain exporta `readScope(role, actorId)` devolvendo `'org' | 'own'`; todo método de listagem e agregação do repository recebe `scope` como parâmetro obrigatório do tipo (não opcional). Opção melhor: implementar o escopo como política RLS lendo `app.role` e `app.user_id` (definidos em A1), assim o repository não consegue esquecer. O teste de paridade do AD-7 cobre escopo de leitura, não só ação.
- Registrar no spine a tabela de mapeamento `admin|manager|vendedor|support -> admin|vendedor|operacoes` (decisão do dono) e eliminar `manager` e `support` das funções SQL.

## A7. Dois donos do Usuário: Better Auth `user` x `profiles` [Média]

Par:
- História A (FR-1): gera o schema com o CLI do Better Auth e mantém suas convenções.
- História B (FR-2, equipe): modela `profiles` com nome, e-mail, papel, Comissão por categoria.

Onde colide:
- Convenções: AD-9 e Convenções mandam `id uuid` gerado no banco, `snake_case`, tabelas no plural. O Better Auth gera por padrão ids `text` criados na aplicação, colunas em camelCase (`userId`, `createdAt`) e tabelas no singular (`user`, `session`, `account`). A história A pode seguir o CLI (violando AD-9) ou forçar o mapeamento (`fields`, `modelName`, `advanced.database.generateId`) de forma diferente de B. `profiles.auth_user_id` precisa ter o mesmo tipo do `user.id`; se um for `text` e o outro `uuid`, o `JOIN` falha ou exige cast em toda política.
- Nome e e-mail existem nas duas tabelas. Mudança de e-mail pelo Admin em `profiles` não muda `user.email`; o Entra pode mudar `user.email` no próximo login. Dois donos.
- AD-6 diz "login sem perfil ativo é recusado". O Better Auth cria `user`, `account` e `session` antes de qualquer verificação nossa (fluxo de OAuth com cadastro implícito). Uma história implementa a recusa depois da sessão criada (a sessão fica válida por cookie até alguém checar), outra bloqueia antes com hook de banco.

Correção proposta (aperta AD-6):
- `profiles` é o dono de tudo que o CRM mostra e decide (nome de exibição, e-mail de contato, papel, status). `user` do Better Auth guarda só identidade de credencial e é considerado derivado; nada do CRM lê `user.email` para decidir.
- IDs: configurar o Better Auth para ids uuid gerados pelo banco (`advanced.database.generateId`, confirmar a opção na versão fixada) e declarar `fields`/`modelName` para casar com `snake_case` e plural; a decisão e o schema final ficam num único arquivo `back/src/db/schema/auth.ts`.
- A recusa sem perfil ativo é feita em `databaseHooks.session.create.before` (e `user.create.before`) chamando `resolve_actor`; falha lança erro e impede a sessão. Teste: login Microsoft de um e-mail sem perfil não deixa linha em `session`.

## A8. Arquivos: presign, confirmação, órfãos [Média]

Par:
- História A (Anexar NF no Pedido, FR-22): emite URL pré-assinada, o navegador envia direto, e o front chama "confirmar".
- História B (Gerar proposta em PDF/DOCX, FR-17): o servidor gera o arquivo e grava no bucket pelo SDK.

Onde colide:
- AD-11 não define o fluxo de dois passos (reservar, enviar, confirmar), então A grava a linha em `documents` antes do envio (linha apontando para objeto inexistente) e B depois (objeto sem linha se a gravação falhar). O código atual tem fila de intenção de upload e limpeza de órfãos (`crm_reserve_storage_upload`, `crm_orphan_cleanup`); o spine não a menciona.
- A chave "começa pela `organization_id`", mas quem a monta não está dito. Se a chave vem do nome do arquivo enviado pelo cliente, há colisão e caracteres perigosos; se uma história aceita a chave do cliente no download, a organização no prefixo não protege nada.
- "Curta duração" não tem número. O Railway aceita até 90 dias; cada história escolhe um valor.
- Limites de tamanho, tipos MIME aceitos e verificação do objeto enviado não estão definidos. O navegador só consegue enviar para o bucket se o CORS do bucket estiver configurado (exigência da documentação do Railway).
- Railway Buckets não têm versionamento nem regras de ciclo de vida. Apagar um objeto é definitivo (só há restauração do bucket inteiro em até 52 horas após exclusão do bucket).

Correção proposta (aperta AD-11):
- Chave gerada só pelo servidor: `{organization_id}/{entity_type}/{uuid}`; o nome original vai em coluna do banco. Download e exclusão resolvem a chave pela linha do banco (com RLS), nunca por parâmetro do cliente.
- Fluxo único: `reservar` (linha `documents` com `status=pending`, expiração, tamanho e MIME esperados) -> `PUT` -> `confirmar` (service faz `HEAD` no objeto e confere tamanho e tipo; vira `ready`). Documento gerado no servidor passa pelo mesmo registro (reserva, envio, confirmação, na mesma unidade de trabalho do AD-17 quando possível). Um job semanal apaga `pending` expirados e objetos sem linha.
- Valores fixos na configuração: expiração do URL de download (por exemplo 5 minutos) e de upload (por exemplo 10 minutos), tamanho máximo, lista de MIME. CORS do bucket documentado em runbook, com as origens exatas dos ambientes.
- Exclusão lógica no banco; exclusão física só por job, com cópia prévia no B2 (que é a única proteção contra exclusão acidental, dado que o bucket não versiona).

## A9. Formato de dado compartilhado: dinheiro, quantidade, câmbio, percentual [Média]

Par:
- História A (Itens com preço por margem em USD, importação de lista de preço do fornecedor).
- História B (Comissão e Metas).

Como cada uma obedece:
- A: centavos inteiros, `currency` `BRL|USD`, `numeric(14,2)` no banco.
- B: percentuais em pontos-base inteiros.

Onde colide:
- O custo em USD de listas de preço e a taxa de câmbio têm mais de duas casas decimais. `numeric(14,2)` obriga a arredondar custo e preço unitário antes de multiplicar por quantidade e por 12 meses; "arredondamento em uma função" não diz se arredonda por linha ou no total. Resultado: A arredonda o preço unitário e depois multiplica; B arredonda o total; diferença de centavos entre proposta, pedido e comissão.
- Não há formato definido para taxa de câmbio, quantidade (inteira ou decimal) nem margem (a margem atual aceita casas decimais, como 33,33%); pontos-base inteiros truncam. O arredondamento "meio para cima" é "a confirmar pela caracterização", mas o formato do câmbio não é.
- Dinheiro no contrato é "centavos inteiros + `currency`", e um valor monetário em USD que vira BRL (política de câmbio P11 em Deferred) precisa do câmbio gravado junto, senão o relatório recalcula com outro valor.
- Datas: "cálculo de período no fuso America/Sao_Paulo" sem dizer quem calcula (ver A3).

Correção proposta (aperta AD-3):
- Definir um tipo `Money = { cents: integer, currency }` e `Rate = { micros: integer }` (taxas e margens com 6 casas, inteiro escalado), com quantidade em milésimos ou inteira (decidir), todos em `contracts/`. Colunas do banco `numeric(14,2)` para totais e `numeric(18,6)` para taxas e custos unitários.
- Regra de arredondamento: por linha de Item, depois soma (ou outra, decidida pela caracterização), em `roundMoney()`; nenhuma outra função arredonda.
- Todo valor convertido guarda `currency_original`, `rate` e `converted_at`.
- Limite superior aceito (`numeric(14,2)` = 10^12) validado no zod para evitar estouro de inteiro seguro do JS em somas de centavos (9 x 10^15), por exemplo `max 10^13` centavos.

## A10. Limite de requisições: dois limitadores e contador dentro da transação [Média]

Par:
- História A (login): o Better Auth tem limitador próprio nas rotas `/api/auth/*`.
- História B (Link público): usa o helper do AD-13 com a tabela de contadores do Postgres.

Onde colide:
- Se o helper do AD-13 incrementa o contador dentro da transação do pedido (AD-17) e o pedido falha, o `INSERT` do contador volta junto: tentativa errada de token não é contada. O limite deixa de proteger exatamente nas respostas de erro.
- `crm_public` só tem `EXECUTE` em funções do Link público; a tabela de contadores não tem `organization_id` (chave por IP ou token), então não cabe nas regras do AD-9 e nenhum papel tem concessão clara sobre ela.
- O Better Auth 1.7 mudou a interface do armazenamento de limite (`consume(key, rule)`); mantê-lo ligado cria um segundo limitador com valores diferentes.

Correção proposta (aperta AD-13):
- O incremento é uma função `SECURITY DEFINER` `crm_internal.rate_consume(key, rule)` que roda em transação própria e autônoma (conexão separada ou `dblink`-free: chamada anterior ao `BEGIN` do caso de uso), concedida a `crm_app` e `crm_public`. A tabela é exceção declarada ao AD-9.
- Configurar o Better Auth com o limitador desligado ou apontando para esse mesmo helper; um só conjunto de valores no arquivo de configuração.

## A11. Backup, restauração e RLS [Média]

Par:
- História A (Backup agendado no Railway cron, `pg_dump` para o B2).
- História B (Banco: aplicar `FORCE ROW LEVEL SECURITY` nas tabelas, criar papéis).

Onde colide:
- `pg_dump` falha com "query would be affected by row-level security policy" quando o papel usado não é dono nem tem `BYPASSRLS` (ou quando o dono está sujeito a `FORCE ROW LEVEL SECURITY`). A história A usa o papel mais à mão. O AD-5 só lista quatro papéis: `crm_ops` com `BYPASSRLS` é "só scripts de operador e migração" e "nunca configurado no app"; pôr essa credencial no serviço de cron é uma exceção não registrada. Usar `crm_migrator` (dono) quebra se B tiver `FORCE RLS`.
- `pg_dump` de um banco não leva os papéis (cluster). Restaurar em uma instância nova perde `crm_app`, `crm_public`, `crm_ops` e as concessões; as políticas referenciam papéis que não existem e a restauração falha ou fica aberta.
- O AD-9 diz que o CI cria o banco do zero, mas papéis são objetos de cluster e não entram nas migrations geradas pelo `drizzle-kit` (ele não gerencia papéis por padrão, só com `entities.roles`).

Correção proposta (aperta AD-5 e AD-9):
- Adicionar `crm_backup` (leitura total + `BYPASSRLS`, sem escrita) ao AD-5, credencial só no serviço de cron.
- Script versionado `back/db/bootstrap/roles.sql` (idempotente) criando papéis e concessões, executado antes das migrations no CI, no ambiente local e, por humano, no Railway. Faz parte do ensaio de restauração.
- O runbook de restauração inclui o bootstrap de papéis seguido do `pg_restore` e a conferência do NFR-8 sobre o catálogo.

## A12. Pequenos contratos que cada história decide sozinha [Baixa]

- `updated_at`: o AD-9 exige a coluna, mas não diz quem a mantém. Uma história seta no repository, outra por gatilho. Regra: gatilho único `set_updated_at()` em toda tabela.
- Erros do banco: o AD-8 define `CRM_*` e status, mas não como o erro de uma função SQL (`RAISE EXCEPTION`, violação de `CHECK`, `unique_violation`) vira código. Regra: SQLSTATE customizado por código (`CRMxx`) ou mensagem padronizada, mapeado numa tabela única em `back/src/repositories/db-errors.ts`; o service nunca expõe a mensagem do Postgres.
- Tabela de auditoria e de contadores: o AD-9 exige `updated_at` em toda tabela, mas a auditoria é imutável. Declarar a exceção.
- Rotas fora de `crm/*` (29 no code-sweep: assistente, e-mail, importações) precisam ser migradas para o envelope do AD-8 ou ficam em um segundo contrato. O AD-8 diz "toda resposta", mas o AD-1 só cita `route.ts` de domínios. Listar na Capability Map para qual domínio cada rota vai.
- O `profiles.role` é lido a cada requisição e as variáveis do helper vêm dessa leitura: num fluxo longo (geração de PPTX por vários segundos) o papel pode mudar no meio. Regra: o ator é resolvido uma vez por requisição, no início do caso de uso.
- Pool: o AD-4 usa uma transação por caso de uso (A2); a geração de documentos (segundos de CPU) não deve ocorrer dentro de uma transação aberta. Regra: gerar o arquivo fora da transação e só registrar dentro dela.

---

# Parte 2. Lente de versões e realidade (2026-12-07)

Método: consultas ao registro do npm (dist-tags) e às documentações oficiais, na data da revisão. "Confirmado" significa que li a página oficial ou o registro; "não confirmado" significa que a fonte consultada não diz.

## Tabela resumo

| Item do spine | Situação | Observação principal |
| --- | --- | --- |
| Better Auth 1.7.x, provedor Microsoft com tenant, `oid` | Confirmado, com ressalvas | `latest` = 1.7.30; `oid` como identificador; e-mail não é emitido por padrão e não é verificado |
| `@better-auth/drizzle-adapter` 1.7.x | Confirmado | `latest` = 1.7.30; migrations por sua ferramenta (Drizzle), não pelo adaptador |
| Drizzle ORM 0.45.x | Confirmado | `latest` = 0.45.4; linha v1 em `rc.6` |
| drizzle-kit 0.31.x | Confirmado | `latest` = 0.31.11 |
| Drizzle RLS em Postgres puro com `SET LOCAL` | Parcial | `pgPolicy` existe; sem helper de contexto para `node-postgres` na documentação; `SET LOCAL` não aceita bind |
| Railway Postgres com `CREATE ROLE` e `BYPASSRLS` | Não confirmado oficialmente | "quase stock", superusuário só por resposta não oficial; testar antes |
| Railway Buckets com URL pré-assinada | Confirmado | Sem versionamento, ciclo de vida nem backup; presign até 90 dias; CORS manual |
| Railway cron jobs | Confirmado | Mínimo 5 min, UTC, deve encerrar, sobreposição é pulada |
| `@vercel/functions` `attachDatabasePool` | Confirmado | `latest` = 3.12.2; exemplo oficial com `pg.Pool`; Drizzle não citado |
| Backblaze B2 compatível com S3 | Confirmado, com ressalva | Assinatura v4; chave de aplicação; buckets anteriores a 2020-05-04 não são S3 |

## Better Auth com provedor Microsoft e adaptador Drizzle

Confirmado:
- `better-auth` `latest` = 1.7.30 (também existem `rc` 1.7.0-rc.6 e `beta` 1.8.0-beta.12). `@better-auth/drizzle-adapter` `latest` = 1.7.30. O spine "1.7.x" é válido, mas prefira fixar a versão exata e o lockfile.
- O provedor Microsoft aceita `tenantId`, `authority`, `prompt`, `clientSecret` ou `clientAssertion` (https://better-auth.com/docs/authentication/microsoft.md).
- Desde a 1.7 o identificador da conta Microsoft é a claim `oid` verificada (não `sub`); `mapProfileToUser` não consegue substituí-la. Como o banco é novo, não há migração `sub -> oid` a fazer; o spine já se apoia no `oid` (AD-6), coerente.
- Guia de upgrade 1.7: o adaptador Drizzle passa a lançar erro em contagem de linhas inválida; as chaves de relação mudam com `usePlural: true` (relevante para o AD-9, que exige tabelas no plural); a CLI `auth` exige Node 22.12 ou superior (spine fixa "Node 22 LTS": fixar também o patch no CI); em plataformas serverless, o logout só revoga tokens de acesso se `advanced.backgroundTasks.handler` estiver configurado (na Vercel, usar `waitUntil` de `@vercel/functions`). Os dois últimos itens não estão no spine.
- Atenção às versões 1.7.0 a 1.7.2 (coluna `issuer` obrigatória removida em 1.7.3); a 1.7.30 não tem o problema.
- Opção `usePlural` e `schemaName` existem para o adaptador Drizzle em Postgres (https://better-auth.com/docs/adapters/drizzle.md).
- Consentimento incremental: `linkSocial` com `scopes` adicionais é suportado desde a 1.2.7 (https://better-auth.com/docs/concepts/oauth.md); na 1.7 os escopos concedidos são preservados após novo login e refresh.

Não se confirma ou precisa ajuste:
1. Restrição a um tenant: os exemplos da documentação usam `tenantId: 'common'`. Para restringir à Infodive, `tenantId` deve ser o GUID do tenant (o guia 1.7 diz que a variante "helper genérico" exige GUID concreto). Escrever isso no AD-6: "tenant = GUID, não `common`/`organizations`".
2. E-mail como chave do primeiro vínculo (AD-6): a página do provedor diz que o Entra não emite `email` por padrão para usuários gerenciados, que o valor é mutável pelo tenant e não verificado pela Microsoft, e recomenda usar `oid` (e `tid`) como âncora de identidade. Consequências: (a) é preciso configurar a claim opcional `email` no registro do aplicativo no Entra, senão o primeiro login não tem o que casar; (b) o vínculo por e-mail tem risco de tomada de perfil por quem controla o atributo de e-mail no tenant; (c) uma discussão da comunidade relata que a Microsoft não envia `email_verified`, o que impede o vínculo implícito do Better Auth, de modo que o vínculo precisa ser o do próprio CRM (como o spine já planeja). Recomendação: o Admin pré-cadastra o perfil com o e-mail; o primeiro login só vincula se `tid` = GUID configurado, o e-mail normalizado (minúsculas) coincide e o perfil ainda não tem `oid`; todo vínculo vai para a auditoria, e o Admin vê "aguardando primeiro login".
3. Criptografia do token de e-mail na tabela de contas (AD-14): as páginas consultadas (provedor Microsoft, OAuth, guia 1.7) não documentam a criptografia de tokens em repouso. Confirmar na documentação de opções (`account` options) da versão fixada antes de manter a frase "criptografado" no AD-14; senão especificar criptografia própria (por exemplo AES-GCM com chave em variável de ambiente) na coluna.
4. `offline_access`: o AD-14 diz "só `openid profile email`" no login e `Mail.Read`/`Mail.Send` no consentimento separado, mas sem `offline_access` não há refresh token e o acesso ao e-mail expira em cerca de uma hora. Incluir `offline_access` no consentimento de e-mail (e decidir se entra no login). Além disso, o novo login com escopos mínimos pode reescrever o token na mesma linha de `account` (o provedor é o mesmo); definir "e-mail conectado = `account.scope` contém `Mail.*` e há refresh token" e testar o ciclo login, conectar, relogin.
5. "Desconectar apaga o token e revoga o consentimento" (AD-14): não verifiquei esse trecho. Pelo que sei da Graph, apagar o token local não revoga o consentimento do usuário no Entra; revogar a concessão exige permissão administrativa sobre as concessões OAuth2 (`DelegatedPermissionGrant`) ou ação do usuário na página de aplicativos. Tratar como não confirmado: reescrever como "apaga o token localmente e orienta o Usuário a remover o acesso em Meus Aplicativos", ou validar a chamada de revogação num tenant de teste.

## Drizzle ORM 0.45.x com RLS em Postgres puro e `SET LOCAL` via transação

Confirmado:
- `drizzle-orm` `latest` = 0.45.4 e `drizzle-kit` `latest` = 0.31.11 (a linha v1 está em `1.0.0-rc.6`; o spine escolhe corretamente a estável).
- `pgPolicy`, `pgRole` e `.existing()` existem; tabela com RLS e sem política é "negar tudo"; o `drizzle-kit` só gerencia papéis com `entities.roles` ativado (https://orm.drizzle.team/docs/rls).

Não se confirma ou precisa ajuste:
1. A página de RLS do Drizzle consultada reflete a documentação mais nova (menciona `.enableRLS()` como obsoleto na v1 e `pgTable.withRLS`). Na 0.45.x o método atual pode ser diferente; copiar exemplos da documentação sem conferir a versão fixada quebra o build. Regra: o schema usa a API da 0.45.4; um teste de geração de migration roda no CI.
2. A documentação não traz exemplo de contexto de RLS (`set_config`) com `node-postgres`; o único exemplo oficial é da Supabase, em outro driver. Funciona na prática, porque `db.transaction` mantém uma conexão, mas o helper é código nosso. Requisitos: usar `select set_config($1, $2, true)` (o `SET LOCAL` literal não aceita parâmetros, ver A1), dentro de `db.transaction`, e nunca `set_config(..., false)`.
3. O `drizzle-kit generate` emite `CREATE POLICY ... TO <papel>`; se o papel não existir na criação do banco, a migration falha. Ver A11 (bootstrap de papéis).
4. Políticas e `SECURITY DEFINER`: o Drizzle não modela funções do banco; elas ficam em migrations SQL manuais (o `drizzle-kit generate --custom` serve). O AD-9 deve dizer isso, senão cada história decide.

## Railway Postgres com papéis customizados (`CREATE ROLE`, `BYPASSRLS`)

Não confirmado oficialmente:
- A página oficial de PostgreSQL do Railway diz que o serviço usa a imagem oficial do Postgres do Docker Hub, com extensões incluídas (`pgvector`, PostGIS, `pgaudit`, `pg_cron`, `pgmq`), e não diz nada sobre o privilégio do usuário padrão nem sobre `CREATE ROLE`/`BYPASSRLS` (https://docs.railway.com/databases/postgresql).
- Em um fórum do Railway, um funcionário afirma que os bancos são "quase stock" e que se faz "como em qualquer Postgres via Docker"; uma resposta de bot do mesmo fórum diz que o Railway provisiona superusuário. Na imagem oficial, o usuário de `POSTGRES_USER` é superusuário, então `CREATE ROLE ... BYPASSRLS` deve funcionar, mas isso é inferência de fonte não oficial.
- Ação: antes de fechar o AD-5, criar uma instância de teste no Railway e executar `CREATE ROLE crm_ops LOGIN BYPASSRLS`, `CREATE ROLE crm_app LOGIN NOBYPASSRLS`, `SELECT rolsuper FROM pg_roles WHERE rolname = current_user`. Registrar o resultado no memlog. Se o usuário não for superusuário, só `crm_ops` com `BYPASSRLS` fica inviável (somente superusuário concede `BYPASSRLS`), e o plano de migração e de backup precisa usar o próprio usuário padrão.

Outros pontos do Railway:
- Versão do PostgreSQL: o spine diz "versão padrão do template, a mesma em todos os ambientes", mas a documentação não informa a versão. Fixar a versão maior explicitamente (por exemplo a que o CI usa no service container) e conferir `SHOW server_version` em cada ambiente; o `pg_dump` do cron precisa ser da mesma versão maior ou mais nova.
- Limite de conexões e `max_connections` do Railway Hobby: não encontrei documentação. Com Fluid compute, várias instâncias, cada uma com um pool, é fácil estourar. Definir `max` do pool e `idleTimeoutMillis` (a Vercel sugere ~5 s) e medir.
- Acesso a partir da Vercel: o banco só é alcançável de fora pelo proxy TCP público; a rede privada do Railway é para serviços do projeto. Não encontrei na documentação consultada o custo de tráfego de saída pelo proxy TCP; se for cobrado por GB, entra no custo mensal. Não confirmado. Também há latência entre regiões: "mesma região" só é possível se a região do Railway existir como região de funções da Vercel; conferir.
- `pg_cron` existe na imagem; para tarefas só de banco ele evitaria um serviço de cron separado, mas a decisão de usar o cron do Railway (spine) é válida e já está no Deferred.

## Railway Buckets com URL pré-assinada

Confirmado (https://docs.railway.com/storage-buckets, https://docs.railway.com/storage-buckets/uploading-serving):
- S3-compatível; privado; URLs pré-assinadas para GET e PUT; operações suportadas: Put, Get, Head, Delete, List V1/V2, Copy, tags, multipart. Armazenamento US$ 0,015 por GB-mês; chamadas S3 e egress do bucket gratuitos; objetos criptografados em repouso; cada ambiente tem bucket e credenciais isolados.

Restrições que o spine não menciona:
1. Sem versionamento, sem bloqueio de objeto, sem regras de ciclo de vida, sem criptografia no servidor configurável e sem backup automático do bucket. Exclusão de objeto é irreversível: o B2 vira a única cópia de segurança (ver A8).
2. A URL pode durar até 90 dias; "curta duração" precisa de número.
3. Upload direto do navegador exige configurar CORS do bucket (o comando `put-bucket-cors` da documentação). Sem isso a história de anexos falha só no navegador.
4. A região é fixada na criação e não pode mudar.
5. Páginas da documentação não informam a região exigida na assinatura nem o estilo de endereçamento (a documentação cita estilo virtual-hosted; buckets antigos podem exigir path-style). Não encontrei requisito de plano para Hobby.
6. Compatibilidade do SDK: versões recentes do `@aws-sdk/client-s3` v3 passaram a enviar soma de verificação padrão em uploads, o que alguns armazenamentos compatíveis com S3 (entre eles o B2) rejeitam. Não confirmei para o Railway; mitigar configurando `requestChecksumCalculation: 'WHEN_REQUIRED'` e `responseChecksumValidation: 'WHEN_REQUIRED'` no cliente e testando upload, URL pré-assinada e multipart em homologação.
7. Um fórum do Railway indica que o armazenamento de base é o Tigris (não é fonte oficial); relevante se o suporte S3 tiver diferenças.

## Railway cron jobs

Confirmado (https://docs.railway.com/cron-jobs): expressão crontab, mínimo de 5 minutos entre execuções, fuso UTC, o serviço deve encerrar ao terminar (o Railway não encerra a implantação), execução anterior ainda ativa faz a nova ser pulada, horário pode variar alguns minutos, comandos `railway cron list` e `railway cron run`.

Não se confirma ou precisa ajuste:
- A documentação lista "backup diário do banco" como caso de uso, mas não cobre imagem, `pg_dump` ou envio para S3. O serviço de backup precisa de uma imagem com `pg_dump` da versão certa e cliente S3 (por exemplo `rclone` ou AWS CLI), o que não vem pronto. Criar o serviço de backup é uma história de infraestrutura, não configuração.
- UTC: horários de backup e de qualquer job futuro de automação (Deferred) devem ser convertidos; a janela de 5 minutos e o atraso de alguns minutos são aceitáveis para backup, mas devem ser lembrados antes de usar o cron para "automações por tempo" da release 2.
- Cópia do bucket para o B2 via cron: sem limite de tempo documentado, mas a sobreposição é pulada silenciosamente; o job precisa registrar sucesso e falha (alerta) para que uma execução presa não deixe o backup parado sem aviso. A observabilidade do Deferred ("os logs bastam") não cobre isso; sugerir uma checagem do último backup bem-sucedido na tela de Admin.

## `@vercel/functions` e `attachDatabasePool`

Confirmado: `@vercel/functions` `latest` = 3.12.2. O guia oficial (https://vercel.com/kb/guide/efficiently-manage-database-connection-pools-with-fluid-compute) usa `pg.Pool` criado no escopo global e `attachDatabasePool(pool)`; recomenda `idleTimeoutMillis` curto (~5 s), não usar `max: 1` e liberação gradual (rolling releases). Fluid compute é o padrão para projetos criados desde 2025-04-23 (o memlog cita o mesmo guia).

Pontos a observar:
- O guia não cita Drizzle; como o Drizzle sobre `pg` recebe o `Pool`, `attachDatabasePool(pool)` com o mesmo pool deve funcionar, mas vale um teste. Como são dois papéis (`crm_app` e `crm_public`), são dois pools, cada um com `attachDatabasePool`, e o total de conexões por instância dobra.
- Os limites do Railway Hobby (ver acima) e o número de instâncias simultâneas da Vercel definem o `max`; sem medição, é um risco de produção.

## Backblaze B2 compatível com S3

Confirmado (https://www.backblaze.com/docs/cloud-storage-s3-compatible-app-keys): API S3 com assinatura v4, endpoint `https://s3.<região>.backblazeb2.com`, ID da chave de aplicação como access key e a chave como secret.

Ressalvas:
1. A chave mestra não funciona na API S3; é preciso criar uma chave de aplicação. Se restrita a um bucket, precisa da capacidade `listAllBucketNames` para integrações e SDKs.
2. Buckets criados antes de 2020-05-04 não são compatíveis com S3 (documentação do Cyberduck sobre o B2). O spine diz "conta existente"; se o bucket de backup for um bucket antigo, criar um novo.
3. O SDK da AWS e as somas de verificação padrão: ver item 6 de Railway Buckets.
4. Retenção dos backups está em Deferred; recomendo decidir cedo, porque o B2 tem bloqueio de objeto e regras de ciclo de vida (o Railway não), e isso é o que compensa a falta de versionamento no bucket de produção.

## Demais versões do Stack (conferência rápida)

- Do memlog, conferidos no npm em 2026-12-07: `drizzle-orm` 0.45.4, `drizzle-kit` 0.31.11, `better-auth` e `@better-auth/drizzle-adapter` 1.7.30, `@vercel/functions` 3.12.2 (reconfirmados nesta revisão). `pg` 8.23.x, `zod` 4.x, `@aws-sdk/client-s3` 3.x e `exceljs` 4.4.x não foram reconsultados nesta revisão.
- O spine fixa Vitest 3.2.4 e TypeScript 5.9.3 do repositório (há versões mais novas, mas upgrade está fora de escopo; ok).
- A tabela do Stack usa "x" em várias linhas (0.45.x, 1.7.x, 4.x). Para reprodutibilidade das histórias, fixar versões exatas no `package.json` e `package-lock.json`, não só no spine.

---

# Resumo das mudanças propostas ao spine

Novos ADs:
- AD-16 Contexto do ator e ponto único de acesso ao banco (resolve_actor, `set_config`, políticas com `NULLIF`, `db` bruto não exportado).
- AD-17 Unidade de trabalho e auditoria (transação por caso de uso, `tx` nos repositories, evento de auditoria com schema, gatilho).
- AD-18 Estados e transições (tabela de transições no domain, atualização condicional, paridade com banco e funções públicas).
- AD-19 Idempotência (`Idempotency-Key`, tabela, mesma transação).

Regras a apertar:
- AD-2: lista fechada de grandezas calculadas (incluindo total do Pedido, Parcela e Proposta), lock e `revision` na mesma transação, repository sem agregados monetários.
- AD-3: tipos `Money` e `Rate`, regra de arredondamento por linha, escala das taxas, limites.
- AD-5 e AD-9: papel `crm_backup`, script de bootstrap de papéis, funções `SECURITY DEFINER` em migration manual, exceções de tabela (auth, contadores, auditoria).
- AD-6: tenant por GUID, `email` como claim opcional, vínculo com `tid` e normalização, `profiles` como dono, ids e nomes do Better Auth, recusa antes de criar sessão.
- AD-7: escopo de leitura por dono (política RLS ou parâmetro obrigatório) e mapeamento dos papéis atuais.
- AD-11: chave gerada pelo servidor, fluxo reservar/enviar/confirmar, valores de expiração, tamanho, MIME, CORS, exclusão lógica e física.
- AD-13: incremento em transação autônoma, um único limitador.
- AD-14: `offline_access`, criptografia do token (confirmar) e redação da revogação.
- Convenções: gatilho `set_updated_at`, mapa único de erros de banco para `CRM_*`.

Pontos a testar antes de fechar o spine (sem custo relevante): superusuário e `BYPASSRLS` num Postgres de teste do Railway; upload, URL pré-assinada e multipart com o AWS SDK no Railway Bucket e no B2; opção de criptografia de tokens do Better Auth na 1.7.30; `advanced.database.generateId` com uuid; claim opcional `email` no Entra.

Fontes consultadas: https://www.npmjs.com (via registry.npmjs.org, dist-tags de drizzle-orm, drizzle-kit, better-auth, @better-auth/drizzle-adapter, @vercel/functions), https://better-auth.com/docs/authentication/microsoft.md, https://better-auth.com/docs/guides/1-7-upgrade-guide.md, https://better-auth.com/docs/concepts/oauth.md, https://better-auth.com/docs/adapters/drizzle.md, https://orm.drizzle.team/docs/rls, https://docs.railway.com/databases/postgresql, https://docs.railway.com/storage-buckets, https://docs.railway.com/storage-buckets/uploading-serving, https://docs.railway.com/cron-jobs, https://station.railway.com/questions/is-there-a-way-to-add-readonly-user-to-p-f1bca1d4, https://vercel.com/kb/guide/efficiently-manage-database-connection-pools-with-fluid-compute, https://www.backblaze.com/docs/cloud-storage-s3-compatible-app-keys.
