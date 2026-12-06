# One CRM, one composition language

Authority: owner feedback on 2026-12-02 and CLINIA_VISUAL_CONTRACT.md. This is the shared Design System composition contract, not a claim of visual acceptance.

## Layers and ownership

- Tokens: src/design-system/tokens.css owns colors, typography, radius, density, panel padding, chart height, grid gaps and responsive proportions.
- Primitives: existing Button, Input, NativeSelect, Typography, Badge, Card, Table, Tabs, dialog and focus contracts.
- Composition: WorkspaceFrame, WorkspaceGrid, WorkspacePanel, WorkspacePanelHeader, DirectoryCardGrid and StatsGrid. Shared semantic spans full/main/aside/half/quarter; content-sized panels; responsive order follows DOM. StatsGrid has one band, one --ds-summary-separator for both axes and its border; density may change tile padding only. The directory card grid has one responsive column and gap contract for all four commercial directories; the list view retains its existing table and actions.
- Families: routes supply real business data and functions, not new visual grammars. WorkspaceGrid's catalog variant is reserved for equal independent choices (automation recipe library): one column on mobile, two from 640px, four from 1280px, with the same gap and panel tokens and no carousel. It preserves the pre-migration responsive density without changing main/aside or analytics grids. The authenticated route checks verify all six visible recipe buttons, actual columns, rows, fit and keyboard reachability.

| Family | Required shared patterns | Current integration |
| --- | --- | --- |
| Analytics / overview | frame, KPI band, grid, panel/header, charts and honest empty states | Dashboard, Reports, Sales overview candidate |
| Commercial board / directory | shared summary, PageHeader, FilterBar, result counts, view switch, tables/cards and status semantics | Pipeline summary/frame and Leads, Empresas, Contatos, Produtos shared frame/card grid candidate; detailed forms and board patterns still require review |
| Details / editing | common drawer/dialog, field layout, inspector, save/discard hierarchy | FormDialogComposition for four directories and Service Desk; shared DetailDialogContent/Header/Actions for opportunity inspector and company record; full visual and nested-tab evidence still required |
| Operational queues | predictable queue/detail, filters, empty/error/loading, real actions | Inbox, Service Desk, Knowledge shared frame, queue selection, creation form and detail-section candidate; connected mailbox requires independent evidence |
| Administration | common contextual nav, tabs and forms | Settings, Integrations and Automations shared frame/panel/header/filter candidate, webhook draft shared form, security read-only unavailable states; nested editor and actual provider-backed security capabilities remain outside this visual proof |

Shared commercial search/filter bars use FilterSearch, FilterControls, FilterSelect and FilterSelectTrigger, with one token-owned control height, responsive widths and preserved native/Radix interaction. ViewToggleGroup/Button serve list/cards, board/list and list/calendar without duplicate control markup. Atividades and Contratos use WorkspaceFrame; period selection remains a functional variant. Create/edit forms use FormDialogComposition: one centrally configured shell, title/description, native form, independently scrolling fields and always-reachable footer. Compact/regular/wide widths are shared content-complexity variants; mobile fields reflow. Optional header actions occupy a separate row from the title and description at every viewport; computed geometry and full axe checks must confirm readable separation and stable footer access. No arbitrary page-local type, colors, radii, shadows, padding or analytics grid definitions for migrated families. A functional exception needs an explicitly named reusable variant in the Design System, documented reason, real responsive evidence and review. Do not force every feature into identical content or hide unavailable functionality.

## Acceptance gate

1. Exact SHA, approved route-family diff, source and computed component checks; no broken functional or accessibility journeys.
2. Private reference comparison and actual authenticated synthetic screenshots, at minimum 390/768/1440, both themes. Compare modules side by side, including full/empty, long records, forms and action states; inspect 1920 where layout is relevant.
3. Consistent typography, density, header, summaries, filters, panel and control hierarchy across families; no clipped content, hidden scroll controls, arbitrary whitespace or conflicting visual styles.
4. All P0/P1 findings must be closed with evidence; owner approves visual result. CI success alone does not authorize merge.

Candidate scope and actual migration evidence are tracked in CURRENT_TASK and UX_RECOVERY_PLAN. Keep private references and production data outside GitHub.
