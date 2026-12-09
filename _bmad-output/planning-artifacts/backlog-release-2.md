# Backlog da release 2 — CRM Infodive

O que **sai da release 1** (fevereiro de 2027) e fica aqui para decisão na release 2. Decisão do dono em 2026-12-07. Referência: PRD da release 1 em `prds/prd-crm-infodive-leandro-2026-12-07/prd.md` (§4.16 e §8.2).

Na release 1, esses módulos saem da interface e do menu. Tabelas que têm dados em produção não são apagadas.

| Item | O que existe hoje no código | Por que saiu da release 1 | Decidir na release 2 |
|---|---|---|---|
| Service Desk | Retirado na Story 2.2: páginas `/service-desk` e `/service-desk/knowledge`, rota `/api/crm/service-desk`, item de menu, permissões (`service_desk:access`, `service_desk:acknowledge_escalation`), handlers/services (`back/src/api/service-desk.ts`, `ServiceDeskService.ts`, `service-desk/*`), contrato `serviceDesk.ts`, api-client `front/src/api-clients/service-desk.ts` e runner de escalonamento (`crm-service-desk-escalations.mjs`). Tabelas fora do schema novo (arquivadas em `back/supabase/migrations-archive/`): schema `service_desk` com 16 tabelas (`status_definitions`, `status_transitions`, `tickets`, `ticket_comments`, `ticket_events`, `sla_calendars`, `sla_rule_versions`, `ticket_sla_targets`, `sla_events`, `sla_pauses`, `sla_escalations`, `knowledge_articles`, `knowledge_article_versions`, `ticket_knowledge`, `time_entries`, `ticket_attachments`) e RPCs `crm_sd_*`. | Produto à parte, sem ligação com oportunidade ou pedido | Voltar como módulo, virar produto separado ou descartar; convenção de SLA |
| Omnichannel | Retirado na Story 2.2: componente `front/src/components/omnichannel/SmartTimeline.tsx` (linha do tempo com mensagens fixas, sem WhatsApp) e aba "Comunicações" (`omnichannel`) no modal de oportunidade (`ViewDealModal`). A rota `/inbox` permanece por ser a caixa de e-mail do Outlook (FR-33). Tabelas fora do schema novo (existiam apenas nos tipos legados): `public.omnichannel_conversations`, `public.omnichannel_messages`. | Tela de mentira | Integrar WhatsApp de verdade ou abandonar |
| Gamificação | Retirado na Story 2.2: rota `/api/crm/gamification`, handler `back/src/api/gamification.ts`, service `back/src/services/GamificationService.ts` e api-client `front/src/api-clients/gamification.ts`. Tabelas fora do schema novo (sem migration, existiam apenas nos tipos legados): `public.gamification_badges`, `public.user_badges`, `public.user_scores`. | Não é usada | Se vale existir |
| Integrações, chaves de API, webhooks | Registro, chave que sempre falha, webhook sem disparador | Não integram nada | Se há integração real a fazer |
| Contratos legais | Contratos em texto com versão, hash, aceite interno e PDF | Dois conceitos de "contrato" e duas telas de assinatura; o aceite do cliente já vem pela proposta assinada | Fluxo de envio e assinatura legal; contrato como anexo ou módulo |
| IA (toda) | Leitura de itens de cotação (PDF/imagem), leitura de cartão CNPJ, mapeamento de colunas na importação, assinatura de e-mail, enriquecimento de lead, análise de oportunidade, resumo e specs de proposta, conciliação bancária, chat. Funções SQL legadas que não entram no schema novo da release 1: `crm_commit_deal_analysis` e `crm_proposal_ai_context` (em `back/supabase/migrations/` arquivadas; lembretes por regra em `crm_activity_recommendations` / `crm_resolve_activity_recommendation` seguem na release 1 sem rótulo de IA). | Exige política de dados de cliente (LGPD) e contrato com o fornecedor | Quais usos ficam; política de dados; quem pode usar |
| Automação por tempo | Script externo de automações diárias; nenhum agendador ativo | Precisa de agendador em produção | Ligar agendador barato ou não |
| Pós-venda (ativos e contratos de serviço da conta) | Aba na conta | Uso não confirmado | Se alguém usa; senão, remover |

## Perguntas ligadas à release 2

- Política de envio de dados de cliente para IA externa e contrato com o fornecedor.
- O que fazer com os dados de produção dos módulos acima: voltar a usar, exportar ou apagar.
