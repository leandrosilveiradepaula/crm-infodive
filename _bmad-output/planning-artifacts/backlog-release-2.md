# Backlog da release 2 — CRM Infodive

O que **sai da release 1** (fevereiro de 2027) e fica aqui para decisão na release 2. Decisão do dono em 2026-12-07. Referência: PRD da release 1 em `prds/prd-crm-infodive-leandro-2026-12-07/prd.md` (§4.16 e §8.2).

Na release 1, esses módulos saem da interface e do menu. Tabelas que têm dados em produção não são apagadas.

| Item | O que existe hoje no código | Por que saiu da release 1 | Decidir na release 2 |
|---|---|---|---|
| Service Desk | Tickets, comentários, horas, anexos, base de conhecimento, SLA com escalonamento por script; schema próprio com 17 tabelas | Produto à parte, sem ligação com oportunidade ou pedido | Voltar como módulo, virar produto separado ou apagar os dados; convenção de SLA |
| Omnichannel | Linha do tempo com mensagens falsas; sem WhatsApp | Tela de mentira | Integrar WhatsApp de verdade ou abandonar |
| Gamificação | Lógica sem tela; tabelas fora das migrations | Não é usada | Se vale existir |
| Integrações, chaves de API, webhooks | Registro, chave que sempre falha, webhook sem disparador | Não integram nada | Se há integração real a fazer |
| Contratos legais | Contratos em texto com versão, hash, aceite interno e PDF | Dois conceitos de "contrato" e duas telas de assinatura; o aceite do cliente já vem pela proposta assinada | Fluxo de envio e assinatura legal; contrato como anexo ou módulo |
| IA (toda) | Leitura de itens de cotação (PDF/imagem), leitura de cartão CNPJ, mapeamento de colunas na importação, assinatura de e-mail, enriquecimento de lead, análise de oportunidade, resumo e specs de proposta, conciliação bancária, chat. Funções SQL legadas que não entram no schema novo da release 1: `crm_commit_deal_analysis` e `crm_proposal_ai_context` (em `back/supabase/migrations/` arquivadas; lembretes por regra em `crm_activity_recommendations` / `crm_resolve_activity_recommendation` seguem na release 1 sem rótulo de IA). | Exige política de dados de cliente (LGPD) e contrato com o fornecedor | Quais usos ficam; política de dados; quem pode usar |
| Automação por tempo | Script externo de automações diárias; nenhum agendador ativo | Precisa de agendador em produção | Ligar agendador barato ou não |
| Pós-venda (ativos e contratos de serviço da conta) | Aba na conta | Uso não confirmado | Se alguém usa; senão, remover |

## Perguntas ligadas à release 2

- Política de envio de dados de cliente para IA externa e contrato com o fornecedor.
- O que fazer com os dados de produção dos módulos acima: voltar a usar, exportar ou apagar.
