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

## Nested and secondary pass (successor of 46aa4c6)

| Surface | Decision |
|---|---|
| Proposal rows | Shared overflow opens the existing proposal viewer; title is now a direct keyboard-operable opener. |
| DocumentsTab | Download/delete use the shared visible menu; same document deletion receipt and cleanup feedback, per-row pending guard. |
| PostSalesTab | Existing edit/delete on support contracts and assets; existing confirmations retained. |
| DealProductsTab / ProductRowHeader | Explicit Actions header; details open/close and edit-only remove; retain drag, selection and financial inputs. |
| ProductDetailsTable / TechnicalDetailsEditor | Existing draft-local edit/conclude/remove use shared menu, no changes to parent save. |
| StakeholdersTab | Edit-only set principal/remove link; primary indicator retained. |
| CampaignsTab | Existing clean-state delete menu; explicit dirty-state save and status kept. |
| Knowledge / integration registrations | Existing authorized revision transitions and confirmed local registration revocation/pause/deletion; no external activation. |
| Directory cards | Leads, contacts, companies, products now share the same vertical menu as tables. Keep direct primary conversion and contact communication controls. |
| Dashboard recent opportunities | Open through the actual Pipeline deep link, both title and shared menu. |
| EmailList / dashboard tasks | Read/select or navigate to existing workspace only; no separate per-row operation supported. Do not invent reply/delete/send or record mutation. |
| PlanningTab, bundle subitem editor, won-deal wizard, workflow editor and other in-form repeatable inputs | Local draft list controls remain candidates for a separate editor-density/focus pass; do not hide required save, reorder or field manipulation. |
| ViewAccountModal contacts/branches and proposal version history | Read-only related facts/history unless a real existing scoped mutation is identified; no artificial delete or restore. |

The optional portal container is scoped to RowActionsMenu and chosen from the trigger's closest active dialog. Normal top-level menus keep body portal. Browser coverage now checks real card menus for all four directories and a proposal menu inside the actual opportunity dialog, including geometry and Escape/focus, without suppressing axe. Evidence for this successor is still pending.

## Draft editors and open-state remediation (successor of 217a8ba)

| Surface | Decision |
|---|---|
| Planning staff and fixed/variable costs | Remove draft rows via the shared menu; preserve all inputs, calculations and add/save buttons. Responsive six-column composition in the narrow planning pane. |
| Saved scenarios | Load, compare/stop comparison, and existing delete; existing direct scenario selection preserved. |
| Bundle subitems | Existing draft-local remove; fields, add and parent save remain directly operable. |
| Won-deal product rows | Existing draft-local remove with responsive row geometry; no change to closing, pricing or persistence. |
| Workflow editor | Remove conditions and actions through the shared menu; keep add, fields and workflow save. |

The predecessor passed all 50 product journeys but failed 20 menu-open route/viewport/theme cases; its diagnostic assertions did not preserve precise axe findings. Use modal interaction and native inert siblings, restore prior inert state and focus, scope nested portals to the active dialog or explicit existing legacy overlay. New synthetic and authenticated checks retain unfiltered axe and preserve evidence before reporting a failure. All candidate changes still require exact-SHA browser verification. Read-only history, reports without legal actions, email reading/selection, totals and draft field manipulation remain exceptions; never manufacture operations. Do not infer complete UX acceptance from source checks.

## Authenticated menu-open WCAG 2.4.1 review (successor of 1fc419a)

The predecessor has 24 isolated page-level `bypass` incomplete findings, not menu geometry/focus failures or measured axe violations. Preserve the full axe rule set and raw sanitized results. Real skip navigation in the normal shell must work with keyboard and focus the primary workspace; during a modal menu, confirm the absence of exposed repeated navigation, actual inert background/blocked focus, menu geometry/focus, Escape restoration to its associated trigger, and a clean restored whole-document audit. Only the exact sole document-level review request may be resolved with this independent evidence; other incomplete results and every violation remain blocking. Record the disposition separately from automated PASS. This is not a waiver or proof of the successor before execution.

## Responsive directory table correction (successor of 21b95bd)

The actual mobile Leads list scrolls away from its identity when the row-menu button gains focus. The two restored-state axe overlap review requests remain blocking. Apply a single compact native-table variant to Leads, Contatos, Empresas and Produtos below 768px: one record cell with every labelled original column value and one visible actions cell; desktop keeps all original columns. Existing links, badges, direct openers, callbacks and permissions remain. The existing real QA now compares mobile labels/values against desktop cells, checks no required mobile horizontal scroll and menu geometry/focus/restored state for all four directory lists. No general rule suppression or new feature scope. Final same-SHA integrated and visual review is required.
