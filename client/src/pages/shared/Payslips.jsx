import { useQuery } from '@tanstack/react-query';
import { Badge, Button, EmptyState, ErrorState, PageHeader, Panel, Table } from '../../components/ui.jsx';
import { useToast } from '../../context/toast.jsx';
import { api } from '../../services/api.js';
import { formatMoney, labelOf } from '../../utils/format.js';

export function Payslips() {
  const toast = useToast();
  const query = useQuery({ queryKey: ['payslips'], queryFn: () => api.get('/payroll/slips/mine') });
  return (
    <>
      <PageHeader title="My salary slips" description="Slips appear here once they are approved" />
      <Panel>
        {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
          <Table loading={query.isLoading} rows={query.data?.items} empty={<EmptyState title="No salary slips yet" />}
            columns={[
              { header: 'Month', cell: (s) => s.month },
              { header: 'Net salary', cell: (s) => formatMoney(s.net) },
              { header: 'Status', cell: (s) => <Badge tone={s.status === 'PAID' ? 'success' : 'neutral'}>{labelOf(s.status)}</Badge> },
              {
                header: 'Download',
                cell: (s) => (
                  <Button variant="quiet" className="px-0" onClick={() => api.download(`/payroll/slips/${s.id}/pdf`, null, `salary-${s.month}.pdf`).catch((e) => toast(e.message, 'error'))}>
                    PDF
                  </Button>
                ),
              },
            ]} />
        )}
      </Panel>
    </>
  );
}
