import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { Badge, Button, controlClass, Dialog, EmptyState, ErrorState, PageHeader, Pagination, Panel, Table } from '../../components/ui.jsx';
import { SchemaForm } from '../../components/SchemaForm.jsx';
import { useRefresh } from '../../components/ResourcePage.jsx';
import { useToast } from '../../context/toast.jsx';
import { useClasses, useYears } from '../../hooks/useOptions.js';
import { api } from '../../services/api.js';
import { formatDateTime, labelOf } from '../../utils/format.js';

export const ADMISSION_TONE = { ENROLLED: 'success', APPROVED: 'success', REJECTED: 'neutral', INQUIRY: 'warning', APPLICATION: 'warning', VERIFICATION: 'warning' };
const STATUSES = Object.keys(ADMISSION_TONE).map((v) => ({ value: v, label: labelOf(v) }));
export const GENDERS = ['MALE', 'FEMALE', 'OTHER'].map((v) => ({ value: v, label: labelOf(v) }));

export const admissionFields = (classes, years) => [
  { name: 'studentName', label: 'Student full name', required: true },
  { name: 'dateOfBirth', label: 'Date of birth', type: 'date', required: true },
  { name: 'gender', label: 'Gender', type: 'select', options: GENDERS, required: true },
  { name: 'fatherName', label: 'Father name' },
  { name: 'motherName', label: 'Mother name' },
  { name: 'parentPhone', label: 'Parent mobile', type: 'tel', required: true },
  { name: 'parentEmail', label: 'Parent email', type: 'email' },
  { name: 'address', label: 'Address', type: 'textarea' },
  { name: 'previousSchool', label: 'Previous school' },
  { name: 'previousClass', label: 'Previous class' },
  { name: 'classId', label: 'Applying for class', type: 'select', options: classes, required: true },
  { name: 'academicYearId', label: 'Academic year', type: 'select', options: years, required: true },
];

export function Admissions() {
  const [filters, setFilters] = useState({ page: 1, search: '', status: '', classId: '' });
  const [adding, setAdding] = useState(false);
  const classes = useClasses();
  const years = useYears();
  const navigate = useNavigate();
  const toast = useToast();
  const refresh = useRefresh();
  const set = (patch) => setFilters((f) => ({ ...f, page: 1, ...patch }));
  const query = useQuery({ queryKey: ['admissions', filters], queryFn: () => api.get('/admissions', filters), placeholderData: keepPreviousData });
  const download = (format) => api.download('/admissions/export', { ...filters, page: '', format }).catch((e) => toast(e.message, 'error'));

  return (
    <>
      <PageHeader title="Admissions" description="Inquiries and applications through to enrolment"
        actions={<div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => download('xlsx')}>Excel</Button>
          <Button variant="secondary" onClick={() => download('pdf')}>PDF</Button>
          <Button onClick={() => setAdding(true)}>New inquiry</Button>
        </div>} />
      <Panel>
        <div className="border-line flex flex-wrap gap-3 border-b p-3">
          <input type="search" aria-label="Search admissions" placeholder="Name, number or phone" value={filters.search} onChange={(e) => set({ search: e.target.value })} className={`${controlClass} sm:w-64`} />
          <select aria-label="Status" value={filters.status} onChange={(e) => set({ status: e.target.value })} className={`${controlClass} sm:w-44`}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <select aria-label="Class" value={filters.classId} onChange={(e) => set({ classId: e.target.value })} className={`${controlClass} sm:w-44`}>
            <option value="">All classes</option>
            {classes.options.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
        {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
          <>
            <Table loading={query.isLoading} rows={query.data?.items}
              empty={<EmptyState title="No applications found">Create the academic year and classes first, then record an inquiry.</EmptyState>}
              columns={[
                { header: 'Application', cell: (a) => <Link to={`/admissions/${a.id}`} className="text-accent underline">{a.applicationNo}</Link> },
                { header: 'Student', cell: (a) => a.studentName },
                { header: 'Class', cell: (a) => a.schoolClass.name },
                { header: 'Status', cell: (a) => <Badge tone={ADMISSION_TONE[a.status]}>{labelOf(a.status)}</Badge> },
                { header: 'Parent mobile', cell: (a) => a.parentPhone },
                { header: 'Received', cell: (a) => formatDateTime(a.createdAt) },
              ]} />
            {query.data && <Pagination {...query.data} onPage={(page) => setFilters((f) => ({ ...f, page }))} />}
          </>
        )}
      </Panel>
      <Dialog drawer open={adding} onClose={() => setAdding(false)} title="New inquiry">
        {adding && <SchemaForm fields={admissionFields(classes.options, years.options)} submitLabel="Save inquiry"
          onSubmit={async (values) => {
            const created = await api.post('/admissions', values);
            refresh();
            navigate(`/admissions/${created.id}`);
          }} />}
      </Dialog>
    </>
  );
}
