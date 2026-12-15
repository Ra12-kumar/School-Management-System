import { ResourcePage, Tabs } from '../../components/ResourcePage.jsx';
import { Badge, PageHeader } from '../../components/ui.jsx';
import { useClasses, useSubjects } from '../../hooks/useOptions.js';
import { formatDate } from '../../utils/format.js';

export function Academics() {
  const classes = useClasses();
  const subjects = useSubjects();
  const common = { permission: 'academics.manage', header: false };
  const classField = { name: 'classId', label: 'Class', type: 'select', options: classes.options, required: true, createOnly: true };
  const classFilter = [{ name: 'classId', label: 'Class', options: classes.options }];

  return (
    <>
      <PageHeader title="Academics" description="Academic years, classes, sections and subjects" />
      <Tabs tabs={[
        { label: 'Years', content: <ResourcePage {...common} title="Academic years" noun="Academic year" endpoint="/academics/years"
          fields={[
            { name: 'name', label: 'Name', required: true, hint: 'For example 2026-27' },
            { name: 'startDate', label: 'Starts', type: 'date', required: true },
            { name: 'endDate', label: 'Ends', type: 'date', required: true },
            { name: 'isCurrent', label: 'This is the current year', type: 'checkbox' },
          ]}
          columns={[
            { header: 'Year', cell: (y) => y.name },
            { header: 'Starts', cell: (y) => formatDate(y.startDate) },
            { header: 'Ends', cell: (y) => formatDate(y.endDate) },
            { header: 'Current', cell: (y) => (y.isCurrent ? <Badge tone="success">Current</Badge> : '') },
          ]} /> },
        { label: 'Classes', content: <ResourcePage {...common} title="Classes" noun="Class" endpoint="/academics/classes"
          fields={[
            { name: 'name', label: 'Name', required: true, hint: 'For example Class 10, or your own naming' },
            { name: 'sortOrder', label: 'Display order', type: 'number', required: true, defaultValue: 1 },
          ]}
          columns={[{ header: 'Class', cell: (c) => c.name }, { header: 'Order', cell: (c) => c.sortOrder }]} /> },
        { label: 'Sections', content: <ResourcePage {...common} title="Sections" noun="Section" endpoint="/academics/sections" filters={classFilter}
          fields={[classField, { name: 'name', label: 'Section name', required: true }, { name: 'capacity', label: 'Capacity', type: 'number', required: true, defaultValue: 40 }]}
          columns={[{ header: 'Class', cell: (s) => s.schoolClass.name }, { header: 'Section', cell: (s) => s.name }, { header: 'Capacity', cell: (s) => s.capacity }]} /> },
        { label: 'Subjects', content: <ResourcePage {...common} title="Subjects" noun="Subject" endpoint="/academics/subjects" searchable
          fields={[{ name: 'name', label: 'Name', required: true }, { name: 'code', label: 'Code', required: true }]}
          columns={[{ header: 'Subject', cell: (s) => s.name }, { header: 'Code', cell: (s) => s.code }]} /> },
        { label: 'Class subjects', content: <ResourcePage {...common} title="Class subjects" noun="Class subject" endpoint="/academics/class-subjects" filters={classFilter}
          fields={[classField, { name: 'subjectId', label: 'Subject', type: 'select', options: subjects.options, required: true }]}
          columns={[{ header: 'Class', cell: (s) => s.schoolClass.name }, { header: 'Subject', cell: (s) => s.subject.name }, { header: 'Code', cell: (s) => s.subject.code }]} /> },
      ]} />
    </>
  );
}
