// A class teacher's admission section: enrol a student and see who is in their class.
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ClassEnrolment } from '../../components/ClassEnrolment.jsx';
import { EmptyState, ErrorState, PageHeader, Pagination, Panel, SkeletonLines, Table } from '../../components/ui.jsx';
import { api } from '../../services/api.js';
import { formatDate } from '../../utils/format.js';

function ClassList({ section }) {
  const [page, setPage] = useState(1);
  const filters = { sectionId: section.id, academicYearId: section.academicYearId, status: 'ACTIVE', page, pageSize: 50 };
  const query = useQuery({ queryKey: ['students', filters], queryFn: () => api.get('/students', filters), placeholderData: keepPreviousData });

  return (
    <Panel title={`Students in ${section.name}`} description={section.yearName}>
      {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
        <>
          <Table loading={query.isLoading} rows={query.data?.items} empty={<EmptyState title="No students yet">Use "+ Enroll Student" to admit the first one.</EmptyState>}
            columns={[
              { header: 'Student', cell: (s) => <Link to={`/students/${s.id}`} className="text-accent underline">{s.fullName}</Link> },
              { header: 'Student ID', cell: (s) => s.studentCode },
              { header: 'Admission no', cell: (s) => s.admissionNo },
              { header: 'Roll', cell: (s) => s.enrollment?.rollNo },
              { header: 'Admitted', cell: (s) => formatDate(s.admissionDate) },
            ]} />
          {query.data && <Pagination {...query.data} onPage={setPage} />}
        </>
      )}
    </Panel>
  );
}

export function ClassAdmissions() {
  const query = useQuery({ queryKey: ['class-enrolment', 'classes'], queryFn: () => api.get('/class-enrolment/classes') });

  return (
    <>
      <PageHeader title="Admission" description="Enroll students into your own class" />
      {query.isLoading && <SkeletonLines lines={6} />}
      {query.isError && <ErrorState error={query.error} onRetry={query.refetch} />}
      {query.data?.items.length === 0 && (
        <Panel>
          <EmptyState title="No class is assigned to you yet">Ask your school Admin to assign you as class teacher of a section for the current year.</EmptyState>
        </Panel>
      )}
      <ClassEnrolment />
      <div className="flex flex-col gap-4">
        {query.data?.items.map((section) => <ClassList key={section.id} section={section} />)}
      </div>
    </>
  );
}
