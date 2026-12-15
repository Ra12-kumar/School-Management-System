// Words for the public pages. Every feature described here exists in the application; keep it that way.
// `updated` is the date the words last changed, and is what the sitemap reports.

export const HOME = '/school-management-software';

export const PAGES = [
  {
    path: HOME,
    nav: 'School Management Software',
    keywords: ['School Management Software', 'School Management System', 'Online School Management System', 'School Administration Software', 'School Management Software for Private Schools'],
    title: 'School Management Software for Indian Schools',
    description: 'Online school management system and school administration software for admissions, fees, attendance, exams and parents at private schools in India.',
    h1: 'School Management Software for Indian schools',
    intro: 'One web application for the office, the class teacher, the parent and the student. A school enters an admission once and the same record is used for class lists, fees, attendance, examinations and report cards.',
    image: { file: 'dashboard', alt: 'Administrator dashboard showing student, teacher, attendance and fee figures' },
    sections: [
      { h2: 'What the online school management system covers', list: [
        'Admissions from first inquiry to enrolment, with documents and ID numbers',
        'Student records, guardians, class and section placement, promotion and transfer',
        'Fee heads, class wise fee structures, receipts and outstanding reports',
        'Daily student attendance and teacher attendance',
        'Examinations, marks entry, grades, report cards and seating plans',
        'Timetables, homework, events, salary slips and notices',
      ] },
      { h2: 'School management software for private schools', text: [
        'A private school runs on admissions, timely fees and parents who stay informed. The school administration software keeps those three together: an enrolled student appears on the class register and the fee list without being typed again.',
        'It suits a single school office as well as a school with more than one campus, with its own classes, fee heads and staff roles.',
      ] },
      { h2: 'Each person sees only their own work', text: [
        'The Admin manages the school. A class teacher admits students into their own class and writes to those families. Subject teachers mark attendance and enter marks for the classes assigned to them. Parents see their own children, and students see their own record.',
        'These limits are enforced on the server, not just hidden in the menu. Every school’s data is kept separate from every other school’s, passwords are stored as one way hashes, important changes are written to an audit log and administrators can turn on two step verification.',
      ] },
      { h2: 'For CBSE and state board schools', text: [
        'You name your own classes, sections and subjects, set the pass percentage and define your own fee heads, so the software follows the way your school already works. Report cards carry subject marks, percentage and grade.',
        'It is not affiliated with or certified by CBSE, and it does not file board registrations or produce a board prescribed report card format. If you need one of those, ask about it before you decide.',
      ] },
    ],
    faqs: [
      ['Do we have to install anything?', 'No. It runs in a web browser on a computer or phone. There is no separate mobile app.'],
      ['Can one school have more than one campus?', 'Yes. You can record several campuses and their classrooms, with benches and seats for examination seating.'],
      ['Can we get our data out?', 'Student lists, attendance and fee reports can be exported from the screens that show them.'],
    ],
    related: ['/school-erp-software', '/student-management-system', '/fee-management-system'],
    updated: '2026-12-14',
  },
  {
    path: '/school-erp-software',
    nav: 'School ERP Software',
    keywords: ['School ERP Software', 'School ERP Software in India', 'Cloud Based School ERP', 'Best School ERP Software in India', 'Affordable School ERP Software', 'CBSE School ERP Software'],
    title: 'School ERP Software in India: Cloud Based School ERP',
    description: 'Cloud based school ERP software for schools in India: admissions, academics, timetable, fees and payroll on one record, used from a web browser.',
    h1: 'Cloud based school ERP software for schools in India',
    intro: 'An ERP is useful when work done in one office does not have to be repeated in another. Here an approved admission creates the student, places them in a section and raises the fees set for that class.',
    image: { file: 'dashboard', alt: 'School ERP dashboard with figures across admissions, attendance and fees' },
    sections: [
      { h2: 'How information flows between departments', text: [
        'The office records an inquiry and collects documents. On enrolment the student receives an admission number and student ID, and the class fee structure is applied. Teachers then find the student on their register and mark sheets without anyone preparing a new list.',
        'The accounts desk records cash, UPI, card, cheque or bank transfer payments against the same student. Parents see the receipt in their portal. Salary structures and salary slips for staff are kept in the same system.',
      ] },
      { h2: 'School timetable and homework management', text: [
        'The timetable is built for each section as a draft and then published. A teacher who is already teaching another section in that period is flagged before the clash reaches a classroom.',
        'Teachers set homework with a due date for their own classes, and students and parents see it in their sign in.',
      ] },
      { h2: 'Teacher management and school payroll', text: [
        'Keep a profile for each teacher and staff member with the subjects they teach and the section they are class teacher of, and record teacher attendance.',
        'Payroll uses a salary structure with allowances and deductions, prepares monthly salary slips for approval, records the payment and gives a PDF slip.',
      ] },
      { h2: 'For CBSE schools choosing a school ERP', text: [
        'Classes, sections, subjects, pass percentage and fee heads are yours to define. The software is not certified by CBSE and does not submit data to the board, so list any board format you must produce and check it in a demo.',
      ] },
      { h2: 'Online, so the office is not tied to one computer', text: [
        'Staff sign in from any current browser. Screens update when a colleague saves a change. Two schools using the service cannot see each other’s records.',
        'The school needs an internet connection to use it. There is no offline mode, so plan for that if your connection drops often.',
      ] },
      { h2: 'Before moving from registers or spreadsheets', list: [
        'Set up the academic year, classes, sections and subjects first',
        'Decide your fee heads and the structure for each class',
        'Create teacher accounts and assign each section a class teacher',
        'Run one class for a few weeks before moving the whole school',
      ] },
    ],
    faqs: [
      ['What is the difference between school ERP and school management software?', 'In practice schools use the two names for the same thing: one system for academic, administrative and money records.'],
      ['Which is the best school ERP software in India?', 'It depends on what your office does every day. Try each option with one real class: enrol a student, raise a fee, mark attendance and print a report card. Then compare data privacy, training and the yearly cost.'],
      ['Is it an affordable school ERP for a small school?', 'This site does not publish a price list. Ask for a quotation and a demo, and include any payment gateway or messaging provider charges when you compare.'],
      ['Does it include transport or library management?', 'No. There is no vehicle tracking, route planning or library catalogue. A transport or library charge can be billed as a fee head.'],
      ['Does it collect fees online?', 'It can be connected to an online payment provider. That needs the school’s own provider account. Counter payments work without it.'],
      ['Can we add roles such as accountant or librarian?', 'Yes. The Admin can create roles and choose what each one may do.'],
    ],
    related: [HOME, '/fee-management-system', '/attendance-management-system'],
    updated: '2026-12-14',
  },
  {
    path: '/student-management-system',
    nav: 'Student Management System',
    keywords: ['Student Management System', 'Student Information Management System', 'School Admission Management Software'],
    title: 'Student Information Management System for Schools',
    description: 'Student management system with school admission management: inquiries, documents, guardians, class history and student sign ins in one record.',
    h1: 'Student management system: one record from inquiry to leaving',
    intro: 'A student’s file usually starts as a paper form and ends up copied into several registers. This keeps one record that grows with the child, year after year.',
    image: { file: 'students', alt: 'Student list with admission number, class and section' },
    sections: [
      { h2: 'School admission management software', text: [
        'Applications move through inquiry, document upload, verification, approval and enrolment. Each step is recorded with who did it, so the office can see what is still pending.',
        'A class teacher can also enrol a student directly into their own class with a short form, and give the student a sign in when an email address is entered.',
      ] },
      { h2: 'What the student information record holds', list: [
        'Personal details, parents and guardians, and a photograph',
        'Uploaded certificates and their verification status',
        'Class, section and roll number for every academic year',
        'Attendance, report cards, teacher remarks and fee history',
      ] },
      { h2: 'Year end without retyping', text: [
        'Promote a section to the next class, renumber roll numbers and record transfers or withdrawals. Earlier years stay on the record.',
        'Aadhaar numbers are optional. When a school records one, it is stored encrypted and only the last four digits are shown.',
      ] },
    ],
    faqs: [
      ['Can teachers see every student?', 'A teacher sees the students of the sections assigned to them. The Admin sees everyone.'],
      ['Can students sign in?', 'Yes. A student with an account sees their own class, attendance, homework, results and fees.'],
    ],
    related: ['/attendance-management-system', '/parent-portal', HOME],
    updated: '2026-12-14',
  },
  {
    path: '/fee-management-system',
    nav: 'Fee Management',
    keywords: ['School Fee Management Software'],
    title: 'School Fee Management Software with Receipts',
    description: 'School fee management with class wise structures, discounts, late fees, receipts and outstanding reports, so the accounts desk knows who owes what.',
    h1: 'School fee management software for the accounts desk',
    intro: 'Define what each class pays once. The software raises the dues for each student, records what comes in and shows what is still pending.',
    image: { file: 'fees', alt: 'Fee screen showing totals collected, pending and overdue' },
    sections: [
      { h2: 'Set up once for each class', text: [
        'Create fee heads such as tuition, transport or examination. Add them to a class structure as monthly, quarterly, yearly, one time or admission charges, with a first due date, a late fee and grace days.',
      ] },
      { h2: 'Collect and account for payments', list: [
        'Record cash, UPI, card, cheque and bank transfer payments, including part payments',
        'Give discounts, scholarships and waivers with a written reason',
        'Print a receipt for each payment',
        'Reverse or refund a wrong entry without deleting the history',
      ] },
      { h2: 'Follow up on dues', text: [
        'The outstanding report lists students with pending and overdue amounts and can be exported. Reminders appear in the parent’s inbox. Sending them by SMS, email or WhatsApp automatically needs the school’s own provider accounts.',
      ] },
    ],
    faqs: [
      ['Can two children in one family have different concessions?', 'Yes. Discounts are recorded against each student.'],
      ['Can a payment be deleted?', 'No. Payments can be reversed or refunded, and both entries remain visible.'],
    ],
    related: ['/parent-portal', '/school-erp-software', '/blog/following-up-school-fee-dues'],
    updated: '2026-12-14',
  },
  {
    path: '/attendance-management-system',
    nav: 'Attendance',
    keywords: ['Student Attendance Management Software', 'School Attendance Management System'],
    title: 'Student Attendance Management Software for Schools',
    description: 'School attendance management system: teachers mark daily registers on a phone or computer, with recorded corrections and section reports.',
    h1: 'Student attendance management software for daily registers',
    intro: 'The class register is filled in on the screen. The school sees the day’s figures straight away instead of at the end of the month.',
    image: { file: 'attendance', alt: 'Class attendance register with present, absent and late choices' },
    sections: [
      { h2: 'Marking the register', text: [
        'A teacher chooses their section and marks each student present, absent or late, then submits. Teachers can mark only the sections assigned to them. Teacher attendance is recorded by the Admin.',
      ] },
      { h2: 'Corrections you can trust', text: [
        'A submitted register can be corrected only within the rules of the school’s permissions, and the old value, the new value, the person and the reason are kept. Nobody can quietly rewrite a past day.',
      ] },
      { h2: 'Reports and notices', list: [
        'Percentage, absent and late counts for each student',
        'Section reports for a date range, with export',
        'An absence notice in the parent’s inbox',
      ] },
    ],
    faqs: [
      ['Does it work with biometric machines or ID cards?', 'No. Attendance is marked by the teacher on screen.'],
      ['Can it be used on a phone?', 'Yes, in the phone’s web browser.'],
    ],
    related: ['/student-management-system', '/parent-portal', '/blog/what-to-record-in-daily-attendance'],
    updated: '2026-12-14',
  },
  {
    path: '/examination-management-system',
    nav: 'Examinations',
    keywords: ['School Examination Management Software', 'Online School Result Management System', 'School Report Card Generation Software'],
    title: 'School Examination, Result and Report Card Software',
    description: 'Schedule papers, collect marks from teachers, publish results, print report card PDFs and prepare exam hall seating plans.',
    h1: 'School examination management software from date sheet to report card',
    intro: 'Marks are entered once, by the teacher who checked the paper. Totals, percentages and grades are calculated by the system.',
    image: { file: 'exams', alt: 'Examination screen listing papers with dates and marks' },
    sections: [
      { h2: 'Prepare the examination', text: [
        'Create the examination for an academic year, set the pass percentage and add a paper for each class and subject with its date and maximum marks. Make seating plans from your rooms and benches.',
      ] },
      { h2: 'Collect and check marks', text: [
        'Each teacher opens the mark sheet for their own section and subject, marks absentees and submits. The exam office can reopen a sheet if it needs correction.',
      ] },
      { h2: 'Online school result management system', text: [
        'Parents and students see nothing until the results are published. Published report cards can be downloaded as PDF files, and a publication can be withdrawn if a mistake is found.',
      ] },
      { h2: 'Report card generation', text: [
        'After publishing, a report card is generated for each student with subject marks, maximum marks, percentage and grade, ready to download or print as a PDF.',
      ] },
    ],
    faqs: [
      ['Can a teacher change another subject’s marks?', 'No. Mark sheets are limited to the teacher’s own assignments.'],
      ['Can we design our own report card layout?', 'Not at present. The report card has a fixed layout with marks, percentage and grade.'],
    ],
    related: ['/student-management-system', '/parent-portal', HOME],
    updated: '2026-12-14',
  },
  {
    path: '/parent-portal',
    nav: 'Parent Portal',
    keywords: ['School Parent Portal'],
    title: 'School Parent Portal: Attendance, Fees, Results',
    description: 'A school parent portal where parents see their children’s attendance, homework, published results, fees and school notices, and choose how to be contacted.',
    h1: 'School parent portal that answers the questions parents ask',
    intro: 'Was my child present? What is due? When are the exams? Parents can check these themselves instead of calling the office.',
    image: { file: 'parent', alt: 'Parent view of a child’s record on a phone', width: 390, height: 844 },
    sections: [
      { h2: 'What a parent sees', list: [
        'Attendance and teacher remarks',
        'Homework and coming examinations',
        'Published report cards',
        'Fee dues, payments and receipts',
        'School announcements and notifications',
      ] },
      { h2: 'Access and consent', text: [
        'The school creates the parent’s account when the child is enrolled and links it only to their own children. Parents choose whether they want email, SMS or WhatsApp, and every change of that choice is recorded.',
      ] },
      { h2: 'Notices from school', text: [
        'Admins and class teachers can write a holiday or meeting notice once and send it to each family from their own WhatsApp, SMS or email app.',
      ] },
    ],
    faqs: [
      ['Is there a parent app to install?', 'No. Parents use the portal in their phone’s web browser.'],
      ['Can a parent see other students?', 'No. A parent account sees only the children linked to it.'],
    ],
    related: ['/student-management-system', '/fee-management-system', HOME],
    updated: '2026-12-14',
  },
];

export const POSTS = [
  {
    path: '/blog/moving-admission-records-from-registers',
    title: 'Moving Admission Records From Registers to Software',
    description: 'A practical order of work for schools moving admission registers into software, and the checks that prevent duplicate or wrong student records.',
    intro: 'The risk in going digital is not the software. It is carrying old mistakes across, or ending up with the same child entered twice.',
    sections: [
      { h2: 'Start with this year’s students', text: ['Enter the students who are in school now. Old registers can stay on the shelf until someone needs them. A small, correct record is more useful than a large, doubtful one.'] },
      { h2: 'Agree the spelling rules first', text: ['Decide how names, classes and mobile numbers are written before two people start typing. Use the name on the birth certificate, and write mobile numbers as ten digits.'] },
      { h2: 'Check each class with its class teacher', text: ['Print or show the class list and ask the class teacher to mark who is missing, repeated or in the wrong section. They will spot in minutes what the office cannot.'] },
      { h2: 'Collect only what you need', text: ['Every extra item of a child’s information is something you must protect. Ask what each field is for. Identity numbers in particular should be optional unless a rule requires them.'] },
    ],
    related: ['/student-management-system', HOME],
    date: '2026-12-14',
  },
  {
    path: '/blog/following-up-school-fee-dues',
    title: 'A Routine for Following Up School Fee Dues',
    description: 'A simple monthly routine for school accounts staff to follow up unpaid fees firmly and politely, without embarrassing students.',
    intro: 'Dues grow when follow up depends on someone remembering. A fixed routine is kinder to families and easier on staff.',
    sections: [
      { h2: 'Publish dates and keep them', text: ['Tell families the due date, the grace period and the late fee at the start of the year. Apply them the same way to everyone, and record any waiver with its reason.'] },
      { h2: 'Three steps, not one large demand', text: ['Send a short reminder a few days before the due date, a second after the grace period, and then speak to the parent. Most late payments are oversights and end at the first step.'] },
      { h2: 'Keep children out of it', text: ['Write and speak to parents, not through students, and never read out names in class.'] },
      { h2: 'Review the list monthly', text: ['Look at the oldest dues first. A family with several unpaid months may need an instalment plan more than another reminder.'] },
    ],
    related: ['/fee-management-system', '/parent-portal'],
    date: '2026-12-14',
  },
  {
    path: '/blog/what-to-record-in-daily-attendance',
    title: 'What a School Should Record in Daily Attendance',
    description: 'What to capture in a daily school register, when to close it, how to handle corrections and which patterns are worth acting on.',
    intro: 'A register is only useful if it is taken on time and can be believed later.',
    sections: [
      { h2: 'Present, absent and late are usually enough', text: ['More categories make marking slower and less consistent. Keep reasons for absence as a note, not as a long list of codes.'] },
      { h2: 'Close the register early', text: ['Set a time by which every register must be submitted. Then an absence can be told to the family while it still matters.'] },
      { h2: 'Correct openly', text: ['Mistakes happen. Keep the original mark, the new mark, who changed it and why. This protects the teacher as much as the student.'] },
      { h2: 'Look for patterns', text: ['Repeated absence on one weekday, or a slow fall over a month, is worth a conversation long before the yearly percentage shows it.'] },
    ],
    related: ['/attendance-management-system', '/student-management-system'],
    date: '2026-12-14',
  },
];

export const BLOG_INDEX = {
  path: '/blog',
  title: 'School Administration Blog: Practical Guides',
  description: 'Short practical guides for principals and school office staff on admissions, attendance and fee follow up.',
  h1: 'Guides for school administrators',
};
