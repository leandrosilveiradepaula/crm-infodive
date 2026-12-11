---
title: Regras de negócio da release 1 — perguntas, respostas e mudanças
date: 2026-12-11
status: respostas registradas; implementação não iniciada
---

# Regras de negócio da release 1

Registro das perguntas feitas ao dono em 2026-12-11, das respostas e do que muda no sistema. O PRD e os épicos já refletem estas respostas. Nenhum código foi alterado.

## 1. Perguntas e respostas

| # | Pergunta | Como o sistema faz hoje | Resposta do dono |
| --- | --- | --- | --- |
| 1 | Venda marcada como ganha por engano: precisa de "cancelar venda"? Quem pode? | Não há como desfazer. | Criar uma regra nas Configurações que define se uma venda pode ser cancelada depois de ganha. Só o Admin ajusta essa regra. |
| 2 | A comissão só pode ser paga com todas as Parcelas quitadas, ou proporcional? | "Cliente pagou" é marcado à mão e as Parcelas não são conferidas. | A comissão fica elegível a partir do pagamento da primeira nota fiscal. Daí em diante, aguarda-se o distribuidor pagar a comissão à Infodive, que repassa ao vendedor. |
| 3 | Lead que vira cliente deveria entrar como novo? | Entra como cliente antigo. | Entra como novo. |
| 4 | Parcela paga pela metade e vencida deve alertar? | Não alerta. | Sim. |
| 5 | Se a regra mudar entre a venda e o pagamento, vale a do dia da venda? | Vale a regra atual, do dia do pagamento. | Vale a regra do dia da venda. |
| 6 | Até quando um cliente é "novo"? | Marcação manual. | Só na primeira compra. |
| 7 | Item fora do catálogo paga comissão como quê? | Como hardware. | O vendedor escolhe o tipo. |
| 8 | O Admin pode marcar comissão como paga? | Só Operações. | O Admin e a Juci (Operações). |
| 9 | O Pedido pode pular etapas? | Pode. | Não pode, tem que seguir a ordem. |
| 10 | Os prazos de alerta (3, 5 e 10 dias) estão bons? | Fixos no código. | Configuráveis pelo Admin, com esses valores como padrão. O vendedor pode criar os próprios alertas, e o Admin pode criar alertas de monitoramento dos vendedores. |
| 11 | O checklist de entrega muda conforme o tipo de venda? | 5 itens fixos. | Muda conforme o tipo de venda; o checklist deve ser configurável. |
| 12 | Oportunidade perdida: reabre ou cria outra? | Não reabre. | Cria outra, mas permitir clonar a Oportunidade fechada. |
| 13 | Quando o cliente assina pelo link, a venda deveria fechar sozinha? | O vendedor clica em "Ganhar". | Retirar a funcionalidade de link. |
| 14 | 14 dias parada na mesma etapa está bom? | Fixo em 14. | Isso é configurável. |
| 15 | Todo vendedor pode ver o custo dos produtos? | Vê. | Sim, pode. |
| 16 | Todo vendedor pode editar qualquer cliente? | Pode. | Cada vendedor edita os seus clientes e o Admin edita todos. Todos os vendedores veem todos. Só o vendedor do cliente e o Admin transferem um cliente. Propostas fechadas ficam com o vendedor antigo; as abertas vão para o novo. |
| 17 | Mostrar o atingimento da Meta? Conta no fechamento ou no pagamento? | A Meta é cadastrada, sem atingimento. | Quando a venda é fechada. |

### Respostas dadas antes, no mesmo dia

- O valor de uma venda fechada é a soma de tudo o que foi vendido, não importa como será pago. Item mensal conta o contrato de um ano (computador R$ 5.000 + suporte de R$ 100/mês = R$ 6.200). Item opcional entra só se foi comprado.
- Comissão sem regra cadastrada: 10% (o sistema usa 2%).
- Comissão arredondada no centavo, meio centavo para cima, só no resultado final.
- A dedução varia com o imposto; 21% fica como padrão por enquanto.
- A Campanha soma na comissão conforme a regra dela, nos dois tipos: percentual extra num produto e bônus em dinheiro por bater um objetivo.
- Na Campanha, o vendedor vê só a própria contribuição.
- Não há venda para pessoa física (CPF).
- Há outros distribuidores além da Ingram, cada um com um formulário de pedido diferente.

## 2. O que precisa mudar no sistema

Cada linha é uma história do épico 13 em `epics.md`, salvo onde indicado.

| História | Mudança | Origem | Tamanho |
| --- | --- | --- | --- |
| 13.1 | Retirar o Link público e a assinatura online. A Evidência de fechamento passa a ser só arquivo anexado (proposta assinada, PO ou e-mail de aceite). | 13 | Médio |
| 13.2 | Conta ganha um vendedor responsável (campo que não existe hoje). Vendedor edita só as suas; todos leem todas. Transferência leva as Oportunidades abertas e suas Propostas; as fechadas ficam. | 16 | Grande |
| 13.3 | Cliente é "novo" até a primeira compra, calculado pelo sistema. Lead convertido entra como novo. | 3, 6 | Pequeno |
| 13.4 | Item fora do catálogo exige que o vendedor escolha hardware, software ou serviços. | 7 | Pequeno |
| 13.5 | Ao ganhar, o sistema guarda as regras de comissão do dia e usa essas no pagamento. | 5 | Médio |
| 13.6 | Comissão padrão passa a 10% e a Campanha passa a somar na comissão. | anteriores | Grande |
| 13.7 | Comissão fica elegível com a primeira nota fiscal paga. Admin e Operações marcam como paga. | 2, 8 | Médio |
| 13.8 | O Pedido segue a ordem das etapas, sem pular. | 9 | Pequeno |
| 13.9 | "Cancelar venda", ligado ou desligado pelo Admin nas Configurações. | 1 | Grande |
| 13.10 | Clonar uma Oportunidade fechada. | 12 | Pequeno |
| 13.11 | Admin configura os prazos de alerta e de estagnação. Parcela parcial vencida passa a alertar. | 4, 10, 14 | Médio |
| 13.12 | Vendedor cria os próprios alertas; Admin cria alertas de monitoramento dos vendedores. | 10 | Grande |
| 13.13 | Checklist de entrega configurável por tipo de venda. | 11 | Médio |
| 13.14 | Mostrar quanto cada vendedor atingiu da Meta, contando no fechamento. | 17 | Médio |
| 6.8 | Valor único da venda (já estava no backlog; agora desbloqueada). | anteriores | Grande |
| a definir | Formulário de pedido dos outros distribuidores. Aguarda o dono enviar cada modelo. | anteriores | — |

A resposta 15 não muda nada.

## 3. Dúvidas que sobraram

Cada uma tem um padrão provisório, usado se não houver resposta.

| # | Dúvida | Padrão provisório |
| --- | --- | --- |
| D1 | Depois da primeira nota paga e do repasse do distribuidor, o vendedor recebe a comissão inteira de uma vez, mesmo com parcelas do cliente em aberto? | Sim, inteira, depois que o distribuidor pagar a Infodive. |
| D2 | Quando o cancelamento estiver permitido, quem cancela? E se a comissão já foi paga? | Só o Admin cancela; venda com comissão paga não pode ser cancelada. A regra começa desligada. |
| D3 | Retirar o link inclui a assinatura online do cliente? | Sim. O cliente recebe o PDF e o vendedor anexa o aceite. |
| D4 | Quais são os "tipos de venda" do checklist? | Hardware, software e serviços. Venda mista junta os itens dos tipos presentes. |
| D5 | Que alertas o vendedor e o Admin precisam criar? | Vendedor: lembrete com data, ligado a Conta ou Oportunidade. Admin: aviso quando um vendedor passar de N dias sem movimentar uma Oportunidade. |
| D6 | De quem é um cliente criado ou importado pelo Admin? | Fica sem vendedor até o Admin atribuir; enquanto isso só o Admin edita. |
