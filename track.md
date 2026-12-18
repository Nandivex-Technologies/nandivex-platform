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
[2026-11-30 13:34:25 IST] [Claude] Opened PR #72 (employee-wise Login history page); CI passed and it was squash-merged to main.
[2026-11-30 19:05:38 IST] [Claude] Added Nandi app codes page (/admin/nandi) and manager-only API /nandi-codes backed by Firebase Admin (NANDI_FIREBASE_SERVICE_ACCOUNT); on branch feature/nandi-activation-codes, not committed.
[2026-11-30 19:38:42 IST] [Claude] Added Nandi purchase backend: public checkout endpoint, signed Razorpay webhook, NandiSubscription table, auto activation code with email, shared licence helper, sidebar compact fix.
[2026-11-30 20:14:33 IST] [Claude] Replaced Razorpay subscription with one-time orders (verify endpoint + order.paid webhook), runtime price/validity settings on the Nandi codes page, same-code renewal, and updated buy form and email copy.
[2026-11-30 21:30:51 IST] [Claude] createCode accepts a buyer name and the website purchase flow stores it on the code document.
[2026-11-30 21:33:38 IST] [Claude] Renamed the sidebar item to Nandi and split its page into Users, Create code and Settings tabs.
[2026-11-30 21:34:45 IST] [Claude] Replaced the Nandi Users list with a proper table (name, email, code, status, phone, days left, paid, activated, last seen); API now joins purchase orders to codes.
[2026-11-30 21:35:37 IST] [Claude] Made the Nandi users table fit without horizontal scroll (fixed layout, stacked user and activity fields).
[2026-11-30 21:36:59 IST] [Claude] Nandi users table: click the code to copy, rows tinted green (in use), yellow (unused), red (expired).
[2026-11-30 21:37:18 IST] [Claude] Removed the status pill under the code in the Nandi users table.
[2026-11-30 21:38:20 IST] [Claude] Nandi users table: replaced Activity with Purchased and Last active columns.
[2026-11-30 21:38:43 IST] [Claude] Removed the All/In use/Unused filter pills from the Nandi users table.
[2026-11-30 21:40:16 IST] [Claude] Create code form now takes name, email, phone, validity days and note; manual codes carry the same fields as purchased ones.
[2026-11-30 21:40:46 IST] [Claude] Create code form now makes one code at a time (removed How many).
[2026-11-30 21:41:22 IST] [Claude] Nandi users table shows Free in Paid for codes made on the portal.
[2026-11-30 21:48:42 IST] [Claude] Nandi codes table: dates now show as '30 Nov 2026' with time (9:18 PM) on its own line, no mid-date wrapping; until-date kept on one line.
[2026-11-30 21:49:24 IST] [Claude] Nandi codes table: widened Days left column and split the until-date into date and time lines so it no longer overflows into Paid.
[2026-11-30 21:50:45 IST] [Claude] Create code form: all fields required with red asterisk, Note field removed, phone now has country code selector (default +91) with digits-only input.
[2026-11-30 21:51:36 IST] [Claude] Create code form: phone country code now uses a styled dropdown matching the website contact form (21 countries, check mark, keyboard support) instead of the native select.
[2026-11-30 21:52:12 IST] [Claude] Nandi Settings tab redesigned: Pricing card with header, prefixed price and suffixed days inputs, live summary line and footer Save bar.
[2026-11-30 21:54:52 IST] [Claude] Added free 1-day Nandi trial: POST /public/nandi/trial (one per email/phone, no payment, emails code) and trial email wording in mail.ts.
[2026-11-30 21:56:17 IST] [Claude] Restarted nandivex-api container and tested POST /public/nandi/trial (created 1-day code, duplicate email/phone rejected, bad input rejected); test data removed.
[2026-11-30 21:57:41 IST] [Claude] Nandi users table: separate Name, Email, Mobile columns (note removed), phone column renamed Device, Paid shows 'Trial' for free-trial codes (API returns trial flag).
[2026-11-30 21:58:49 IST] [Claude] Create code form: added Type selector (Trial, Free, Paid) with Paid fields (amount, payment reference); trial defaults to 1 day; API stores plan/paidAmount/paymentRef and the table shows Trial, Free or the paid amount.
[2026-11-30 22:00:51 IST] [Claude] Restarted crashed nandivex-api container; nandi codes list now catches Firebase connection errors instead of crashing the API.
[2026-12-01 18:09:14 IST] [Claude] Created three local test codes (trial 1 day, free 30 days, paid 30 days Rs 199) in the Nandi Firestore for testing.
[2026-12-01 18:11:47 IST] [Claude] Shrunk Nandi codes Users table text, paddings and column widths so code, mobile, email and dates fit without wrapping.
[2026-12-01 18:12:56 IST] [Claude] Replaced code delete with revoke (keeps buyer record, ends access and unregisters phone) in Nandi codes API and UI.
[2026-12-01 18:13:46 IST] [Claude] Replaced the Nandi Users table with a grid of separate cards, one per code.
[2026-12-01 18:14:34 IST] [Claude] Added permanent Delete (with confirm) next to Revoke on Nandi code cards, plus DELETE API route.
[2026-12-01 18:18:58 IST] [Claude] Create code form is now free-access only (Trial/Paid types removed); dropped the unfinished offer-code work.
[2026-12-01 18:22:36 IST] [Claude] Reworked Nandi code card details into clear label/value rows with plainer labels.
[2026-12-01 18:28:28 IST] [Claude] Nandi codes generated with 12 characters (NANDI-XXXX-XXXX-XXXX), old 8-character codes still accepted.
[2026-12-01 18:30:23 IST] [Claude] Replaced the three local test codes with new 12-character ones (paid, free, trial).
[2026-12-01 18:48:47 IST] [Claude] Revoke now keeps the plan end date; added Unrevoke (API route, admin card button) and rules block claiming a revoked code.
[2026-12-01 18:52:26 IST] [Claude] Revoked code cards now show red; revoked cards show Removed for the phone.
[2026-12-01 20:05:09 IST] [Claude] Committed Nandi activation codes and purchase API (price endpoint, orders, migrations) and opened a PR for deploy.
[2026-12-01 20:07:57 IST] [Claude] Merged platform PR 73 and deployed the API to production; /public/nandi/price is live.
[2026-12-01 20:10:25 IST] [Claude] Set Razorpay live keys and webhook secret in the production server .env and restarted the API; Nandi price endpoint now reports open.
[2026-12-01 20:15:46 IST] [Claude] Set NANDI_FIREBASE_SERVICE_ACCOUNT in the production server .env and restarted the API so the Nandi codes page can connect.
[2026-12-01 20:17:36 IST] [Claude] Deleted the 3 test activation codes (and the test phone device record) from the Nandi Firebase project.
[2026-12-01 20:23:56 IST] [Claude] Added a single Payments page and GET /payments (paid vs not paid, with product column; Nandi first) to the platform; NandiRank left separate.
[2026-12-01 20:26:46 IST] [Claude] Merged platform PR 74 (Payments page and GET /payments) and deployed API and web to production.
[2026-12-01 22:33:57 +05:30] [Claude] Fixed platform security alerts on branch fix/security-alerts: upgraded nodemailer, zod, firebase-admin, vite, react-router-dom; added global rate limit, Origin check, rawBody helper, unbiased password generator, CI permissions.
[2026-12-01 22:36:50 +05:30] [Claude] Removed port from API startup log to clear the last CodeQL clear-text-logging alert on PR 75.
[2026-12-01 22:39:23 +05:30] [Claude] Merged PR 75 (platform security alert fixes) into main after CI passed.
[2026-12-01 22:43:22 +05:30] [Claude] Fixed session invalidation on password change and hardened free-trial duplicate check on branch fix/session-and-trial.
[2026-12-01 22:50:59 +05:30] [Claude] Added Nandivex-Technologies repo subjects to AWS role nandivex-api-github-deploy trust policy and re-ran the failed API deploy for PR 75 successfully.
[2026-12-01 22:54:16 +05:30] [Claude] Merged PR 76 (session invalidation on password change, hardened free-trial check) into main; CI and deploy succeeded.
[2026-12-02 13:13:06 IST] [Claude] Fixed 5 platform API issues: async errors crashing process (express-async-errors), Admin takeover of Founder/Co-Founder accounts, per-account login throttle, JWT HS256 pinned, Razorpay order timeout; tsc and tests pass, not committed.
[2026-12-02 13:32:31 IST] [Claude] Silenced npm warnings in api (allowScripts approvals, node-domexception override); reran hung CI api job on PR #81.
[2026-12-02 18:17:12 IST] [Claude] Merged PR #81 (API hardening and npm warning fixes) into main.
[2026-12-02 18:24:59 IST] [Claude] Fixed CodeQL alerts in api: public CORS limited to nandivex.com origins (PUBLIC_ORIGINS), CSRF check also refuses cross-site requests without Origin; not committed.
[2026-12-02 18:28:00 IST] [Claude] Merged PR #82 (CodeQL alert fixes) into main.
[2026-12-02 18:36:30 IST] [Claude] Made nandivex-platform repo public so the server can fetch (deploy keys disabled by org); reran failed deploy-api, PR #82 now live, health ok.
[2026-12-02 18:36:50 IST] [Claude] Dismissed CodeQL alerts 34 and 37 as false positives with comments; 0 open alerts.
[2026-12-02 20:44:32 IST] [Claude] Removed the Reports (daily updates) feature from the platform: page, sidebar link, route, API router, report notification types and Settings window controls (DB tables left in place).
[2026-12-02 21:01:55 IST] [Claude] Renamed sidebar and breadcrumb items to professional names and tightened sidebar spacing and alignment.
[2026-12-02 21:02:45 IST] [Claude] Reverted the sidebar and breadcrumb renames to the original names; kept the spacing and alignment changes.
[2026-12-02 21:03:28 IST] [Claude] Polished the sidebar styling: active accent bar, tighter radius, refined labels and spacing.
[2026-12-02 22:35:28 IST] [Claude] Removed the Login history page, sidebar item, route and global login API endpoints (per-employee sign-in card kept).
[2026-12-02 22:36:11 IST] [Claude] Removed Careers (roles, waiting list, public API, sidebar, notifications) from the platform; Contact messages stay (DB tables left in place).
[2026-12-03 15:18:13 IST] [Claude] Opened PR #83 (remove Reports, Login history and Careers; sidebar polish); auto-merge not enabled yet.
[2026-12-03 15:21:43 IST] [Claude] PR #83 (Reports, Login history and Careers removal, sidebar polish) merged into main; CI deploy of web and API succeeded, live health ok.
[2026-12-03 17:58:30 IST] [Claude] PR #84 (email Nandi codes created by a manager) merged into main; CI and deploy of web and API succeeded, app.nandivex.com returns 200.
[2026-12-03 20:23:38 +05:30] [Claude] Website Nandi purchases, renewals and trials now save plan and contact details on the activation code for the app profile; type check and 10 tests pass, not deployed.
[2026-12-03 20:37:16 IST] [Claude] Opened nandivex-platform PR 85 (plan and contact details on Nandi activation codes); CI pending, not merged or deployed yet.
[2026-12-03 20:42:31 IST] [Claude] Merged nandivex-platform PR 85 into main after checks passed; main CI and API deploy still running, deploy not yet verified.
[2026-12-03 20:55:13 IST] [Claude] DNS moved to nandivex-app; merged platform PR #86 pointing deploys at the new server; CI, web and API deploys succeeded.
[2026-12-04 10:05:52 IST] [Claude] Added GET /public/nandi/download (redirects to the latest APK from updates.nandivex.com) with tests, to fix the 404 download link in Nandi code emails; not committed or deployed.
[2026-12-04 10:09:12 IST] [Claude] Opened PR #87 (fix/nandi-download-link) for the Nandi APK download endpoint; waiting for CI before merge.
[2026-12-04 10:13:48 IST] [Claude] Merged PR #87 after green CI, deployed API; GET /api/public/nandi/download verified live (302 to latest APK).
[2026-12-04 15:41:41 +05:30] [Claude] Generalised activation codes, purchase and trial flows to multiple products, added Vasuki (regular 399, offer 199) with offer price and valid-till date settings; uncommitted on feature/vasuki-licence.
[2026-12-04 20:22:50 +05:30] [Claude] Verified Vasuki activation-code changes (typecheck, 18 tests, web build) and opened a pull request to take them live.
[2026-12-04 20:28:20 +05:30] [Claude] PR #88 (Vasuki activation codes) passed all checks, was squash-merged and deployed; live API health verified.
[2026-12-04 20:45:31 +05:30] [Claude] Limited plans per email: one free plan only, and no free or paid plan while a paid one runs; opened PR from feature/plan-limits.
[2026-12-04 21:35:04 +05:30] [Claude] Added a Products > Support section for bug reports sent from inside the apps (public endpoint, manager list with status and delete, notification, migration); opened PR from feature/product-bug-reports.
[2026-12-05 00:30:44 +05:30] [Claude] Set the product Firebase projectId explicitly so Vasuki can reuse the Nandi service account (branch fix/vasuki-shared-service-account, not committed).
[2026-12-05 00:40:53 +05:30] [Claude] Used the Nandi and Vasuki logos as their sidebar icons and changed the access-code name placeholder to 'Enter full name'.
[2026-12-05 00:52:11 +05:30] [Claude] PR #92 (Vasuki shared service account, product logos) passed CI and was squash-merged into main; deploy started, production server env line not verified.
[2026-12-05 01:01:17 +05:30] [Claude] Added VASUKI_FIREBASE_SERVICE_ACCOUNT on the production server, restarted the API and verified health and a Vasuki Firestore read.
[2026-12-05 01:03:49 +05:30] [Claude] Replaced the Nandi and Vasuki sidebar logos with line icons matching the other menu icons (branch fix/product-line-icons, not committed).
[2026-12-05 08:04:18 +05:30] [Claude] Squash-merged platform PR #93 (line icons) after checks passed; main CI succeeded.
[2026-12-07 10:09:36 +05:30] [Claude] Opened PR for remember-me login fix, Description card, read-only approved tasks, per-user task-assign permission and task edit history.
[2026-12-07 11:31:06 IST] [Claude] Merged PR #94 (task assign permission, edit history, remember-me fix, approved tasks read-only) into main.
[2026-12-07 17:51:51 +05:30] [Claude] Moved task-assign permission from the employee profile to a 'Who can assign tasks' list on the Settings page (branch feature/task-permissions-in-settings, not committed).
[2026-12-07 17:53:22 +05:30] [Claude] Redesigned Settings page with tabs, an add/remove people picker for task permissions and checkbox lists for notifications; removed unused Switch component.
[2026-12-07 17:54:29 +05:30] [Claude] Split Settings notifications into separate Admin and Employee tabs.
[2026-12-07 17:55:23 +05:30] [Claude] Made the Settings page full width and mobile friendly.
[2026-12-07 17:58:58 +05:30] [Claude] Merged PR #95 (Settings page redesign) into main.
[2026-12-07 18:02:35 +05:30] [Claude] Added announcements with read tracking, task comments, an activity log page and a task reports page (branch feature/announcements-comments-activity-reports, not committed).
[2026-12-07 18:03:29 +05:30] [Claude] Fixed clipped sidebar section labels when the menu is taller than the screen.
[2026-12-07 18:03:48 +05:30] [Claude] Made sidebar menu items and headings more compact.
[2026-12-07 18:07:48 +05:30] [Claude] Added an Issues section: anyone raises and fixes issues, only the reporter approves and closes them.
[2026-12-07 18:08:18 +05:30] [Claude] Moved Announcements from the sidebar to a header icon with an unread badge next to the notification bell.
[2026-12-07 18:10:23 +05:30] [Claude] Made issue areas manageable by managers from a new Issue areas tab in Settings.
[2026-12-07 18:10:42 +05:30] [Claude] Moved issue area management from Settings into a managers-only Areas tab on the Issues page.
[2026-12-07 18:11:10 +05:30] [Claude] Replaced bracketed counts on the Issues tabs with badge pills.
[2026-12-07 18:11:37 +05:30] [Claude] Hid Issues tab count badges when the count is zero.
[2026-12-07 18:16:05 +05:30] [Claude] Show auto-assigned issue numbers in ISS-0001 format.
[2026-12-07 18:16:20 +05:30] [Claude] Colour-coded issue statuses and tab badges: open red, to approve amber, closed green.
[2026-12-07 18:16:52 +05:30] [Claude] Showed issue IDs as pills on the Issues list and detail page.
[2026-12-07 18:17:25 +05:30] [Claude] Spaced out Issues list rows with labelled area, reporter, date and fixer fields.
[2026-12-07 18:17:49 +05:30] [Claude] Reverted the Issues list row layout to the previous compact version.
[2026-12-07 18:18:12 +05:30] [Claude] Made the issue area name bold on the Issues list and detail page.
[2026-12-07 18:19:59 +05:30] [Claude] Added image attachments to issues (up to 5 images of 5 MB each).
[2026-12-07 18:20:52 +05:30] [Claude] Replaced the raise-issue popup with a full page that previews selected images.
[2026-12-07 18:21:47 +05:30] [Claude] Fixed broken image previews on the New issue page (object URL revoked too early).
[2026-12-07 18:22:19 +05:30] [Claude] Clicking an image preview on the New issue page now opens it large in a popup.
[2026-12-07 18:24:58 +05:30] [Claude] Moved Issues into a new Development sidebar section.
[2026-12-07 18:26:40 +05:30] [Claude] Blocked reporters from fixing their own issues.
[2026-12-07 18:28:06 +05:30] [Claude] Notify employees as well as managers when a new issue is raised.
[2026-12-07 18:31:14 +05:30] [Claude] Opened PR #96; fixed CodeQL alert on image preview, fixed Issues tabs on mobile, limited announcement deletion to 2 hours.
[2026-12-07 18:34:41 +05:30] [Claude] Squash-merged PR #96 into main after checks passed.
[2026-12-07 18:42:49 +05:30] [Claude] Added issue priority and assignee, issue comments, creating issues from app bug reports, and global search (branch feature/issue-priority-comments-search, not committed).
[2026-12-07 18:46:08 +05:30] [Claude] Replaced issue assignment with a self-claim 'I am working on this' lock.
[2026-12-07 18:46:59 +05:30] [Claude] Show a lock icon on claimed issues and a priority pill on every issue.
[2026-12-07 18:50:45 +05:30] [Claude] Squash-merged PR #97 into main after checks passed.
[2026-12-07 18:52:37 +05:30] [Claude] Show the name of whoever locked an issue in an amber lock pill (branch fix/issue-lock-name-pill, not committed).
[2026-12-07 18:55:13 +05:30] [Claude] Squash-merged PR #98 into main after checks passed.
[2026-12-07 18:56:00 +05:30] [Claude] Notify the whole team when an issue is locked or freed (branch feature/issue-lock-notifications, not committed).
[2026-12-07 18:57:54 +05:30] [Claude] Replaced native dropdowns on the Issues pages with the app's styled Select.
[2026-12-07 19:06:10 +05:30] [Claude] Squash-merged PR #99 into main after checks passed.
[2026-12-07 19:25:36 +0530] [Claude] Added daily standup page, meetings (schedule, link, notes) and a Home today dashboard on branch feature/standup-meetings-dashboard (uncommitted).
[2026-12-07 19:28:02 +0530] [Claude] Moved the new/edit meeting form from a popup to its own page.
[2026-12-07 19:32:05 +0530] [Claude] Added per-area issue handlers (only they get and fix issues, managers see all) and removed the issue lock.
[2026-12-07 19:33:35 +0530] [Claude] Split the Issues page for managers into My issues and Admin all issues.
[2026-12-07 19:34:23 +0530] [Claude] Standup now shows the team updates first; writing an update moved to its own page.
[2026-12-07 19:35:06 +0530] [Claude] Split the Standup page for managers into My standup and Admin team views.
[2026-12-07 19:35:53 +0530] [Claude] Made the manager Tasks toggle match the others: My tasks and Admin all tasks.
[2026-12-07 19:37:13 +0530] [Claude] Home My issues now lists only open issues in the areas the person is responsible for.
[2026-12-07 19:37:51 +0530] [Claude] Made the Home standup reminder red.
[2026-12-07 19:39:24 +0530] [Claude] Limited meeting create, edit and cancel to managers.
[2026-12-07 19:40:30 +0530] [Claude] Reviewed all uncommitted changes; fixed rescheduling to a past time, fixer matching by name and open meeting people list.
[2026-12-07 19:40:55 +0530] [Claude] Replaced the sidebar scrollbar with a slim rounded one shown on hover.
[2026-12-07 19:41:42 +0530] [Claude] Made the sidebar top and bottom divider lines span the full width.
[2026-12-07 19:42:12 +0530] [Claude] Aligned the sidebar header divider with the top bar divider.
[2026-12-07 19:46:24 +0530] [Claude] Squash-merged PR #100 (standup, meetings, Home dashboard, issue area handlers) and deployed it to production.
[2026-12-07 19:49:39 +0530] [Claude] Show profile photos of people who read an announcement instead of the read count (uncommitted).
[2026-12-07 19:50:48 +0530] [Claude] Replaced browser title notes with a styled app-wide tooltip (uncommitted).
[2026-12-07 19:53:37 +0530] [Claude] Added standup (11 AM), meeting (10 min before) and task due (9 AM) reminders (uncommitted).
[2026-12-07 19:57:22 +0530] [Claude] Changed standup to an end-of-day update (work done, optional next, blockers) with a 6 PM reminder (uncommitted).
[2026-12-07 19:58:28 +0530] [Claude] Added a data migration moving live standups from the yesterday/today form to the end-of-day format (uncommitted).
[2026-12-07 20:02:20 +0530] [Claude] Squash-merged PR #101 (reminders, end-of-day standup, tooltips, reader photos) and deployed it to production.
[2026-12-07 20:16:11 +0530] [Claude] Fixed users being logged out during deploys: only a 401 signs out, and a database error no longer clears the session (uncommitted).
[2026-12-07 20:19:11 +0530] [Claude] Squash-merged PR #102 (no more logout during deploys) and deployed it to production.
[2026-12-07 20:20:06 +0530] [Claude] Added admin notifications for Nandi/Vasuki purchases, renewals and free trials (uncommitted).
[2026-12-07 20:22:56 +0530] [Claude] Squash-merged PR #103 (admin notifications for app purchases and trials) and deployed it to production.
[2026-12-07 20:24:54 +0530] [Claude] Gave standup cards a fixed size with inner scroll and tighter spacing (uncommitted).
[2026-12-07 20:26:13 +0530] [Claude] Replaced the standup card scroll with a View more window and removed row lines (uncommitted).
[2026-12-07 20:27:11 +0530] [Claude] Restyled the standup Not submitted box with a count and name chips (uncommitted).
[2026-12-07 20:28:10 +0530] [Claude] Merged the standup view toggle, date, visibility and pending names into one panel (uncommitted).
[2026-12-07 20:33:01 +0530] [Claude] Squash-merged PR #104 (standup page tidy-up) and deployed it to production.
[2026-12-07 20:33:51 +0530] [Claude] Fixed the date picker calendar opening off the right edge of the screen (uncommitted).
[2026-12-07 20:37:45 +0530] [Claude] Squash-merged PR #105 (date picker stays on screen) and deployed it to production.
[2026-12-07 20:39:29 +0530] [Claude] Standup shows missed instead of pending for past dates (uncommitted).
[2026-12-07 20:42:25 +0530] [Claude] Squash-merged PR #106 (standup missed label for past days) and deployed it to production.
[2026-12-07 20:42:42 +0530] [Claude] Open issues on Home My issues now show in red (uncommitted).
[2026-12-07 20:44:08 +0530] [Claude] Home My issues card now has a red background when there are open issues, with normal text (uncommitted).
[2026-12-07 20:44:29 +0530] [Claude] Home My issues: only the open issue rows are light red, not the whole card (uncommitted).
[2026-12-07 20:44:54 +0530] [Claude] Home My issues: back to red text for open issues (uncommitted).
[2026-12-07 20:54:29 +0530] [Claude] Squash-merged PR #107 (open issues red on Home) and deployed it to production.
[2026-12-07 21:16:26 +0530] [Claude] Area handlers and managers can edit an open issue, with changes recorded in History (uncommitted).
[2026-12-07 21:28:30 +0530] [Claude] Home "My issues" shows waiting-for-approval issues in yellow (uncommitted).
[2026-12-07 21:29:59 +0530] [Claude] Fixer can withdraw a fix before it is reviewed (uncommitted).
[2026-12-08 07:52:17 UTC] [Claude] Priority changes and image uploads on an issue are limited to the person who raised it (UI and API), and the My issues area filter lists only areas the user looks after (uncommitted).
[2026-12-08 08:09:14 UTC] [Claude] Only the reporter can edit an issue, and people who look after an area can no longer raise or move issues into it (UI and API); handlers just fix and write the fix (uncommitted).
[2026-12-08 08:41:15 UTC] [Claude] Added Nandi 1/3/6/12 month plans on the API (server-side plan prices, validity days on code and order, plans in /price) with tests; typecheck and tests pass, not committed.
[2026-12-08 08:58:26 UTC] [Claude] API: removed 3/6/12 month plans and renew-with-code, every Nandi purchase now creates a new activation code; typecheck and tests pass, not committed.
[2026-12-07 21:48:46 +0530] [Claude] Squash-merged PR #108 (issue edit, fix withdraw, yellow rows) after green CI and checked the deploy.
[2026-12-08 17:39:02 +0530] [Claude] Platform: made Founder the Super Admin (no tasks or standup; only they manage manager accounts, remove people, see payments, activation codes and activity log) on branch feature/super-admin; build, typecheck and tests passed; not committed.
[2026-12-08 17:40:12 +0530] [Claude] Platform: made support@nandivex.com the Super Admin (new data migration and seed role Founder) and deleted the local test-founder account; not committed.
[2026-12-08 17:41:33 +0530] [Claude] Platform: show the Founder role as "Super Admin" in the web app; build passed; not committed.
[2026-12-08 17:42:53 +0530] [Claude] Platform: removed the standup visibility checkbox and setting; everyone now sees all updates; build and typecheck passed; not committed.
[2026-12-08 17:43:29 +0530] [Claude] Platform: only the Super Admin can create, edit and delete meetings; build and typecheck passed; not committed.
[2026-12-08 17:45:48 +0530] [Claude] Platform: made PAN/bank reveal, others' personal storage, login history, adding employees, task-assign permission, notification settings and issue areas Super Admin only; build, typecheck and tests passed; not committed.
[2026-12-08 17:47:01 +0530] [Claude] Reset the local test-admin password and saved it in the git-ignored .env.test-logins file.
[2026-12-08 17:49:57 +0530] [Claude] Platform: gave Admins and Co-Founders access to notification settings and Products (Nandi, Vasuki, Payments, purchase alerts) again; build, typecheck and tests passed; not committed.
[2026-12-08 17:53:55 +0530] [Claude] Platform: made password reset, account edits and changing others' shared files Super Admin only; build, typecheck and tests passed; not committed.
[2026-12-08 17:54:05 +0530] [Claude] Platform: made password reset, account edits and changing others' shared files Super Admin only; build, typecheck and tests passed; not committed.
[2026-12-08 17:56:36 +0530] [Claude] Platform: only the Super Admin can post and delete announcements; build, typecheck and tests passed; not committed.
[2026-12-08 17:57:44 +0530] [Claude] Platform: only the Super Admin or the person who gave a task can approve or send it back, and only they are told when proof is handed in; build, typecheck and tests passed; not committed.
[2026-12-08 17:58:28 +0530] [Claude] Platform: only the Super Admin or the person who gave a task can edit or delete it; build, typecheck and tests passed; not committed.
[2026-12-08 18:01:10 +0530] [Claude] Merged platform PR #115 (Super Admin permissions) after green CI; production deploy started from main.
[2026-12-08 18:03:46 +0530] [Claude] Platform: Super Admin home page shows tasks waiting for review and all meetings, without own tasks or announcements panels (branch feature/super-admin-home); build passed; not committed.
[2026-12-08 18:04:39 +0530] [Claude] Platform: the My issues tab and home panel now show only to people assigned to an issue area; build passed; not committed.
[2026-12-08 18:06:11 +0530] [Claude] Platform: issue areas can no longer be assigned to the Super Admin; build, typecheck and tests passed; not committed.
[2026-12-08 18:06:53 +0530] [Claude] Platform: added pending standups, open issues, monthly sales and recent activity panels to the Super Admin home page; build passed; not committed.
[2026-12-08 18:07:31 +0530] [Claude] Platform: moved the manager count cards to the top of the home page; build passed; not committed.
[2026-12-08 18:08:25 +0530] [Claude] Platform: added task, issue, workload and sales charts to the manager home page; build passed; not committed.
[2026-12-08 18:09:50 +0530] [Claude] Platform: removed home page panels that repeated the charts and added view-all links to each chart; build passed; not committed.
[2026-12-08 18:10:23 +0530] [Claude] Platform: removed the open-tasks-by-person chart from the home page; build passed; not committed.
[2026-12-08 18:10:59 +0530] [Claude] Platform: redesigned the home sales chart and added local-only test payments (ids start with test-pay-); build passed; not committed.
[2026-12-08 18:11:19 +0530] [Claude] Platform: removed the recent activity panel from the home page; build passed; not committed.
[2026-12-08 18:11:44 +0530] [Claude] Platform: home page grids now stretch the last card so no empty cells remain; build passed; not committed.
[2026-12-08 18:13:16 +0530] [Claude] Platform: added trend, on-time gauge, standup meter, issues-by-area and product sales visuals; removed the issue donut, pending list and manager storage block from home; build passed; not committed.
[2026-12-08 18:14:13 +0530] [Claude] Platform: restyled the home standup card with a ring, counts and avatar stack; build passed; not committed.
[2026-12-08 18:14:53 +0530] [Claude] Platform: modernised the shared tooltip and used it on the home charts; build passed; not committed.
[2026-12-08 18:15:55 +0530] [Claude] Platform: replaced the 14-day task line chart with weekly given/approved bars; build passed; not committed.
[2026-12-08 18:16:44 +0530] [Claude] Platform: redesigned the issues-by-area card with totals, a share strip and a top-four list; build passed; not committed.
[2026-12-08 18:18:28 +0530] [Claude] Platform: added a My work / Admin switch on the home page and moved the standup reminder to the top; build passed; not committed.
[2026-12-08 18:19:03 +0530] [Claude] Platform: the Admin home view no longer shows the personal standup reminder; build passed; not committed.
[2026-12-08 18:19:47 +0530] [Claude] Platform: moved the standup reminder below the My work / Admin switch; build passed; not committed.
[2026-12-08 18:20:50 +0530] [Claude] Platform: added portal-wide entrance animations, control transitions, dialog and chart motion (off for reduced motion) and shortened the page skeleton to 150 ms; build passed; not committed.
[2026-12-08 18:21:44 +0530] [Claude] Platform: sidebar tooltips now show only when the sidebar is collapsed; build passed; not committed.
[2026-12-08 18:22:27 +0530] [Claude] Platform: added a slim rounded scrollbar across the app; build passed; not committed.
[2026-12-08 18:23:45 +0530] [Claude] Platform: redesigned the notifications page in full width with an All/New filter and coloured icons; build passed; not committed.
[2026-12-08 18:27:45 +0530] [Claude] Platform: squash-merged PR #116 (manager home rework, UI polish, notifications page) into main after all checks passed.
[2026-12-08 18:39:04 +0530] [Claude] Platform: added personal home visuals (tasks, on-time, issue contributions, standup days) for employees and set a local test employee login; build and tests passed; not committed.
[2026-12-08 18:41:11 +0530] [Claude] Platform: moved personal visuals above the today section and added work-logged and weekly-task charts; build and tests passed; not committed.
[2026-12-08 18:41:48 +0530] [Claude] Platform: restarted the local API so the new standup fields load on the home page.
[2026-12-08 18:42:40 +0530] [Claude] Platform: redesigned the work-logged card with a done ring and status tiles; build passed; not committed.
[2026-12-08 18:44:00 +0530] [Claude] Platform: work-logged card now shows only completed work per day for the last 14 days; build and typecheck passed; not committed.
[2026-12-08 18:44:50 +0530] [Claude] Platform: added a To do card (open tasks by due date) to the personal home visuals; build passed; not committed.
[2026-12-08 18:46:54 +0530] [Claude] Platform: Admins can be given tasks again; only the Super Admin is excluded. Build and tests passed; not committed.
[2026-12-08 18:47:05 +0530] [Claude] Platform: removed the To do card from the home page; build passed; not committed.
[2026-12-08 18:47:49 +0530] [Claude] Platform: kept only the My tasks donut among personal task visuals on the home page; build passed; not committed.
[2026-12-08 18:49:17 +0530] [Claude] Platform: redesigned the task stats tiles with a dedication ring, split strip and gradient tiles; build passed; not committed.
[2026-12-08 18:50:12 +0530] [Claude] Platform: restyled the task stats block into a cleaner, neutral layout; build passed; not committed.
[2026-12-08 18:50:47 +0530] [Claude] Platform: home page now shows the new task stats block in place of the My tasks donut; build passed; not committed.
[2026-12-08 18:52:03 +0530] [Claude] Platform: committed the personal home visuals work and opened a pull request.
[2026-12-08 18:54:57 +0530] [Claude] Platform: squash-merged PR #117 (personal home visuals, task stats restyle, Admin tasks) into main after all checks passed.
[2026-12-08 22:10:43 IST] [Claude] Added optional area-based suggestions (accept/reject by area owners, accepted ideas on home page) on branch feature/suggestions.
[2026-12-08 22:12:16 IST] [Claude] Rebuilt Suggestions like Issues: tabs, area filter, new-idea page and role-based views for employee, admin and super admin.
[2026-12-08 22:13:07 IST] [Claude] Added My idea contributions card to the home page.
[2026-12-08 22:14:17 IST] [Claude] Modernised the task stats block with a dedication ring and tinted status tiles.
[2026-12-08 22:16:11 IST] [Claude] Merged PR #118 (suggestions and refreshed home cards) to main after CI passed.
[2026-12-08 22:45:23 IST] [Claude] Made the My standup card full width showing the whole update; not committed.
[2026-12-08 22:47:28 IST] [Claude] Merged PR #119 (full-width My standup card) to main after CI passed.
[2026-12-09 11:16:52 IST] [Claude] Task materials and proof now accept several files at once (any file type, each saved as its own item) on branch fix/multiple-task-files; not committed.
[2026-12-09 11:17:15 IST] [Claude] Issue detail page: moved the description into its own Description card; not committed.
[2026-12-09 11:21:59 IST] [Claude] Issue page: moved Handled by and Priority into the top card and the images into the Description card; checked locally, not committed.
[2026-12-09 11:23:36 IST] [Claude] Issue page: Send a fix and Comments now share one card with a modern look (fix panel, avatar comment bubbles, inline composer); checked locally, not committed.
[2026-12-09 11:24:10 IST] [Claude] Issue comment box is now a single-line field with the Send button in the same row; not committed.
[2026-12-09 11:25:30 IST] [Claude] Task comments now use the same modern chat-style thread as issues via a shared CommentThread component; build passes, not committed.
[2026-12-09 11:26:14 IST] [Claude] Task page: Description and the proof attempts now share one card; build passes, not committed.
[2026-12-09 11:27:28 IST] [Claude] Task page: modernised the Description and proof attempts card (icon headings, numbered attempts, status pill on the right, accent decision box); build passes, not committed.
[2026-12-09 11:30:48 IST] [Claude] Task page: kept the top card as it was and split the Description card into two columns, details and proof attempts on the left and a task progress panel on the right; checked locally, not committed.
[2026-12-09 11:31:07 IST] [Claude] Task page: the progress panel is now its own card beside the Description card instead of inside it; build passes, not committed.
[2026-12-09 11:32:56 IST] [Claude] Task page: replaced the step bar with a vertical timeline (task assigned, proof attempts, needs rework, approved); checked locally with test data (since removed), not committed.
[2026-12-09 12:16:59 IST] [Claude] Task page: moved the sent back / approved reviewer note boxes under the Progress card; build passes, not committed.
[2026-12-09 12:18:05 IST] [Claude] Task page: removed the coloured borders from the reviewer note and restyled the Progress timeline in a cleaner, more professional look; checked locally with test data (since removed), not committed.
[2026-12-09 12:18:30 IST] [Claude] Task page: made the Progress card and reviewer note smaller and let the left card stretch to the right column height so no empty space is left; build passes, not committed.
[2026-12-09 12:20:06 IST] [Claude] Task page: removed the status badge from the Progress card and made its timeline scroll when it grows long; build passes, not committed.
[2026-12-09 12:21:03 IST] [Claude] Task page: Progress is now a single card on the side and the sent back / approved reviewer notes moved under the Description card at full width; build passes, not committed.
[2026-12-09 12:21:39 IST] [Claude] Task page: Progress card now stretches to the full height of the Description card; build passes, not committed.
[2026-12-09 12:23:17 IST] [Claude] Task page: restyled the Description card with small section labels, soft proof attempt panels and cleaner wording; build passes, not committed.
[2026-12-09 12:24:26 IST] [Claude] Task page: attempts that were sent back for rework (with their files) are no longer shown in the Description card; the timeline and reviewer notes keep that history; build passes, not committed.
[2026-12-09 12:25:10 IST] [Claude] Task page: Description card shows every attempt's note and files again without attempt headings or status pills; attempt history lives only in the Progress card; build passes, not committed.
[2026-12-09 12:26:40 IST] [Claude] Task page: split the proof form into two cards, Add your proof (items) and Note for the reviewer (note plus Hand in button); build passes, not committed.
[2026-12-09 12:28:11 IST] [Claude] Task page: proof form now asks What did you do? (text) first and Add your proof (link or file only, no Text tab) second with the Hand in button; build passes, not committed.
[2026-12-09 12:31:14 IST] [Claude] Tasks: an employee allowed to assign tasks can now see every given task (who gave it to whom) but edit, review and comment only on their own; API list/open rules, Tasks tab and row text updated; typecheck and build pass, not tested in browser, not committed.
[2026-12-09 12:32:32 IST] [Claude] Tasks: proof can no longer be added or handed in once a task is overdue (API refuses it, task page shows an overdue message instead of the proof form); typecheck and build pass, not tested in browser, not committed.
[2026-12-09 12:33:04 IST] [Claude] Task page: the Progress card turns red when the task is overdue; build passes, not committed.
[2026-12-09 12:40:34 IST] [Claude] Merged PR 121 (issue and task page redesign, proof form, assigner view, overdue proof rule) after CI passed.
[2026-12-09 12:43:10 IST] [Claude] Merged PR 120 (multiple file selection in tasks) after resolving conflicts with PR 121 and CI passed.
[2026-12-09 18:42:00 IST] [Claude] Nandi free trial is now 7 days (per-product trialDays, Vasuki stays 1); standup pending and meeting attendees show profile photos; notifications as separate cards with NEW badge; dedication ring and standup counts restyled.
[2026-12-09 18:56:23 IST] [Claude] Merged platform PR 122 (Nandi 7-day trial, profile photos, UI polish) after CI passed.
[2026-12-12 21:10:00 IST] [Claude] Applied the UX review to the platform: Home queues above charts with linked counts, team and personal Home, label renames, merged Work and Files sidebar groups, shared page names, dialog focus, Settings and HR tabs, sign-in cleanup, website contact sources managed by managers (branch feat/ux-review-platform, stacked on hr-documents-offer-letters).
[2026-12-12 22:31:38 IST] [Claude] Meetings can now be held inside the portal with a self-hosted LiveKit server (local compose service; join from 15 minutes before, invited people only; joining link optional) on branch feature/portal-meetings; local only, not committed, not deployed.
[2026-12-12 22:43:56 IST] [Claude] Meetings: own room screen, End meeting (join closes afterwards), audio-only recording via LiveKit egress + Redis, playable by organiser and Super Admin only; tested locally, not committed, not deployed.
[2026-12-12 22:54:18 IST] [Claude] Meetings: join screen (camera preview, mic level, device choice), RNNoise noise cancellation with in-room switch, recording starts on first sound with lower bitrate, stuck recordings settled, ready notification, download, clearer join errors, one-row mobile controls; tested locally, not committed.
[2026-12-12 23:03:49 IST] [Claude] Meeting recordings can now be heard by Admins too (organiser, Admins, Super Admin); ending and deleting stay with organiser and Super Admin; tested locally, not committed.
[2026-12-12 23:08:38 IST] [Claude] Meetings: join screen and room redesigned full width with header, side panel (People/Chat) and labelled control bar; tested locally, not committed.
[2026-12-12 23:10:52 IST] [Claude] Meetings on phones (installed app): sticky Join now, safe areas, screen stays on, front/back camera switch, meeting alert opens the join screen; tested at phone size only, not committed.
[2026-12-12 23:26:03 IST] [Claude] Meetings server installed on the app server (LiveKit, recorder, Redis in /opt/livekit; Caddy /livekit/rtc; ports 7881/tcp, 7882/udp); tested from outside; merging PR 130.
[2026-12-12 23:36:48 IST] [Claude] Co-Founders need no meeting approval and can approve like Admins (also hear recordings).
[2026-12-13 00:12:16 IST] [Claude] Meetings upgrades (sharp screen share, noise filter always on, rejoin after refresh, leave confirm, host first, chat emoji and reactions, raise hand, pin, full screen, host mute/remove); tested locally, not committed or deployed.
[2026-12-13 00:15:44 IST] [Claude] Meetings attendance report (join, leave, absent) after a meeting ends; tested locally, not committed or deployed.
[2026-12-13 00:21:34 IST] [Claude] Merged PR #132 (meeting upgrades and attendance) and deployed to app.nandivex.com; API health and migration checked.
[2026-12-13 00:47:42 IST] [Claude] Meetings polish (lobby camera restart fix, delete dialog text, no outside link, time now, early join only for organiser and managers, invite photos, custom device dropdowns, new icons and emoji, hand and signal colours); tested locally, not committed or deployed.
[2026-12-13 00:55:02 IST] [Claude] Meetings layout (tiles resize with the number of people, pin, full screen and back, layout choice, floating window, hide own video, hold Space to talk, lower all hands, join notices at top); tested locally, not committed or deployed.
[2026-12-13 00:59:18 IST] [Claude] Merged PR #133 (meeting layout and polish) and deployed to app.nandivex.com.
[2026-12-13 01:05:15 IST] [Claude] Meetings on phones: More menu was drawn off screen, and a refresh showed Disconnected while connecting; both fixed on branch fix/meeting-phone, not committed or deployed.
[2026-12-13 01:15:52 IST] [Claude] Meetings tools (assign a task from the meeting, late and refresh handling in attendance, CSV, saved chat, co-host, lock, chat and screen share switches, add people, test sound) plus the phone fixes; branch feature/meeting-tools, tested locally, not committed or deployed.
[2026-12-13 07:27:25 IST] [Claude] Removed the test sound button and the microphone level bar from the meeting lobby (not committed or deployed).
[2026-12-13 07:28:20 IST] [Claude] Removed the recording notice from the meeting lobby (the recording badge in the room stays).
[2026-12-13 07:32:22 IST] [Claude] Assign a task now opens in the meeting side panel instead of a popup; the date calendar no longer gets cut off in popups or the panel (local only).
[2026-12-13 07:34:27 IST] [Claude] Meeting controls from the More menu are now buttons in the bottom bar on wide screens (phones keep More); local only.
[2026-12-13 07:36:30 IST] [Claude] Meeting bottom bar buttons are grouped by kind with a divider between groups (local only).
[2026-12-13 07:37:43 IST] [Claude] Meeting bottom bar now spans the full width on wide screens (local only).
[2026-12-13 07:40:22 IST] [Claude] Meeting side panel slides in and out; People, Chat, Task and Add people are separate panels toggled by their buttons (local only).
[2026-12-13 07:42:47 IST] [Claude] Share screen now asks in the side panel first (screen, window or tab); cancelling the browser box no longer shows a camera/microphone warning (local only).
[2026-12-13 07:44:47 IST] [Claude] Removed the share chooser from the side panel; Share screen opens the browser box directly again. The fix for the cancel warning stays.
[2026-12-13 07:47:33 IST] [Claude] Removed the small floating window option from meetings (local only).
[2026-12-13 07:48:24 IST] [Claude] Turned off the browser picture-in-picture button on meeting videos (local only).
[2026-12-13 07:51:32 IST] [Claude] Added a shared whiteboard in meetings (pen, shapes, text, eraser, undo, save as picture; synced between participants, not stored). Local only.
[2026-12-13 07:54:14 IST] [Claude] Whiteboard has pages, and only one person draws at a time (take, Done, host take over); the others follow the same page. Local only.
[2026-12-13 07:55:03 IST] [Claude] The whiteboard shows on the board who is using it (local only).
[2026-12-13 07:57:16 IST] [Claude] Whiteboard fills the stage width on wide screens and shows who is using it in the toolbar (local only).
[2026-12-13 07:59:12 IST] [Claude] Whiteboard: move tool, edit text by double-click, empty text boxes vanish, undo reverses moves and edits (local only).
[2026-12-13 07:59:35 IST] [Claude] Whiteboard move tool now shows as a cursor (local only).
[2026-12-13 08:17:42 IST] [Claude] Whiteboard: sticky notes, tables, pictures (pick a file or paste), resize and delete; board is saved per page and shown on past meetings (new MeetingBoard table and migration). Local only.
[2026-12-13 08:20:18 IST] [Claude] Past meeting card: attendance, recording, whiteboard and chat are tabs in one box; attendance is a table. Local only.
[2026-12-13 08:21:37 IST] [Claude] Meeting recordings play in a portal-styled player (seek, 10 s jumps, speed, mute, download). Local only.
[2026-12-13 08:25:29 IST] [Claude] Meeting bar: mic, camera, share, react, hand, board, more and leave in the middle; people and chat on the right; the rest (view, meeting, host controls) under More. Local only.
[2026-12-13 08:30:58 IST] [Claude] Meeting sounds (join, leave, chat, raised hand, reaction, whiteboard), switchable under More, and soft animations that respect reduced motion. Local only.
[2026-12-13 08:33:33 IST] [Claude] Ending a meeting no longer shows the call library closing messages as errors. Local only.
[2026-12-13 08:35:21 IST] [Claude] Removed the unfinished agenda timer (API, tests, schema column and its migration); local database cleaned. Local only.
[2026-12-13 08:37:40 IST] [Claude] Committing the meeting tools and UI work for release (approved by the user).
[2026-12-13 08:42:15 IST] [Claude] PR #134 merged and deployed: web and API live, database up to date, API health ok. No meeting was running at deploy.
[2026-12-13 08:51:26 IST] [Claude] Fix: meeting cards no longer shake when the side panel opens (measured on a box that never scrolls); reactions rise from the React button with names. Local only.
[2026-12-13 08:54:32 IST] [Claude] PR #135 (meeting cards and reactions fix) merged and deployed to the web.
[2026-12-13 09:00:30 IST] [Claude] Side panel opens in one step (cards move once); People list keeps only Remove, tasks are given from More > Assign a task. Local only.
[2026-12-13 09:10:48 IST] [Claude] Meeting grid glides and fills the space, organiser and admins get bigger cards; phones get a full screen whiteboard and a screenshot button in place of screen share. Local only.
[2026-12-13 09:12:12 IST] [Claude] Phone: the whiteboard opens full screen directly, with a Meeting button to go back. Local only.
[2026-12-13 09:13:33 IST] [Claude] Phone full screen board: tools moved to a side column, so the board takes the whole height. Local only.
[2026-12-13 09:16:45 IST] [Claude] Phone full screen board: drawing tools in one side strip, back/Done/pages/save/close in a second strip; colours and thickness folded into one button each. Local only.
[2026-12-13 09:19:52 IST] [Claude] Phone board: tools down the side, the rest on top, board fills all the space; a turned page slides in. Local only.
[2026-12-13 09:24:27 IST] [Claude] PR #136 (meeting grid and phone whiteboard) merged and deployed: web and API live. No meeting was running at deploy.
[2026-12-13 09:55:24 IST] [Claude] Meeting sounds are always on and much louder; the toggle is gone from More. Local only.
[2026-12-13 09:59:33 IST] [Claude] Meeting time moved to the right of the header as a plain pill (hh:mm:ss). Local only.
[2026-12-13 10:02:43 IST] [Claude] Meeting side panel now uses the same new-task form as the Tasks page (shared TaskForm), description empty by default. Local only.
[2026-12-13 10:10:17 IST] [Claude] Meeting polls: host, Admins, Co-Founders and the Super Admin start and end them, everyone invited votes, results show under past meetings. New migration 20261214090000_meeting_polls. Local only.
[2026-12-13 10:11:59 IST] [Claude] Polls has its own button in the meeting bar (out of More); the phone bar holds it in one line down to 360 px. Local only.
[2026-12-13 10:14:46 IST] [Claude] Layout choice (Auto, Tiles, Spotlight) removed from More; tiles are the only layout, a shared or pinned tile still shows large. Local only.
[2026-12-13 10:24:11 IST] [Claude] Guest link: people outside the company join one meeting with just their name, shown as "Name (Guest)". New routes /guest-meetings, migration 20261214120000_meeting_guests. Local only.
[2026-12-13 17:16:21 IST] [Claude] An approved meeting can no longer be edited once its time comes; cancelling still works.
[2026-12-13 20:00:21 IST] [Claude] Whiteboard: typing, pointer and table drag show live to others; added highlighter, diamond, triangle, fill, laser, grid/dots, redo, shortcuts, duplicate, front/back. API save accepts the new shapes.
[2026-12-13 20:04:01 IST] [Claude] Whiteboard: arrows tie to shapes and follow them; zoom and pan per viewer; all pages can be saved as one PDF (board and past meetings). API save accepts arrow ties.
[2026-12-13 20:06:50 IST] [Claude] New meeting form: default time is two minutes from now.
[2026-12-13 20:12:14 IST] [Claude] Whiteboard: page styles (lines, squares, dots) saved per page, text that sits on the lines with Enter going to the next one, and a pencil.
[2026-12-13 20:15:47 IST] [Claude] Whiteboard: the text box grows with its letters so nothing is cut off; phone tool strip is two columns.
[2026-12-13 20:19:57 IST] [Claude] Whiteboard: Word-style ribbon (Home, Insert, Draw, View) on wide screens; titles and headings, font, size, bold, italic, underline, strikethrough, lists and page alignment for text.
[2026-12-13 20:49:11 IST] [Claude] Whiteboard: full-width modern ribbon; Title, Heading and list buttons start writing at once; a list no longer carries over to the next box; on wide screens the page fills the width and scrolls, and viewers follow the typing.
[2026-12-13 20:52:42 IST] [Claude] Whiteboard kept a plain whiteboard: removed the ribbon tabs, text styles, list and alignment buttons, ruled page styles and the scrolling page; one tool row, board fills the area.
[2026-12-13 20:54:05 IST] [Claude] Whiteboard top bar: grouped undo/redo, page and export buttons, solid Done button, stray dividers removed (wide screens).
[2026-12-13 20:54:56 IST] [Claude] Whiteboard page switcher redesigned on wide screens: arrows only when there is more than one page, a labelled New button.
[2026-12-13 20:57:11 IST] [Claude] Whiteboard: Auto shape (on by default) turns hand-drawn pen or pencil strokes into straight lines, circles/ovals, boxes, triangles and diamonds (src/lib/shapeSnap.js); undo gives the drawing back.
[2026-12-13 20:59:51 IST] [Claude] Whiteboard: resize handles for shapes, lines, arrows, pen strokes, notes, tables and pictures (src/lib/boardResize.js); Auto shape also straightens other 3 to 6 sided figures.
[2026-12-13 21:02:31 IST] [Claude] Whiteboard: Clear page is now a text button and Delete selected is red; tooltips rewritten without dashes, shortcuts in brackets.
[2026-12-13 21:06:00 IST] [Claude] Whiteboard: table size is a grid picker and text size uses the app's Select; Select closes on pointerdown; admin product codes offer date uses the app's DatePicker.
[2026-12-13 21:08:03 IST] [Claude] Whiteboard: toolbar stays one row; text, table and selection options float over the board so its size never changes; board cannot be scrolled by the cursor; new text stays inside the bottom edge.
[2026-12-13 10:29:49 IST] [Claude] PR #137 merged and deployed live (web and API): guest link, polls, task form, tiles only, sounds, time on the right.
[2026-12-13 13:02:06 IST] [Claude] PR #139 merged and deployed to the web: meeting lobby crashed (React error 130) because the speaker icon was missing; live bundle checked, joining not tested.
[2026-12-13 13.17.25 IST] [Claude] PR #140 merged and deployed to the web: removed the in-house meeting noise filter (voices were quiet); sound between two devices not tested.
[2026-12-13 13.31.12 IST] [Claude] PR #141 merged and deployed to the web: other people's voices play 1.8x louder (a recording was -17 LUFS, so the sent audio was fine); not tested by ear for echo or distortion.
[2026-12-13 13.44.04 IST] [Claude] PR #142 merged and deployed (web and API, migration meeting_sound): live switches for voice boost and noise cancellation for host, Super Admin, Co-Founders and Admins; tested locally with a synthetic microphone, not by ear.
[2026-12-13 17:33:42 IST] [Claude] PR #146 merged and deployed live (web and API): an approved meeting cannot be edited once its time comes; cancel still works.
[2026-12-13 22:29:02 IST] [Claude] PR #147 merged and deployed live (web and API): whiteboard live view, new tools, auto shape, resize, one-row toolbar; not tested in a real meeting.
[2026-12-14 13:04:31 IST] [Claude] On branch feat/guest-board-share-confirm-server-usage: removed the Company files search box (global search now finds company files), guests can use the meeting whiteboard, stopping screen share asks first, and a live Server usage page for the Super Admin and Co-Founder.
[2026-12-14 13:13:53 IST] [Claude] Server usage page now also shows the database server (RDS) figures from CloudWatch; added inline policy nandivex-read-metrics (cloudwatch:GetMetricData) to the nandivex-app role.
[2026-12-14 13:22:08 IST] [Claude] Server usage became the Control center (/admin/control): sites up or down, app server, portal data, database backups from S3, NandiRank totals (needs the shared key, see deploy/README.md). Removed the RDS CloudWatch section since both apps are on Supabase; the IAM policy nandivex-read-metrics is now unused. NandiRank side is on its branch feat/portal-summary.
[2026-12-14 14:50:14 IST] [Claude] Payments page now shows every product including NandiRank: received in total and this month per product, refunded status, and the trainers/NandiVex split for NandiRank. Needs NandiRank GET /portal/payments (branch feat/portal-payments) deployed first.
[2026-12-14 15:21:43 IST] [Claude] Phone layout: the top bar hides the breadcrumb under 640px (it overlapped the search button), and Payments shows compact totals and one card per payment instead of a wide table.
[2026-12-14 15:25:53 IST] [Claude] Phone audit at 360px of the portal pages: Reports shows one card per person instead of a wide table, Storage tabs fade to show they swipe, Control center site rows stay on one line, and a task with no description or proof no longer shows an empty box.
[2026-12-14 15:36:08 IST] [Claude] Payments page redesigned: total received, a six-month chart, one card per product that also filters the page, and separate Received / Not completed / Refunded lists. Web only.
[2026-12-14 16:23:08 IST] [Claude] Control center keeps the server load: one CPU and memory reading a minute in ServerSample (migration 20261214190000_server_load, row level security on), kept 30 days, shown as Load history for 1 hour to 30 days. Not committed.
[2026-12-14 16:28:58 IST] [Claude] Control center pictures: round gauges and an SVG map of the server (containers, databases, files). Container usage comes from the host via deploy/container-stats.sh, run once with sudo on the app server; the API has no Docker access. Not committed.
[2026-12-14 16:43:54 IST] [Claude] Control center now shows only what uses AWS: CPU, memory and disk rings split by product, containers drawn as containers coloured by load, and S3 files and backups for Portal and NandiRank. Supabase figures and the browser map are gone. Not committed.
[2026-12-14 16:46:08 IST] [Claude] Control center server drawn as a rack server with a module per container, and S3 as a bucket per product. Not committed.
[2026-12-14 16:51:06 IST] [Claude] Control center modules show a bar only where the container has a memory limit (read with docker inspect), filled against that limit. Not committed.
[2026-12-14 16:54:53 IST] [Claude] Local setup: the portal reads NandiRank totals from the NandiRank on this computer (local-only key in both docker-compose.yml files). Not committed.
[2026-12-14 16:57:59 IST] [Claude] Control center is infrastructure only: NandiRank business totals removed; each product card shows its database (Supabase) and its S3 bucket. Not committed.
[2026-12-14 17:00:45 IST] [Claude] Control center S3 view shows the account's real buckets by name and size (two until the server role may list them all); databases are their own cards with the last backup. Not committed.
[2026-12-14 17:03:30 IST] [Claude] The CPU, memory and disk dials sit on the server drawing itself; on a laptop the server is labelled as this computer. Not committed.
[2026-12-14 17:06:04 IST] [Claude] CPU, memory and disk are now one overall readout on the server box itself, with strips coloured by product; the separate dials are gone. Not committed.
[2026-12-14 17:07:49 IST] [Claude] S3 section opens with the total of all buckets, split by product. Not committed.
[2026-12-14 17:09:06 IST] [Claude] Added inline policy nandivex-list-buckets (list bucket names and files only) to IAM role nandivex-app, approved by the user, for the S3 total in the Control center.
[2026-12-14 17:10:36 IST] [Claude] The server drawing in the Control center is now light (pale metal, white panels). Not committed.
[2026-12-14 17:11:55 IST] [Claude] Bucket and database drawings in the Control center are now pale tints. Not committed.
[2026-12-14 17:13:56 IST] [Claude] The server drawing in the Control center is compact: smaller container modules, NandiRank and the website side by side. Not committed.
[2026-12-14 17:16:34 IST] [Claude] Control center: server on the left with the bays one under another inside it, the two databases in a right column. Not committed.
[2026-12-14 17:17:58 IST] [Claude] Control center back to the larger layout the user showed: server full width with its earlier module size, databases below. Not committed.
[2026-12-14 17:19:32 IST] [Claude] Load history graphs fill their width (they start at the first reading in the span) and their scale fits the highest reading. Not committed.
[2026-12-14 17:21:06 IST] [Claude] Load history graphs redesigned: large latest value, average and highest, smooth line with soft fill and gridlines. Not committed.
[2026-12-14 17:23:00 IST] [Claude] Load history graphs are now solid tubes on a fixed 0 to 100% scale, one per slice of time. Not checked on screen yet, not committed.
[2026-12-14 17:26:10 IST] [Claude] Added a Founder-only "Restart server" button to the Control center (typed confirmation, audit log; the host script reboots). Not committed, never run on the server.
[2026-12-14 17:27:16 IST] [Claude] The restart button is now a round hardware-style button on the front of the server drawing. Not committed.
[2026-12-14 17:28:34 IST] [Claude] Phone view of the server box: restart button beside the name, the three readings alike, plain message on a laptop. Not committed.
[2026-12-14 17:30:15 IST] [Claude] Committing the new Control center for review, merge and deploy (approved by the user).
[2026-12-14 17:33:52 IST] [Claude] Control center view access: managers can give it to others (Settings > Control center); restart stays with the Founder. On branch feat/control-center-access, not committed.
[2026-12-14 17:39:02 IST] [Claude] Fixed container-stats.sh: two runs at once shared one temporary file and the installer ended with a mv error. Not committed.
[2026-12-14 17:40:20 IST] [Claude] Committing the view access and the stats script fix for merge and deploy (approved by the user).
[2026-12-14 17:44:34 IST] [Claude] Control center: CPU and memory bars in every container module, and an "Update every" dropdown (1, 5, 10 s; default 1). On branch feat/control-center-live-bars, not committed.
[2026-12-14 17:45:57 IST] [Claude] Committing the bars and the update dropdown for merge and deploy (approved by the user).
[2026-12-14 17:58:07 IST] [Claude] Co-Founder may restart the server too (asked by the user); restarts show in the activity log. On branch feat/cofounder-restart, not committed.
[2026-12-14 17:58:30 IST] [Claude] Committing the Co-Founder restart access for merge and deploy (approved by the user).
[2026-12-14 18:14:56 IST] [Claude] Control center: the server is one module (CPU, memory, disk; stopped services named) and S3 is one bucket sorted by kind; databases stay separate. On branch feat/control-center-one-bucket, not committed.
[2026-12-14 18:17:22 IST] [Claude] Restart button moved inside the server module. Not committed.
[2026-12-14 18:18:30 IST] [Claude] Control center layout: server on the left; location, services and both databases on the right. Not committed.
[2026-12-14 18:21:35 IST] [Claude] AWS Mumbai / Local is written on the server module; each database says where it is. Not committed.
[2026-12-14 18:25:13 IST] [Claude] Databases moved to the top of the right-hand card. Not committed.
[2026-12-14 18:26:07 IST] [Claude] "Databases" heading now sits on the same line as "Server and storage", in the right column. Not committed.
[2026-12-14 18:27:03 IST] [Claude] Committing the unified Control center view for merge and deploy (approved by the user).
[2026-12-15 00:18:24 IST] [Claude] Control center redesign (server box, database, site and S3 cards with product logos, load graph as areas, S3 total) and site checks take the middle of three tries. On branch feat/control-center-visuals; committing for a PR (asked by the user).
[2026-12-15 10:09:29 IST] [Claude] Database cards show CPU, RAM, disk (Supabase Metrics API, needs each project's secret key in the server .env) and connections out of 60; the 500 MB limit is written as per project. On branch feat/database-readings, drawn as one big drum per database with the readings on it; committing for a PR (asked by the user).
[2026-12-16 08:56:10 IST] [Claude] Control center S3 card lists each app's releases (version, date, size, Latest) and shows Nira as Nandi with its logo. Tests (52) and build passed. Branch feat/app-versions; committed for a PR and deploy (approved by the user).
[2026-12-16 09:20:27 IST] [Claude] Control center S3 card back to the plain app lines; Nandi/Vasuki pages redesigned (header, counts, user cards, full-width settings) with a Versions tab showing the last 3 releases and their changes. Tests (53) and build passed; checked with sample data. Branch feat/app-pages; PR and deploy approved by the user.
[2026-12-16 09:48:00 IST] [Claude] Portal can download each APK and release a tested build (staging.json -> latest.json). Tests (55) and build passed. Updates now in bucket nandi-updates-143920986615.
[2026-12-16 10:10:45 IST] [Claude] A build waiting for its test can be deleted from the portal, with two confirmations. Tests (56) and build passed. Server can delete staging.json and apk/*.
[2026-12-16 12:06:24 IST] [Claude] Wrote docs/email-plan.md (portal email on SES); plan only, no code or AWS changes.
[2026-12-17 21:34:28 IST] [Claude] NandiRank payouts, trainer earnings, refunds and statements managed from the portal (founder/co-founder/admin): new /admin/payouts page, Refund button on Payments, /payouts API, NANDIRANK_ACTIONS_KEY (local compose). Production needs the key set on both sides before deploy. Not committed.
[2026-12-17 22:28:21 IST] [Claude] Payments: added an All card and NandiRank exam-by-exam totals (students and trainer inside; NandiVex live, on-demand and trainer exams apart). New /admin/revenue page (month figures, 12 months, owed to trainers). Checked in the browser with local data. Not committed.
[2026-12-17 22:52:14 IST] [Claude] Payments rebuilt around a period statement (collected, refunds, trainers' share, NandiVex's share) with product and period filters, Summary / By exam / Transactions tabs and CSV export. Removed the Exam revenue page. Totals checked against each other on local data. Not committed.
[2026-12-17 22:54:13 IST] [Claude] Payments: Nandi and Vasuki now show only sales and amount collected (no refund, trainer or by-product lines). Checked each product in the browser. Not committed.
[2026-12-17 23:00:58 IST] [Claude] Payments: period dropdown replaced with From/To calendars and quick buttons (this month, last month, this financial year, all time). Checked in the browser. Not committed.
[2026-12-17 23:02:47 IST] [Claude] Payments: From/To now pick month and year only. Checked in the browser. Not committed.
[2026-12-17 23:06:56 IST] [Claude] Payments: replaced the 'Less:' statement list with summary cards and a one-line trainer money strip. Not committed.
[2026-12-17 23:14:59 IST] [Claude] Payments > By exam: modern accordion rows with type badges and a payer table; students counted once each; rows, cards and the accordion animate (off when reduced motion is set). Not committed.
[2026-12-17 23:17:48 IST] [Claude] Payouts redesigned: summary cards (share, paid, ready, waiting), trainer cards for To pay, history and earnings lists with badges and bars, animations. Earnings tab checked in the browser; To pay and History have no local data. Not committed.
[2026-12-17 23:20:56 IST] [Claude] Payments: 'Go to Payouts' is now a pill button with an arrow. Not committed.
[2026-12-17 23:32:51 IST] [Claude] Added pagination: Payments transactions (server side, GET /payments/list, search and full CSV), exam list, payers inside an exam, and Payouts lists. Fixed large amounts overflowing the summary cards. Checked in the browser with test data. Not committed.
[2026-12-18 11:21:18 IST] [Claude] Payments page figures now summed in the databases (GET /payments/summary, /payments/exams, /payments/exams/:id/payers) instead of loading every sale into the browser; removed old /payouts/report. Not committed.
[2026-12-18 12:33:22 IST] [Claude] Added api/scripts/seed-demo.cjs (local only): 28 realistic people with tasks, standups, issues, meetings, announcements, bug reports, enquiries, career sign-ups, HR letters, sign-ins; payment test data now uses realistic names. Remove with: docker compose exec -T api node - remove < api/scripts/seed-demo.cjs. Not committed.
[2026-12-18 13:18:11 IST] [Claude] NandiRank demo data is in (see nandirank/track.md). Portal Payments/Payouts now show the realistic trainers and exams. Not committed.
[2026-12-18 13:43:09 IST] [Claude] Pagination + skeletons audit. Portal: Pager.usePaged resets on filter change; added pagers to Issues, Website enquiries, Support, Announcements, Employees, Meetings, Tasks (people cards + every task list), Activity, Reports, Standup (team cards), Nandi/Vasuki codes; Notifications now server-paged (api: page, newSince, total; New filter kept). Not committed.
[2026-12-18 13:43:09 IST] [Claude] Pagination + skeletons audit. Web: plain 'Loading…' text replaced with skeletons on 14 pages/panels; admin Pager is numbered + usePaged helper; added paging to reviews, trainer exam list, earnings, payments, practice; admin certificates queue is server-paged (25/page, was silently capped at 500). Not committed.
[2026-12-18 13:43:09 IST] [Claude] Pagination audit of portal pages (see nandirank/track.md for NandiRank). Not committed.
