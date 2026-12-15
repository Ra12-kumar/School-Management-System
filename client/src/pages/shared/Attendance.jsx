import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Button, controlClass, EmptyState, ErrorState, FormError, PageHeader, Panel, SkeletonLines, Table, TextField } from '../../components/ui.jsx';
import { Tabs, useRefresh } from '../../components/ResourcePage.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { api } from '../../services/api.js';
import { todayIso } from '../../utils/format.js';

const STATUSES = [['PRESENT', 'Present'], ['ABSENT', 'Absent'], ['LATE', 'Late']];
const useSections = () => useQuery({ queryKey: ['attendance', 'sections'], queryFn: () => api.get('/attendance/sections') });

function SectionSelect({ value, onChange }) {
  const sections = useSections();
  return (
    <label className="flex items-center gap-2 text-sm">
      Class
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${controlClass} w-48`}>
        <option value="">Choose a section</option>
        {sections.data?.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </label>
  );
}

function StatusChoice({ name, value, onChange, disabled }) {
  return (
    <div role="radiogroup" aria-label={name} className="flex gap-3">
      {STATUSES.map(([key, label]) => (
        <label key={key} className="flex items-center gap-1.5">
          <input type="radio" name={name} checked={value === key} disabled={disabled} onChange={() => onChange(key)} />
          {label}
        </label>
      ))}
    </div>
  );
}

// Loaded registers are remounted by key, so local choices always start from the server's copy.
function RegisterSheet({ data, sectionId }) {
  const toast = useToast();
  const refresh = useRefresh();
  const [marks, setMarks] = useState(() => Object.fromEntries(data.students.map((s) => [s.id, s.status ?? 'PRESENT'])));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const changed = data.students.some((s) => s.status && s.status !== marks[s.id]);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await api.put('/attendance/register', {
        sectionId, date: data.date, reason,
        entries: data.students.map((s) => ({ studentId: s.id, status: marks[s.id] })),
      });
      toast('Register saved');
      refresh();
    } catch (err) {
      setError(Object.values(err.details ?? {})[0] ?? err.message);
    }
    setBusy(false);
  };

  return (
    <>
      <p className="border-line m-0 border-b px-4 py-2 text-sm">
        {data.submitted ? 'This register has been submitted.' : 'Not submitted yet. Everyone starts as present.'}
        {!data.editable && ' It can no longer be changed from your account.'}
      </p>
      <Table rows={data.students} empty={<EmptyState title="No students are enrolled in this section" />}
        columns={[
          { header: 'Roll', cell: (s) => s.rollNo },
          { header: 'Student', cell: (s) => <Link to={`/students/${s.id}/progress`} className="text-accent underline">{s.fullName}</Link> },
          { header: 'Attendance', cell: (s) => <StatusChoice name={`Attendance of ${s.fullName}`} value={marks[s.id]} disabled={!data.editable} onChange={(v) => setMarks((m) => ({ ...m, [s.id]: v }))} /> },
        ]} />
      {data.editable && data.students.length > 0 && (
        <div className="border-line flex flex-col items-start gap-3 border-t p-4">
          <FormError message={error} />
          {changed && <div className="w-full max-w-md"><TextField label="Reason for the change" value={reason} onChange={(e) => setReason(e.target.value)} /></div>}
          <Button busy={busy} onClick={submit}>{data.submitted ? 'Save changes' : 'Submit register'}</Button>
        </div>
      )}
    </>
  );
}

function TakeRegister() {
  const [sectionId, setSectionId] = useState('');
  const [date, setDate] = useState(todayIso);
  const query = useQuery({
    queryKey: ['attendance', 'register', sectionId, date],
    queryFn: () => api.get('/attendance/register', { sectionId, date }),
    enabled: Boolean(sectionId && date),
  });
  return (
    <Panel>
      <div className="border-line flex flex-wrap gap-4 border-b p-3">
        <SectionSelect value={sectionId} onChange={setSectionId} />
        <label className="flex items-center gap-2 text-sm">Date <input type="date" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} className={controlClass} /></label>
      </div>
      {!sectionId && <EmptyState title="Choose a section to take its register" />}
      {sectionId && query.isLoading && <SkeletonLines lines={6} />}
      {query.isError && <ErrorState error={query.error} onRetry={query.refetch} />}
      {query.data && <RegisterSheet key={`${sectionId}-${date}-${query.dataUpdatedAt}`} data={query.data} sectionId={sectionId} />}
    </Panel>
  );
}

function SectionReport() {
  const toast = useToast();
  const [sectionId, setSectionId] = useState('');
  const [range, setRange] = useState({ from: '', to: '' });
  const query = useQuery({
    queryKey: ['attendance', 'report', sectionId, range],
    queryFn: () => api.get('/attendance/reports/section', { sectionId, ...range }),
    enabled: Boolean(sectionId),
  });
  const download = (format) =>
    api.download('/attendance/reports/section/export', { sectionId, ...range, format }, `attendance.${format}`).catch((e) => toast(e.message, 'error'));
  return (
    <Panel>
      <div className="border-line flex flex-wrap items-center gap-4 border-b p-3">
        <SectionSelect value={sectionId} onChange={setSectionId} />
        <label className="flex items-center gap-2 text-sm">From <input type="date" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} className={controlClass} /></label>
        <label className="flex items-center gap-2 text-sm">To <input type="date" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} className={controlClass} /></label>
        <Button variant="secondary" disabled={!sectionId} onClick={() => download('xlsx')}>Excel</Button>
        <Button variant="secondary" disabled={!sectionId} onClick={() => download('pdf')}>PDF</Button>
      </div>
      {!sectionId ? <EmptyState title="Choose a section" /> : query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
        <Table loading={query.isLoading} rows={query.data?.items} rowKey="studentId" empty={<EmptyState title="No registers in this period" />}
          columns={[
            { header: 'Student', cell: (r) => r.studentName },
            { header: 'Days', cell: (r) => r.days },
            { header: 'Present', cell: (r) => r.present },
            { header: 'Late', cell: (r) => r.late },
            { header: 'Absent', cell: (r) => r.absent },
            { header: 'Percentage', cell: (r) => `${r.percentage}%` },
          ]} />
      )}
    </Panel>
  );
}

function DailyOverview() {
  const [date, setDate] = useState(todayIso);
  const query = useQuery({ queryKey: ['attendance', 'overview', date], queryFn: () => api.get('/attendance/reports/overview', { date }) });
  return (
    <Panel>
      <div className="border-line border-b p-3">
        <label className="flex items-center gap-2 text-sm">Date <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${controlClass} w-44`} /></label>
      </div>
      {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
        <Table loading={query.isLoading} rows={query.data?.sections} rowKey="sectionId" empty={<EmptyState title="No sections yet" />}
          columns={[
            { header: 'Section', cell: (s) => s.name },
            { header: 'On roll', cell: (s) => s.total },
            { header: 'Present', cell: (s) => s.present },
            { header: 'Late', cell: (s) => s.late },
            { header: 'Absent', cell: (s) => s.absent },
            { header: 'Not marked', cell: (s) => s.unmarked },
          ]} />
      )}
    </Panel>
  );
}

function TeacherSheet({ data }) {
  const toast = useToast();
  const refresh = useRefresh();
  const [marks, setMarks] = useState(() => Object.fromEntries(data.teachers.map((t) => [t.id, t.status])));
  const entries = Object.entries(marks).filter(([, status]) => status).map(([teacherId, status]) => ({ teacherId, status }));
  const submit = async () => {
    try {
      await api.put('/attendance/teachers', { date: data.date, entries });
      toast('Teacher attendance saved');
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  return (
    <>
      <Table rows={data.teachers} empty={<EmptyState title="No teachers yet" />}
        columns={[
          { header: 'Teacher', cell: (t) => `${t.fullName} (${t.employeeId})` },
          { header: 'Attendance', cell: (t) => <StatusChoice name={`Attendance of ${t.fullName}`} value={marks[t.id]} onChange={(v) => setMarks((m) => ({ ...m, [t.id]: v }))} /> },
        ]} />
      <div className="border-line border-t p-4"><Button disabled={!entries.length} onClick={submit}>Save</Button></div>
    </>
  );
}

function TeacherRegister() {
  const [date, setDate] = useState(todayIso);
  const query = useQuery({ queryKey: ['attendance', 'teachers', date], queryFn: () => api.get('/attendance/teachers', { date }) });
  return (
    <Panel>
      <div className="border-line border-b p-3">
        <label className="flex items-center gap-2 text-sm">Date <input type="date" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} className={`${controlClass} w-44`} /></label>
      </div>
      {query.isLoading && <SkeletonLines />}
      {query.isError && <ErrorState error={query.error} onRetry={query.refetch} />}
      {query.data && <TeacherSheet key={`${date}-${query.dataUpdatedAt}`} data={query.data} />}
    </Panel>
  );
}

export function Attendance() {
  const { can } = useAuth();
  const tabs = [
    { label: 'Take register', content: <TakeRegister /> },
    can('attendance.manage') && { label: 'Daily overview', content: <DailyOverview /> },
    { label: 'Section report', content: <SectionReport /> },
    can('attendance.manage') && { label: 'Teachers', content: <TeacherRegister /> },
  ].filter(Boolean);
  return (
    <>
      <PageHeader title="Attendance" description="A school day counts for a student when their register was taken" />
      <Tabs tabs={tabs} />
    </>
  );
}
