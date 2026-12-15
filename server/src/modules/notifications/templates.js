// Built in wording. A school may override any of these per channel.
export const TEMPLATES = {
  admission_confirmation: {
    title: 'Admission confirmed',
    body: '{{studentName}} has been admitted to {{className}} at {{schoolName}}. Student ID {{studentCode}}.',
    variables: ['studentName', 'className', 'studentCode', 'schoolName'],
  },
  fee_reminder: {
    title: 'Fee reminder',
    body: 'Fees of Rs {{amount}} are pending for {{studentName}}. The oldest due date was {{dueDate}}. {{schoolName}}',
    variables: ['studentName', 'amount', 'dueDate', 'schoolName'],
  },
  payment_receipt: {
    title: 'Payment received',
    body: 'We received Rs {{amount}} for {{studentName}}. Receipt {{receiptNo}}. {{schoolName}}',
    variables: ['studentName', 'amount', 'receiptNo', 'schoolName'],
  },
  absence: {
    title: 'Absence',
    body: '{{studentName}} was marked absent on {{date}}. Please contact the school if this is unexpected. {{schoolName}}',
    variables: ['studentName', 'date', 'schoolName'],
  },
  exam_results: {
    title: 'Results published',
    body: 'Results of {{examName}} for {{studentName}}: {{percentage}}%, grade {{grade}}. {{schoolName}}',
    variables: ['studentName', 'examName', 'percentage', 'grade', 'schoolName'],
  },
  progress_report: {
    title: 'Progress report',
    body: '{{studentName}}, {{className}}. Subject: {{subject}}. Attendance: {{attendance}}. Latest marks: {{marks}}. Remarks: {{remarks}}. To improve: {{improvement}}. From {{teacherName}}, {{schoolName}}',
    variables: ['studentName', 'className', 'subject', 'attendance', 'marks', 'remarks', 'improvement', 'teacherName', 'schoolName'],
  },
  event_reminder: {
    title: 'Event reminder',
    body: '{{eventTitle}} is on {{date}}. {{schoolName}}',
    variables: ['eventTitle', 'date', 'schoolName'],
  },
  salary_slip: {
    title: 'Salary slip available',
    body: 'Your salary slip for {{month}} is available in your account. {{schoolName}}',
    variables: ['month', 'schoolName'],
  },
  finance_report: {
    title: 'Monthly fee report',
    body: 'Fees collected in {{month}}, less refunds: Rs {{amount}}. {{schoolName}}',
    variables: ['month', 'amount', 'schoolName'],
  },
  year_reminder: {
    title: 'Academic year ending',
    body: 'The academic year {{yearName}} ends on {{date}} and the next one has not been created. {{schoolName}}',
    variables: ['yearName', 'date', 'schoolName'],
  },
  announcement: {
    title: 'Announcement',
    body: '{{title}}. {{message}} {{schoolName}}',
    variables: ['title', 'message', 'schoolName'],
  },
};

export const CHANNELS = ['IN_APP', 'EMAIL', 'SMS', 'WHATSAPP'];

export const render = (text, variables) => text.replace(/\{\{(\w+)\}\}/g, (_m, name) => String(variables[name] ?? '')).trim().slice(0, 1500);
