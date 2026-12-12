import { useEffect, useState } from 'react';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import NotificationSettings from '../components/NotificationSettings.jsx';
import TaskPermissionSettings from '../components/TaskPermissionSettings.jsx';
import { setHr } from '../lib/employeesApi.js';
import { isSuperAdminRole } from '../data/roles.js';
import { isSuperAdmin, useSession } from '../lib/session.jsx';
import { getNotificationSettings } from '../lib/notificationsApi.js';

// [key, label on phones, label on wider screens]
const TABS = [['tasks', 'Tasks', 'Task permissions'], ['managers', 'Admin', 'Admin notifications'], ['employees', 'Employee', 'Employee notifications'], ['hr', 'HR', 'HR']];

/* Workspace settings for Founders, Co-Founders and Admins. */
export default function Settings() {
  const { user } = useSession();
  const boss = isSuperAdmin(user);
  // Only the Super Admin decides who may assign tasks.
  const tabs = boss ? TABS : TABS.filter(([key]) => key !== 'tasks' && key !== 'hr');
  const [tab, setTab] = useState(boss ? 'tasks' : 'managers');
  const [notif, setNotif] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { getNotificationSettings().then(setNotif).catch((e) => setError(e.message)); }, []);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl">Settings</h1>
        <p className="mt-1 text-sm text-muted">Workspace rules for the whole team.</p>
      </div>
      <div className="flex border-b border-line sm:gap-6" role="tablist" aria-label="Settings sections">
        {tabs.map(([key, short, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={`flex-1 whitespace-nowrap border-b-2 sm:flex-none pb-3 text-sm font-semibold transition ${tab === key ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-accent'}`}>
            <span className="sm:hidden">{short}</span>
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>
      {/* Both stay mounted so unsaved notification changes survive a tab switch. */}
      {boss && <div role="tabpanel" hidden={tab !== 'tasks'}><TaskPermissionSettings /></div>}
      {boss && <div role="tabpanel" hidden={tab !== 'hr'}>
        <TaskPermissionSettings title="Who handles HR" hint="They prepare and send letters for employees and interns. The Founder prepares letters for HR and admin roles." empty="No one has HR work yet." flag="isHr" save={setHr} eligible={(p) => !isSuperAdminRole(p.role) && !p.offerPending} />
      </div>}
      <div role="tabpanel" hidden={tab === 'tasks' || tab === 'hr'}>
        {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
        {!notif && !error && <LoadingSkeleton />}
        {notif && <NotificationSettings key={notif.muted.join(',')} data={notif} audience={tab} onSaved={setNotif} />}
      </div>
    </div>
  );
}
