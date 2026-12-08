# Polimento final: prd.md e addendum.md

Lentes rodadas com `bmad-review` (`lenses=structure,prose`), nesta ordem, em cada documento. Leitura de propósito: o PRD existe para o dono e o time decidirem e implementarem a release 1; o addendum existe para a arquitetura saber o que decidir.

## Aplicado

### prd.md (12 correções de texto + formatação)

Prosa e glossário (Pass: prose):

1. §1: "lead, oportunidade, proposta, pedido ao distribuidor, nota fiscal, parcelas e comissão" passou para os termos do Glossário ("Lead, Oportunidade, Proposta, Pedido ao Distribuidor, NF, Parcelas e Comissão").
2. §2 (tabela de papéis): "Pedido ao distribuidor" para "Pedido ao Distribuidor".
3. UJ-1, título: "Marcos, vendedor" para "Marcos, Vendedor".
4. UJ-1, passo 3: "cotação do distribuidor" para "cotação do Distribuidor".
5. UJ-1, passo 5: "Pedido por distribuidor" para "Pedido por Distribuidor".
6. §4.0, linha Login e papéis: "arquivar usuário" para "arquivar Usuário".
7. §4.0, linha Oportunidades: "regra do usuário errado" para "regra do Usuário errado".
8. FR-10: "Fuso America/Sao_Paulo." para "O fuso é America/Sao_Paulo." (frase completa).
9. FR-21, título: "Formulário do distribuidor" para "Formulário do Distribuidor".
10. NFR-1: "rotinas sem usuário" para "rotinas sem Usuário".
11. MP-4: "dados do usuário" para "dados do Usuário".

Estrutura (Pass: structure):

12. FR-41: "Realiza UJ-1." saiu do fim do bullet e foi para logo abaixo do título, como nos demais FRs.

Formatação Markdown: 74 linhas em branco inseridas (depois de títulos e antes e depois de listas e tabelas) e 3 linhas só com espaços (NFR-3, NFR-5, NFR-9) normalizadas. Nenhuma linha de texto foi alterada por esse passo; conferido por diff ignorando linhas em branco.

### addendum.md (4 correções de texto + formatação)

1. §1: "TypeScript (...)" para "TypeScript, ou TS (...)", porque o texto usa "TS" logo depois sem definir.
2. §2: "o OPERATIONS" para "o `docs/OPERATIONS.md`" (mesmo nome usado no PRD, agora em crases).
3. §2: "o AGENTS" para "o `AGENTS.md`".
4. §2: "conciliado por pessoa" para "conciliado por uma pessoa".

Formatação: 5 linhas em branco inseridas ao redor de listas e títulos.

## Deixado de fora (precisa de decisão humana)

1. **Redundância entre §1 e §6 do PRD.** "O código pode ser reescrito por partes, mas nada é refeito do zero: o que está bom fica como está" (§1) repete a primeira restrição do §6 ("Reescrever por partes, nunca do zero..."). Opção: condensar uma das duas ou manter só a restrição no §6. Cortar é mexer em conteúdo.
2. **Nota sobre `RiskRadar` e `DealDoctorFinal` no FR-15.** O parágrafo não trata do Valor da oportunidade; é decisão de código morto e combina mais com o §4.16. Mover muda o escopo do FR-15 e a referência no §11.
3. **Ordem dos IDs no texto.** FR-41, FR-39 e FR-40 vêm depois do FR-29 (§4.7); NFR-20 e NFR-21 vêm no §5.1 antes do NFR-7; NFR-18 e NFR-19 vêm depois do NFR-15. A agrupação é por tema e os IDs são estáveis, então não reordenei. Decidir se vale reordenar fisicamente ou só acrescentar uma nota na convenção do §0.
4. **Bullet solto no fim do NFR-9 (§5.2).** "A estratégia de baseline e de aplicação em produção ... é decisão da arquitetura" está no nível da lista de NFRs, sem ser um requisito. Decidir se vira uma nota abaixo da seção ou se entra dentro do NFR-7.
5. **Tags nos títulos de §4.x.** Estão misturadas: `[SIMPLIFICAR + NOVO]`, `[MANTER — núcleo]`, `[MANTER Contas; FUNDIR Contatos]`, `[RELEASE 2]`; o §0 e a coluna "Decisão" do §4.0 usam outra grafia (minúsculas, "Simplificar + novo"). Padronizar exige escolher uma grafia.

Itens menores, não aplicados por serem de gosto ou por mexerem em marcas: "Fluxos de UJ-1 a UJ-3" (NFR-14) poderia ser "fluxos UJ-1 a UJ-3"; "comissão paga" entre aspas no MP-14 e "distribuidor pagou" no ciclo do FR-20 são nomes de status e ficaram como estão; "usuário de autenticação" (NFR-7, MP-11) é outro conceito que o Usuário do Glossário e ficou em minúsculas; "distribuidor" como valor de `relationship_type` (Glossário, Conta e Distribuidor) ficou em minúsculas por ser valor do tipo.

## Não tocado

Frontmatter YAML, IDs (FR, NFR, MP, SM, UJ, P), marcas `[EXISTE]`/`[MUDA]`/`[NOVO]`/`[ASSUMPTION]`/`[NOTE FOR PM]`, números, prazos, regras, papéis, nomes de arquivos e código entre crases. Nenhum requisito foi adicionado ou removido.
