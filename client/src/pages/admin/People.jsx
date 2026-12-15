import { useState } from 'react';
import { ResourcePage, Tabs, useRefresh } from '../../components/ResourcePage.jsx';
import { Badge, Button, Dialog, PageHeader } from '../../components/ui.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { useSections, useSubjects, useTeachers, useYears } from '../../hooks/useOptions.js';
import { api } from '../../services/api.js';
import { labelOf } from '../../utils/format.js';

const STATUS = ['ACTIVE', 'ON_LEAVE', 'LEFT'].map((v) => ({ value: v, label: labelOf(v) }));

const personFields = (extra) => [
  { name: 'fullName', label: 'Full name', required: true },
  { name: 'email', label: 'Email', type: 'email', required: true },
  { name: 'employeeId', label: 'Employee ID', hint: 'Leave empty to generate one' },
  ...extra,
  { name: 'phone', label: 'Phone', type: 'tel' },
  { name: 'address', label: 'Address', type: 'textarea' },
  { name: 'qualification', label: 'Qualification' },
  { name: 'joiningDate', label: 'Joining date', type: 'date' },
  { name: 'status', label: 'Employment status', type: 'select', options: STATUS, required: true, defaultValue: 'ACTIVE' },
  { name: 'createAccount', label: 'Create a sign in account', type: 'checkbox', createOnly: true, defaultValue: true },
];

const toBody = (values) => {
  const { employeeId, experienceYears, ...rest } = values;
  return { ...rest, ...(employeeId && { employeeId }), ...(experienceYears !== undefined && { experienceYears }) };
};

function PeoplePage({ base, noun, title, extraFields, extraColumn, moreColumns = [], extraFilters = [], body = toBody, extraAction }) {
  const rowActions = (row, { refresh, toast, setLinks }) => {
    const fail = (e) => toast(e.message, 'error');
    const pickPhoto = () => {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
      input.onchange = () => api.upload(`${base}/${row.id}/photo`, input.files[0], 'PUT').then(() => { refresh(); toast('Photograph saved'); }, fail);
      input.click();
    };
    return (
      <>
        {!row.userId && (
          <Button variant="quiet" className="px-0" onClick={() => api.post(`${base}/${row.id}/account`).then((r) => { refresh(); if (r.activation) setLinks([r.activation]); else toast('Account linked'); }, fail)}>
            Create account
          </Button>
        )}
        {extraAction?.(row)}
        <Button variant="quiet" className="px-0" onClick={pickPhoto}>Upload photo</Button>
        {row.photoKey && <Button variant="quiet" className="px-0" onClick={() => api.download(`${base}/${row.id}/photo`).catch(fail)}>Get photo</Button>}
      </>
    );
  };
  return (
    <ResourcePage header={false} title={title} noun={noun} endpoint={base} permission="staff.manage" searchable toBody={body} rowActions={rowActions}
      filters={[{ name: 'status', label: 'Status', options: STATUS }, ...extraFilters]} fields={personFields(extraFields)}
      columns={[
        { header: 'Name', cell: (p) => <><span className="text-navy block font-medium">{p.fullName}</span><span className="block text-xs text-slate-500">{p.email}</span></> },
        { header: 'Employee ID', cell: (p) => p.employeeId },
        extraColumn,
        ...moreColumns,
        { header: 'Status', cell: (p) => <Badge tone={p.status === 'ACTIVE' ? 'success' : 'neutral'}>{labelOf(p.status)}</Badge> },
        { header: 'Account', cell: (p) => (p.userId ? 'Yes' : 'No') },
      ]} />
  );
}

// The specialisation comes first, then the other subjects the teacher can teach.
const subjectsOf = (t) =>
  [t.specialization?.name, ...(t.extraSubjects ?? []).filter((s) => s.subjectId !== t.specializationId).map((s) => s.subject.name)]
    .filter(Boolean)
    .join(', ');

function SubjectsForm({ teacher, subjects, onDone }) {
  const [chosen, setChosen] = useState(() => new Set(teacher.extraSubjects.map((s) => s.subjectId)));
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const refresh = useRefresh();
  const toggle = (id) => setChosen((set) => (set.has(id) ? new Set([...set].filter((x) => x !== id)) : new Set([...set, id])));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.put(`/teachers/${teacher.id}/subjects`, { subjectIds: [...chosen].filter((id) => id !== teacher.specializationId) });
      refresh();
      toast('Subjects saved');
      onDone();
    } catch (error) {
      toast(error.message, 'error');
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <p className="m-0 text-sm">Tick every subject this teacher can teach.</p>
      {!subjects.length && <p className="m-0 text-sm">Add subjects under Academics first.</p>}
      {subjects.map((s) => {
        const main = s.value === teacher.specializationId;
        return (
          <label key={s.value} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={main || chosen.has(s.value)} disabled={main} onChange={() => toggle(s.value)} />
            {s.label}{main && ' (specialisation)'}
          </label>
        );
      })}
      <div><Button type="submit" busy={busy}>Save subjects</Button></div>
    </form>
  );
}

function Teachers() {
  const subjects = useSubjects();
  const [editing, setEditing] = useState(null);
  // Keeps a saved subject if the list had not loaded when the form was opened.
  const body = (values, row) => {
    const out = toBody(values);
    if (row?.specializationId && !out.specializationId && !subjects.options.some((o) => o.value === row.specializationId)) delete out.specializationId;
    return out;
  };
  return (
    <>
    <PeoplePage base="/teachers" noun="Teacher" title="Teachers" body={body}
      extraAction={(row) => <Button variant="quiet" className="px-0" onClick={() => setEditing(row)}>Subjects</Button>}
      extraFields={[
        { name: 'specializationId', label: 'Subject specialisation', type: 'select', options: subjects.options, emptyLabel: 'Not set', hint: 'Subjects are added under Academics' },
        { name: 'experienceYears', label: 'Years of experience', type: 'number' },
      ]}
      extraColumn={{ header: 'Qualification', cell: (p) => p.qualification }}
      moreColumns={[
        { header: 'Subjects', cell: subjectsOf },
        { header: 'Class teacher of', cell: (p) => p.teacherAssignments?.map((a) => `${a.section.schoolClass.name} ${a.section.name}`).join(', ') },
      ]}
      extraFilters={[{ name: 'specializationId', label: 'Subject', options: subjects.options }]} />
    <Dialog drawer open={Boolean(editing)} onClose={() => setEditing(null)} title={editing ? `Subjects of ${editing.fullName}` : ''}>
      {editing && <SubjectsForm key={editing.id} teacher={editing} subjects={subjects.options} onDone={() => setEditing(null)} />}
    </Dialog>
    </>
  );
}

function Assignments() {
  const teachers = useTeachers();
  const years = useYears();
  const sections = useSections();
  const subjects = useSubjects();
  return (
    <ResourcePage header={false} title="Assignments" noun="Assignment" endpoint="/assignments" permission="staff.manage"
      filters={[{ name: 'teacherId', label: 'Teacher', options: teachers.options }, { name: 'academicYearId', label: 'Year', options: years.options }]}
      toBody={(v) => ({ ...v, subjectId: v.subjectId || null })}
      fields={[
        { name: 'teacherId', label: 'Teacher', type: 'select', options: teachers.options, required: true },
        { name: 'academicYearId', label: 'Academic year', type: 'select', options: years.options, required: true },
        { name: 'sectionId', label: 'Class and section', type: 'select', options: sections.options, required: true },
        { name: 'subjectId', label: 'Subject', type: 'select', options: subjects.options, hint: 'Leave empty for a class teacher' },
        { name: 'isClassTeacher', label: 'Class teacher of this section', type: 'checkbox' },
      ]}
      columns={[
        { header: 'Teacher', cell: (a) => a.teacher.fullName },
        { header: 'Class', cell: (a) => `${a.section.schoolClass.name} ${a.section.name}` },
        { header: 'Role', cell: (a) => (a.isClassTeacher ? 'Class teacher' : a.subject?.name) },
        { header: 'Year', cell: (a) => a.academicYear.name },
      ]} />
  );
}

export function People() {
  const { can } = useAuth();
  if (!can('staff.manage')) return null;
  return (
    <>
      <PageHeader title="Teachers and staff" description="Employee records, sign in accounts and teaching assignments" />
      <Tabs tabs={[
        { label: 'Teachers', content: <Teachers /> },
        { label: 'Working staff', content: <PeoplePage base="/staff" noun="Staff member" title="Staff members"
          extraFields={[{ name: 'designation', label: 'Designation', required: true }]} extraColumn={{ header: 'Designation', cell: (p) => p.designation }} /> },
        { label: 'Assignments', content: <Assignments /> },
      ]} />
    </>
  );
}
