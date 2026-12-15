import { lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ClassEnrolment } from '../../components/ClassEnrolment.jsx';
import { StudentDashboard } from './StudentDashboard.jsx';
import { EmptyState, ErrorState, PageHeader, Panel, SkeletonLines, Table } from '../../components/ui.jsx';
import { useAuth } from '../../context/auth.jsx';
import { api } from '../../services/api.js';
import { formatDateTime, labelOf } from '../../utils/format.js';

// Loaded only for those who see it, because the chart library is large.
const Dashboard = lazy(() => import('./Dashboard.jsx').then((m) => ({ default: m.Dashboard })));

function UsersByRole() {
  const query = useQuery({ queryKey: ['users', 'overview'], queryFn: () => api.get('/school/overview') });
  return (
    <Panel title="Accounts by role" description="Invited and active accounts">
      {query.isLoading && <SkeletonLines lines={5} />}
      {query.isError && <ErrorState error={query.error} onRetry={query.refetch} />}
      {query.data && (
        <dl className="m-0">
          {query.data.usersByRole.filter((r) => r.key !== 'parent').map((r) => (
            <div key={r.key} className="border-line flex justify-between border-b px-4 py-2.5 last:border-0">
              <dt>{r.name}</dt>
              <dd className="text-navy m-0 font-semibold tabular-nums">{r.total}</dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  );
}

function RecentActivity() {
  const query = useQuery({ queryKey: ['audit', 'recent'], queryFn: () => api.get('/audit-logs', { pageSize: 8 }) });
  return (
    <Panel title="Recent activity" actions={<Link to="/audit-log" className="text-accent text-sm underline">Full audit log</Link>}>
      {query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <Table
          loading={query.isLoading}
          rows={query.data?.items}
          empty={<EmptyState title="No activity yet" />}
          columns={[
            { header: 'When', cell: (l) => formatDateTime(l.createdAt) },
            { header: 'Who', cell: (l) => l.actorName ?? 'System' },
            { header: 'What', cell: (l) => labelOf(l.action) },
          ]}
        />
      )}
    </Panel>
  );
}

function MyRecords() {
  const query = useQuery({ queryKey: ['portal'], queryFn: () => api.get('/portal') });
  if (query.isLoading) return <SkeletonLines lines={4} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const { student, children, assignments } = query.data;
  const people = student ? [student] : (children ?? []);

  return (
    <div className="flex flex-col gap-4">
      {assignments && (
        <Panel title="My classes this year">
          <Table rows={assignments} empty={<EmptyState title="No classes assigned yet">Your Admin assigns classes and subjects.</EmptyState>}
            columns={[
              { header: 'Class', cell: (a) => `${a.section.schoolClass.name} ${a.section.name}` },
              { header: 'Role', cell: (a) => (a.isClassTeacher ? 'Class teacher' : a.subject?.name) },
            ]} />
        </Panel>
      )}
      {(query.data.children !== undefined || query.data.student !== undefined) && (
        <Panel title={children ? 'My children' : 'My record'}>
          <Table rows={people} empty={<EmptyState title="No student record is linked to this account yet">Ask your school Admin to link it.</EmptyState>}
            columns={[
              { header: 'Name', cell: (s) => <Link to={`/students/${s.id}`} className="text-accent underline">{s.fullName}</Link> },
              { header: 'Student ID', cell: (s) => s.studentCode },
            ]} />
        </Panel>
      )}
      {!assignments && query.data.children === undefined && query.data.student === undefined && (
        <Panel><EmptyState title="Your assigned areas are listed in the menu" /></Panel>
      )}
    </div>
  );
}

export function Overview() {
  const { user, can } = useAuth();
  const admin = can('users.read') || can('audit.read');
  const student = user.roles.includes('student') && !can('students.read');

  return (
    <>
      <PageHeader title={`Welcome, ${user.fullName}`} description={user.school.name} />
      {can('analytics.read') && (
        <div className="mb-4">
          <Suspense fallback={<SkeletonLines lines={8} />}>
            <Dashboard />
          </Suspense>
        </div>
      )}
      {user.roles.includes('teacher') && <ClassEnrolment />}
      {admin ? (
        <div className="grid items-start gap-4 xl:grid-cols-[18rem_1fr]">
          {can('users.read') && <UsersByRole />}
          {can('audit.read') && <RecentActivity />}
        </div>
      ) : (
        !can('analytics.read') && (student ? <StudentDashboard /> : <MyRecords />)
      )}
    </>
  );
}
