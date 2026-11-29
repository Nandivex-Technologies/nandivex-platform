[2026-11-29 18:40:56 IST] [Claude] Added admin Home storage section showing Company shared and All personal storage cards (GET /storage/overview).
[2026-11-29 18:41:24 IST] [Claude] Removed Recently added section from the admin Home page.
[2026-11-29 21:00:13 IST] [Claude] Redesigned Daily updates into a professional work report (structured items with project, status and hours, manager review, team report, missing-update reminders, CSV export) and removed reactions, comments and pictures.
[2026-11-29 21:05:28 IST] [Claude] Removed the free-text Project field from Daily update items (form, detail, table, CSV, report, API) and dropped the UpdateItem.project column.
[2026-11-29 21:08:01 IST] [Claude] Removed hours from Daily updates entirely (form, table, detail, summary, CSV, API) and dropped the hours columns via migrations.
[2026-11-29 21:09:54 IST] [Claude] Removed the Blocked days column from the Daily updates Summary table.
[2026-11-29 21:15:43 IST] [Claude] Added admin-configurable submission window (IST) for daily reports and renamed Daily updates to Reports.
[2026-11-29 21:16:52 IST] [Claude] Moved the submission window control from the Reports page to a new manager-only Settings page in the sidebar.
[2026-11-29 21:20:16 IST] [Claude] Fixed mobile layout of the Reports page (period selector no longer clipped, action buttons share a row).
[2026-11-29 21:21:52 IST] [Claude] Replaced horizontally scrolling Reports and Summary tables with stacked cards on mobile screens.
[2026-11-29 21:22:51 IST] [Claude] Restyled mobile Reports and Summary cards with separate rounded cards, date chip and status pills.
[2026-11-29 21:23:33 IST] [Claude] Removed horizontal scroll from the work items table in the report detail modal on mobile.
[2026-11-29 21:24:14 IST] [Claude] Made Reports segmented controls fit their content instead of stretching full width on desktop.
[2026-11-29 21:25:23 IST] [Claude] Shortened period selector labels on mobile so all options fit without clipping.
[2026-11-29 21:26:48 IST] [Claude] Fixed the submission window checkbox on the Settings page so it can be unchecked.
[2026-11-29 21:27:42 IST] [Claude] Settings Save button now enables only on changes and leaving with unsaved changes asks to save, discard or keep editing.
