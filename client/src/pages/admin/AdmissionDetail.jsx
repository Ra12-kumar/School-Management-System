import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ActivationLinks } from '../../components/ActivationLinks.jsx';
import { Documents } from '../../components/Documents.jsx';
import { useRefresh } from '../../components/ResourcePage.jsx';
import { SchemaForm } from '../../components/SchemaForm.jsx';
import { Badge, Button, Dialog, ErrorState, PageHeader, Panel, SkeletonLines } from '../../components/ui.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { useClasses, useSections, useYears } from '../../hooks/useOptions.js';
import { api } from '../../services/api.js';
import { formatDate, formatDateTime, labelOf } from '../../utils/format.js';
import { ADMISSION_TONE, admissionFields } from './Admissions.jsx';

const STEP_LABEL = { APPLICATION: 'Mark as application', VERIFICATION: 'Send for verification', APPROVED: 'Approve', REJECTED: 'Reject' };

export function Details({ items }) {
  return (
    <dl className="m-0 grid gap-x-6 p-4 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="border-line border-b py-2">
          <dt className="text-xs text-slate-500">{label}</dt>
          <dd className="m-0 text-sm">{value || 'Not given'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function AdmissionDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const refresh = useRefresh();
  const [dialog, setDialog] = useState(null);
  const [links, setLinks] = useState([]);
  const classes = useClasses();
  const years = useYears();
  const query = useQuery({ queryKey: ['admission', id], queryFn: () => api.get(`/admissions/${id}`) });
  const a = query.data;
  const sections = useSections({ classId: a?.classId }, Boolean(a));

  if (query.isLoading) return <SkeletonLines lines={8} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;

  const move = (status) => api.post(`/admissions/${id}/status`, { status }).then(() => { refresh(); toast('Status updated'); }, (e) => toast(e.message, 'error'));
  const editable = !['APPROVED', 'ENROLLED'].includes(a.status);
  const steps = a.allowedStatuses.filter((s) => s !== 'APPROVED' || user.roles.includes('admin'));

  return (
    <>
      <PageHeader title={a.studentName} description={`${a.applicationNo}${a.isReadmission ? ', readmission' : ''}`}
        actions={<div className="flex flex-wrap items-center gap-2">
          <Badge tone={ADMISSION_TONE[a.status]}>{labelOf(a.status)}</Badge>
          {editable && <Button variant="secondary" onClick={() => setDialog('edit')}>Edit</Button>}
          {steps.map((s) => <Button key={s} variant={s === 'REJECTED' ? 'danger' : 'primary'} onClick={() => move(s)}>{STEP_LABEL[s]}</Button>)}
          {a.status === 'APPROVED' && <Button onClick={() => setDialog('enroll')}>Enrol student</Button>}
          {a.studentId && <Link to={`/students/${a.studentId}`} className="text-accent underline">Open student profile</Link>}
        </div>} />
      <div className="grid items-start gap-4 xl:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-4">
          <Panel title="Application">
            <Details items={[
              ['Date of birth', formatDate(a.dateOfBirth)], ['Gender', labelOf(a.gender)], ['Applying for', a.schoolClass.name], ['Academic year', a.academicYear.name],
              ['Father', a.fatherName], ['Mother', a.motherName], ['Parent mobile', a.parentPhone], ['Parent email', a.parentEmail],
              ['Previous school', a.previousSchool], ['Previous class', a.previousClass], ['Address', a.address], ['Admission date', formatDate(a.admissionDate)],
            ]} />
          </Panel>
          <Documents documents={a.documents} uploadPath={`/documents/admissions/${id}`} manage review />
        </div>
        <Panel title="History">
          <ol className="m-0 list-none p-0">
            {a.events.map((e) => (
              <li key={e.id} className="border-line border-b px-4 py-2 text-sm last:border-0">
                <span className="text-navy font-medium">{labelOf(e.status)}</span>
                <span className="block text-xs text-slate-500">{e.actorName}, {formatDateTime(e.createdAt)}</span>
              </li>
            ))}
          </ol>
        </Panel>
      </div>

      <Dialog drawer open={dialog === 'edit'} onClose={() => setDialog(null)} title="Edit application">
        {dialog === 'edit' && <SchemaForm row={a} fields={admissionFields(classes.options, years.options)}
          onSubmit={async (values) => { await api.patch(`/admissions/${id}`, values); refresh(); setDialog(null); }} />}
      </Dialog>
      <Dialog drawer open={dialog === 'enroll'} onClose={() => setDialog(null)} title="Enrol student">
        {dialog === 'enroll' && <SchemaForm submitLabel="Enrol"
          fields={[
            { name: 'sectionId', label: 'Section', type: 'select', options: sections.options, required: true },
            { name: 'rollNo', label: 'Roll number', type: 'number', hint: 'Leave empty for the next free number' },
            { name: 'admissionDate', label: 'Admission date', type: 'date', required: true, defaultValue: new Date().toISOString().slice(0, 10) },
            { name: 'studentEmail', label: 'Student email', type: 'email', hint: 'Creates the student dashboard account' },
            { name: 'createParentAccount', label: 'Create a parent account using the parent email', type: 'checkbox', defaultValue: Boolean(a.parentEmail) },
          ]}
          onSubmit={async (values) => {
            const result = await api.post(`/admissions/${id}/enroll`, values);
            refresh();
            setDialog(null);
            setLinks(result.activations);
            toast('Student enrolled');
          }} />}
      </Dialog>
      <ActivationLinks links={links} onClose={() => setLinks([])} />
    </>
  );
}
