import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { Badge, Button, EmptyState, ErrorState, FormError, PageHeader, Panel, SkeletonLines, Table } from '../../components/ui.jsx';
import { FormDialog, filled } from '../../components/FormDialog.jsx';
import { useRefresh } from '../../components/ResourcePage.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { useClasses, useOptions, useYears } from '../../hooks/useOptions.js';
import { api } from '../../services/api.js';
import { formatDate } from '../../utils/format.js';

const published = (exam) => <Badge tone={exam.publishedAt ? 'success' : 'warning'}>{exam.publishedAt ? 'Results published' : 'Not published'}</Badge>;

export function Exams() {
  const { can } = useAuth();
  const manage = can('exams.manage');
  const navigate = useNavigate();
  const years = useYears();
  const [adding, setAdding] = useState(false);
  const query = useQuery({ queryKey: ['exams'], queryFn: () => api.get('/exams') });
  return (
    <>
      <PageHeader title="Examinations" description="Papers, marks and report cards"
        actions={manage && <Button onClick={() => setAdding(true)}>Add examination</Button>} />
      <Panel>
        {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
          <Table loading={query.isLoading} rows={query.data?.items} empty={<EmptyState title="No examinations yet" />}
            columns={[
              { header: 'Examination', cell: (e) => <Link to={`/exams/${e.id}`} className="text-accent underline">{e.name}</Link> },
              { header: 'Year', cell: (e) => e.academicYear.name },
              { header: 'Papers', cell: (e) => e._count.subjects },
              { header: 'Results', cell: published },
            ]} />
        )}
      </Panel>
      <FormDialog open={adding} onClose={() => setAdding(false)} title="Add examination"
        fields={[
          { name: 'name', label: 'Name', required: true },
          { name: 'academicYearId', label: 'Academic year', type: 'select', options: years.options, required: true },
          { name: 'passPercent', label: 'Pass percentage per subject', type: 'number', defaultValue: 33, required: true },
        ]}
        onSubmit={async (values) => {
          const made = await api.post('/exams', values);
          navigate(`/exams/${made.id}`);
        }} />
    </>
  );
}

function Papers({ exam }) {
  const toast = useToast();
  const refresh = useRefresh();
  const classes = useClasses();
  const [adding, setAdding] = useState(false);
  const [classId, setClassId] = useState('');
  const subjects = useOptions('/academics/class-subjects', () => '', { params: { classId }, enabled: Boolean(classId) });
  const remove = async (paper) => {
    try {
      await api.delete(`/exams/${exam.id}/subjects/${paper.id}`);
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  return (
    <Panel title="Papers" actions={!exam.publishedAt && (
      <div className="flex gap-2">
        <select aria-label="Class for the new paper" value={classId} onChange={(e) => setClassId(e.target.value)} className="border-line-strong bg-field rounded-control border px-2 text-sm">
          <option value="">Choose class</option>
          {classes.options.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <Button variant="secondary" disabled={!classId} onClick={() => setAdding(true)}>Add paper</Button>
      </div>
    )}>
      <Table rows={exam.subjects} empty={<EmptyState title="No papers yet">Choose a class, then add each paper.</EmptyState>}
        columns={[
          { header: 'Date', cell: (p) => `${formatDate(p.date)}${p.startTime ? `, ${p.startTime}` : ''}` },
          { header: 'Class', cell: (p) => p.schoolClass.name },
          { header: 'Subject', cell: (p) => p.subject.name },
          { header: 'Maximum', cell: (p) => Number(p.maxMarks) },
          { header: 'Actions', cell: (p) => !exam.publishedAt && <Button variant="quiet" className="text-danger px-0" onClick={() => remove(p)}>Remove</Button> },
        ]} />
      <FormDialog open={adding} onClose={() => setAdding(false)} title="Add paper"
        fields={[
          { name: 'subjectId', label: 'Subject', type: 'select', required: true, options: subjects.rows.map((r) => ({ value: r.subjectId, label: r.subject.name })) },
          { name: 'date', label: 'Date', type: 'date', required: true },
          { name: 'startTime', label: 'Start time', type: 'time' },
          { name: 'maxMarks', label: 'Maximum marks', type: 'number', required: true },
        ]}
        onSubmit={async (values) => {
          await api.post(`/exams/${exam.id}/subjects`, { classId, ...filled(values) });
          setAdding(false);
          toast('Paper added');
          refresh();
        }} />
    </Panel>
  );
}

export function ExamDetail() {
  const { id } = useParams();
  const { can } = useAuth();
  const manage = can('exams.manage');
  const toast = useToast();
  const refresh = useRefresh();
  const exam = useQuery({ queryKey: ['exams', id], queryFn: () => api.get(`/exams/${id}`) });
  const sheets = useQuery({ queryKey: ['exams', id, 'sheets'], queryFn: () => api.get(`/exams/${id}/sheets`) });
  const results = useQuery({ queryKey: ['exams', id, 'results'], queryFn: () => api.get(`/exams/${id}/results`), enabled: Boolean(exam.data?.publishedAt) });
  if (exam.isLoading) return <SkeletonLines lines={8} />;
  if (exam.isError) return <ErrorState error={exam.error} onRetry={exam.refetch} />;
  const data = exam.data;

  const act = async (path, message) => {
    try {
      await api.post(path);
      toast(message);
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  };

  return (
    <>
      <PageHeader title={data.name} description={data.academicYear.name}
        actions={<div className="flex items-center gap-2">
          {published(data)}
          {manage && (data.publishedAt
            ? <Button variant="secondary" onClick={() => act(`/exams/${id}/withdraw`, 'Results withdrawn')}>Withdraw results</Button>
            : <Button onClick={() => act(`/exams/${id}/publish`, 'Results published')}>Publish results</Button>)}
        </div>} />
      <div className="flex flex-col gap-4">
        {manage && <Papers exam={data} />}
        <Panel title="Mark sheets" description="Each sheet must be submitted before results can be published">
          <Table loading={sheets.isLoading} rows={sheets.data?.items.map((s) => ({ ...s, id: `${s.paperId}-${s.sectionId}` }))}
            empty={<EmptyState title="No mark sheets for you">Sheets appear for the subjects and sections assigned to you.</EmptyState>}
            columns={[
              { header: 'Section', cell: (s) => s.sectionName },
              { header: 'Subject', cell: (s) => s.subjectName },
              { header: 'Paper date', cell: (s) => formatDate(s.date) },
              { header: 'State', cell: (s) => <Badge tone={s.submitted ? 'success' : 'warning'}>{s.submitted ? 'Submitted' : 'Open'}</Badge> },
              { header: 'Actions', cell: (s) => <Link to={`/exams/${id}/sheets/${s.paperId}/${s.sectionId}`} className="text-accent underline">Open sheet</Link> },
            ]} />
        </Panel>
        {data.publishedAt && (
          <Panel title="Results">
            <Table loading={results.isLoading} rows={results.data?.items} empty={<EmptyState title="No report cards" />}
              columns={[
                { header: 'Student', cell: (r) => <Link to={`/students/${r.studentId}/progress`} className="text-accent underline">{r.studentName}</Link> },
                { header: 'Total', cell: (r) => `${Number(r.total)} of ${Number(r.maxTotal)}` },
                { header: 'Percentage', cell: (r) => `${Number(r.percentage)}%` },
                { header: 'Grade', cell: (r) => <Badge tone={r.passed ? 'success' : 'warning'}>{r.grade}</Badge> },
              ]} />
          </Panel>
        )}
      </div>
    </>
  );
}

const cellInput = 'border-line-strong bg-field rounded-control border px-2 py-1 text-sm';

function SheetForm({ data, base }) {
  const { can } = useAuth();
  const toast = useToast();
  const refresh = useRefresh();
  const [rows, setRows] = useState(() => Object.fromEntries(data.students.map((s) => [s.id, { marks: s.marks == null ? '' : String(Number(s.marks)), absent: s.absent, remark: s.remark ?? '' }])));
  const [error, setError] = useState('');
  const locked = data.published || (data.submitted && !can('exams.manage'));
  const set = (id, patch) => setRows((r) => ({ ...r, [id]: { ...r[id], ...patch } }));
  // Untouched students are not sent.
  const entries = data.students
    .map((s) => ({ studentId: s.id, ...rows[s.id] }))
    .filter((e) => e.absent || e.marks !== '')
    .map((e) => ({ ...e, marks: e.absent ? null : e.marks }));

  const run = async (action, message) => {
    setError('');
    try {
      await action();
      toast(message);
      refresh();
    } catch (err) {
      setError(Object.values(err.details ?? {})[0] ?? err.message);
    }
  };
  const save = () => api.put(base, { entries });

  return (
    <>
      <Table rows={data.students} empty={<EmptyState title="No students are enrolled in this section" />}
        columns={[
          { header: 'Roll', cell: (s) => s.rollNo },
          { header: 'Student', cell: (s) => s.fullName },
          { header: `Marks out of ${Number(data.maxMarks)}`, cell: (s) => <input type="number" min="0" max={Number(data.maxMarks)} step="0.5" aria-label={`Marks of ${s.fullName}`} disabled={locked || rows[s.id].absent} value={rows[s.id].marks} onChange={(e) => set(s.id, { marks: e.target.value })} className={`${cellInput} w-24`} /> },
          { header: 'Absent', cell: (s) => <input type="checkbox" aria-label={`${s.fullName} was absent`} disabled={locked} checked={rows[s.id].absent} onChange={(e) => set(s.id, { absent: e.target.checked, marks: '' })} /> },
          { header: 'Remark', cell: (s) => <input aria-label={`Remark for ${s.fullName}`} disabled={locked} value={rows[s.id].remark} maxLength={300} onChange={(e) => set(s.id, { remark: e.target.value })} className={`${cellInput} w-full min-w-40`} /> },
        ]} />
      <div className="border-line flex flex-col items-start gap-3 border-t p-4">
        <FormError message={error} />
        <div className="flex flex-wrap gap-2">
          {!locked && <Button variant="secondary" disabled={!entries.length} onClick={() => run(save, 'Marks saved')}>Save</Button>}
          {!locked && !data.submitted && <Button disabled={!entries.length} onClick={() => run(async () => { await save(); await api.post(`${base}/submit`); }, 'Marks submitted')}>Save and submit</Button>}
          {data.submitted && !data.published && can('exams.manage') && <Button variant="secondary" onClick={() => run(() => api.post(`${base}/reopen`), 'Sheet reopened')}>Reopen for the teacher</Button>}
        </div>
        {locked && <p className="m-0 text-sm">{data.published ? 'Results are published.' : 'Submitted. Ask the exam office to reopen it for changes.'}</p>}
      </div>
    </>
  );
}

export function MarkSheet() {
  const { id, paperId, sectionId } = useParams();
  const base = `/exams/sheets/${paperId}/${sectionId}`;
  const query = useQuery({ queryKey: ['sheet', paperId, sectionId], queryFn: () => api.get(base) });
  if (query.isLoading) return <SkeletonLines lines={8} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const data = query.data;
  return (
    <>
      <PageHeader title={`${data.subject}, ${data.section}`} description={data.exam}
        actions={<Link to={`/exams/${id}`} className="text-accent text-sm underline">Back to the examination</Link>} />
      <Panel><SheetForm key={query.dataUpdatedAt} data={data} base={base} /></Panel>
    </>
  );
}
