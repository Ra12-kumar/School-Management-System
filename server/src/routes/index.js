import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { academicRoutes } from '../modules/academics/academics.routes.js';
import { admissionRoutes } from '../modules/admissions/admissions.routes.js';
import { attendanceRoutes } from '../modules/attendance/attendance.routes.js';
import { analyticsRoutes } from '../modules/analytics/analytics.routes.js';
import { eventRoutes, galleryRoutes } from '../modules/events/events.routes.js';
import { examRoutes } from '../modules/exams/exams.routes.js';
import { homeworkRoutes, performanceRoutes } from '../modules/homework/homework.routes.js';
import { seatingRoutes } from '../modules/seating/seating.routes.js';
import { timetableRoutes } from '../modules/timetable/timetable.routes.js';
import { broadcastRoutes } from '../modules/broadcast/broadcast.routes.js';
import { classEnrolmentRoutes } from '../modules/class-enrolment/classEnrolment.routes.js';
import { auditRoutes } from '../modules/audit/audit.routes.js';
import { authRoutes } from '../modules/auth/auth.routes.js';
import { jobRoutes } from '../jobs/jobs.routes.js';
import { locationRoutes } from '../modules/locations/locations.routes.js';
import { notificationRoutes } from '../modules/notifications/notifications.routes.js';
import { parentRoutes } from '../modules/parents/parents.routes.js';
import { portalRoutes } from '../modules/portal/portal.routes.js';
import { roleRoutes } from '../modules/roles/roles.routes.js';
import { assignmentRoutes, staffRoutes, teacherRoutes } from '../modules/staff/staff.routes.js';
import { feeRoutes } from '../modules/fees/fees.routes.js';
import { payrollRoutes } from '../modules/payroll/payroll.routes.js';
import { documentRoutes, studentRoutes } from '../modules/students/students.routes.js';
import { schoolRoutes } from '../modules/tenants/tenants.routes.js';
import { userRoutes } from '../modules/users/users.routes.js';

export const api = Router();
api.use('/auth', authRoutes);

const signedIn = {
  '/school': schoolRoutes,
  '/users': userRoutes,
  '/roles': roleRoutes,
  '/audit-logs': auditRoutes,
  '/locations': locationRoutes,
  '/academics': academicRoutes,
  '/teachers': teacherRoutes,
  '/staff': staffRoutes,
  '/assignments': assignmentRoutes,
  '/admissions': admissionRoutes,
  '/class-enrolment': classEnrolmentRoutes,
  '/broadcast': broadcastRoutes,
  '/students': studentRoutes,
  '/documents': documentRoutes,
  '/parents': parentRoutes,
  '/fees': feeRoutes,
  '/payroll': payrollRoutes,
  '/attendance': attendanceRoutes,
  '/timetables': timetableRoutes,
  '/exams': examRoutes,
  '/seating': seatingRoutes,
  '/homework': homeworkRoutes,
  '/performance': performanceRoutes,
  '/notifications': notificationRoutes,
  '/events': eventRoutes,
  '/gallery': galleryRoutes,
  '/analytics': analyticsRoutes,
  '/jobs': jobRoutes,
  '/portal': portalRoutes,
};
for (const [path, routes] of Object.entries(signedIn)) api.use(path, authenticate, routes);
