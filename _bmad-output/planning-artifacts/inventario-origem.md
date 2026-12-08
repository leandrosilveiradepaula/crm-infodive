# Inventário do banco atual (Supabase, conta da empresa)

Data: 2026-12-08. Levantamento só de leitura, feito pelo dono no SQL Editor.

## Conclusão

O banco atual **só tem dados de teste** (confirmado pelo dono). Ele não é origem de dados para a release 1: o banco novo no Railway nasce limpo, só com migrations e o seed da Organização e dos 6 perfis (PRD NFR-22, spine AD-10). O Supabase é desligado na entrada em produção.

## Números

- `auth.users`: 4 usuários de login.
- Storage: bucket `documents` com 24 arquivos (4.276 kB) e `company-logos` com 2 arquivos (10 kB).
- `public`: a estimativa (`n_live_tup`) mostrou dados só em `proposals` (305), `activities` (1), `audit_logs` (2), `automations` (2) e `deal_products` (1). A estimativa estava desatualizada (contradiz Storage e `auth.users`), e não foi feita contagem exata, porque os dados são de teste.

## Migrations aplicadas

69 versões, de `20240129000000_create_activities` a `20261208104317_crm_profile_audit`, incluindo `crm_commercial_transactions`, `crm_invitation_security`, `crm_account_integrity`, `crm_supplier_price_lists`, `service_desk_crm_module` e as de auditoria de 2026-12-07/08. A versão `20240129000060`/`...61` aparece com o mesmo nome duas vezes. Esse histórico é arquivado (AD-9) e não é reaplicado.
