import { PAGE } from '../lib/pages.js';
import { useEffect, useState } from 'react';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import NotificationSettings from '../components/NotificationSettings.jsx';
import TaskPermissionSettings from '../components/TaskPermissionSettings.jsx';
import { setControlCenter, setHr } from '../lib/employeesApi.js';
import { isManagerRole, isSuperAdminRole } from '../data/roles.js';
import { isSuperAdmin, useSession } from '../lib/session.jsx';
import { getNotificationSettings } from '../lib/notificationsApi.js';

// [key, label on phones, label on wider screens]
const TABS = [['tasks', 'Tasks', 'Task permissions'], ['managers', 'Admin', 'Admin notifications'], ['employees', 'Employee', 'Employee notifications'], ['hr', 'HR', 'HR'], ['control', 'Control', 'Control center']];

/* Workspace settings for Founders, Co-Founders and Admins. */
export default function Settings() {
  const { user } = useSession();
  const boss = isSuperAdmin(user);
  // Only the Super Admin decides who may assign tasks.
  const tabs = boss ? TABS : TABS.filter(([key]) => key !== 'tasks' && key !== 'hr');
  const [tab, setTab] = useState(boss ? 'tasks' : 'managers');
  const [notif, setNotif] = useState(null);
  const [error, setError] = useState('');
  // Arrow keys, Home and End move between tabs; only the selected tab is a tab stop.
  function onTabKey(e) {
    const keys = tabs.map(([k]) => k);
    const i = keys.indexOf(tab);
    const next = e.key === 'ArrowRight' ? (i + 1) % keys.length : e.key === 'ArrowLeft' ? (i - 1 + keys.length) % keys.length : e.key === 'Home' ? 0 : e.key === 'End' ? keys.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(keys[next]);
    document.getElementById(`settings-tab-${keys[next]}`)?.focus();
  }
  useEffect(() => { getNotificationSettings().then(setNotif).catch((e) => setError(e.message)); }, []);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl">{PAGE.settings.label}</h1>
        <p className="mt-1 text-sm text-muted">Workspace rules for the whole team.</p>
      </div>
      <div className="flex border-b border-line sm:gap-6" role="tablist" aria-label="Settings sections" onKeyDown={onTabKey}>
        {tabs.map(([key, short, label]) => (
          <button key={key} id={`settings-tab-${key}`} type="button" role="tab" aria-selected={tab === key} aria-controls={`settings-panel-${key}`} tabIndex={tab === key ? 0 : -1} onClick={() => setTab(key)}
            className={`flex-1 whitespace-nowrap border-b-2 sm:flex-none pb-3 text-sm font-semibold transition ${tab === key ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-accent'}`}>
            <span className="sm:hidden">{short}</span>
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>
      {/* Both stay mounted so unsaved notification changes survive a tab switch. */}
      {boss && <div role="tabpanel" id="settings-panel-tasks" aria-labelledby="settings-tab-tasks" hidden={tab !== 'tasks'}><TaskPermissionSettings /></div>}
      {boss && <div role="tabpanel" id="settings-panel-hr" aria-labelledby="settings-tab-hr" hidden={tab !== 'hr'}>
        <TaskPermissionSettings title="Who handles HR" hint="They prepare and send letters for employees and interns. The Founder prepares letters for HR and admin roles." empty="No one has HR work yet." flag="isHr" save={setHr} eligible={(p) => !isSuperAdminRole(p.role) && !p.offerPending} />
      </div>}
      <div role="tabpanel" id="settings-panel-control" aria-labelledby="settings-tab-control" hidden={tab !== 'control'}>
        <TaskPermissionSettings title="Who can see the Control center" hint="Founders, Co-Founders and Admins always can. People added here can only look: only the Super Admin and Co-Founders can restart the server." empty="No one else can see it yet." flag="canViewControlCenter" save={setControlCenter} eligible={(p) => !isManagerRole(p.role) && !p.offerPending} />
      </div>
      <div role="tabpanel" id={`settings-panel-${tab}`} aria-labelledby={`settings-tab-${tab}`} hidden={tab === 'tasks' || tab === 'hr' || tab === 'control'}>
        {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
        {!notif && !error && <LoadingSkeleton />}
        {notif && <NotificationSettings key={notif.muted.join(',')} data={notif} audience={tab} onSaved={setNotif} />}
      </div>
    </div>
  );
}
