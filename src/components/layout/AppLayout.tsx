import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { WeeklyTimeStatusModal } from '../task/WeeklyTimeStatusModal';
import { PointsAwardToast } from '../points/PointsAwardToast';
import { GlobalEasterEgg } from '../common/GlobalEasterEgg';

export function AppLayout() {
  return (
    <div className="flex h-screen overflow-hidden" style={{ backgroundColor: 'var(--tp-bg)' }}>
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Topbar />
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
      <PointsAwardToast />
      <GlobalEasterEgg />
      <WeeklyTimeStatusModal />
    </div>
  );
}
