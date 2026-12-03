import { useEffect, useState } from 'react';
import LoadingSkeleton from '../components/LoadingSkeleton.jsx';
import NotificationSettings from '../components/NotificationSettings.jsx';
import { getNotificationSettings } from '../lib/notificationsApi.js';

/* Workspace settings for Founders, Co-Founders and Admins. */
export default function Settings() {
  const [notif, setNotif] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { getNotificationSettings().then(setNotif).catch((e) => setError(e.message)); }, []);
  return (
    <>
      <div className="max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl">Settings</h1>
          <p className="mt-1 text-sm text-muted">Workspace rules for the whole team.</p>
        </div>
        {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-[13px] text-red-600">{error}</p>}
        {!notif && !error && <LoadingSkeleton />}
        {notif && <NotificationSettings key={notif.muted.join(',')} data={notif} onSaved={setNotif} />}
      </div>
    </>
  );
}
