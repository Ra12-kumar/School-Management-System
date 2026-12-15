// What a signed in student sees on the Overview. Every figure comes from the same
// endpoints as the student's own profile pages, which return only their records.
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Photograph } from '../../components/Photograph.jsx';
import { Badge, EmptyState, ErrorState, Panel, SkeletonLines, Table } from '../../components/ui.jsx';
import { api } from '../../services/api.js';
import { formatDate, formatDateTime, formatMoney } from '../../utils/format.js';

const useGet = (path, params) => useQuery({ queryKey: ['student-dashboard', path, params], queryFn: () => api.get(path, params) });

function Loaded({ query, children }) {
  if (query.isLoading) return <SkeletonLines lines={3} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  return children(query.data);
}

const more = (to, text) => <Link to={to} className="text-accent text-sm underline">{text}</Link>;

function Figure({ label, value, note }) {
  return (
    <div className="border-line bg-surface rounded-panel border px-4 py-3">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-navy m-0 text-xl font-semibold tabular-nums">{value ?? '—'}</dd>
      {note && <dd className="m-0 text-xs text-slate-500">{note}</dd>}
    </div>
  );
}

function Records({ id }) {
  const profile = useGet(`/students/${id}`);
  const details = useGet(`/class-enrolment/students/${id}/details`);
  const attendance = useGet(`/attendance/students/${id}`);
  const fees = useGet(`/fees/students/${id}`);
  const timetable = useGet('/timetables/mine');
  const homework = useGet('/homework', { studentId: id });
  const exams = useGet(`/exams/students/${id}`);
  const inbox = useGet('/notifications', { pageSize: 5 });

  const s = profile.data;
  const placed = s?.enrollments?.find((e) => e.academicYear.isCurrent) ?? s?.enrollments?.[0];
  const days = attendance.data?.summary;
  const today = new Date().getDay() || 7; // Monday is 1.
  const from = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex flex-col gap-4">
      {s && <Photograph documents={s.documents} name={s.fullName} />}
      <dl className="m-0 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Figure label="Class" value={placed && `${placed.schoolClass.name} ${placed.section.name}`} note={placed?.academicYear.name} />
        <Figure label="Roll number" value={placed?.rollNo} />
        <Figure label="Student ID" value={s?.studentCode} note={s && `Admission ${s.admissionNo}`} />
        <Figure label="Class teacher" value={details.data?.classTeacher} />
        <Figure label="Attendance" value={days?.days ? `${days.percentage}%` : null} note={days?.days ? `${days.absent} absent of ${days.days}` : 'No registers yet'} />
        <Figure label="Fees pending" value={fees.data && formatMoney(fees.data.totals.pending)} note={fees.data && `Overdue ${formatMoney(fees.data.totals.overdue)}`} />
      </dl>
      <p className="m-0 flex flex-wrap gap-4">
        {more(`/students/${id}`, 'My profile')}
        {more(`/students/${id}/progress`, 'Attendance and results')}
        {more(`/students/${id}/fees`, 'Fees and receipts')}
      </p>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel title="Today’s classes" actions={more('/my-timetable', 'Full week')}>
          <Loaded query={timetable}>
            {(data) => (
              <Table
                rows={data.items.flatMap((t) => t.entries).filter((e) => e.day === today).sort((a, b) => a.startTime.localeCompare(b.startTime)).map((e) => ({ ...e, id: e.periodId }))}
                empty={<EmptyState title={data.items.length ? 'No classes today' : 'No timetable has been published yet'} />}
                columns={[
                  { header: 'Time', cell: (e) => `${e.startTime} to ${e.endTime}` },
                  { header: 'Subject', cell: (e) => e.subjectName },
                  { header: 'Teacher', cell: (e) => e.teacherName },
                ]} />
            )}
          </Loaded>
        </Panel>

        <Panel title="Homework due">
          <Loaded query={homework}>
            {(data) => (
              <Table rows={data.items.filter((h) => String(h.dueDate).slice(0, 10) >= from).reverse().slice(0, 5)} empty={<EmptyState title="Nothing is due" />}
                columns={[
                  { header: 'Due', cell: (h) => formatDate(h.dueDate) },
                  { header: 'Subject', cell: (h) => h.subjectName },
                  { header: 'Work', cell: (h) => h.title },
                ]} />
            )}
          </Loaded>
        </Panel>

        <Panel title="Coming examinations">
          <Loaded query={exams}>
            {(data) => (
              <Table rows={data.upcoming.slice(0, 5).map((p, i) => ({ ...p, id: i }))} empty={<EmptyState title="No papers scheduled" />}
                columns={[
                  { header: 'Date', cell: (p) => formatDate(p.date) },
                  { header: 'Examination', cell: (p) => p.exam },
                  { header: 'Subject', cell: (p) => p.subject },
                ]} />
            )}
          </Loaded>
        </Panel>

        <Panel title="Latest results" actions={more(`/students/${id}/progress`, 'All results')}>
          <Loaded query={exams}>
            {(data) => (
              <Table rows={data.reportCards.slice(0, 3)} empty={<EmptyState title="No published results yet" />}
                columns={[
                  { header: 'Examination', cell: (c) => c.exam.name },
                  { header: 'Percentage', cell: (c) => `${Number(c.percentage)}%` },
                  { header: 'Grade', cell: (c) => <Badge tone={c.passed ? 'success' : 'warning'}>{c.grade}</Badge> },
                ]} />
            )}
          </Loaded>
        </Panel>
      </div>

      <Panel title="Latest messages" actions={more('/messages', 'All messages')}>
        <Loaded query={inbox}>
          {(data) => (
            <Table rows={data.items.slice(0, 5)} empty={<EmptyState title="No messages yet" />}
              columns={[
                { header: 'When', cell: (m) => formatDateTime(m.createdAt) },
                { header: 'Message', cell: (m) => <><strong>{m.subject ?? m.title}</strong><div>{m.body}</div></> },
              ]} />
          )}
        </Loaded>
      </Panel>
    </div>
  );
}

export function StudentDashboard() {
  const portal = useQuery({ queryKey: ['portal'], queryFn: () => api.get('/portal') });
  return (
    <Loaded query={portal}>
      {({ student }) =>
        student ? (
          <Records id={student.id} />
        ) : (
          <Panel><EmptyState title="No student record is linked to this account yet">Ask your class teacher or school Admin.</EmptyState></Panel>
        )
      }
    </Loaded>
  );
}
