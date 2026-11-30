import { Outlet } from 'react-router-dom';
import PageTransition from '../PageTransition.jsx';
import AdminLayout from './AdminLayout.jsx';

export default function WorkspaceLayout() {
  return (
    <AdminLayout>
      <PageTransition workspace><Outlet /></PageTransition>
    </AdminLayout>
  );
}
