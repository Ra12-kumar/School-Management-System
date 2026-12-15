import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Button, controlClass, EmptyState, ErrorState, Panel, SkeletonLines, Table } from '../../components/ui.jsx';
import { ChartPanel, dayLabel, monthLabel } from '../../components/charts.jsx';
import { useToast } from '../../context/toast.jsx';
import { useClasses, useSections, useYears } from '../../hooks/useOptions.js';
import { api } from '../../services/api.js';
import { formatDate, formatMoney, labelOf, todayIso } from '../../utils/format.js';

function Figures({ items }) {
  return (
    <dl className="border-line bg-surface rounded-panel m-0 grid grid-cols-2 border sm:grid-cols-3 xl:grid-cols-6">
      {items.map(([label, value, note]) => (
        <div key={label} className="border-line -mr-px -mb-px border-r border-b px-4 py-3">
          <dt className="text-xs text-slate-500">{label}</dt>
          <dd className="text-navy m-0 text-xl font-semibold">{value}</dd>
          {note && <dd className="m-0 text-xs text-slate-500">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}

function AcademicReport({ filters }) {
  const toast = useToast();
  const params = { academicYearId: filters.academicYearId, classId: filters.classId };
  const query = useQuery({ queryKey: ['report', 'academic', params], queryFn: () => api.get('/analytics/reports/academic', params) });
  const download = (format) => api.download('/analytics/reports/academic/export', { ...params, format }).catch((e) => toast(e.message, 'error'));
  return (
    <Panel title="Academic report" description="Attendance and latest published results by section"
      actions={<div className="flex gap-2"><Button variant="secondary" onClick={() => download('xlsx')}>Excel</Button><Button variant="secondary" onClick={() => download('pdf')}>PDF</Button></div>}>
      {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
        <Table loading={query.isLoading} rows={query.data?.rows.map((r) => ({ ...r, id: `${r.className} ${r.section}` }))} empty={<EmptyState title="No sections yet" />} columns={[
          { header: 'Section', cell: (r) => r.id },
          { header: 'Students', cell: (r) => r.students },
          { header: 'Attendance', cell: (r) => (r.attendance == null ? 'Not recorded' : `${r.attendance}%`) },
          { header: 'Average marks', cell: (r) => (r.average == null ? 'No results' : `${r.average}%`) },
          { header: 'Passed', cell: (r) => (r.assessed ? `${r.passed} of ${r.assessed}` : '') },
        ]} />
      )}
    </Panel>
  );
}

export function Dashboard() {
  const [filters, setFilters] = useState({ date: todayIso(), academicYearId: '', classId: '', sectionId: '', paymentStatus: '' });
  const years = useYears();
  const classes = useClasses();
  const sections = useSections({ classId: filters.classId }, Boolean(filters.classId));
  const query = useQuery({ queryKey: ['dashboard', filters], queryFn: () => api.get('/analytics/dashboard', filters), placeholderData: keepPreviousData });
  const set = (name) => (e) => setFilters((f) => ({ ...f, [name]: e.target.value, ...(name === 'classId' && { sectionId: '' }) }));
  const select = (name, label, options, blank) => (
    <label className="text-navy flex flex-col gap-1 text-xs font-medium">
      {label}
      <select value={filters[name]} onChange={set(name)} className={`${controlClass} sm:w-44`}>
        <option value="">{blank}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );

  const data = query.data;
  return (
    <section aria-label="Dashboard" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-navy flex flex-col gap-1 text-xs font-medium">
          Date
          <input type="date" value={filters.date} max={todayIso()} onChange={set('date')} className={`${controlClass} sm:w-44`} />
        </label>
        {select('academicYearId', 'Academic year', years.options, 'Current year')}
        {select('classId', 'Class', classes.options, 'All classes')}
        {filters.classId && select('sectionId', 'Section', sections.options, 'All sections')}
        {data?.financeVisible && select('paymentStatus', 'Payment status', [{ value: 'PENDING', label: 'Any balance' }, { value: 'PARTIAL', label: 'Partly paid' }, { value: 'OVERDUE', label: 'Overdue' }], 'Any balance')}
      </div>

      {query.isLoading && <Panel><SkeletonLines lines={8} /></Panel>}
      {query.isError && <Panel><ErrorState error={query.error} onRetry={query.refetch} /></Panel>}
      {data && (
        <>
          <Figures items={[
            ['Students', data.cards.students],
            ['Teachers', data.cards.teachers],
            ['Working staff', data.cards.staff],
            ['Classes', data.cards.classes],
            ['Subjects', data.cards.subjects],
            ['Pending admissions', data.cards.pendingAdmissions],
            ['Attendance', data.attendanceToday.percentage == null ? 'Not taken' : `${data.attendanceToday.percentage}%`,
              `${data.attendanceToday.absent} absent of ${data.attendanceToday.marked} marked`],
            ...(data.financeVisible ? [
              ['Revenue in the month', formatMoney(data.cards.monthlyRevenue)],
              ['Revenue in the year', formatMoney(data.cards.annualRevenue)],
              ['Collected on fees', formatMoney(data.cards.collected), data.academicYear?.name],
              ['Pending fees', formatMoney(data.cards.pending)],
              ['Overdue', formatMoney(data.cards.overdue)],
            ] : []),
          ]} />

          <div className="grid items-start gap-4 lg:grid-cols-2">
            {data.financeVisible && (
              <>
                <ChartPanel title="Revenue by month" description="Money received less refunds, last 12 months" data={data.charts.revenueTrend} labelFormat={monthLabel} valueFormat={formatMoney} />
                <ChartPanel title="Fees by due month" description="Charged after discounts, and paid" data={data.charts.feeTrend} labelFormat={monthLabel} valueFormat={formatMoney}
                  series={[{ key: 'charged', name: 'Charged' }, { key: 'paid', name: 'Paid' }]} />
                <ChartPanel title="Pending fees by class" data={data.charts.pendingByClass} horizontal valueFormat={formatMoney} empty="Nothing is pending" />
              </>
            )}
            <ChartPanel title="Students by class" data={data.charts.classStudents} horizontal />
            <ChartPanel title="Teachers by subject" data={data.charts.subjectTeachers} horizontal empty="No teachers are assigned yet" />
            <ChartPanel title="Attendance" description="Present or late, last 30 days with a register" data={data.charts.attendanceTrend} type="line" labelFormat={dayLabel} valueFormat={(v) => `${v}%`} domain={[0, 100]} />
            <ChartPanel title="Admissions by month" data={data.charts.admissionTrend} labelFormat={monthLabel} />
            <ChartPanel title="Average marks by examination" description="Published results" data={data.charts.performanceTrend} valueFormat={(v) => `${v}%`} domain={[0, 100]} empty="No results are published" />
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            {data.financeVisible && (
              <>
                <Panel title="Pending payments" actions={<Link to="/fees" className="text-accent text-sm underline">Fees</Link>}>
                  <Table rows={data.tables.pendingPayments} empty={<EmptyState title="No payments match" />} columns={[
                    { header: 'Student', cell: (r) => <Link to={`/students/${r.id}/fees`} className="text-accent underline">{r.name}</Link> },
                    { header: 'Pending', cell: (r) => formatMoney(r.amount) },
                    { header: 'Oldest due', cell: (r) => formatDate(r.oldestDue) },
                  ]} />
                </Panel>
                <Panel title="Recent collections">
                  <Table rows={data.tables.recentCollections} empty={<EmptyState title="No payments recorded" />} columns={[
                    { header: 'Date', cell: (r) => formatDate(r.date) },
                    { header: 'Student', cell: (r) => r.name },
                    { header: 'Amount', cell: (r) => formatMoney(r.amount) },
                    { header: 'Method', cell: (r) => labelOf(r.method) },
                  ]} />
                </Panel>
              </>
            )}
            <Panel title="Recent admissions">
              <Table rows={data.tables.recentAdmissions} empty={<EmptyState title="No students yet" />} columns={[
                { header: 'Student', cell: (r) => <Link to={`/students/${r.id}`} className="text-accent underline">{r.name}</Link> },
                { header: 'Student ID', cell: (r) => r.code },
                { header: 'Admitted', cell: (r) => formatDate(r.date) },
              ]} />
            </Panel>
            <Panel title="Absent students" description={formatDate(data.date)}>
              <Table rows={data.tables.absentStudents} empty={<EmptyState title="Nobody is marked absent" />} columns={[
                { header: 'Student', cell: (r) => r.name },
                { header: 'Section', cell: (r) => r.section },
              ]} />
            </Panel>
            <Panel title="Coming examinations">
              <Table rows={data.tables.upcomingExams} empty={<EmptyState title="None scheduled" />} columns={[
                { header: 'Date', cell: (r) => formatDate(r.date) },
                { header: 'Paper', cell: (r) => `${r.exam}: ${r.subject}` },
                { header: 'Class', cell: (r) => r.className },
              ]} />
            </Panel>
            <Panel title="Coming events" actions={<Link to="/calendar" className="text-accent text-sm underline">Calendar</Link>}>
              <Table rows={data.tables.upcomingEvents} empty={<EmptyState title="None published" />} columns={[
                { header: 'Date', cell: (r) => formatDate(r.date) },
                { header: 'Event', cell: (r) => r.title },
                { header: 'Kind', cell: (r) => labelOf(r.type) },
              ]} />
            </Panel>
          </div>
          <AcademicReport filters={filters} />
        </>
      )}
    </section>
  );
}
