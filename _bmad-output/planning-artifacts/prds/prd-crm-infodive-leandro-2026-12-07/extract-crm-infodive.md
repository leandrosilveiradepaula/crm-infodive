# Digest do CRM-Infodive para o PRD brownfield

Gerado em 07/12/2026. Fontes lidas por inteiro (pasta `/Users/lns7_/Projetos/CRM-Infodive/_bmad-output/planning-artifacts/`):

- `DESIGN.md` = `ux-designs/ux-CRM-Infodive-2026-11-13/DESIGN.md` (final, atualizado em 01/12/2026)
- `EXPERIENCE.md` = `ux-designs/ux-CRM-Infodive-2026-11-13/EXPERIENCE.md` (final, atualizado em 01/12/2026)
- `perguntas-pendentes.md`
- `prd.md` = `prds/prd-CRM-Infodive-2026-11-13/prd.md` (final, atualizado em 01/12/2026). Usado só para regras de negócio, papéis e processo de venda. Stack e arquitetura foram ignoradas.

Convenções: FR-n é o requisito numerado do `prd.md`. `[ASSUMPTION]` é marcação original dos documentos e significa regra pressuposta, ainda não confirmada. "Confirmado em 01/12" é como o próprio PRD marca a decisão do dono nessa data.

Contexto: CRM interno da Infodive, integradora de TI B2B, com 6 usuários (2 Admins, 3 Vendedores, 1 Operações). Interface em português do Brasil, valores em reais, uso em computador, sem versão para celular na v1. Meta de entrada no ar: março de 2027 (`prd.md` §1).

---

## 1. Princípios de design e experiência

### 1.1 Postura e sensação do produto (`DESIGN.md`, Brand & Style, Colors, Elevation)

- Ferramenta de trabalho de seis pessoas, não produto de consumo. Sóbria, corporativa, fundo claro, bordas finas, um único azul como cor de ação.
- Identidade herdada do site da Infodive: IBM Plex Sans, azul da marca. A estrutura de aplicação vem do kit "Venture" do Figma: barra lateral, barra superior com busca, título com abas, cartões de KPI, tabelas e gaveta lateral.
- Pedido do dono: "o mais visual possível, com dashboards". A resposta do design é "gráfico com informação, sem efeito": colunas e barras na paleta da marca, números grandes, cor que significa algo.
- Proibidos: neon, brilho, gradiente, sombra pesada, animação que distraia. Hierarquia por borda fina e fundo, não por sombra (exceções: Gaveta e Janela modal). O degradê da marca só aparece na tela Entrar.
- Sem comemoração ao fechar venda: nada de animação, confete ou som. A consequência do fechamento é o convite a Fazer pedido (`EXPERIENCE.md`, Inspiration & Anti-patterns e Voice and Tone).
- O reconhecimento imediato da Fase da Oportunidade e do Status da Nota pelo Chip colorido, sempre com o nome por extenso, é a principal ajuda visual do produto.
- Cor nunca é a única informação. Fase, Status, Temperatura, atraso, Meta atingida e Notificação não lida têm sempre palavra ou ícone além da cor (`EXPERIENCE.md`, Accessibility Floor).
- Significado das cores: azul é só ação e foco. Vermelho é atenção, perda ou erro, nunca decoração. Âmbar é Negotiation, "Aguardando pedido", Previsão atrasada e avisos que não bloqueiam. Verde-água escuro é só dinheiro já fechado (`DESIGN.md`, Colors).
- Sem modo escuro na v1 `[ASSUMPTION]`.
- Barra lateral escura por causa do logo (decisão de rascunho, registrada para validação do dono). Há também um `[ASSUMPTION: confirmar com o dono]` sobre o azul escuro dos gráficos (`DESIGN.md`, Colors).

### 1.2 Densidade e layout

- Densidade moderada, herdada do kit Venture. Escala de espaçamento de 4 px. Referência de projeto: 1440 px (`DESIGN.md`, Layout & Spacing).
- Casca: barra lateral fixa à esquerda, barra superior com busca global, sino e menu do usuário, faixa de título com abas e ações, e área de conteúdo. Sem largura máxima: tabelas ocupam o espaço disponível.
- KPIs em 4 colunas. Detalhe de Oportunidade em duas colunas (principal mais lateral). Quadro (kanban) com 4 colunas: Qualify, Proposal, Negotiation e Ganhas.
- Gaveta lateral e Janela modal são modais (fundo inerte). Uma Gaveta pode abrir sobre qualquer lista; uma Janela modal nunca abre sobre outra.
- Abaixo de 1024 px a casca vira uma coluna, sem layout específico de celular. Navegadores-alvo: versões atuais de Chrome, Edge e Safari (`EXPERIENCE.md`, Responsive & Platform).
- Números e datas: `R$ 327.000` em tabelas, `R$ 4,82 mi` e `R$ 480 mil` em KPIs, `Q1/2027` (trimestre sempre com ano), datas `16/11/2026`, algarismos tabulares.
- Fonte IBM Plex Sans empacotada junto ao front-end (licença OFL), sem serviço externo.

### 1.3 Navegação

- O menu é montado por Perfil na barra lateral. Cada Perfil tem tela inicial própria: Admin abre no Painel, Vendedor em Minhas Oportunidades, Operações em Pedidos (`EXPERIENCE.md`, Information Architecture).
- A mesma tela muda conforme o Perfil. Nunca se reaproveita a tela de um Perfil em outro sem as diferenças documentadas.
- A barra lateral é recolhível (a escolha fica lembrada) e mostra contador de Notificações. Abaixo de 1024 px vira menu no topo.
- Busca global com `⌘K` ou `Ctrl+K`: Clientes (nome ou CNPJ), Oportunidades (número) e Produtos (descrição ou Fabricante), sempre no escopo do Perfil.
- O sistema consulta Notificações a cada 30 segundos. Não há tempo real nem e-mail. Só os contadores atualizam sozinhos, e a lista em leitura nunca é reordenada sob o usuário.
- Abas ativas ficam na URL. Filtro e ordem na URL. Paginação de 25 linhas.
- Resultados esperados de ação: cada ação leva a um destino definido (por exemplo, Converter Lead abre a Oportunidade criada; Enviar pedido vai a Pedidos filtrado na venda). Tabela completa em `EXPERIENCE.md`, "Para onde o usuário vai depois de cada ação".

### 1.4 Padrões de interação (requisitos de produto)

- Abertura por Gaveta ou Janela, mas tudo o que abre ou age é link ou botão alcançável por teclado. Clicar na linha inteira é só reforço do mouse.
- Nenhum botão de envio é desabilitado por Campo vazio. Ao clicar, a validação roda, mostra resumo de erros no topo e leva o foco ao primeiro erro. Quando uma regra de negócio impede a ação, o botão fica focável e o motivo aparece em texto visível ao lado.
- Ação irreversível ou de alto impacto pede Janela de confirmação que diz o efeito. Lista: Fechar como perdida, Ir para Negotiation, Voltar de Fase, Fechar como ganha, Reabrir negociação, Enviar para a Operações, Devolver, Cancelar venda, Retirar arquivo, Transferir, Suspender, Desvincular.
- Botão de risco: contorno vermelho, nunca preenchido.
- No máximo um botão primário por faixa de ações.
- Gravação automática em Dados da Oportunidade, número e descrição da proposta e Fazer pedido, com estado "Salvando", "Salvo" ou "Não salvo" e Tentar de novo. Gravar nunca move o foco.
- Edição simultânea: aviso de que outra pessoa alterou, com o digitado preservado.
- Ações de alto impacto (mudar Perfil, Suspender, Transferir, Cancelar venda) pedem reautenticação Microsoft se a última passou de 15 minutos. O formulário volta preservado.
- Sessão: aviso 2 minutos antes de expirar. 30 minutos de inatividade ou 12 horas de sessão `[ASSUMPTION da arquitetura]`.
- Linhas do tempo (Ações, Fases, Vínculos, Status da Nota) são cronológicas, com data, hora e autor (e motivo na Nota). Não são editáveis nem apagáveis.
- Tabelas reais, ordenáveis, com link nativo no nome ou número. Sem rolagem infinita.
- Gráficos de colunas empilhadas por Temperatura, com valor em texto e botão "Ver como tabela". Mapa de calor com nome da Temperatura, percentual, valor e quantidade em cada quadro.
- Quadro sem arrastar cartões na v1 `[ASSUMPTION]`: a Fase muda por botão explícito.
- Proibido em toda a v1: rolagem infinita, arrastar cartões entre colunas, ação só ao passar o mouse, empilhar Janelas modais, botão de envio desabilitado por Campo vazio, sons e animações de comemoração.
- Painel igual para os dois Admins, sem widgets configuráveis (rejeitado).
- Cobrança ativa do Vendedor por Oportunidade parada fica para a segunda etapa. Na v1 as paradas só são destacadas no Painel (rejeitado na v1).
- Microcopy: português do Brasil, direto, mesmo tom para todos os Perfis. Os termos do glossário do PRD valem sem sinônimos (Pegar, Responsável, Nota, Status só da Nota, e assim por diante). Mensagens de erro dizem o que aconteceu e o que fazer, sem códigos internos. Oportunidade ou Lead de outro Vendedor aberto por endereço mostra "Não encontramos esta página.", sem revelar que existe.
- Acessibilidade: WCAG 2.2 AA, teclado completo, foco visível, regiões `status` e `alert`, zoom até 400%, `prefers-reduced-motion`. Teste manual de cerca de 30 minutos com VoiceOver antes do lançamento (Painel, proposta, Fazer pedido e Transferir).

---

## 2. Telas e áreas previstas no design

Fonte: `EXPERIENCE.md`, Information Architecture e Key Flows. Os mockups citados nos documentos estão em `ux-designs/ux-CRM-Infodive-2026-11-13/mockups/`.

### 2.1 Telas por Perfil (menu)

| Perfil | Tela inicial | Demais itens do menu |
| --- | --- | --- |
| Admin | Painel | Oportunidades (todas), Leads, Pedidos, Clientes, Catálogo, Notificações, Usuários e Perfis, Metas, Auditoria |
| Vendedor | Minhas Oportunidades (Quadro e Lista, com a barra da própria Meta acima) | Meus Leads, Pedidos, Clientes, Catálogo, Minhas Metas, Notificações |
| Operações | Pedidos | Clientes (somente leitura), Catálogo, Notificações |

### 2.2 Telas de detalhe

- **Oportunidade:** Etapas da Fase, lista de propostas, dados, RO, Ações, valor, histórico de Fases e de pedido.
- **Proposta:** página própria, com Editor de linhas e Resumo de valor.
- **Fazer pedido:** página com quatro passos (proposta vendida, pagamento, endereços de entrega, itens) e cartão fixo "Antes de enviar".
- **Cliente:** dados, CNPJs com Endereço e Inscrições, Contatos, Vínculo, Oportunidades e histórico de Vínculos.
- **Gavetas:** Lead, Produto, Cliente, Contato, Endereço de entrega e Nota. A linha de proposta usa a Janela de linha.
- **Telas de sistema (sem menu):** Entrar, Sem Perfil ("Aguardando liberação"), Acesso suspenso, Acesso negado e 404, Manutenção, Erro.

### 2.3 Componentes e áreas internas relevantes

- **Painel (Admin):**
  - KPIs e Painel por Fase.
  - Gráficos de Proposal e de Negotiation por trimestre e Temperatura.
  - Valor fechado e Previsão de recebimento (só Admin), com filtro de período.
  - Mapa de calor (só Admin) e Paradas (com o N editável).
  - Barras de Meta por Vendedor.
  - Listas de "vendas sem pedido enviado" e "pedidos aguardando a Operações".
- **Pedidos:** uma linha por Nota, com cabeçalho em dois níveis ("Da Oportunidade (automático)" e "Pedido e nota fiscal"), subtotais e aba "Falta fazer o pedido".
- **Gaveta da Nota:** Status, tipo, NF-e, RPS, total, margem, Editor de parcelas, arquivos, histórico, Devolver, Corrigir dados do pedido e Outra nota.
- **Janelas modais:** linha, Registrar RO, Registrar Ação, Fechar como ganha, Fechar como perdida, Reabrir negociação, Nova versão, Alterar com motivo, Cancelar venda, Transferir, Devolver, Retirar arquivo.
- **Usuários e Perfis:** concessão de Admin com "Aguardando confirmação do outro Admin". **Auditoria:** consulta só do Admin. **Metas:** edição por Admin, "Minhas Metas" só leitura para o Vendedor.
- **Notificações:** por Perfil (ver §5).

### 2.4 Variações por Perfil nas telas compartilhadas (`EXPERIENCE.md`)

- **Clientes:**
  - Vendedor: abas Todos, Meus e Livres, mais Pegar e Novo Cliente.
  - Admin: sem Pegar, filtro por Vendedor, Transferir e Desvincular em qualquer Cliente.
  - Operações: somente leitura.
- **Leads:** só o Vendedor dono e o Admin (coluna Dono e filtro por Vendedor). Operações não vê.
- **Catálogo:** igual para os três Perfis, com abas por Categoria.
- **Oportunidade:** Vendedor vê só as próprias. Admin vê todas. Operações vê só as ganhas com pedido enviado, em leitura, com "Alterar com motivo".
- **Metas:** Vendedor vê só a própria. Admin vê todas, editáveis. Operações não vê.

### 2.5 Fluxos-chave documentados

UJ-1 (Lead até propostas), UJ-2 (negociar, ganhar e fazer pedido), UJ-3 (perder), UJ-4 (Admin acompanha), UJ-5 (Transferir Cliente), UJ-6 (Operações acompanha o pedido). Apoio: alterar venda com pedido, reabrir negociação, registrar Ação, cancelar venda, conceder Perfil Admin, primeiro acesso.

---

## 3. Regras de negócio

Abreviação de fonte: `prd.md §x FR-n`.

### 3.1 Regras confirmadas

**Valor de Oportunidade e proposta**

- Não existe valor antes da Fase Proposal. Em Leads e Qualify nenhuma tela, lista, busca, Painel ou Notificação mostra valor, e o servidor não envia valores de fases sem preço ao navegador. (`prd.md §4.4 intro`, FR-18, FR-21; §5 Segurança)
- O valor da Oportunidade nunca é digitado. Ele é o da proposta que vale: a principal em Proposal; a escolhida em Negotiation e em Fechado ganho. Soma Itens, Adicionais e Serviços. (`prd.md §4.4 FR-21`)
- Item comum: compra unitária mais margem em percentual sobre a compra. Venda unitária = compra × (1 + percentual ÷ 100). (`§4.4 FR-18`)
- Item BID: o Vendedor informa o valor de venda por unidade e a margem em percentual sobre esse valor, que vem do documento do BID. O percentual é obrigatório, e acima de 100% é recusado. Compra unitária = valor − margem. BID é por Item, nunca da proposta inteira. O Adicional e o Serviço nunca são BID. (`§4.4 FR-18`, FR-19, FR-20)
- Total do Item = quantidade × venda unitária. Arredondamento a centavos, e o total usa o valor já arredondado. A quantidade é inteira maior que zero, e valores e margens não são negativos. (`§4.4 FR-18`)
- Serviço tem compra e margem únicas, que não se multiplicam pela quantidade dos Itens. (`§4.4 FR-20`)
- Adicional tem quantidade que começa igual à do Item (editável) e valores em compra e margem em percentual. (`§4.4 FR-19`; a quantidade e os valores estão marcados `[ASSUMPTION]`)
- Exemplos de conferência: 3 servidores a R$ 100 mil + 3 garantias a R$ 5 mil + instalação de R$ 12 mil = R$ 327 mil. Três unidades BID a R$ 100 mil com 18% = venda R$ 300 mil, compra R$ 246 mil, margem R$ 54 mil (18%). Compra R$ 7.500 com margem de 60% = venda R$ 12.000. (`§4.4 FR-21`)
- A margem em reais aparece sempre com o percentual entre parênteses, por exemplo `R$ 54.000 (18%)`. Nos totais da proposta, o percentual é sobre a compra. (`§3 Glossário`, FR-18, FR-21)
- Proposta com linha sem preço mostra "Falta preço" e nenhuma soma parcial em tela, Painel ou Notificação. Não existe proposta sem preço em Proposal ou depois para efeito de valor. (`§4.4 FR-18`, `§4.9 FR-41`)
- Proposta: várias por Oportunidade, não são excluídas `[ASSUMPTION]`. Número único em todo o sistema, sugerido pelo sistema ao entrar em Proposal e editável. Sempre exatamente uma principal a partir de Proposal. (`§4.4 FR-49`)
- Negotiation: negocia-se só valor e forma de pagamento. Na proposta escolhida só mudam valores, número e descrição. "Nova versão" copia a escolhida, com outro número, e a nova passa a escolhida e principal. (`§4.4 FR-53`)
- Voltar uma Oportunidade uma Fase por vez `[ASSUMPTION]`, e a tela avisa o efeito sobre o valor. Fechado perdido é definitivo. Ao voltar de Negotiation, a escolhida vira principal. (`§4.5 FR-26`, FR-29)
- Previsão de fechamento é sempre um trimestre com ano. Probabilidade é inteira de 0 a 100. Para entrar em Negotiation, a Previsão precisa ser o trimestre atual, e ali ela não muda. Previsão de trimestre passado fica "Atrasada" e, em Negotiation, pode ser movida ao trimestre atual. (`§4.4 FR-23`)
- Temperatura: Frio abaixo de 30, Morno de 30 a menos de 70, Quente de 70 em diante, sem arredondar para cima. O quadro do mapa usa a média das Probabilidades ponderada pelo valor, com Probabilidade vazia contando 0. Exemplo: R$ 100 a 100% mais R$ 300 sem Probabilidade = 25%, Frio. (`§4.9 FR-60`)
- Oportunidade parada: sem Ação nem mudança de Fase há N dias. N começa em 15 (confirmado pela Lisi) e é editável pelo Admin no Painel, com auditoria. (`§4.9 FR-40`)
- Valor fechado: soma do total das Notas faturadas, pela data em que a Nota virou NF-e emitida. Filtro por mês, trimestre e ano; padrão: ano atual (fuso de São Paulo). Nota cancelada sai do valor fechado. (`§4.9 FR-41`)
- Os valores do Painel (Valor em Proposal, em Negotiation e fechado) aparecem sempre separados. (`§4.9 FR-41`)

**Comissão** (ver 3.2)

- Na v1 não há comissão. Não existe Status de comissão (o antigo "Infodive pagou" saiu em 01/12). Regras de margem, lucro e impostos também ficam fora. (`§4.7 FR-56`, `§6`, `§7.2`)

**Parcelas** (`prd.md §4.7 FR-57`)

- Cada Nota tem parcelas com data de vencimento, valor maior que zero (ambos obrigatórios) e se foi paga.
- Soma das parcelas diferente do total da Nota gera aviso, sem impedir salvar.
- A aba mostra o próximo vencimento em aberto e "x de y pagas". Nota sem parcelas mostra "Sem parcelas" e não entra no valor a receber `[ASSUMPTION]` (`§4.7 FR-33`).
- Remover uma parcela a tira das somas, mas ela fica guardada, com autor e data.
- Valor a receber = soma das parcelas não pagas das Notas não canceladas de pedidos ativos (`§3 Glossário`).
- Previsão de recebimento (só Admin, `§4.9 FR-63`): parte das parcelas das Notas faturadas, por mês, trimestre e ano, separando pago e em aberto. Parcela em aberto vencida aparece como Atrasada. Nota faturada sem parcelas aparece à parte como "Sem parcelas". Nota cancelada fica de fora.

**Nota fiscal e arquivos** (`prd.md §4.7 FR-35, FR-56, FR-58`)

- O sistema só registra e guarda; não emite notas fiscais nem boletos (`§6`).
- Uma Nota por par (quem fatura, tipo). Tipos: HW, SW, ServicePac e Serviço, sugeridos nesta ordem:
  - linha de Serviço dá Serviço;
  - Produto de Categoria Hardware dá HW;
  - Adicional, ou Produto de Categoria Serviço, dá ServicePac;
  - Categoria Software dá SW.
  - O tipo pode ser corrigido `[ASSUMPTION]`.
- A Nota guarda número da NF-e ou RPS, total e margem (calculados, podem ser corrigidos; a margem não passa do total), parcelas e arquivos.
- Status, em ordem: Aguardando pedido, Pedido gerado Infodive, Pedido gerado Distribuidor, NF-e emitida, Entregue, Cliente pagou, Distribuidor pagou. Cancelada vale a partir de qualquer um. "Relatório gerado" deixou de existir (confirmado em 01/12). "Aguardando pedido" foi acrescentado `[ASSUMPTION]`.
- A Nota nasce em Aguardando pedido. Voltar, cancelar ou tirar de Cancelada exige motivo. Nenhuma Nota é excluída.
- De NF-e emitida em diante é obrigatório o número da NF-e ou o RPS. De Cliente pagou em diante, ao menos uma parcela e todas pagas (pergunta 19, ver 3.2). Essas exigências valem para o resultado de toda gravação.
- Status, dados e parcelas são gravados juntos. Cada mudança guarda autor, data e motivo. Toda correção vai para a auditoria.
- Arquivos: só PDF e XML, até 10 MB, com o conteúdo conferido. Download só pelo sistema, sempre como arquivo baixado. Não há excluir: retira-se, com motivo, e o registro fica. Máximo de 10 arquivos ativos por Nota `[ASSUMPTION]`. Envio, download e retirada vão para a auditoria.
- Nota faturada = Status de NF-e emitida em diante, exceto Cancelada (`§3 Glossário`).

**Pedido, Fornecedor e Ingram** (`prd.md §4.3 FR-61`, `§4.7 FR-55`)

- "Quem fatura" é escolhido linha a linha: a Infodive (opção própria, não é item da lista) ou um Fornecedor da lista. A lista de Fornecedores começa com a Ingram, e os demais são cadastrados antes do lançamento `[ASSUMPTION]`. Todos os Perfis cadastram e escolhem, com nome único (ignorando maiúsculas, acentos e pontuação). O glossário diz que "Fornecedor" é em geral a Ingram e que, nos nomes de Status, "Distribuidor" é o Fornecedor.
- Fornecedor é diferente de Fabricante. O RO usa um Fabricante ou um Fornecedor como parceiro.
- Pedido: página própria, não janela. O Vendedor da Oportunidade ou um Admin preenche. O Vendedor do pedido é sempre o Vendedor da Oportunidade.
- A proposta vendida, o Cliente e o CNPJ vêm prontos. A forma de pagamento vem da negociação e é obrigatória. Há observação opcional.
- Endereços de entrega: o do CNPJ da venda vem pronto, e outros são acrescentados, com consulta de CEP.
- A quantidade de uma linha pode ser dividida entre endereços, e as partes somam exatamente a quantidade da linha.
- Linha de Produto de Categoria Hardware exige endereço, inclusive o Adicional. As demais aceitam "sem entrega física". Serviço tem um único destino `[ASSUMPTION]`.
- Há "aplicar a todos" para faturador e endereço. O rascunho é salvo a cada mudança. Só o Vendedor e os Admins veem o rascunho; a Operações não.
- Só o pedido completo é enviado, depois de confirmação. Cada venda tem no máximo um pedido ativo. O envio guarda uma cópia e cria as Notas.
- Devolver o pedido: só com todas as Notas em Aguardando pedido e sem NF-e ou RPS, parcela paga ou arquivo ativo (pergunta 18, ver 3.2). O pedido devolvido sai das abas e dos subtotais, volta como rascunho com motivo, e o novo envio cria Notas novas.
- Depois que o pedido andou, a Operações ou um Admin corrige quem fatura, endereço, destino ou forma de pagamento, com motivo. A cópia enviada não muda, e a tela mostra o valor vigente e o original. (`§4.7 FR-35`)
- Alterar valores com pedido ativo (`§4.4 FR-24`):
  - só Admin ou Operações, com motivo, nas mesmas linhas (sem incluir, remover ou trocar produto e quantidade);
  - nasce proposta nova com outro número, que vira a vendida e a principal;
  - o sistema só recalcula sozinho a Nota que seja a única não cancelada do seu par, criada no envio, sem NF-e ou RPS e nunca corrigida à mão. Nas demais mostra "O valor vendido mudou: confira as Notas" com a diferença.
- Cancelar venda com pedido (Admin, `§4.6 FR-62`): só com todas as Notas em Cancelada. A Oportunidade vai a Fechado perdido e sai do valor fechado e da Meta. Cancelar só parte das Notas não cancela a venda.

**Papéis, Clientes e Leads** (`prd.md §4.1, §4.2, §4.10`)

- Cliente: nome, ao menos um CNPJ válido (com dígitos verificadores), Endereço completo por CNPJ (complemento opcional) e Inscrições por CNPJ (número ou Isento, nunca os dois). CNPJ repetido em outro Cliente só avisa, e o cadastro segue com confirmação.
- Cliente nasce Livre. Um Vendedor o Pega. O Vínculo só termina por Desvincular ou Transferir.
- Cliente com Oportunidade aberta não pode ser Desvinculado. Transferência exige motivo, sem aceite do destino, e leva as abertas. As fechadas continuam com quem vendeu.
- Oportunidade nasce só da conversão de um Lead (sem botão de criar direto) e exige RO. O RO tem parceiro (Fabricante ou Fornecedor, sem texto livre), número e validade opcional. O último RO não é removível.
- Lead: só o nome da empresa é obrigatório `[ASSUMPTION]`. Não há exclusão nem descarte na v1 (confirmado em 01/12).
- Reabrir negociação: só antes do envio do pedido e só se o Vendedor da Oportunidade ainda for o Responsável pelo Cliente `[ASSUMPTION]`. Descarta o rascunho, leva a Previsão ao trimestre atual e tira a venda do valor fechado e da Meta. (`§4.6 FR-54`)

**Metas** (`prd.md §4.9 FR-42`)

- Meta por Vendedor, por trimestre, em valor de venda `[ASSUMPTION: base de cálculo]`. O Admin define. O Vendedor vê só a própria. A Operações não vê.
- Realizado = soma das vendas ganhas no trimestre, pela data da última vez em que a Oportunidade virou Fechado ganho. Reabrir ou cancelar a venda a retira.

### 3.2 Regras pendentes ou ainda em suposição

- **Comissão:** não há regra de cálculo. A comissão será uma aba própria, depois de todo o processo de venda e entrega, ligada às Metas, com regras a definir com o dono (pergunta 5). Fica fora do MVP. (`prd.md §7.2`, `§6`, FR-42; `perguntas-pendentes.md`)
- **Meta anual:** fica para depois (pergunta 8). A base de cálculo em valor de venda é `[ASSUMPTION]`.
- **Devolver o pedido (pergunta 18):** a regra atual está como `[ASSUMPTION]` em FR-59. A Operações só devolve se nenhuma Nota tiver NF-e ou RPS, parcela paga ou arquivo, e o reenvio recomeça do zero. A pergunta aos chefes é se serve assim.
- **Status "Distribuidor pagou" (pergunta 19):** hoje só vale depois que todas as parcelas estão pagas, regra de "Cliente pagou" em diante. É `[ASSUMPTION]` em FR-56 e falta ver com Beto e Lisi.
- **Outras marcações `[ASSUMPTION]` do PRD que afetam regra de negócio** (`prd.md §10`):
  - o recálculo das Notas depois de alteração do Admin;
  - "Fechado ganho só a partir de Negotiation";
  - o Admin segue as mesmas condições de transição;
  - o Produto idêntico é bloqueado;
  - o limiar de semelhança é calibrado com pares reais (o dono ou a Lisi marcam os pares);
  - o prazo combinado com a Operações para o pedido (SM-5) ainda não está definido;
  - a ausência de antivírus precisa do aceite do dono.
- **Inconsistências entre os documentos, a confirmar:**
  - O índice de suposições (`prd.md §10`, linha de §4.4) diz "Operações não edita valores", mas FR-21, FR-24 e `EXPERIENCE.md` dizem que a Operações altera valores depois do pedido, como o Admin (confirmado em 01/12).
  - O mesmo índice (§4.9) diz que "venda com Notas canceladas continua no valor fechado até o cancelamento da venda". FR-41 e FR-62 dizem que Nota cancelada sai do valor fechado.
  - O PRD define Valor fechado (Notas faturadas) e Realizado da Meta (vendas ganhas, pela data de Fechado ganho) com bases diferentes. Vale conferir se é a intenção.

---

## 4. Processo de venda redesenhado em 01/12

Fonte: `prd.md` (cabeçalho de §4: FR-52 a FR-60 e "revisão do processo de venda e pedidos, de 01/12"; FR-27, FR-31 e FR-46 removidos), `EXPERIENCE.md` (Matriz Perfil × Fase, UJ-1, UJ-2, UJ-6 e fluxos de apoio).

1. **Lead (fora da pipeline).** O Vendedor guarda possíveis clientes no Lead (empresa, contato, telefone, e-mail, origem e observação). Lead não tem Fase nem valor. (FR-43)
2. **Converter Lead em Oportunidade.** É o único jeito de entrar na pipeline. Informa-se Cliente e CNPJ da venda, parceiro e número do RO. Sem RO nada é criado. A Oportunidade nasce em Qualify com um rascunho de proposta vazio. (FR-45, FR-17, FR-52)
3. **Qualify (sem valores).** O Vendedor monta rascunhos de proposta só com produtos e quantidades. Para avançar é preciso um rascunho com ao menos um produto. Fechar como perdida é possível, e não há "Voltar". (FR-49, FR-26; matriz da EXPERIENCE)
4. **Avançar para Proposal.** Cada rascunho recebe número. O Vendedor informa preços linha a linha (BID com margem em %, ou compra mais margem em %), marca a proposta principal e informa Previsão e Probabilidade. Os valores passam a aparecer no Painel e no mapa de calor. (FR-18 a FR-21, FR-23, FR-60)
5. **Avançar para Negotiation.** O Vendedor escolhe a proposta negociada. Para avançar, a proposta precisa ter ao menos uma linha, todas precificadas, venda maior que zero, e a Previsão tem de ser o trimestre atual. A partir daí negocia-se só valor e forma de pagamento. Os produtos travam. "Nova versão" cria nova proposta numerada. (FR-53, FR-23)
6. **Fechar como ganha.** Exige o CNPJ da venda. Valores vêm da proposta escolhida, sem digitação. O sistema oferece "Fazer pedido agora" ou "Depois". Antes do pedido ser enviado é possível "Reabrir negociação" (FR-54). Fechar como perdida (com motivo, definitivo) notifica os Admins. (FR-30, FR-32, FR-37)
7. **Fazer pedido** (página com rascunho salvo). O Vendedor ou um Admin completa pagamento, endereços de entrega, quem fatura cada linha e destino, com divisão entre endereços. A lista "Antes de enviar" mostra as pendências. Envio com confirmação. (FR-55)
8. **Pedido enviado.** O sistema guarda uma cópia e cria uma Nota por par (quem fatura, tipo), em "Aguardando pedido". Todos os usuários de Operações são notificados. A Oportunidade trava para o Vendedor, e só ações e "Alterar com motivo" seguem. (FR-55, FR-36)
9. **Operações acompanha cada Nota.** Gera o pedido no fornecedor e avança o Status: Pedido gerado Infodive ou Distribuidor, NF-e emitida (com número ou RPS), Entregue, Cliente pagou (todas as parcelas pagas) e Distribuidor pagou. Registra parcelas e anexa PDF e XML. O Vendedor vê o andamento em leitura e baixa a NF sozinho. (FR-33 a FR-35, FR-56 a FR-58)
10. **Exceções.**
    - Devolver o pedido ao Vendedor, só antes de a Nota andar, com motivo. (FR-59)
    - Corrigir dados com motivo depois que o pedido andou. (FR-35)
    - Alterar valores com motivo (Admin ou Operações), gerando nova proposta vendida. (FR-24)
    - Cancelar a venda (Admin), com todas as Notas canceladas. (FR-62)
11. **Resultados no Painel.** O valor fechado conta pelas Notas faturadas. A previsão de recebimento sai das parcelas. A Meta conta as vendas ganhas. (FR-41, FR-63, FR-42)

**O que mudou em 01/12 em relação ao desenho anterior:**

- A Operações deixou de mudar a Fase da Oportunidade (FR-27 removido). Ela trabalha no Status das Notas.
- Os campos do antigo "Fechamento por Perfil" foram substituídos pelo Pedido e pelas Notas (FR-31 removido).
- O e-mail à Operações sobre alteração em Oportunidade ganha foi removido, porque a proposta trava ao ganhar (FR-46 removido). Todos os avisos são Notificações internas.
- O Status "Relatório gerado" e o de comissão ("Infodive pagou") deixaram de existir. Foi acrescentado "Aguardando pedido".
- Passaram a existir RO obrigatório (FR-52), Fornecedores (FR-61), Fazer pedido (FR-55), Reabrir negociação (FR-54), Nova versão (FR-53), Cancelar venda com pedido (FR-62) e Previsão de recebimento (FR-63).
- O prazo do lançamento foi mudado pelo dono para março de 2027 (`prd.md §1`).

---

## 5. Papéis e permissões previstos

Perfis: Admin (Beto e Lisi, mesmas permissões, sem hierarquia entre eles), Vendedor (3 pessoas; os nomes reais ainda não constam no PRD, e Camila, Rafael e Diego são só exemplos nos fluxos), Operações (Juci). Cada usuário tem exatamente um Perfil. (`prd.md §3`, FR-2; `EXPERIENCE.md`, nota inicial)

### 5.1 Acesso e gestão de Perfis

- Login pela conta Microsoft do domínio @infodive.com.br. Sem cadastro manual de usuários. Quem entra pela primeira vez fica sem acesso aos dados até um Admin atribuir Perfil. (FR-1, FR-2)
- Só o Admin gerencia Perfis. O sistema mantém ao menos um Admin.
- Conceder ou retirar Admin exige confirmação do outro Admin, e o pedido expira em 7 dias. Quem pediu não confirma o próprio pedido. (FR-2, FR-48)
- Suspender vale na hora e encerra as sessões. Suspender Admin também vale na hora, com alerta de segurança.
- Mudar o Perfil de um Vendedor só depois de transferir os Clientes dele `[ASSUMPTION]`.
- O Admin nunca é Responsável por Cliente. O último Admin e o próprio usuário logado não podem se suspender nem se alterar.
- O servidor decide o acesso. A interface só mostra e esconde, nunca é o controle. (`EXPERIENCE.md` Foundation; `prd.md §5`)

### 5.2 Matriz de permissões

| Área | Admin | Vendedor | Operações |
| --- | --- | --- | --- |
| Oportunidades | Todas. Mesmas transições que o Vendedor, em qualquer Oportunidade. Alterar com motivo e Cancelar venda | Só as próprias. Conduz de Qualify a Fechado | Só as ganhas com pedido enviado (ou devolvido), em leitura, com Alterar com motivo. Nunca muda a Fase |
| Propostas | Todas, conforme a Fase | Das próprias, conforme a Fase | Só das ganhas, em leitura |
| Leads | Vê todos, cadastra e converte | Só os próprios | Não vê |
| Clientes | Vê todos. Transfere e Desvincula qualquer um. Entrega Cliente Livre a um Vendedor. Sem Pegar | Vê todos os dados e Contatos. Pega Livre. Edita os próprios. Oportunidades de outro aparecem como "Restrito" | Somente leitura |
| Catálogo | Cadastra, consulta e edita | Igual | Igual |
| Fornecedores e Fabricantes | Cadastra e escolhe | Cadastra e escolhe, com a restrição abaixo | Cadastra e escolhe |
| Fazer pedido | Sim, para qualquer venda | Só as próprias vendas | Não vê o rascunho |
| Pedidos e Notas | Todas as Notas. Preenche. Devolve. Vê quem falta enviar | Só as das vendas que fez, em leitura. Baixa NF. Vê a aba "Falta fazer o pedido" das suas | Todas as Notas. Preenche. Devolve. Só vê a venda depois do pedido enviado |
| Arquivos da Nota | Anexa, retira e baixa | Baixa | Anexa, retira e baixa |
| Registrar Ação | Sim | Nas próprias, em aberta ou ganha | Não |
| Painel, mapa de calor, Previsão de recebimento | Sim (só Admin) | Não | Não |
| Metas | Define e vê todas | Vê só a própria e o realizado | Não vê |
| Paradas (prazo N) | Vê e altera N | Não | Não |
| Auditoria | Consulta | Não | Não |
| Usuários e Perfis | Gerencia | Não | Não |

Restrição de Fornecedor: a EXPERIENCE diz que "Novo fornecedor" só aparece para Admin e Operações (`EXPERIENCE.md`, Novo Fabricante ou Fornecedor). O PRD FR-61 diz que todos os Perfis cadastram e escolhem Fornecedores. Está registrado como divergência a esclarecer.

### 5.3 Notificações por Perfil (`EXPERIENCE.md`; `prd.md §4.8`)

- **Admin:** Oportunidade perdida (com motivo), confirmação de Perfil Admin, venda cancelada, alteração de valores feita pela Operações.
- **Vendedor:** Cliente transferido a ele, Status de Nota das suas vendas, pedido devolvido, venda cancelada. Só dos próprios dados.
- **Operações:** pedido enviado, valor alterado pelo Admin, venda cancelada.

### 5.4 Visibilidade e segurança

- Um Vendedor não vê nem encontra por busca Oportunidades ou Leads de outro. Isso vale também em busca, Notificações e download de arquivos. (FR-3, FR-44; `prd.md §5`)
- A Notificação é um retrato do momento e só o destinatário a vê. (FR-38)
- Auditoria obrigatória (quem, quando, antes e depois, motivo) para: Fase, CNPJ da venda, Cliente, Vínculo, Transferência, RO, valores de proposta, Metas, prazo de parada, pedido (envio, devolução, correção, alteração, cancelamento), Nota (Status, tipo, número, valores, parcelas) e arquivos. (`prd.md §5`)

---

## 6. Perguntas pendentes com os chefes

Fonte: `perguntas-pendentes.md`, que hoje contém só 4 itens. O arquivo não traz campo de status nem respostas registradas. Por isso todas estão como abertas, no sentido de "ainda listadas como pendentes". Os números originais foram mantidos, e as demais perguntas da lista original não aparecem nesse arquivo (não consta registro de respostas lá).

| Nº | Pergunta | Status | Resposta |
| --- | --- | --- | --- |
| 5 | Como vai funcionar a aba de comissão: quem preenche, como se calcula e como se liga às metas? | Aberta, adiada. O arquivo diz "fica para depois, um passo de cada vez" | Sem resposta. Fora do MVP (`prd.md §7.2`) |
| 8 | A meta anual, além da trimestral | Aberta, adiada. O arquivo diz "fica para depois" | Sem resposta. Fora do MVP (`prd.md §7.2`) |
| 18 | Devolver o pedido é a Juci mandar o pedido de volta ao Vendedor para corrigir (por exemplo, endereço errado). Hoje ela só devolve se ainda não lançou número de nota, parcela paga nem arquivo, e no reenvio tudo recomeça do zero. Serve assim? | Aberta | Sem resposta dos chefes. O PRD adota a regra atual como `[ASSUMPTION]` (FR-59) |
| 19 | O Status "Distribuidor pagou" só pode ser marcado depois que o cliente pagou todas as parcelas? Hoje: sim. | Aberta. O arquivo diz "falta ver com o Beto e a Lisi" | Sem resposta dos chefes. O PRD adota "sim" como `[ASSUMPTION]` (FR-56) |

Observações:

- O PRD afirma que as suposições que dependem dos chefes citam o número da pergunta. Só FR-56 (19), FR-59 (18) e §7.2 (5) o fazem. A pergunta 8 só aparece na lista e em FR-42 como Meta anual "para depois".
- Há decisões que o PRD marca como "confirmado em 01/12" (por exemplo, Fornecedores, prazo de março de 2027, reabrir negociação e cancelar venda). Nenhuma delas está ligada a um número de pergunta nos arquivos lidos, então não dá para dizer quais perguntas numeradas elas responderam.
- O PRD e a UX têm itens `[ASSUMPTION]` próprios que não estão em `perguntas-pendentes.md` (ver 3.2). Eles podem virar perguntas novas aos chefes.
