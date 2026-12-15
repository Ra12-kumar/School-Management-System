import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, EmptyState, ErrorState, PageHeader, Panel, Table } from '../../components/ui.jsx';
import { FormDialog, filled } from '../../components/FormDialog.jsx';
import { useRefresh } from '../../components/ResourcePage.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { useOptions } from '../../hooks/useOptions.js';
import { api } from '../../services/api.js';
import { formatDate } from '../../utils/format.js';

// Teachers choose from their assignments; the office chooses from every section and subject.
function useTargets(office) {
  const portal = useQuery({ queryKey: ['portal'], queryFn: () => api.get('/portal'), enabled: !office });
  const sections = useOptions('/academics/sections', (s) => `${s.schoolClass.name} ${s.name}`, { enabled: office });
  const subjects = useOptions('/academics/subjects', (s) => s.name, { enabled: office });
  if (office) return { sections: sections.options, subjects: subjects.options };
  const assignments = portal.data?.assignments ?? [];
  const unique = (list) => [...new Map(list.map((o) => [o.value, o])).values()];
  return {
    sections: unique(assignments.map((a) => ({ value: a.sectionId, label: `${a.section.schoolClass.name} ${a.section.name}` }))),
    subjects: unique(assignments.filter((a) => a.subject).map((a) => ({ value: a.subjectId, label: a.subject.name }))),
  };
}

export function Homework() {
  const { can } = useAuth();
  const toast = useToast();
  const refresh = useRefresh();
  const manage = can('homework.manage');
  const [adding, setAdding] = useState(false);
  const targets = useTargets(can('academics.manage'));
  const query = useQuery({ queryKey: ['homework'], queryFn: () => api.get('/homework') });
  const remove = async (row) => {
    try {
      await api.delete(`/homework/${row.id}`);
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  return (
    <>
      <PageHeader title="Homework" description="Work set for each section" actions={manage && <Button onClick={() => setAdding(true)}>Set homework</Button>} />
      <Panel>
        {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
          <Table loading={query.isLoading} rows={query.data?.items} empty={<EmptyState title="No homework set" />}
            columns={[
              { header: 'Due', cell: (h) => formatDate(h.dueDate) },
              { header: 'Section', cell: (h) => h.sectionName },
              { header: 'Subject', cell: (h) => h.subjectName },
              { header: 'Work', cell: (h) => <><strong>{h.title}</strong>{h.details && <div>{h.details}</div>}</> },
              ...(manage ? [{ header: 'Actions', cell: (h) => <Button variant="quiet" className="text-danger px-0" onClick={() => remove(h)}>Delete</Button> }] : []),
            ]} />
        )}
      </Panel>
      <FormDialog open={adding} onClose={() => setAdding(false)} title="Set homework"
        fields={[
          { name: 'sectionId', label: 'Section', type: 'select', options: targets.sections, required: true },
          { name: 'subjectId', label: 'Subject', type: 'select', options: targets.subjects, required: true },
          { name: 'title', label: 'Title', required: true },
          { name: 'details', label: 'Details', type: 'textarea' },
          { name: 'dueDate', label: 'Due date', type: 'date', required: true },
        ]}
        onSubmit={async (values) => {
          await api.post('/homework', filled(values));
          setAdding(false);
          toast('Homework set');
          refresh();
        }} />
    </>
  );
}
