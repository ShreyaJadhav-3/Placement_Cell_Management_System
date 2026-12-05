import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import { Loading } from './components/ui';

import Landing from './pages/public/Landing';
import Login from './pages/public/Login';
import Register from './pages/public/Register';

// role pages are code-split
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard'));
const AdminDrives = lazy(() => import('./pages/admin/Drives'));
const AdminDriveDetail = lazy(() => import('./pages/admin/DriveDetail'));
const Companies = lazy(() => import('./pages/admin/Companies'));
const AdminOffers = lazy(() => import('./pages/admin/Offers'));
const Students = lazy(() => import('./pages/admin/Students'));
const Verifications = lazy(() => import('./pages/admin/Verifications'));
const AdminAlumni = lazy(() => import('./pages/admin/Alumni'));
const Reports = lazy(() => import('./pages/admin/Reports'));
const Settings = lazy(() => import('./pages/admin/Settings'));

const StudentDashboard = lazy(() => import('./pages/student/Dashboard'));
const StudentDrives = lazy(() => import('./pages/student/Drives'));
const Applications = lazy(() => import('./pages/student/Applications'));
const StudentOffers = lazy(() => import('./pages/student/Offers'));
const StudentProfile = lazy(() => import('./pages/student/Profile'));
const Mentors = lazy(() => import('./pages/student/Mentors'));

const AlumniDashboard = lazy(() => import('./pages/alumni/Dashboard'));
const AlumniProfile = lazy(() => import('./pages/alumni/Profile'));

const Trainings = lazy(() => import('./pages/shared/Trainings'));
const Notices = lazy(() => import('./pages/shared/Notices'));
const Experiences = lazy(() => import('./pages/shared/Experiences'));
const Messages = lazy(() => import('./pages/shared/Messages'));

function Protected({ children }) {
  const { user, ready } = useAuth();
  if (!ready) return <Loading />;
  return user ? children : <Navigate to="/login" replace />;
}

function RoleRoutes() {
  const { user } = useAuth();
  const r = user.role;
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route element={<Layout />}>
          {r === 'ADMIN' && <>
            <Route index element={<AdminDashboard />} />
            <Route path="drives" element={<AdminDrives />} />
            <Route path="drives/:id" element={<AdminDriveDetail />} />
            <Route path="companies" element={<Companies />} />
            <Route path="offers" element={<AdminOffers />} />
            <Route path="students" element={<Students />} />
            <Route path="verifications" element={<Verifications />} />
            <Route path="alumni" element={<AdminAlumni />} />
            <Route path="reports" element={<Reports />} />
            <Route path="settings" element={<Settings />} />
          </>}
          {r === 'STUDENT' && <>
            <Route index element={<StudentDashboard />} />
            <Route path="drives" element={<StudentDrives />} />
            <Route path="applications" element={<Applications />} />
            <Route path="offers" element={<StudentOffers />} />
            <Route path="profile" element={<StudentProfile />} />
            <Route path="mentors" element={<Mentors />} />
          </>}
          {r === 'ALUMNI' && <>
            <Route index element={<AlumniDashboard />} />
            <Route path="profile" element={<AlumniProfile />} />
          </>}
          {r !== 'ALUMNI' && <Route path="trainings" element={<Trainings />} />}
          {r !== 'ADMIN' && <Route path="messages" element={<Messages />} />}
          <Route path="notices" element={<Notices />} />
          <Route path="experiences" element={<Experiences />} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default function App() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={user ? <Navigate to="/app" replace /> : <Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/app/*" element={<Protected><RoleRoutes /></Protected>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
