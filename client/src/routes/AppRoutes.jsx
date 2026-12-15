import { lazy, Suspense } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { useAuth } from '../context/auth.jsx';
import { AppLayout } from '../layouts/AppLayout.jsx';
import { PublicLayout } from '../layouts/PublicLayout.jsx';
import { SkeletonLines } from '../components/ui.jsx';

const page = (load, name) => lazy(() => load().then((m) => ({ default: m[name] })));

const Messages = page(() => import('../pages/shared/Messages.jsx'), 'Messages');
const Calendar = page(() => import('../pages/shared/Calendar.jsx'), 'Calendar');
const Fees = page(() => import('../pages/admin/Fees.jsx'), 'Fees');
const Payroll = page(() => import('../pages/admin/Payroll.jsx'), 'Payroll');
const Payslips = page(() => import('../pages/shared/Payslips.jsx'), 'Payslips');
const StudentFees = page(() => import('../pages/shared/StudentFees.jsx'), 'StudentFees');
const Attendance = page(() => import('../pages/shared/Attendance.jsx'), 'Attendance');
const StudentProgress = page(() => import('../pages/shared/StudentProgress.jsx'), 'StudentProgress');
const MyTimetable = page(() => import('../pages/shared/MyTimetable.jsx'), 'MyTimetable');
const Timetables = page(() => import('../pages/admin/Timetables.jsx'), 'Timetables');
const Homework = page(() => import('../pages/shared/Homework.jsx'), 'Homework');
const Exams = page(() => import('../pages/shared/Exams.jsx'), 'Exams');
const ExamDetail = page(() => import('../pages/shared/Exams.jsx'), 'ExamDetail');
const MarkSheet = page(() => import('../pages/shared/Exams.jsx'), 'MarkSheet');
const Seating = page(() => import('../pages/admin/Seating.jsx'), 'Seating');
const SeatingPlan = page(() => import('../pages/admin/Seating.jsx'), 'SeatingPlan');
const Login = page(() => import('../pages/auth/Login.jsx'), 'Login');
const Register = page(() => import('../pages/auth/Register.jsx'), 'Register');
const ForgotPassword = page(() => import('../pages/auth/ForgotPassword.jsx'), 'ForgotPassword');
const SetPassword = page(() => import('../pages/auth/SetPassword.jsx'), 'SetPassword');
const Legal = page(() => import('../pages/legal/Legal.jsx'), 'Legal');
const Overview = page(() => import('../pages/shared/Overview.jsx'), 'Overview');
const Account = page(() => import('../pages/shared/Account.jsx'), 'Account');
const SchoolProfile = page(() => import('../pages/admin/SchoolProfile.jsx'), 'SchoolProfile');
const Users = page(() => import('../pages/admin/Users.jsx'), 'Users');
const Roles = page(() => import('../pages/admin/Roles.jsx'), 'Roles');
const AuditLog = page(() => import('../pages/admin/AuditLog.jsx'), 'AuditLog');
const Admissions = page(() => import('../pages/admin/Admissions.jsx'), 'Admissions');
const AdmissionDetail = page(() => import('../pages/admin/AdmissionDetail.jsx'), 'AdmissionDetail');
const People = page(() => import('../pages/admin/People.jsx'), 'People');
const Academics = page(() => import('../pages/admin/Academics.jsx'), 'Academics');
const Locations = page(() => import('../pages/admin/Locations.jsx'), 'Locations');
const Students = page(() => import('../pages/shared/Students.jsx'), 'Students');
const StudentProfile = page(() => import('../pages/shared/StudentProfile.jsx'), 'StudentProfile');
const ClassAdmissions = page(() => import('../pages/shared/ClassAdmissions.jsx'), 'ClassAdmissions');
const SendMessage = page(() => import('../pages/shared/SendMessage.jsx'), 'SendMessage');
const NotFound = page(() => import('../pages/shared/NotFound.jsx'), 'NotFound');

function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <SkeletonLines lines={8} />;
  if (status === 'guest') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

function GuestOnly() {
  const { status } = useAuth();
  const { state } = useLocation();
  if (status === 'loading') return <SkeletonLines lines={6} />;
  if (status === 'ready') return <Navigate to={state?.from ?? '/'} replace />;
  return <Outlet />;
}

// Hides pages the user cannot use. The API enforces the same rule on every request.
function RequirePermission({ anyOf }) {
  const { can } = useAuth();
  return anyOf.some(can) ? <Outlet /> : <NotFound />;
}

const studentViewers = ['students.read', 'students.manage', 'self.read', 'children.read'];
const GUARDED = [
  ['/school', ['school.read'], SchoolProfile],
  ['/users', ['users.read'], Users],
  ['/roles', ['roles.read'], Roles],
  ['/audit-log', ['audit.read'], AuditLog],
  ['/admissions', ['admissions.manage'], Admissions],
  ['/admissions/:id', ['admissions.manage'], AdmissionDetail],
  ['/students', studentViewers, Students],
  ['/class-admissions', ['students.read'], ClassAdmissions],
  ['/send-message', ['students.read'], SendMessage],
  ['/students/:id', studentViewers, StudentProfile],
  ['/people', ['staff.manage'], People],
  ['/fees', ['fee_structures.manage', 'fees.collect', 'fees.reports'], Fees],
  ['/payroll', ['payroll.manage'], Payroll],
  ['/payslips', ['payslips.read_own'], Payslips],
  ['/students/:id/fees', ['fee_structures.manage', 'fees.collect', 'fees.reports', 'self.read', 'children.read'], StudentFees],
  ['/attendance', ['attendance.mark', 'attendance.manage'], Attendance],
  ['/timetables', ['timetable.manage'], Timetables],
  ['/my-timetable', ['timetable.read_own', 'children.read'], MyTimetable],
  ['/exams', ['exams.manage', 'marks.enter'], Exams],
  ['/exams/:id', ['exams.manage', 'marks.enter'], ExamDetail],
  ['/exams/:id/sheets/:paperId/:sectionId', ['exams.manage', 'marks.enter'], MarkSheet],
  ['/seating', ['exams.manage'], Seating],
  ['/seating/:id', ['exams.manage'], SeatingPlan],
  ['/homework', ['homework.manage'], Homework],
  ['/students/:id/progress', studentViewers, StudentProgress],
  ['/academics', ['academics.manage'], Academics],
  ['/locations', ['locations.manage'], Locations],
];

export function AppRoutes() {
  return (
    <Suspense fallback={<SkeletonLines lines={8} />}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route element={<GuestOnly />}>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
          </Route>
          <Route path="/set-password" element={<SetPassword />} />
          <Route path="/legal/:slug" element={<Legal />} />
        </Route>
        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route index element={<Overview />} />
            <Route path="/messages" element={<Messages />} />
            <Route path="/calendar" element={<Calendar />} />
            <Route path="/account" element={<Account />} />
            {GUARDED.map(([path, permissions, Page]) => (
              <Route key={path} element={<RequirePermission anyOf={permissions} />}>
                <Route path={path} element={<Page />} />
              </Route>
            ))}
            <Route path="*" element={<NotFound />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}
