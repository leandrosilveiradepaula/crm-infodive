# Revisão de qualidade do PRD — CRM Infodive (release 1, fevereiro de 2027)

Contexto da revisão: ferramenta interna brownfield, 6 usuários, caminho rápido, alvo de 5–8 páginas. O PRD descreve deltas sobre o código existente, e os FRs de comportamento já existente funcionam como critério de regressão. Não há addendum. Não conferi as afirmações sobre o código (linhas, tabelas faltantes, fallback ×1,5) contra o repositório; confio no inventário citado em §0.

## Veredito geral

O PRD tem uma tese clara ("menos coisas, todas de verdade", §1) e a segue. O mapa de ajustes (§4.0), as decisões explícitas por módulo, as contramétricas e os não objetivos honestos fazem dele um bom documento de decisão para um brownfield. O risco está em três pontos. A matriz de papéis não está escrita e há uma contradição sobre quem marca a comissão como paga. Vários FRs são só capacidades, sem consequência testável, e não dizem o que é existente e o que é mudança. Fevereiro de 2027 tem escopo cheio (§5 inteiro, design novo em toda tela, login novo, banco remodelado) e nenhuma linha de corte. O documento também passa do alvo de páginas por repetir o mesmo conteúdo em vários lugares.

## Decision-readiness — adequate

As decisões aparecem como decisões, com o custo nomeado. Exemplos: "Não fica senha de emergência; um Admin recupera acesso pelo próprio tenant" (FR-1); o PDF só no servidor (FR-17); "Item sem margem não recebe margem inventada" (FR-11); a regra provisória de FR-15 até P2 ser respondida. Os `[NOTE FOR PM]` estão em tensões reais (21%/2% da comissão, Campanhas fora da comissão, backup sem PITR). Falta ao PRD dizer o que cai primeiro se o prazo apertar, e parte das Perguntas em aberto não é realmente aberta ou não pertence a esta release.

### Findings
- **medium** Sem linha de corte para fevereiro de 2027 (§8.1, §8.3) — §8.1 põe dentro "§4.1 a §4.15 ... §5 inteiro", e §8.3 dá só uma ordem de trabalho em que "Design novo, módulo a módulo" fica por último. Com o login Microsoft, as fontes únicas, o banco remodelado e o design em toda tela (NFR-13), nada diz o que cai ou degrada se o prazo estourar. A ordem implícita sugere que o design seria cortado, mas isso não está decidido. *Fix:* acrescentar em §8 uma linha "mínimo para entregar" e uma lista de itens que escorregam para a release 2, por exemplo Campanhas, Planejamento financeiro e design de telas secundárias.
- **medium** P1 junta quatro perguntas e não tem padrão provisório (§10 P1, FR-27, FR-29) — a dedução de 21% e o mínimo de 2% têm padrão implícito ("do código atual"). Arredondamento e elegibilidade não têm. §10 diz que as perguntas "bloqueiam a regra correspondente, mas não o resto". Só que FR-29 e SM-3 (comissão idêntica em todo lugar) dependem delas para ter teste determinístico. *Fix:* separar P1 em perguntas e, para cada uma, escrever "enquanto não responder, vale X" como em FR-15/P2.
- **low** Perguntas que já têm resposta no PRD ou que são da release 2 (§10 P3, P7, P9, P10) — P7 já está decidida (automação por tempo está fora, §8.2 e FR-37). P9 convive com a suposição de 30 dias em FR-18. P3 e P10 são da release 2 e já estão no backlog. Diluem as perguntas que travam trabalho. *Fix:* mover P3 e P10 para o backlog, e fechar P7 e P9 como suposições.

## Substance over theater — strong

Os três papéis (Admin, Vendedor, Operações) mudam decisões de verdade, em FR-3, FR-26, FR-28 e FR-30. Não há personas decorativas nem seção de inovação. A Visão (§1) é específica e não serve para outro produto. Os NFRs de segurança e banco têm critério verificável: NFR-1 (RLS em toda tabela e teste com outra organização), NFR-5 (chave trocada, projeto antigo desativado) e NFR-8 (diff zero contra produção).

### Findings
- **low** NFRs genéricos (NFR-6, NFR-14) — NFR-6 diz "sem vulnerabilidade alta conhecida (ex.: `xlsx` 0.18.5 precisa ser avaliado)". Isso é uma tarefa, não um requisito, e as importações de FR-6 e FR-12 dependem de Excel. NFR-14 ("rótulo e funcionam pelo teclado") não diz que critério de acessibilidade vale. *Fix:* NFR-6 vira "auditoria de dependências no CI sem achado alto, com decisão registrada sobre `xlsx`". NFR-14 cita um nível, por exemplo WCAG 2.1 AA para os fluxos de UJ-1 a UJ-3, ou declara que só o teclado e os rótulos são exigidos.

## Strategic coherence — adequate

A tese é a de uma release de saneamento (problem-solving). As prioridades seguem dela: segurança, depois banco, depois login e fontes únicas, depois design (§8.3). As SMs 1 a 4 verificam a tese e SM-C1/SM-C2 são contramétricas de verdade ("Remover algo que alguém usa é pior do que manter código feio"). Dois pontos enfraquecem a coerência.

### Findings
- **medium** Campanhas e Planejamento financeiro não servem à tese (FR-39, FR-40, §8.1) — os IDs 39 e 40 aparecem depois de FR-29, e §8.1 acrescenta "(incluindo Campanhas e Planejamento financeiro)", o que parece inclusão tardia. Nenhum UJ, JTBD ou SM os cobre. FR-39 admite que "Hoje as Campanhas não entram no cálculo da Comissão", ou seja, é uma tela que parece funcionar e não funciona, justamente o que SM-4 e §1 combatem. FR-40 é a única descrição de planejamento financeiro e fica em uma linha. *Fix:* ou ligar os dois a um jornada e a um critério (para que Admin os usa em UJ-3?), ou mover para a release 2 como o resto do que não é núcleo.
- **medium** Regra inconsistente para recursos sem uso comprovado (FR-7, FR-33, FR-15, §8.2) — `RiskRadar`/`DealDoctorFinal` saem se não houver uso comprovado. Pós-venda sai ("Confirmar se alguém usa", P4). A caixa de e-mail do Outlook (FR-33) e as sugestões de contatos (FR-7) ficam por suposição, com P6 perguntando se alguém usa. O PRD usa defaults opostos para a mesma incerteza. *Fix:* declarar uma regra única, por exemplo "sem uso confirmado pelos 6 usuários, sai", ou justificar por que e-mail fica.
- **low** Métricas de sucesso quase todas são conformidade (SM-2, SM-5 e SM-4) — SM-2 repete NFR-8 e SM-5 repete NFR-1, NFR-2 e NFR-5. Só SM-6 mede resultado, e por conversa. O JTBD do Vendedor diz "montar uma proposta ... rápido" e nenhuma métrica o testa. Para 6 usuários é aceitável. *Fix:* manter, e acrescentar uma medição simples, como tempo de montar uma proposta ou percentual de Pedidos acompanhados no CRM.

## Done-ness clarity — adequate

Os FRs centrais têm consequência testável: FR-9 (atômico e idempotente), FR-13 (recusa sem evidência ou sem Item), FR-15 (mesmo valor em quatro lugares), FR-18 (hash, expiração, não duplica), FR-24 (limiares em dias) e FR-29 (congelamento). Os NFRs de segurança e banco têm critério. A matriz de permissões (que NFR-2 pede para testar) e vários FRs menores não têm esse nível.

### Findings
- **high** A "matriz de permissões única" não está escrita e tem lacunas (FR-3, NFR-2) — FR-3 dá cinco regras soltas. Faltam Operações sobre Contas, Contatos, Atividades, Painel e Auditoria. Falta o que o Vendedor vê de Pedidos e NF (UJ-1 mostra "a comissão prevista" ao Vendedor). Falta quem altera Itens depois da proposta, e quem exporta o CSV além de Admin. NFR-2 ("um teste por domínio cobre um papel sem permissão") não tem insumo para ser escrito sem isso. *Fix:* incluir uma tabela recurso x papel (ler, criar, editar, excluir) no FR-3, mesmo que seja só 3 colunas.
- **high** Contradição sobre quem marca a Comissão como paga (§2 tabela, UJ-3, FR-20, FR-29, FR-3) — §2 diz que Operações faz "marcação de comissão paga". UJ-3 mostra o Admin (Beto) marcando: "Marca como paga, e o valor fica congelado". FR-3 dá a Admin as "regras de Comissão". FR-20 e FR-29 não dizem quem executa a transição. Isso decide o fluxo de dinheiro. *Fix:* escolher o ator em FR-29 (e transições de FR-20) e corrigir §2 ou UJ-3.
- **medium** FRs misturam comportamento existente, mudança e novo (FR-18, FR-13, FR-16, FR-1 e outros) — o contexto do PRD diz que FRs de comportamento existente valem como critério de regressão. Dentro de um FR não dá para separar o que é regressão do que é trabalho novo. FR-18 mistura assinatura e hash (existentes) com expiração e limite (novos). A tabela de §4.0 ajuda no nível do módulo, não do bullet. *Fix:* marcar cada bullet ou FR com [EXISTENTE], [MUDA] ou [NOVO], ou acrescentar essa coluna na tabela de §4.0.
- **medium** FRs só com capacidade, sem consequência observável (FR-12, FR-19, FR-23, FR-26, FR-27, FR-30, FR-31, FR-34, FR-35, FR-37, FR-39, FR-40) — exemplos: FR-23 "registra Parcelas e pagamentos (pendente, pago, parcial)" não diz o que é parcial (valor, saldo). FR-27 não diz a fórmula da comissão. FR-12 não diz o formato de cotação aceito nem o que acontece com linha inválida. FR-30 lista "principais produtos e tarefas" sem definição. FR-39 ("objetivo", "progresso") e FR-40 ("pesos") não definem os termos. Essa é a dimensão em que a criação de histórias mais se apoia. *Fix:* acrescentar uma condição verificável por FR (entrada, saída, caso de recusa). Para FR-27 e FR-40, ou referenciar a regra atual do código por arquivo ou descrevê-la.
- **medium** Limites sem valor (NFR-3, FR-18) — NFR-3 pede "limite de requisições" com resposta 429, e FR-18 fala em "limite de acessos e de tentativas de assinatura". Nenhum número aparece, então o teste de aceite não existe. *Fix:* escrever `[FALTA: limite de acessos/tentativas por janela]` ou propor números marcados como `[ASSUMPTION]`.
- **low** Termos ambíguos — FR-24 "alto acima de 7" (alto o quê? unidade?). FR-18 "se a assinatura estiver liberada" (liberada por quem e onde?). FR-13 não diz como Evidência de PO ou e-mail é anexada (só a Proposta assinada tem fluxo em FR-18). FR-25 "responsável preenchido". SM-4 "zero telas ... vazias" conflita com estados vazios legítimos. *Fix:* uma frase por item.

## Scope honesty — strong

É o ponto mais forte. Há não objetivos reais (§7), blocos "Removido" e "Fora da release 1" ao lado dos FRs, `[ASSUMPTION]` bem usados e um índice (§11) que fecha com todos os marcadores inline, incluindo os dois de FR-3. A densidade de itens abertos (10 perguntas, cerca de 16 suposições, 8 `[NOTE FOR PM]`) é alta para uma ferramenta que vai a produção, mas é razoável para um rascunho de caminho rápido. Os bloqueios reais estão concentrados em P1 e P2.

### Findings
- **medium** Remoções sem evidência de uso nem de dados (§4.16, §8.2, backlog) — a retirada de Service Desk (17 tabelas), contratos legais e omnichannel está justificada pela análise do código e "decisão do dono". Mas o PRD não diz se existem dados em produção nem se algum dos 6 usuários usa esses módulos. §4.16 só trata o caso condicional ("tabelas que tenham dados"), e a pergunta de P10 fica para a release 2. SM-C1 reconhece o risco, mas não há passo que o mitigue. *Fix:* acrescentar um passo antes da remoção: confirmar com os 6 usuários e registrar [FALTA: quais tabelas têm dados em produção].
- **low** Inferências sem marcação (FR-10, FR-24, FR-6, FR-34, FR-1) — §0 promete que "tudo o que foi deduzido sem confirmação está marcado `[ASSUMPTION]`". Os 14 dias de estagnação, os limiares 3/5/7/10 dias, os limites de 1.000 contas e 500 linhas e o desligamento da senha sem emergência aparecem sem origem. Pode vir do código ou do dono, mas o leitor não sabe. *Fix:* indicar "valor atual do código" ou marcar como suposição.

## Downstream usability — adequate

Há glossário, IDs únicos, FRs com `Realiza UJ-n` em parte deles e referências a §10 que resolvem. Para o fluxo BMAD (arquitetura, UX, histórias) falta rastreabilidade nos dois sentidos e alguns termos de domínio.

### Findings
- **medium** UJ-1 sem protagonista nomeado e cobertura de rastreio parcial (§2.3, FRs) — UJ-2 (Juci) e UJ-3 (Beto) têm protagonista, UJ-1 diz só "Um vendedor". Só FR-1, 10, 13, 18, 20, 28 e 30 apontam para um UJ. FR-9, 11, 12, 16, 21 a 25 e 29 não apontam. UJ-1 menciona "comissão prevista" sem FR que a defina. *Fix:* nomear o vendedor e completar `Realiza UJ-n` nos FRs que os UJs percorrem, incluindo a comissão prevista.
- **low** Termos de domínio sem entrada no glossário (§3) — Campanha, Cenário (de planejamento), Catálogo/Produto, Distribuidor, Checklist de entrega/passagem técnica, Extrato, Auditoria, Pedido manual, "faturamento direto da Infodive ou pelo distribuidor" (FR-13, atributo da Oportunidade que o glossário não lista). Deriva de caixa: "Usuário/usuário", "Comissão/comissão", "Release 1/release 1", "Link público/Link público da proposta", "Painel/Dashboard" (título de §4.8).

## Shape fit — adequate

A forma de especificação de capacidades com deltas é a certa para uma ferramenta interna brownfield. A tabela de §4.0 e o uso de "Manter/Simplificar/Fundir/Remover" são boa técnica. Três UJs, um por papel, são leves o bastante. O ponto a corrigir é o tamanho: o documento deve ter perto do dobro do alvo de 5–8 páginas.

### Findings
- **medium** Duplicação acima do alvo de páginas (§4.0, intros de módulo, §4.16, §7, §8.2) — estimo cerca de 5.500 palavras (10–12 páginas). Cada ajuste aparece na tabela de §4.0, no parágrafo "Hoje ..." de cada módulo e no FR. A lista do que fica fora aparece em §4.16, §7, §8.2 e no backlog. §2.1 (JTBD) repete o que os UJs mostram. A duplicação também cria risco de divergência. *Fix:* manter a tabela de §4.0 como único lugar dos "Hoje ..." e cortar as introduções de módulo, e deixar §7 e §8.2 só com referência a §4.16.
- **low** Tensão entre "reescrever" e "não reescrever" (§1, §4.0, §6) — §1 e §4.0 dizem "ajustar e enxugar ... não reescrever" e "revisar e ajustar, não refazer". §6 diz "Pode reescrever código à vontade". A intenção parece ser "reescrever por partes, preservando a regra", mas a leitura literal de §6 permite reescrita ampla. *Fix:* uma frase unificada em §6 e remover a oposição.
- **low** UJs novos e existentes não se distinguem (§2.3) — os três UJs descrevem o fluxo-alvo. O login Microsoft e o papel Operações são novos, o restante já existe. *Fix:* marcar o que é novo em cada UJ.

## Mechanical notes

- **IDs:** FR-1 a FR-40 e NFR-1 a NFR-17 estão contíguos e únicos. FR-39 e FR-40 ficam fisicamente entre FR-29 e FR-30 em §4.7, fora de ordem numérica (ver finding sobre Campanhas). SM-1 a SM-6, SM-C1 e SM-C2 e UJ-1 a UJ-3 estão corretos. As referências a FR, NFR, SM e §10 que verifiquei resolvem.
- **Referências de perguntas:** P1, P2, P4, P5, P6, P7 e P8 são citadas em linha nos FRs ou NFRs. P3 (FR-36), P9 (FR-18) e P10 (§4.16) existem em §10 sem o chamado de volta no texto correspondente.
- **Índice de suposições (§11):** fecha nos dois sentidos. Todo `[ASSUMPTION]` inline aparece no índice (FR-3 com duas suposições em uma entrada) e toda entrada tem origem inline.
- **Seção de FR-36:** a frase "Toda tarefa que hoje usa IA tem caminho manual (FR-6, FR-12)" cita só dois FRs, enquanto o backlog lista mais usos de IA (resumo e specs de proposta, assinatura de e-mail, análise de oportunidade, conciliação, chat). Alguns saem em vez de ter caminho manual. Reescrever como "sai ou tem caminho manual".
- **Tabela §4.0 x FRs:** "dados salvos em dobro" (Configurações), "validar organização" (Passagem técnica) e "conciliação saem do front" (Pedidos) aparecem como ajustes e não têm FR correspondente.
- **Seções exigidas:** presentes para o tipo de produto e para os riscos. Não há seção de dependências externas além de §6. Basta para uma ferramenta interna.
- **Vocabulário de decisão:** §0 declara manter/simplificar/fundir/remover, e a tabela usa também "Remodelar", "Release 2" e "novo".
