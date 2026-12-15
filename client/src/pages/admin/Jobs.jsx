import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Badge, Button, EmptyState, ErrorState, PageHeader, Pagination, Panel, Table } from '../../components/ui.jsx';
import { useRefresh } from '../../components/ResourcePage.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { api } from '../../services/api.js';
import { formatDateTime, labelOf } from '../../utils/format.js';

const summary = (result) => Object.entries(result ?? {}).map(([k, v]) => `${labelOf(k)}: ${v}`).join(', ');

export function Jobs() {
  const { can } = useAuth();
  const toast = useToast();
  const refresh = useRefresh();
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState('');
  const query = useQuery({ queryKey: ['jobs', page], queryFn: () => api.get('/jobs', { page }), placeholderData: keepPreviousData });
  const title = (name) => query.data?.jobs.find((j) => j.name === name)?.title ?? name;
  const run = async (job) => {
    setBusy(job.name);
    try {
      const result = await api.post(`/jobs/${job.name}/run`);
      toast(result.failed ? `${job.title} failed. See the history.` : `${job.title} finished`, result.failed ? 'error' : undefined);
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
    setBusy('');
  };
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  return (
    <>
      <PageHeader title="Scheduled jobs" description="Work the system does by itself, in Indian Standard Time" />
      <div className="flex flex-col gap-4">
        <Panel title="Jobs">
          <Table loading={query.isLoading} rows={query.data?.jobs} rowKey="name" columns={[
            { header: 'Job', cell: (j) => j.title },
            { header: 'Schedule', cell: (j) => <code className="text-xs">{j.cron}</code> },
            ...(can('school.update') ? [{ header: 'Actions', cell: (j) => <Button variant="secondary" busy={busy === j.name} onClick={() => run(j)}>Run now</Button> }] : []),
          ]} />
        </Panel>
        <Panel title="History">
          <Table loading={query.isLoading} rows={query.data?.items} empty={<EmptyState title="Nothing has run yet">The background worker records each run here.</EmptyState>}
            columns={[
              { header: 'Started', cell: (r) => formatDateTime(r.startedAt) },
              { header: 'Job', cell: (r) => title(r.job) },
              { header: 'Outcome', cell: (r) => <Badge tone={r.status === 'SUCCEEDED' ? 'success' : r.status === 'FAILED' ? 'warning' : 'neutral'}>{labelOf(r.status)}</Badge> },
              { header: 'Attempts', cell: (r) => r.attempts },
              { header: 'Result', cell: (r) => r.error ?? summary(r.result) },
            ]} />
          {query.data && <Pagination {...query.data} onPage={setPage} />}
        </Panel>
      </div>
    </>
  );
}
