import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { ClassEnrolment } from '../../components/ClassEnrolment.jsx';
import { useRefresh } from '../../components/ResourcePage.jsx';
import { SchemaForm } from '../../components/SchemaForm.jsx';
import { Badge, Button, controlClass, Dialog, EmptyState, ErrorState, PageHeader, Pagination, Panel, Table } from '../../components/ui.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { useClasses, useSections, useYears } from '../../hooks/useOptions.js';
import { api } from '../../services/api.js';
import { labelOf } from '../../utils/format.js';

export function Students() {
  const { can, user } = useAuth();
  const manage = can('students.manage');
  const [params] = useSearchParams();
  const [filters, setFilters] = useState({ page: 1, search: params.get('search') ?? '', classId: '', sectionId: '', academicYearId: '', status: '' });
  const [selected, setSelected] = useState([]);
  const [promoting, setPromoting] = useState(false);
  const toast = useToast();
  const refresh = useRefresh();
  const classes = useClasses();
  const years = useYears();
  const sections = useSections();
  const set = (patch) => {
    setSelected([]);
    setFilters((f) => ({ ...f, page: 1, ...patch }));
  };
  const query = useQuery({ queryKey: ['students', filters], queryFn: () => api.get('/students', { ...filters, pageSize: 50 }), placeholderData: keepPreviousData });
  const download = (format) => api.download('/students/export', { ...filters, page: '', format }).catch((e) => toast(e.message, 'error'));
  const assignRolls = () =>
    api.post('/students/roll-numbers', { sectionId: filters.sectionId, academicYearId: filters.academicYearId })
      .then((r) => { refresh(); toast(`${r.count} roll numbers assigned`); }, (e) => toast(e.message, 'error'));

  const select = (name, label, options) => (
    <select aria-label={label} value={filters[name]} onChange={(e) => set({ [name]: e.target.value, ...(name === 'classId' && { sectionId: '' }) })} className={`${controlClass} sm:w-44`}>
      <option value="">{label}: all</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <>
      <PageHeader title="Students" description={manage ? 'Profiles, class placement and promotion' : 'Students you have access to'}
        actions={<div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => download('xlsx')}>Excel</Button>
          <Button variant="secondary" onClick={() => download('pdf')}>PDF</Button>
          {manage && filters.sectionId && filters.academicYearId && <Button variant="secondary" onClick={assignRolls}>Number by name</Button>}
          {manage && selected.length > 0 && <Button onClick={() => setPromoting(true)}>Promote {selected.length}</Button>}
        </div>} />
      {user.roles.includes('teacher') && <ClassEnrolment explain listLink={false} />}
      <Panel>
        <div className="border-line flex flex-wrap gap-3 border-b p-3">
          <input type="search" aria-label="Search students" placeholder="Name or ID" value={filters.search} onChange={(e) => set({ search: e.target.value })} className={`${controlClass} sm:w-56`} />
          {select('academicYearId', 'Year', years.options)}
          {select('classId', 'Class', classes.options)}
          {select('sectionId', 'Section', sections.rows.filter((s) => !filters.classId || s.classId === filters.classId).map((s) => ({ value: s.id, label: `${s.schoolClass.name} ${s.name}` })))}
          {select('status', 'Status', ['ACTIVE', 'TRANSFERRED', 'WITHDRAWN', 'PASSED_OUT'].map((v) => ({ value: v, label: labelOf(v) })))}
        </div>
        {manage && !filters.academicYearId && <p className="border-line m-0 border-b px-4 py-2 text-xs text-slate-500">Choose a year to select students for promotion.</p>}
        {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
          <>
            <Table loading={query.isLoading} rows={query.data?.items} empty={<EmptyState title="No students found">Students appear here after enrolment from Admissions.</EmptyState>}
              columns={[
                ...(manage && filters.academicYearId ? [{ header: 'Select', cell: (s) => <input type="checkbox" aria-label={`Select ${s.fullName}`} checked={selected.includes(s.id)} onChange={() => toggle(s.id)} /> }] : []),
                { header: 'Student', cell: (s) => <><Link to={`/students/${s.id}`} className="text-accent block font-medium underline">{s.fullName}</Link><span className="block text-xs text-slate-500">{s.studentCode}, {s.admissionNo}</span></> },
                { header: 'Class', cell: (s) => (s.enrollment ? `${s.enrollment.schoolClass.name} ${s.enrollment.section.name}` : '') },
                { header: 'Roll', cell: (s) => s.enrollment?.rollNo },
                { header: 'Year', cell: (s) => s.enrollment?.academicYear.name },
                { header: 'Status', cell: (s) => <Badge tone={s.status === 'ACTIVE' ? 'success' : 'neutral'}>{labelOf(s.status)}</Badge> },
              ]} />
            {query.data && <Pagination {...query.data} onPage={(page) => setFilters((f) => ({ ...f, page }))} />}
          </>
        )}
      </Panel>
      <Dialog open={promoting} onClose={() => setPromoting(false)} title={`Promote ${selected.length} students`}>
        {promoting && <SchemaForm submitLabel="Apply"
          fields={[
            { name: 'outcome', label: 'Result', type: 'select', required: true, defaultValue: 'PROMOTED', options: [{ value: 'PROMOTED', label: 'Promote' }, { value: 'DETAINED', label: 'Repeat the class' }, { value: 'PASSED_OUT', label: 'Passed out of school' }] },
            { name: 'toYearId', label: 'Into academic year', type: 'select', options: years.options, required: true },
            { name: 'toSectionId', label: 'Into class and section', type: 'select', options: sections.options, hint: 'Not needed for passed out students' },
          ]}
          onSubmit={async ({ toSectionId, ...values }) => {
            const result = await api.post('/students/promote', { ...values, fromYearId: filters.academicYearId, studentIds: selected, ...(toSectionId && { toSectionId }) });
            refresh();
            setSelected([]);
            setPromoting(false);
            toast(`${result.count} students updated. Earlier year records are kept.`);
          }} />}
      </Dialog>
    </>
  );
}
