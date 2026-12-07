# Topbar and breadcrumb UI audit

Scope: the existing Angular application, 7 December 2026. All 23 authenticated screen routes, their templates, shared layouts and embedded forms were inspected. The starting frontend working tree was clean. No backend, database, role guard, business calculation, export implementation, rescheduling workflow, push or deployment was changed.

## Shared implementation

- `app.routes.ts` declares translated `pageContext` metadata on every authenticated screen. `core/services/page-context.ts` reads the active primary route tree after successful navigation, including lazy/nested routes. It uses stable labels without entity requests, raw URL labels, polling or detail-response races.
- The same source drives the topbar, browser document title and one visually hidden H1 inside the shared main landmark. Existing configured clinic identity is reused. Clinic settings updates change the document suffix without fetching identity for breadcrumbs.
- Ancestor destinations must exist in the configured routes and satisfy their role metadata, including the existing Admin/SuperAdmin override. Owner sees the CEO ancestor as text where CEO Overview is unauthorized. No new destinations were added.
- The breadcrumb has a translated navigation name, an ordered list, bidirectional isolation and exactly one `aria-current="page"`. Desktop shows clinic/section context; tablet retains the nearest ancestor; mobile retains the current page. Utilities stay outside the shrinking context. At 400px and below the language selector uses its globe icon and translated accessible name.
- Successful navigation and language events update presentation without recreating the routed component. Unsaved-form guards remain intact. The keyboard skip link focuses main content without changing the hash-router URL; background refreshes never move focus.
- Query navigation adds stable context for an insurer account (`companyId`) and reassessment detail (`requestId`). Report kinds retain the Reports page context and their existing report selector/section titles. Local, non-routed tabs retain their existing state and semantics.

## Route inventory

Every row is implemented and source-inspected. Runtime verification uses the production application with synthetic roles and intercepted HTTP, not live backend sessions.

| Authenticated route | Content cleanup and retained context |
| --- | --- |
| `/receptionist/dashboard` | Remove title/introduction and empty wrapper; preserve summary cards and compact reassessment card/modal. |
| `/receptionist/patients` | Remove title/introduction; retain Add Patient, filters, directory, registration/edit dialogs and profile launch. |
| `/receptionist/bookings` | Remove title/introduction; retain schedule link, patient/plan form, clinical/financial help, reconciliation and booking actions. |
| `/receptionist/schedule` | Replace decorative title panel/introduction with compact date/actions; retain Refresh, Book Session, absence recovery and timeline. |
| `/receptionist/rooms` | Remove repeated Rooms heading; retain Add Room, capacity/occupant context and dialogs. |
| `/receptionist/insurance` | Remove title/introduction; retain provider identities, links and state messages. |
| `/receptionist/billing` | Remove page introduction and redundant patient-account marketing heading; retain Export/Print, filters, summaries, account sections and collection guards. |
| `/senior/dashboard` | Remove title/introduction; retain three summary cards, task tabs, reassessment queue, capacity and covered treatments. |
| `/senior/assessment-form` | Remove title/introduction; retain diagnosis/treatment form, clinical instructions, departure/signoff warnings and save/navigation guards. |
| `/senior/re-assessment-form` | Remove queue H1; retain queue and review actions. Detail query context identifies reassessment; patient name remains an isolated H2. |
| `/senior/absence-coverage` | Shared context added; retain meaningful Covered Treatments section and its controls. |
| `/senior/session-notes/:appointmentId` | Shared context added; preserve patient heading as H2, clinical evidence, drafts, navigation and refresh actions. |
| `/doctor/dashboard` | Remove repeated Workspace H1; retain selected date, day controls, clinical sections and workflow actions. |
| `/doctor/session-notes/:appointmentId` | Same shared workspace cleanup as Senior; preserve actual patient name and session/plan context. |
| `/ceo` | Remove Overview H1; retain date toolbar, Print, figures, chart and explanatory section headings. |
| `/ceo/insurance` | Remove title and generic Company Accounts eyebrow; retain Manage Companies, financial explanations, account names, filters and dialogs. |
| `/ceo/insurance/companies` | Remove repeated title; retain Add Company/finance link, deactivation guidance and editor dialog. |
| `/ceo/insurance/legacy-recovery` | Remove repeated title; retain original-operation recovery instructions, operation identities and recovery guards. |
| `/ceo/staff` | Remove repeated title; retain Add Staff/absence link, inline registration, edit/hours/status dialogs and permissions. |
| `/ceo/reports` | Remove repeated title; retain report selector, all seven report kinds, contextual explanations, filters, Print/Export and detail drawer. |
| `/ceo/settings` | Remove repeated title; retain Reload, clinic identity section/help, unsaved model, validation and Save. |
| `/notifications` | Remove repeated H1; preserve unread count, category/read filters and inbox actions. |
| `/notifications/:id` | Remove repeated detail H1; preserve filtered Back link, event section headings, authorization/status messages and destination actions. |

Additional inspected surfaces:

- Admin and SuperAdmin have no separate routed screens/layouts. They use the same 23 screens through the existing guard override and combined sidebar. Owner shares the authorized financial destinations. None of these permissions changed.
- Patient Profile is a modal appended to the body, with local Sessions, Payments, Activity and Documents tabs, course selection, assessment disclosure and treatment editing. Its record-name H2/dialog label and all tab/pagination/draft behavior are retained. The underlying routed page remains the topbar location; no profile/tab route was invented.
- Staff registration, room/patient/company forms, clinical evidence panels, covered treatments, reassessment queue, absence recovery, invoice/claim/cheque/receipt/statement dialogs and report drawers retain meaningful subordinate headings and help.
- The unused legacy Senior dashboard template was also cleaned; the unused Senior layout stub was inspected and is not routed. The only active authenticated layout is AppLayout. Login remains outside it and keeps its visible H1/branding.
- Existing redirects (`/doctor`, `/doctor/session-notes`, `/doctor/patients`, empty root and wildcard) are unchanged. There are no current `loadChildren` routes; nested lazy-route behavior is covered by the shared-service tests.

## Spacing, state and print

Empty title wrappers, nested Reception page padding, the decorative schedule header and unused title styles were removed explicitly. Action rows wrap compactly in the content area. Modal titles, record identities, clinical instructions, financial interpretations, loading/empty/error states and permission messages remain.

The hidden shell H1 replaces redundant page headings. Existing patient-name H1s became H2s with their typography retained. The former inner Booking/Finance main elements became sections so there is one shared main landmark. No blanket heading/paragraph hiding or DOM observers were introduced.

Global navigation/breadcrumbs are hidden in print. Existing print document models/rendering, clinic identity, A4 rules, full report scope, filters, page breaks and export contents are unchanged.

## Verification

- Full frontend suite: **66 files, 484 tests passed**. Includes new route-context coverage, language/draft preservation, successful/canceled navigation, lazy nesting, role-aware links, configured clinic title and the keyboard skip link. Existing clinical, finance, profile, print, guard and layout suites passed.
- Production build passed. It reports size-budget warnings for the initial bundle and existing shared CEO stylesheet; no build errors.
- Production-browser run: **80 checks passed** in headless Edge. Every route in the inventory rendered in English/light desktop and Arabic mobile, with one hidden H1, translated document title, named breadcrumb/current semantics, retained controls and no page errors or page-wide overflow. Insurer overview/account and reassessment queue/detail were checked separately.
- The longest real breadcrumb passed at 320, 360, 600, 768, 820, 1024 and 1366px in English/light and Arabic/dark. DOM/computed-style checks confirmed the 64px topbar, visible current label, omitted mobile ancestors, contained utilities, borderless utility buttons and mobile-only menu. One targeted Arabic/dark header screenshot was reviewed; no screenshot matrix was taken.
- Actual Doctor redirects, direct navigation, refresh, sidebar navigation, Back/Forward and keyboard skip-link activation passed. Admin/SuperAdmin ancestor links and Owner's unlinked CEO ancestor passed.
- Language switching retained the same routed search input and clinical diagnosis input, their unsaved values, and generated **zero business API requests**. Registration still opened/closed. All four Patient Profile tabs activated with their record heading retained.
- Print-media checks hide global navigation. A prepared Overview print document retained its H1, configured clinic identity, A4 portrait rules and excluded breadcrumbs. Existing profile/report/finance print tests also passed.
- Evidence: `../uat-artifacts/topbar-browser.mjs`, `topbar-browser.log`, `topbar-20261207/results.json`, `topbar-20261207/arabic-dark-topbar.png`, `topbar-tests.log` and `topbar-build.log`. All browser HTTP was intercepted. Automatic notification-read and real-time negotiation requests are existing behavior; the read fixture used a generic response and negotiation was deliberately unavailable. Live real-time delivery was not simulated.

Live backend authorization outcomes, clinical/financial saves, real-time server delivery, physical printer output and assistive-technology announcements are unverified. Browser fixtures exercise presentation without performing real writes.
