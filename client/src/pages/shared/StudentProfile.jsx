import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { Documents } from '../../components/Documents.jsx';
import { Photograph } from '../../components/Photograph.jsx';
import { PrivateDetails } from '../../components/PrivateDetails.jsx';
import { useRefresh } from '../../components/ResourcePage.jsx';
import { SchemaForm } from '../../components/SchemaForm.jsx';
import { Badge, Button, Dialog, ErrorState, PageHeader, Panel, SkeletonLines, Table } from '../../components/ui.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useSections, useYears } from '../../hooks/useOptions.js';
import { api } from '../../services/api.js';
import { formatDate, labelOf } from '../../utils/format.js';
import { Details } from '../admin/AdmissionDetail.jsx';
import { GENDERS } from '../admin/Admissions.jsx';

export function StudentProfile() {
  const { id } = useParams();
  const { can } = useAuth();
  const manage = can('students.manage');
  const refresh = useRefresh();
  const [dialog, setDialog] = useState(null);
  const query = useQuery({ queryKey: ['student', id], queryFn: () => api.get(`/students/${id}`) });
  const years = useYears();
  const sections = useSections();

  if (query.isLoading) return <SkeletonLines lines={8} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const s = query.data;
  const active = s.status === 'ACTIVE';
  const done = async (promise) => {
    await promise;
    refresh();
    setDialog(null);
  };

  const forms = {
    edit: { title: 'Edit personal details', row: s, submit: (v) => api.patch(`/students/${id}`, v), fields: [
      { name: 'fullName', label: 'Full name', required: true }, { name: 'dateOfBirth', label: 'Date of birth', type: 'date', required: true },
      { name: 'gender', label: 'Gender', type: 'select', options: GENDERS, required: true }, { name: 'address', label: 'Address', type: 'textarea' }] },
    placement: { title: 'Class and section', submit: (v) => api.put(`/students/${id}/placement`, v), fields: [
      { name: 'academicYearId', label: 'Academic year', type: 'select', options: years.options, required: true },
      { name: 'sectionId', label: 'Class and section', type: 'select', options: sections.options, required: true },
      { name: 'rollNo', label: 'Roll number', type: 'number', hint: 'Leave empty for the next free number' }] },
    guardian: { title: 'Add or update a guardian', submit: (v) => api.put(`/students/${id}/guardians`, v), fields: [
      { name: 'relation', label: 'Relation', type: 'select', required: true, options: ['FATHER', 'MOTHER', 'GUARDIAN'].map((v) => ({ value: v, label: labelOf(v) })) },
      { name: 'fullName', label: 'Full name', required: true }, { name: 'phone', label: 'Mobile', type: 'tel' }, { name: 'email', label: 'Email', type: 'email' },
      { name: 'isPrimary', label: 'Primary contact', type: 'checkbox' }] },
    leave: { title: 'Record that the student is leaving', submit: (v) => api.post(`/students/${id}/leave`, v), fields: [
      { name: 'status', label: 'Reason type', type: 'select', required: true, options: [{ value: 'TRANSFERRED', label: 'Transferred' }, { value: 'WITHDRAWN', label: 'Withdrawn' }] },
      { name: 'note', label: 'Note', type: 'textarea', required: true }] },
  };
  const form = forms[dialog];

  return (
    <>
      <Photograph documents={s.documents} name={s.fullName} />
      <PageHeader title={s.fullName} description={`${s.studentCode}, admission ${s.admissionNo}`}
        actions={<div className="flex flex-wrap items-center gap-2">
          <Badge tone={active ? 'success' : 'neutral'}>{labelOf(s.status)}</Badge>
          {['fee_structures.manage', 'fees.collect', 'fees.reports', 'self.read', 'children.read'].some(can) && (
            <Link to={`/students/${id}/fees`} className="text-accent text-sm underline">Fees and receipts</Link>
          )}
          <Link to={`/students/${id}/progress`} className="text-accent text-sm underline">Attendance and results</Link>
          {manage && <>
            <Button variant="secondary" onClick={() => setDialog('edit')}>Edit</Button>
            {active && <Button variant="secondary" onClick={() => setDialog('placement')}>Change section</Button>}
            {active && <Button variant="danger" onClick={() => setDialog('leave')}>Transfer or withdraw</Button>}
          </>}
        </div>} />
      <div className="flex flex-col gap-4">
        <PrivateDetails studentId={id} name={s.fullName} documents={s.documents} />
        <Panel title="Personal">
          <Details items={[['Date of birth', formatDate(s.dateOfBirth)], ['Gender', labelOf(s.gender)], ['Admission date', formatDate(s.admissionDate)], ['Address', s.address],
            ['Previous school', s.previousSchool], ['Sign in account', s.hasAccount ? 'Active' : 'Not created']]} />
        </Panel>
        <Panel title="Academic history" description="One record per academic year">
          <Table rows={s.enrollments} columns={[
            { header: 'Year', cell: (e) => e.academicYear.name }, { header: 'Class', cell: (e) => e.schoolClass.name }, { header: 'Section', cell: (e) => e.section.name },
            { header: 'Roll', cell: (e) => e.rollNo }, { header: 'Status', cell: (e) => labelOf(e.status) }]} />
        </Panel>
        <Panel title="Parents and guardians" actions={manage && <Button variant="secondary" onClick={() => setDialog('guardian')}>Add or update</Button>}>
          <Table rows={s.studentGuardians} columns={[
            { header: 'Relation', cell: (g) => labelOf(g.relation) }, { header: 'Name', cell: (g) => g.fullName }, { header: 'Mobile', cell: (g) => g.phone },
            { header: 'Email', cell: (g) => g.email }, { header: 'Primary', cell: (g) => (g.isPrimary ? 'Yes' : '') }]} />
          {s.parents.length > 0 && <p className="border-line m-0 border-t px-4 py-2 text-sm">Portal accounts: {s.parents.map((p) => `${p.fullName} (${p.email})`).join(', ')}</p>}
        </Panel>
        {(manage || s.documents.length > 0) && <Documents documents={s.documents} uploadPath={`/students/${id}/documents`} manage={manage} review={manage} />}
      </div>
      <Dialog drawer open={Boolean(form)} onClose={() => setDialog(null)} title={form?.title ?? ''}>
        {form && <SchemaForm key={dialog} fields={form.fields} row={form.row} onSubmit={(v) => done(form.submit(v))} />}
      </Dialog>
    </>
  );
}
