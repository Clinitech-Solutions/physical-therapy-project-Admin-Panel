# Spacing and badge audit

Date: 7 December 2026. Scope: existing frontend routes and shared components. API contracts, authorization, statuses/transitions and financial/print data preparation are unchanged. Reception's reassessment summary and modal share one view-owned query and its existing real-time invalidation sources.

## Shared definitions

- `shared/ui-density.css` reuses the existing 4/8/12/16/20px scale. Ordinary card inset is 20px desktop and 16px mobile; section gaps 16px, control gaps 12px, label gaps 6px. Existing compact 12–16px contextual insets remain where suitable.
- Workflow badges: 13px, weight 600, line height 1.35, minimum height 28px, 4px vertical/9px horizontal padding, 6px icon gap. Secondary metadata: 12px/500. The notification counter uses 12px within its compact 22px counter.
- `.badge`, `.ui-badge` and the existing staff state badge share these tokens. Badge words do not break into individual letters: Pending remains a pill, and longer labels may wrap at spaces. No fixed badge width is imposed.
- Success/arrived use green/teal, pending/waiting amber, treatment/review information blue, cancelled restrained neutral/danger. Shared foreground tokens support both themes. Existing labels, unknown handling and transition guards remain intact.
- Screen badge dimensions reduce through print tokens; isolated A4 documents retain their own stylesheet and data scope.

## Inventory and implementation

Every row was inspected in source. Rendered verification is recorded below after the final production build; unreachable legacy implementations are distinguished explicitly.

| Role / screen or component | Correction or retained suitable layout |
| --- | --- |
| Reception dashboard / Sessions Timeline | Added one padded heading/filter wrapper, aligned it to the retained table inset; actions start below Action; readable status/room badges. Replaced the large reassessment section with a matching summary card and a lazy, accessible modal containing the existing read-only queue. |
| Reception patients | Same filter inset; removed tiny inline progress, insurer and approval badge fonts; table/actions retained. |
| Patient Profile: header and all tabs | Removed mobile 10px/20px badge overrides; shared metadata sizing; aligned header/content/footer insets; retained editor, tabs and document spacing. |
| Reception schedule, timeline and responsive cards | Status, room/clinician metadata, type/date/session-count pills standardized; stationary cards; workflow colors match dashboard. |
| Reception booking form and appointment preview | Card/column gaps use scale; removed stacked label/control margins; readable patient/gender/role/slot labels; removed extra page inset. |
| Reception billing / expanded invoices | Funding and payment-status labels standardized; readable removable chips; adjacent actions; removed nested page/component padding. Remaining amount and its payment badge stack within their cell to prevent large values overflowing. |
| Reception collection, invoice and allocation dialogs | Existing shared modal inset/action groups retained; inherited badges updated. |
| Reception Rooms / add/edit dialog | Removed duplicate page padding and doubled header/grid gap; token card inset, readable capacity/active status; existing modal padding retained. |
| Reception insurance portals | Token card header/body/footer spacing; removed tiny provider-reference font; stationary card hover. |
| Senior dashboard: assessment tasks | Shared card inset/gaps; removed inline 9px metadata badge; status and workload/room labels retained and enlarged as needed. |
| Senior reassessment queue: embedded and standalone/history | Shared status pills; corrected competing legacy badge rules; token outer inset; embedded queue retains zero duplicate inset. |
| Senior assessment form | Card/form spacing retained; related column gap standardized; inherited badges updated. |
| Senior reassessment form / clinical context | Token card/section gaps; readable review state; existing form label/control gaps retained. |
| Senior absence coverage and recovery dialogs | Existing 12–20px context insets retained; coverage badge and gap standardized; affected/candidate/history rows retained. |
| Senior covered treatments | Existing shared clinical cards, table states and spacing retained. |
| Doctor dashboard / schedule / patient rail | Shared clinical badges; retained compact controls; removed nested page inset; card insets use scale. |
| Doctor and Senior session workspace | Same clinical badge rules; card/toolbar layout retained; existing mobile disclosure deliberately avoids duplicate inner padding. |
| Doctor review request / saved outcome / documents/history | Existing padded review sheet and saved-outcome sections retained; clinical badges inherit shared definition. |
| CEO overview and reports | Shared workspace heading, surface/dialog spacing; approved table/filter/pagination retained. |
| CEO staff and working hours / add/edit/status dialogs | Readable role/state pills; token surface/dialog inset; existing labels and adjacent actions retained. |
| CEO insurance companies / edit/status dialog | Shared workspace inset and existing approved table/filter/action layout retained. |
| CEO insurer overview, account, delivered sessions, receipts | Removed duplicate page inset; readable claim badge and filter chips; existing nested section headings retain deliberate inset. |
| CEO cheque/claim/receipt/statement dialogs | Existing 14–16px dialog spacing retained; shared badges apply where present. |
| CEO settings | Shared workspace form/surface inset; existing related fields and dialog spacing retained. |
| Admin/SuperAdmin | Existing role guard grants shared routes; same corrected implementations, without introducing new routes or permissions. |
| App shell, topbar/sidebar, notifications | Existing page inset remains authoritative; role badge secondary sizing, readable unread counter and count chips; focus/overlay behavior retained. |
| Shared basic/advanced filters | Token label/control/panel gaps; 40px desktop/44px mobile controls and bottom alignment retained; hidden/draft behavior unchanged. |
| Shared table, nested rows, pager and empty/loading/error states | Approved cell dimensions/column layout retained; consistent 8px action gap; existing compact state padding and segmented pager retained. |
| Login and legacy unrouted Senior/layout/insurer-account components | Source inspected; no new workflow or routing. Existing padded forms retained; global badge improvements apply if rendered. Legacy standalone reachability remains a limitation. |

## Root causes

Missing padding around direct card children; an independently inset table; action groups aligned to the opposite edge from their heading; inherited 11px badge defaults and 9–10px inline/mobile overrides; component badge rules competing with shared geometry; emergency word breaking inside small status columns; stacked page wrappers and duplicated label/control margins. Corrected the responsible containers/rules without blanket `!important` additions or changes to business behavior.

## Verification

- 476 tests / 65 files passed, including Reception summary/modal integration and existing clinical, financial and queue tests; application and spec TypeScript checks passed.
- Production build passed. Existing warnings remain for the 1.56 MB initial bundle (1.5 MB warning budget) and CEO workspace stylesheet (5.60 kB against a 4 kB warning budget).
- DOM/network checks covered 137 screen/state combinations across 35 route/view variants, desktop/tablet/mobile, English/Arabic and both themes. Final targeted checks found no page overflow, badge clipping, split words, action-column misalignment, money-cell overflow or hover movement. Pending remains a single-line pill with 13px text and a 28px minimum height.
- Additional fixture checks passed for collection/finance/staff dialogs, patient-profile sections, Senior absence/reassessment sections and booking appointment previews. Nine A4 print documents (61 pages) passed geometry, margins, readable type, complete row scope and repeated-header checks.
- Reception-specific checks cover zero/non-zero counts, initial loading/failure, retry, completed/cancelled history, a long queue, contained scrolling, modal title association, keyboard focus/Escape/focus return and repeated opening without duplicate queue or timeline reads. Unit coverage verifies one shared live refresh updates both count and open queue after request transitions; timeline filters remain intact. Reception gains no clinical actions, and existing Senior detail links and return parameters remain unchanged.
- Targeted screenshots were reviewed for the summary-card alignment, compact empty modal and Pending pill. Browser evidence is in the workspace sibling `uat-artifacts/spacing-badge-20261207` and `uat-artifacts/reception-reassessment-20261207` directories.
- Browser fixtures are synthetic and intercept API calls; they do not certify a live backend or physical devices. No production writes, push or deployment are part of this pass.
