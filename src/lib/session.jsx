import { ensurePush } from './push.js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { api } from './api.js';
import { APP_ENABLED } from './flags.js';
import { isLeadership, isManagerRole, isSuperAdminRole } from '../data/roles.js';
import PageLoading from '../components/PageLoading.jsx';

const Ctx = createContext(null);
export const useSession = () => useContext(Ctx);

/** Holds the signed-in user. `user` is undefined while the first check runs, null when signed out. */
export function SessionProvider({ children }) {
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    if (!APP_ENABLED) { setUser(null); return undefined; }
    let live = true;
    let timer = 0;
    // Signed out only when the server says so. While it cannot answer (restarting after a deploy, no network),
    // keep asking instead of dropping the person on the sign-in page.
    const check = (wait) => api('/auth/me')
      .then((r) => { if (live) setUser(r.user); })
      .catch((err) => {
        if (!live) return;
        if (err.status === 401) setUser(null);
        else timer = setTimeout(() => check(Math.min(wait * 2, 15000)), wait);
      });
    check(1000);
    return () => { live = false; clearTimeout(timer); };
  }, []);

  // Phone and desktop alerts are always on for a signed-in person.
  useEffect(() => { if (user) ensurePush(); }, [user]);

  const signIn = useCallback(async (email, password, remember = false) => {
    const { user: u } = await api('/auth/login', { method: 'POST', body: { email, password, remember } });
    setUser(u);
    return u;
  }, []);

  const signOut = useCallback(async () => {
    try { await api('/auth/logout', { method: 'POST' }); } catch { /* cookie expires on its own */ }
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, setUser, signIn, signOut }), [user, signIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const isManager = (user) => !!user && isManagerRole(user.role);
export const isSuperAdmin = (user) => !!user && isSuperAdminRole(user.role);

/** May give tasks to others: managers always, anyone else when a manager allowed it. */
export const canAssign = (user) => !!user && (isManagerRole(user.role) || !!user.canAssignTasks);

/** Prepares and sends letters: managers always, anyone else when a manager gave them HR work. */
export const canHandleHr = (user) => !!user && (isManagerRole(user.role) || !!user.isHr);

/** Where a signed-in user belongs. */
export function homeFor(user) {
  return '/home';
}

/** Route guard. `manager` also requires an admin-level role. */
export function RequireAuth({ children, manager = false, superAdmin = false, leadership = false, assigner = false, control = false }) {
  const { user } = useSession();
  if (user === undefined) return <PageLoading />;
  if (!user) return <Navigate to="/" replace />;
  if (manager && !isManager(user)) return <Navigate to="/home" replace />;
  if (superAdmin && !isSuperAdmin(user)) return <Navigate to="/home" replace />;
  if (leadership && !isLeadership(user.role)) return <Navigate to="/home" replace />;
  if (assigner && !canAssign(user)) return <Navigate to="/home" replace />;
  if (control && !user.canViewControlCenter) return <Navigate to="/home" replace />;
  return children;
}
