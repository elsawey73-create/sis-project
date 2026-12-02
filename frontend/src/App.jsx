import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { LanguageProvider } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { FeedbackProvider } from './context/FeedbackContext';
import { isNativeApp } from './native/platform';
import { NativeChrome } from './native/NativeShell';
import { AuthProvider, useAuth, homeByRole } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import { ScreenLoading } from './components/ui';
import InactivityGuard from './components/InactivityGuard';
import Login from './pages/Login';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import StudentHome from './pages/student/StudentHome';
import EditProfile from './pages/student/EditProfile';
import ChangePassword from './pages/student/ChangePassword';
import Registration from './pages/student/Registration';
import Schedule from './pages/student/Schedule';
import Grades from './pages/student/Grades';
import Transcript from './pages/student/Transcript';
import Attendance from './pages/student/Attendance';
import Predictions from './pages/student/Predictions';
import { CourseworkPage, ExamSchedule, GpaTracker, StudyPlan } from './pages/student/Portals';
import AdvisorHome, { AdvisorStudent } from './pages/advisor/AdvisorHome';
import Rooms from './pages/admin/Rooms';
import Attend from './pages/student/Attend';
import DoctorHome from './pages/doctor/DoctorHome';
import OfferingRoster from './pages/doctor/OfferingRoster';
import AttendanceSession from './pages/doctor/AttendanceSession';
import AdminHome from './pages/admin/AdminHome';
import AdminCatalog from './pages/admin/AdminCatalog';
import AdminOfferings from './pages/admin/AdminOfferings';
import AdminUsers from './pages/admin/AdminUsers';
import Catalog from './pages/shared/Catalog';
import Messages from './pages/shared/Messages';
import Notifications from './pages/shared/Notifications';
import Calendar from './pages/shared/Calendar';

// "/" sends each role to its home page.
function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <ScreenLoading />;
  return <Navigate to={user ? homeByRole[user.role] : '/login'} replace />;
}

export default function App() {
  return (
    <LanguageProvider>
      <ThemeProvider>
        <FeedbackProvider>
        {isNativeApp() && <NativeChrome />}
        <AuthProvider>
          <BrowserRouter>
            <InactivityGuard />
            <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />

            {/* Any signed-in user */}
            <Route element={<ProtectedRoute />}>
              <Route element={<Layout />}>
                <Route path="/catalog" element={<Catalog />} />
                <Route path="/calendar" element={<Calendar />} />
                <Route path="/notifications" element={<Notifications />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['student', 'instructor']} />}>
              <Route element={<Layout />}>
                <Route path="/messages" element={<Messages />} />
                <Route path="/messages/:id" element={<Messages />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['student']} />}>
              <Route element={<Layout />}>
                <Route path="/student" element={<StudentHome />} />
                <Route path="/student/profile" element={<EditProfile />} />
                <Route path="/student/password" element={<ChangePassword />} />
                <Route path="/student/registration" element={<Registration />} />
                <Route path="/student/schedule" element={<Schedule />} />
                <Route path="/student/grades" element={<Grades />} />
                <Route path="/student/transcript" element={<Transcript />} />
                <Route path="/student/attendance" element={<Attendance />} />
                <Route path="/student/predictions" element={<Predictions />} />
                <Route path="/student/plan" element={<StudyPlan />} />
                <Route path="/student/gpa" element={<GpaTracker />} />
                <Route path="/student/exams" element={<ExamSchedule />} />
                <Route path="/student/work" element={<CourseworkPage />} />
                <Route path="/attend" element={<Attend />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['instructor']} />}>
              <Route element={<Layout />}>
                <Route path="/doctor" element={<DoctorHome />} />
                <Route path="/doctor/offerings/:id" element={<OfferingRoster />} />
                <Route path="/doctor/attendance/:id" element={<AttendanceSession />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['advisor']} />}>
              <Route element={<Layout />}>
                <Route path="/advisor" element={<AdvisorHome />} />
                <Route path="/advisor/students/:id" element={<AdvisorStudent />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['admin']} />}>
              <Route element={<Layout />}>
                <Route path="/admin" element={<AdminHome />} />
                <Route path="/admin/catalog" element={<AdminCatalog />} />
                <Route path="/admin/offerings" element={<AdminOfferings />} />
                <Route path="/admin/users" element={<AdminUsers />} />
                <Route path="/admin/rooms" element={<Rooms />} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
        </FeedbackProvider>
      </ThemeProvider>
    </LanguageProvider>
  );
}
