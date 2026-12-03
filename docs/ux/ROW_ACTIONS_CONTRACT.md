# Operational row actions — owner request 2026-12-03

One vertical ellipsis at the right of each actionable record, using `RowActionsMenu` and the shared Button and DropdownMenu. An accessible record-specific name; keyboard, pointer and touch; no hover-only visibility. Visible menu labels preserve the real operation; the menu closes and restores the trigger before dispatching the selected callback. Read-only roles without a legal action have no menu. Never add a fake edit/delete, new permissions or a shortcut that bypasses an existing confirmation, revision or server validation. Keep primary workflow actions, inline fields, selection checkboxes, status switches and direct record titles where useful. Do not add generic actions to totals, chart data, document/PDF/portal outputs, or immutable audit/import rows.

## Source census and scope

Baseline `707c889fac52490310adc028bbd1affc48bfb3d0`, 27 TSX files containing table markup including the shared table primitive. Source census plus actual route inspection; visual references: 19 private screenshots and the owner's latest crop of two edit/delete icons. The following changes are in this candidate; new browser evidence is still required.

| Surface | Decision |
|---|---|
| Leads, Contatos, Empresas, Produtos | Convert four table action clusters. Existing edit, delete, research, convert, duplicate; add existing company detail action. No product mutation menu for manager/read-only. |
| Pipeline list | New action column: open existing opportunity detail; preserve title opener and list filtering. |
| Relatórios, opportunity detail rows | New action column: navigate to existing ownership-scoped Pipeline deep link. No write or export per record. |
| Contratos | Move existing authorized open-detail action into menu; preserve title. No shortcut to edit/delete signed contracts. |
| Tabelas de preço, history | Move existing read-only details action into menu in mobile and desktop representations. Item disposition (Ação = new SKU or existing SKU) is informational; never replace it with a menu. |
| Pedidos (Sales OrdersTab, both routes) | Merge details, invoice upload and existing status menu; retain explicit next-step control and original callbacks. |
| Parcelas, Comissões, Extrato | Convert existing payment/reversal controls, retain financial calculation and server validation. |
| Atividades | Convert edit/delete; keep completion, filters and calendar controls. |
| Automações | Central vertical menu for existing edit/duplicate/delete with the exact prior eligibility conditions; keep enable switch. |
| Configurações > Usuários (UsersSettings) | Convert edit/archive, retain self/inactive guard and existing dialogs. |
| Service Desk queue | New open-detail menu, maintain direct subject and correct focus return. |
| Design catalog | Actual shared menu example with explicit local-only status feedback. |
| Proposals inside opportunity, DocumentsTab, PostSalesTab, DealProductsTab/SortableProductRow, ProductDetailsTable, TechnicalDetailsEditor | Candidates for the nested-dialog/list-editor phase. Preserve existing primary open/download, edit/save, reorder and selection semantics; nested portal/focus and confirmation must be tested before conversion. |
| Knowledge articles, CampaignsTab, Integrations cards | Candidates with workflow transitions, save or disconnect state; preserve explicit controls until a verified menu migration. |
| EmailList, Dashboard recent records, audit history, rankings, goals inputs and analytics tables | Keep direct reading/navigation, input or analytics purpose; no invented mutations. Assess meaningful open/detail shortcuts separately. |
| ImportCustomersModal, DealProductMapper, ImportDealProductsModal, PriceList ItemsTable | Preview/mapping/receipt tables, no generic row mutation menu. |
| ProposalContentPage, DealRoomPortal, SalesOrderDetails | Printed/public/detail line-item tables, not editable operational lists. |
| SalesOrderList and UsersTab | Legacy components not referenced by active dashboard routes; do not count as migrated live screens. |
| ui/table.tsx | Shared structural primitive; action menu is opt-in, not forced on all tables. |

This candidate intentionally does not claim complete visual acceptance. Require same-SHA TypeScript, unit tests, policy, build, authenticated smoke and all 50 product journeys; inspect menu-open captures in mobile/desktop and both themes. Keep draft PR #235, no production or DB changes. No private images in repository.
