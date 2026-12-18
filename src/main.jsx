import { StrictMode, Suspense, lazy, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Navigate, Outlet, Route, RouterProvider, Routes, createBrowserRouter, useLocation } from 'react-router-dom';
import './index.css';
import PageLoading from './components/PageLoading.jsx';
import PageTransition from './components/PageTransition.jsx';
import Tooltips from './components/Tooltips.jsx';
import { ToastProvider } from './components/Toast.jsx';
import { RequireAuth, SessionProvider } from './lib/session.jsx';
import { APP_ENABLED } from './lib/flags.js';
import { askPermissionEarly, registerServiceWorker } from './lib/push.js';

/* Every deploy renames the page chunks. A tab that was open before a deploy (or a cached copy of the page) then asks for a
   file that no longer exists, and the page shows "Failed to fetch dynamically imported module". Reload once to pick up the
   new files. The timestamp stops a reload loop if the network is simply down. */
window.addEventListener('vite:preloadError', (event) => {
  try {
    const last = Number(sessionStorage.getItem('chunk-reload-at') || 0);
    if (Date.now() - last < 15000) return;
    sessionStorage.setItem('chunk-reload-at', String(Date.now()));
  } catch { /* storage blocked: reload once anyway */ }
  event.preventDefault();
  window.location.reload();
});

const Login = lazy(() => import('./pages/Login.jsx'));

/* Sign-in-only builds drop the following imports. */
const WorkspaceLayout = APP_ENABLED ? lazy(() => import('./components/admin/WorkspaceLayout.jsx')) : null;
const Employees = APP_ENABLED ? lazy(() => import('./pages/admin/Employees.jsx')) : null;
const ContactMessages = APP_ENABLED ? lazy(() => import('./pages/admin/ContactMessages.jsx')) : null;
const Support = APP_ENABLED ? lazy(() => import('./pages/admin/Support.jsx')) : null;
const Payments = APP_ENABLED ? lazy(() => import('./pages/admin/Payments.jsx')) : null;
const Payouts = APP_ENABLED ? lazy(() => import('./pages/admin/Payouts.jsx')) : null;
const ProductCodes = APP_ENABLED ? lazy(() => import('./pages/admin/ProductCodes.jsx')) : null;
const AddEmployee = APP_ENABLED ? lazy(() => import('./pages/admin/AddEmployee.jsx')) : null;
const ChangePassword = APP_ENABLED ? lazy(() => import('./pages/ChangePassword.jsx')) : null;
const ForgotPassword = APP_ENABLED ? lazy(() => import('./pages/ForgotPassword.jsx')) : null;
const ResetPassword = APP_ENABLED ? lazy(() => import('./pages/ResetPassword.jsx')) : null;
const EmployeeProfile = APP_ENABLED ? lazy(() => import('./pages/admin/EmployeeProfile.jsx')) : null;
const Profile = APP_ENABLED ? lazy(() => import('./pages/Profile.jsx')) : null;
const Home = APP_ENABLED ? lazy(() => import('./pages/Home.jsx')) : null;
const Tasks = APP_ENABLED ? lazy(() => import('./pages/Tasks.jsx')) : null;
const TaskPerson = APP_ENABLED ? lazy(() => import('./pages/TaskPerson.jsx')) : null;
const TaskNew = APP_ENABLED ? lazy(() => import('./pages/TaskNew.jsx')) : null;
const Notifications = APP_ENABLED ? lazy(() => import('./pages/Notifications.jsx')) : null;
const Settings = APP_ENABLED ? lazy(() => import('./pages/Settings.jsx')) : null;
const Issues = APP_ENABLED ? lazy(() => import('./pages/Issues.jsx')) : null;
const IssueNew = APP_ENABLED ? lazy(() => import('./pages/IssueNew.jsx')) : null;
const IssueDetail = APP_ENABLED ? lazy(() => import('./pages/IssueDetail.jsx')) : null;
const Standup = APP_ENABLED ? lazy(() => import('./pages/Standup.jsx')) : null;
const StandupWrite = APP_ENABLED ? lazy(() => import('./pages/StandupWrite.jsx')) : null;
const Meetings = APP_ENABLED ? lazy(() => import('./pages/Meetings.jsx')) : null;
const MeetingEdit = APP_ENABLED ? lazy(() => import('./pages/MeetingEdit.jsx')) : null;
const MeetingRoom = APP_ENABLED ? lazy(() => import('./pages/MeetingRoom.jsx')) : null;
const GuestMeeting = APP_ENABLED ? lazy(() => import('./pages/GuestMeeting.jsx')) : null;
const Announcements = APP_ENABLED ? lazy(() => import('./pages/Announcements.jsx')) : null;
const Reports = APP_ENABLED ? lazy(() => import('./pages/admin/Reports.jsx')) : null;
const Activity = APP_ENABLED ? lazy(() => import('./pages/admin/Activity.jsx')) : null;
const ControlCenter = APP_ENABLED ? lazy(() => import('./pages/admin/ControlCenter.jsx')) : null;
const Storage = APP_ENABLED ? lazy(() => import('./pages/Storage.jsx')) : null;
const TaskDetail = APP_ENABLED ? lazy(() => import('./pages/TaskDetail.jsx')) : null;
const Documents = APP_ENABLED ? lazy(() => import('./pages/Documents.jsx')) : null;
const DocumentTerms = APP_ENABLED ? lazy(() => import('./pages/DocumentTerms.jsx')) : null;
const RoleResponsibilities = APP_ENABLED ? lazy(() => import('./pages/RoleResponsibilities.jsx')) : null;
const DocumentLink = APP_ENABLED ? lazy(() => import('./pages/DocumentLink.jsx')) : null;

/* The tab title follows the page. index.html only carries a neutral fallback, so signed-in pages never say "Sign in". */
const TITLES = [
  ['/', 'Sign in'],
  ['/forgot-password', 'Forgot password'],
  ['/reset-password', 'Reset password'],
  ['/accept-invite', 'Set up portal access'],
  ['/change-password', 'Change password'],
  ['/home', 'Home'],
  ['/profile', 'Profile'],
  ['/tasks/new', 'New task'],
  ['/tasks', 'Tasks'],
  ['/storage', 'Storage'],
  ['/documents/terms', 'Company terms'],
  ['/documents/role-responsibilities', 'Role responsibilities'],
  ['/documents/new', 'New letter'],
  ['/documents', 'HR letters'],
  ['/document', 'Your document'],
  ['/announcements', 'Announcements'],
  ['/issues', 'Issues'],
  ['/standup', 'Standup'],
  ['/meetings', 'Meetings'],
  ['/guest', 'Join meeting'],
  ['/admin/reports', 'Reports'],
  ['/admin/activity', 'Activity log'],
  ['/admin/control', 'Control center'],
  ['/notifications', 'Notifications'],
  ['/admin/contact', 'Contact messages'],
  ['/admin/nandi', 'Nandi'],
  ['/admin/vasuki', 'Vasuki'],
  ['/admin/support', 'Support'],
  ['/admin/payments', 'Payments'],
  ['/admin/payouts', 'Payouts'],
  ['/admin/employees', 'Employees'],
  ['/admin', 'Employees'],
];

function TitleManager() {
  const { pathname } = useLocation();
  useEffect(() => {
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
    const hit = TITLES.find(([p]) => (p === '/' ? path === '/' : path === p || path.startsWith(p + '/')));
    const title = /^\/documents\/[^/]+\/edit$/.test(path) ? 'Edit draft' : hit?.[1];
    document.title = title ? `${title} | NandiVex` : 'NandiVex';
  }, [pathname]);
  return null;
}

function App() {
  return (
    <SessionProvider>
      <TitleManager />
      <Tooltips />
      <ToastProvider>
        <Suspense fallback={<PageLoading />}>
          <Routes>
            <Route element={<PageTransition><Outlet /></PageTransition>}>
              <Route path="/" element={<Login />} />
              {APP_ENABLED && (
                <>
                  <Route path="/forgot-password" element={<ForgotPassword />} />
                  <Route path="/document/:token" element={<DocumentLink />} />
                  <Route path="/reset-password" element={<ResetPassword />} />
                  <Route path="/accept-invite" element={<ResetPassword invite />} />
                  <Route path="/change-password" element={<RequireAuth><ChangePassword /></RequireAuth>} />
                </>
              )}
            </Route>
            {APP_ENABLED && <Route path="/guest/:id" element={<GuestMeeting />} />}
            {APP_ENABLED && (
              <Route element={<RequireAuth><WorkspaceLayout /></RequireAuth>}>
                <Route path="/home" element={<Home />} />
                <Route path="/profile" element={<Profile />} />
                <Route path="/tasks" element={<Tasks />} />
                <Route path="/tasks/new" element={<RequireAuth assigner><TaskNew /></RequireAuth>} />
                <Route path="/tasks/for/:id" element={<RequireAuth manager><TaskPerson /></RequireAuth>} />
                <Route path="/tasks/:id" element={<TaskDetail />} />
                <Route path="/notifications" element={<Notifications />} />
                <Route path="/settings" element={<RequireAuth manager><Settings /></RequireAuth>} />
                <Route path="/storage" element={<Storage />} />
                <Route path="/documents" element={<Documents />} />
                <Route path="/documents/terms" element={<DocumentTerms />} />
                <Route path="/documents/role-responsibilities" element={<RoleResponsibilities />} />
                <Route path="/documents/new" element={<Documents editorMode="new" />} />
                <Route path="/documents/:id/edit" element={<Documents editorMode="edit" />} />
                <Route path="/issues" element={<Issues />} />
                <Route path="/issues/new" element={<IssueNew />} />
                <Route path="/issues/:id" element={<IssueDetail />} />
                <Route path="/standup" element={<Standup />} />
                <Route path="/standup/write" element={<StandupWrite />} />
                <Route path="/meetings" element={<Meetings />} />
                <Route path="/meetings/new" element={<MeetingEdit />} />
                <Route path="/meetings/:id/edit" element={<MeetingEdit />} />
                <Route path="/meetings/:id/room" element={<MeetingRoom />} />
                <Route path="/announcements" element={<Announcements />} />
                <Route path="/admin/reports" element={<RequireAuth manager><Reports /></RequireAuth>} />
                <Route path="/admin/activity" element={<RequireAuth superAdmin><Activity /></RequireAuth>} />
                <Route path="/admin" element={<RequireAuth manager><Employees /></RequireAuth>} />
                <Route path="/admin/control" element={<RequireAuth control><ControlCenter /></RequireAuth>} />
                <Route path="/admin/payments" element={<RequireAuth manager><Payments /></RequireAuth>} />
                <Route path="/admin/payouts" element={<RequireAuth manager><Payouts /></RequireAuth>} />
                <Route path="/admin/nandi" element={<RequireAuth manager><ProductCodes key="nandi" product="nandi" name="Nandi" /></RequireAuth>} />
                <Route path="/admin/vasuki" element={<RequireAuth manager><ProductCodes key="vasuki" product="vasuki" name="Vasuki" /></RequireAuth>} />
                <Route path="/admin/support" element={<RequireAuth manager><Support /></RequireAuth>} />
                <Route path="/admin/contact" element={<RequireAuth manager><ContactMessages /></RequireAuth>} />
                <Route path="/admin/employees/new" element={<RequireAuth superAdmin><AddEmployee /></RequireAuth>} />
                <Route path="/admin/employees/:id" element={<RequireAuth manager><EmployeeProfile /></RequireAuth>} />
              </Route>
            )}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </ToastProvider>
    </SessionProvider>
  );
}

// A data router, so a page with unsaved changes can ask before the person leaves (useBlocker).
// One catch-all route renders the whole app above.
const router = createBrowserRouter([{ path: '*', element: <App /> }]);

// A guest from outside is not asked for notification permission.
if (APP_ENABLED) { registerServiceWorker(); if (!window.location.pathname.startsWith('/guest')) askPermissionEarly(); }

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
