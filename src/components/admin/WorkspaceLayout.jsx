import { Outlet } from 'react-router-dom';
import PageTransition from '../PageTransition.jsx';
import OfferGate from '../OfferGate.jsx';
import { useSession } from '../../lib/session.jsx';
import AdminLayout from './AdminLayout.jsx';

export default function WorkspaceLayout() {
  const { user } = useSession();
  // A new joiner answers the offer before anything else opens. The API refuses the rest as well.
  if (user.offerPending) return <OfferGate />;
  return (
    <AdminLayout>
      <PageTransition workspace><Outlet /></PageTransition>
    </AdminLayout>
  );
}
