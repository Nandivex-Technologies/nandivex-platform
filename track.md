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
[2026-11-29 21:28:31 IST] [Claude] Opened PR #59 for the Reports redesign (professional daily reports with submission window and Settings page).
[2026-11-29 21:30:22 IST] [Claude] CI passed and PR #59 was squash-merged into main.
[2026-11-29 21:34:55 IST] [Claude] Managers now get a notification when a report is submitted or a reviewed report is changed, so it can be reviewed.
[2026-11-29 21:39:27 IST] [Claude] Added manager setting to let employees see each other's reports, with a read-only Team reports tab for employees when enabled.
[2026-11-29 21:41:39 IST] [Claude] Restyled Settings page like phone settings: grouped rows with toggle switches and a sticky unsaved-changes bar.
[2026-11-29 21:42:27 IST] [Claude] Fixed the Settings unsaved-changes bar wrapping on small screens and added space so it no longer hides the last row.
[2026-11-29 21:45:37 IST] [Claude] CI passed and PR #60 (review notifications, team visibility setting, Settings restyle) was squash-merged into main.
[2026-11-29 21:49:19 IST] [Claude] Turned the report submission window off by default and renamed Missed to No report in the Reports summary.
[2026-11-29 21:52:08 IST] [Claude] PR #61 merged and deployed: submission window off by default, No report wording.
[2026-11-29 22:00:06 IST] [Claude] Added manager-only notification settings (per-event on/off for admins and employees) with NotificationSettings table, notify() filtering, and Settings page section.
[2026-11-29 22:03:11 IST] [Claude] Merged PR #62 (notification settings) to main.
[2026-11-29 22:13:03 IST] [Claude] Merged PR #63 (task filter tabs modernized, mobile wrapping fixed) to main.
[2026-11-30 09:41:41 IST] [Claude] Replaced UUID employee ID with sequential NVX-0001 style ID (employeeNo column + migration, profile API, Profile/EmployeeProfile fallbacks).
[2026-11-30 09:48:16 IST] [Claude] Resolved merge conflicts with main on PR 65, CI green, merged PR 65.
[2026-11-30 09:51:44 IST] [Claude] Show NVX employee ID in the admin employee list and search via shared formatEmployeeId helper.
[2026-11-30 09:56:48 IST] [Claude] Notify managers when a file is added to or replaced in Shared storage (new shared_file_added/replaced events, bell icon).
[2026-11-30 09:58:53 IST] [Claude] Removed the 'This week' period option from the Updates page; default is now Last 7 days.
[2026-11-30 10:04:02 IST] [Claude] Added a real progress bar to multi-file storage uploads (XHR upload progress, overall percent across files).
[2026-11-30 10:06:26 IST] [Claude] Storage folder icons now show a peek of the newest image/file inside (like Windows); browse API returns folder peek.
[2026-11-30 10:08:37 IST] [Claude] Storage tabs reordered: Shared first and default, My storage second.
[2026-11-30 10:11:04 IST] [Claude] Made storage folder peek more visible: higher paper, file-type label and lines for non-image files.
[2026-11-30 12:49:01 IST] [Claude] Added login history: LoginEvent table + migration, records success/failed sign-ins (IP, device) in /auth/login, manager APIs GET /employees/logins and /employees/:id/logins, and a Login history card on the admin employee profile.
[2026-11-30 13:02:48 IST] [Claude] Added separate Login history page (/admin/logins) with sidebar link, filters and search; shared login helpers moved to src/lib/loginUtils.js.
[2026-11-30 13:12:44 IST] [Claude] Opened PR #71 for login history; CI passed and it was squash-merged to main.
[2026-11-30 13:16:36 IST] [Claude] Login history page now grouped by employee: per-person last sign-in, sign-in and failed counts, expandable list of each person's sign-ins; added GET /employees/logins/summary.
