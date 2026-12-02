import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { LanguageProvider } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { FeedbackProvider } from './context/FeedbackContext';
import { isNativeApp } from './native/platform';
import { NativeChrome } from './native/NativeShell';
import { AuthProvider, useAuth, homeByRole } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Shell from './components/shell/Shell';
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
import Apply from './pages/public/Apply';
import Verify from './pages/public/Verify';
import Builder from './pages/student/Builder';
import WhatIf from './pages/student/WhatIf';
import Audit from './pages/student/Audit';
import Billing from './pages/student/Billing';
import Passport from './pages/student/Passport';
import Waitlist from './pages/student/Waitlist';
import Radar from './pages/advisor/Radar';
import Curriculum from './pages/admin/Curriculum';
import Regulations from './pages/admin/Regulations';
import Heatmap from './pages/admin/Heatmap';
import AffairsHome from './pages/affairs/AffairsHome';
import ManagementHome from './pages/management/ManagementHome';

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
            <Route path="/apply" element={<Apply />} />
            <Route path="/verify" element={<Verify />} />
            <Route path="/verify/:serial" element={<Verify />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />

            {/* Any signed-in user */}
            <Route element={<ProtectedRoute />}>
              <Route element={<Shell />}>
                <Route path="/catalog" element={<Catalog />} />
                <Route path="/calendar" element={<Calendar />} />
                <Route path="/notifications" element={<Notifications />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['student', 'instructor']} />}>
              <Route element={<Shell />}>
                <Route path="/messages" element={<Messages />} />
                <Route path="/messages/:id" element={<Messages />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['student']} />}>
              <Route element={<Shell />}>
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
                <Route path="/student/builder" element={<Builder />} />
                <Route path="/student/what-if" element={<WhatIf />} />
                <Route path="/student/audit" element={<Audit />} />
                <Route path="/student/billing" element={<Billing />} />
                <Route path="/student/passport" element={<Passport />} />
                <Route path="/student/waitlist" element={<Waitlist />} />
                <Route path="/attend" element={<Attend />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['instructor']} />}>
              <Route element={<Shell />}>
                <Route path="/doctor" element={<DoctorHome />} />
                <Route path="/doctor/offerings/:id" element={<OfferingRoster />} />
                <Route path="/doctor/attendance/:id" element={<AttendanceSession />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['advisor']} />}>
              <Route element={<Shell />}>
                <Route path="/advisor" element={<AdvisorHome />} />
                <Route path="/advisor/students/:id" element={<AdvisorStudent />} />
                <Route path="/advisor/radar" element={<Radar />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['admin']} />}>
              <Route element={<Shell />}>
                <Route path="/admin" element={<AdminHome />} />
                <Route path="/admin/catalog" element={<AdminCatalog />} />
                <Route path="/admin/offerings" element={<AdminOfferings />} />
                <Route path="/admin/users" element={<AdminUsers />} />
                <Route path="/admin/rooms" element={<Rooms />} />
                <Route path="/admin/curriculum" element={<Curriculum />} />
                <Route path="/admin/regulations" element={<Regulations />} />
                <Route path="/admin/heatmap" element={<Heatmap />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['affairs', 'admin']} />}>
              <Route element={<Shell />}>
                <Route path="/affairs" element={<AffairsHome />} />
              </Route>
            </Route>

            <Route element={<ProtectedRoute roles={['management', 'admin']} />}>
              <Route element={<Shell />}>
                <Route path="/management" element={<ManagementHome />} />
                <Route path="/regulations" element={<Regulations />} />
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
