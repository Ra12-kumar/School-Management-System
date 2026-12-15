// Single source of truth for permission keys. db:setup copies this into the permissions table.
// available: false marks a permission whose module has not been built yet.
const p = (key, description, extra = {}) => ({
  key,
  module: key.split('.')[0],
  description,
  adminOnly: false,
  available: false,
  ...extra,
});
const live = { available: true };
const admin = { adminOnly: true };

export const PERMISSIONS = [
  p('school.read', 'View the school profile', live),
  p('school.update', 'Edit the school profile', live),
  p('users.read', 'View user accounts', live),
  p('users.manage', 'Create, edit and disable user accounts', live),
  p('roles.read', 'View roles and permissions', live),
  p('roles.manage', 'Create and edit roles', { ...live, ...admin }),
  p('audit.read', 'View the audit log', live),
  p('locations.manage', 'Manage campuses and classrooms', live),
  p('admissions.manage', 'Manage admission inquiries and applications', live),
  p('students.read', 'View students', live),
  p('students.manage', 'Create and edit student records', live),
  p('staff.manage', 'Manage teachers and working staff', live),
  p('academics.manage', 'Manage classes, sections and subjects', live),
  p('fee_structures.manage', 'Create and edit fee structures', { ...live, ...admin }),
  p('fees.collect', 'Record fee payments', live),
  p('fees.reports', 'View financial reports', live),
  p('payroll.manage', 'Manage salaries and salary slips', { ...live, ...admin }),
  p('payslips.read_own', 'View own salary slips', live),
  p('attendance.mark', 'Mark attendance for assigned classes', live),
  p('attendance.manage', 'Manage all attendance', live),
  p('exams.manage', 'Manage examinations and seating', live),
  p('marks.enter', 'Enter marks for assigned subjects', live),
  p('timetable.manage', 'Manage timetables', live),
  p('timetable.read_own', 'View own timetable', live),
  p('homework.manage', 'Add homework for assigned classes', live),
  p('library.manage', 'Manage library records'),
  p('transport.manage', 'Manage transport records'),
  p('events.manage', 'Publish events, the gallery and the academic calendar', live),
  p('analytics.read', 'View the analytics dashboard. Money figures also need the financial reports permission', live),
  p('notifications.manage', 'Manage message templates, approvals and the send history', live),
  p('self.read', 'View own academic and fee records', live),
  p('children.read', 'View records of linked children', live),
];

export const ALL_PERMISSION_KEYS = PERMISSIONS.map((x) => x.key);
export const ADMIN_ONLY_KEYS = new Set(PERMISSIONS.filter((x) => x.adminOnly).map((x) => x.key));

export const ADMIN_ROLE_KEY = 'admin';

export const SYSTEM_ROLES = [
  { key: ADMIN_ROLE_KEY, name: 'Admin', description: 'Full control of the school', permissions: [] },
  {
    key: 'teacher',
    name: 'Teacher',
    description: 'Teaching staff',
    permissions: ['school.read', 'students.read', 'attendance.mark', 'marks.enter', 'homework.manage', 'timetable.read_own', 'payslips.read_own'],
  },
  // Holds no permissions of its own, so it never widens which records a person can see.
  { key: 'class_teacher', name: 'Class Teacher', description: 'Give with Teacher. May admit students into their own class', permissions: [] },
  { key: 'student', name: 'Student', description: 'Enrolled students', permissions: ['school.read', 'self.read', 'timetable.read_own'] },
  { key: 'staff', name: 'Working Staff', description: 'Non teaching staff', permissions: ['school.read', 'payslips.read_own'] },
  { key: 'parent', name: 'Parent', description: 'Parents and guardians', permissions: ['school.read', 'children.read'] },
];
