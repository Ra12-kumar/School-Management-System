import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { Badge, Button, controlClass, EmptyState, ErrorState, PageHeader, Panel, SkeletonLines, Table } from '../../components/ui.jsx';
import { FormDialog, filled } from '../../components/FormDialog.jsx';
import { useRefresh } from '../../components/ResourcePage.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { api } from '../../services/api.js';
import { formatDate, formatDateTime, labelOf } from '../../utils/format.js';

const useSection = (key, path, params) => useQuery({ queryKey: [key, path, params], queryFn: () => api.get(path, params) });

function Loaded({ query, children }) {
  if (query.isLoading) return <SkeletonLines />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  return children(query.data);
}

function RemarkForm({ studentId }) {
  const [text, setText] = useState('');
  const toast = useToast();
  const refresh = useRefresh();
  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/performance/students/${studentId}/remarks`, { text });
      setText('');
      toast('Remark added');
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  return (
    <form onSubmit={submit} className="border-line flex flex-wrap items-end gap-3 border-t p-4">
      <label className="text-navy flex min-w-64 flex-1 flex-col gap-1 text-sm font-medium">
        New remark
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={1000} className={controlClass} />
      </label>
      <Button type="submit" disabled={!text.trim()}>Add remark</Button>
    </form>
  );
}

function SendReport({ studentId }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const refresh = useRefresh();
  return (
    <>
      <Button onClick={() => setOpen(true)}>Send report to parents</Button>
      <FormDialog open={open} onClose={() => setOpen(false)} title="Report to parents" submitLabel="Send"
        fields={[
          { name: 'subject', label: 'Subject' },
          { name: 'remarks', label: 'Remarks', type: 'textarea', required: true },
          { name: 'improvement', label: 'What to improve', type: 'textarea' },
        ]}
        onSubmit={async (values) => {
          const { queued } = await api.post(`/notifications/progress-reports/${studentId}`, filled(values));
          setOpen(false);
          toast(queued ? `Report created. Messages: ${queued}` : 'No parent or student account is linked, so nothing was sent');
          refresh();
        }}>
        <p className="mt-0 text-sm">Attendance and the latest published marks are added automatically.</p>
      </FormDialog>
    </>
  );
}

export function StudentProgress() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const student = useSection('students', `/students/${id}`);
  const performance = useSection('performance', `/performance/students/${id}`);
  const attendance = useSection('attendance', `/attendance/students/${id}`);
  const exams = useSection('exams', `/exams/students/${id}`);
  const homework = useSection('homework', '/homework', { studentId: id });
  const canRemark = ['marks.enter', 'attendance.mark', 'students.manage'].some(can);
  const download = (card) => api.download(`/exams/report-cards/${card.id}/pdf`, null, 'report-card.pdf').catch((e) => toast(e.message, 'error'));

  return (
    <>
      <PageHeader title={student.data ? `Progress: ${student.data.fullName}` : 'Progress'} description={student.data?.studentCode}
        actions={(
          <div className="flex flex-wrap items-center gap-3">
            <Link to={`/students/${id}`} className="text-accent text-sm underline">Student record</Link>
            {['notifications.manage', 'marks.enter', 'attendance.mark'].some(can) && <SendReport studentId={id} />}
          </div>
        )} />
      <div className="flex flex-col gap-4">
        <Panel title="Attendance">
          <Loaded query={attendance}>
            {({ summary, records }) => (
              <>
                <p className="border-line m-0 border-b px-4 py-3 text-sm">
                  {summary.days
                    ? <><strong className="text-navy text-lg">{summary.percentage}%</strong> . School days: {summary.days}. {summary.present} present, {summary.late} late, {summary.absent} absent.</>
                    : 'No registers have been taken yet.'}
                </p>
                <Table rows={records.slice(0, 15)} empty={<span />} columns={[
                  { header: 'Date', cell: (r) => formatDate(r.date) },
                  { header: 'Status', cell: (r) => <Badge tone={r.status === 'PRESENT' ? 'success' : 'warning'}>{labelOf(r.status)}</Badge> },
                  { header: 'Corrections', cell: (r) => r.corrections?.map((c) => <div key={c.id} className="text-xs">{labelOf(c.fromStatus)} to {labelOf(c.toStatus)} by {c.changedByName}: {c.reason}</div>) },
                ]} />
              </>
            )}
          </Loaded>
        </Panel>

        <Panel title="Coming examinations">
          <Loaded query={exams}>
            {(data) => (
              <Table rows={data.upcoming} empty={<EmptyState title="No papers scheduled" />} columns={[
                { header: 'Examination', cell: (p) => p.exam },
                { header: 'Subject', cell: (p) => p.subject },
                { header: 'Date', cell: (p) => `${formatDate(p.date)}${p.startTime ? `, ${p.startTime}` : ''}` },
                { header: 'Seat', cell: (p) => (p.seat ? `${p.seat.room}, bench ${p.seat.bench}, seat ${p.seat.seat}` : 'Not announced') },
              ]} />
            )}
          </Loaded>
        </Panel>

        <Panel title="Report cards">
          <Loaded query={exams}>
            {(data) => (
              <Table rows={data.reportCards} empty={<EmptyState title="No published results yet" />} columns={[
                { header: 'Examination', cell: (c) => `${c.exam.name}, ${c.exam.academicYear.name}` },
                { header: 'Subjects', cell: (c) => c.lines.map((l) => <div key={l.subject}>{l.subject}: {l.absent ? 'absent' : `${l.marks} of ${l.max}`}{l.remark ? `. ${l.remark}` : ''}</div>) },
                { header: 'Percentage', cell: (c) => `${Number(c.percentage)}%` },
                { header: 'Grade', cell: (c) => <Badge tone={c.passed ? 'success' : 'warning'}>{c.grade}</Badge> },
                { header: 'Report', cell: (c) => <Button variant="quiet" className="px-0" onClick={() => download(c)}>PDF</Button> },
              ]} />
            )}
          </Loaded>
        </Panel>

        <Panel title="Homework">
          <Loaded query={homework}>
            {(data) => (
              <Table rows={data.items} empty={<EmptyState title="No homework set" />} columns={[
                { header: 'Due', cell: (h) => formatDate(h.dueDate) },
                { header: 'Subject', cell: (h) => h.subjectName },
                { header: 'Work', cell: (h) => <><strong>{h.title}</strong>{h.details && <div>{h.details}</div>}</> },
              ]} />
            )}
          </Loaded>
        </Panel>

        <Panel title="Teacher remarks">
          <Loaded query={performance}>
            {(data) => (
              <Table rows={data.remarks} empty={<EmptyState title="No remarks yet" />} columns={[
                { header: 'When', cell: (r) => formatDateTime(r.createdAt) },
                { header: 'From', cell: (r) => r.authorName },
                { header: 'Remark', cell: (r) => r.text },
              ]} />
            )}
          </Loaded>
          {canRemark && <RemarkForm studentId={id} />}
        </Panel>
      </div>
    </>
  );
}
