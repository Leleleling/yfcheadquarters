import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { RequireAuth, RequireAdmin } from './router/guards';
import Login from './pages/Login';
import TaskWall from './pages/TaskWall';
import Calendar from './pages/Calendar';
import Ideas from './pages/Ideas';
import Chat from './pages/Chat';
import Notifications from './pages/Notifications';
import People from './pages/People';
import PersonDetail from './pages/PersonDetail';
import Points from './pages/Points';
import Admin from './pages/Admin';
import Settings from './pages/Settings';
import { AppLayout } from './components/layout/AppLayout';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            element={
              <RequireAuth>
                <AppLayout />
              </RequireAuth>
            }
          >
            <Route path="/" element={<TaskWall />} />
            <Route path="/calendar" element={<Calendar />} />
            <Route path="/points" element={<Points />} />
            <Route path="/ideas" element={<Ideas />} />
            <Route path="/chat" element={<Chat />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/people" element={<People />} />
            <Route path="/people/:id" element={<PersonDetail />} />
            <Route
              path="/admin"
              element={
                <RequireAdmin>
                  <Admin />
                </RequireAdmin>
              }
            />
            <Route path="/settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
