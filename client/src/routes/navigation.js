import {
  Armchair, Bell, Books, ChatText, Calendar, Buildings, CalendarCheck, CalendarDots, ChalkboardTeacher, Exam, NotePencil, ClipboardText, ClockCounterClockwise, House, IdentificationCard, MapPin, Money, Receipt, Student, Wallet, UserCircle, Users,
} from '@phosphor-icons/react';

// Only modules that exist are listed. Each entry appears when the user holds one of its permissions.
export const NAVIGATION = [
  { to: '/', label: 'Overview', icon: House },
  { to: '/messages', label: 'Messages', icon: Bell },
  { to: '/send-message', label: 'Send message', icon: ChatText, permission: ['students.manage'] },
  { to: '/send-message', label: 'Send message', icon: ChatText, permission: ['students.read'], role: 'class_teacher', notForAdmin: true },
  { to: '/calendar', label: 'Calendar', icon: Calendar },
  { to: '/admissions', label: 'Admissions', icon: ClipboardText, permission: ['admissions.manage'] },
  { to: '/class-admissions', label: 'Admission', icon: ClipboardText, permission: ['students.read'], role: 'class_teacher' },
  { to: '/students', label: 'Students', icon: Student, permission: ['students.read', 'students.manage', 'self.read', 'children.read'] },
  { to: '/people', label: 'Teachers and staff', icon: ChalkboardTeacher, permission: ['staff.manage'] },
  { to: '/academics', label: 'Academics', icon: Books, permission: ['academics.manage'] },
  { to: '/locations', label: 'Campuses and rooms', icon: MapPin, permission: ['locations.manage'] },
  { to: '/attendance', label: 'Attendance', icon: CalendarCheck, permission: ['attendance.mark', 'attendance.manage'] },
  { to: '/timetables', label: 'Timetables', icon: CalendarDots, permission: ['timetable.manage'] },
  { to: '/my-timetable', label: 'My timetable', icon: CalendarDots, permission: ['timetable.read_own', 'children.read'], notForAdmin: true },
  { to: '/exams', label: 'Examinations', icon: Exam, permission: ['exams.manage', 'marks.enter'] },
  { to: '/seating', label: 'Exam seating', icon: Armchair, permission: ['exams.manage'] },
  { to: '/homework', label: 'Homework', icon: NotePencil, permission: ['homework.manage'], notForAdmin: true },
  { to: '/fees', label: 'Fees', icon: Money, permission: ['fee_structures.manage', 'fees.collect', 'fees.reports'] },
  { to: '/payroll', label: 'Payroll', icon: Wallet, permission: ['payroll.manage'] },
  { to: '/payslips', label: 'Salary slips', icon: Receipt, permission: ['payslips.read_own'], notForAdmin: true },
  { to: '/school', label: 'School profile', icon: Buildings, permission: ['school.read'] },
  { to: '/users', label: 'Users', icon: Users, permission: ['users.read'] },
  { to: '/roles', label: 'Roles and permissions', icon: IdentificationCard, permission: ['roles.read'] },
  { to: '/audit-log', label: 'Audit log', icon: ClockCounterClockwise, permission: ['audit.read'] },
  { to: '/account', label: 'My account', icon: UserCircle },
];
