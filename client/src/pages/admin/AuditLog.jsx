import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { controlClass, EmptyState, ErrorState, PageHeader, Pagination, Panel, Table } from '../../components/ui.jsx';
import { api } from '../../services/api.js';
import { formatDateTime, labelOf } from '../../utils/format.js';

const GROUPS = [['', 'All activity'], ['auth.', 'Sign in and security'], ['user.', 'User accounts'], ['role.', 'Roles'], ['school.', 'School']];

export function AuditLog() {
  const [filters, setFilters] = useState({ action: '', from: '', to: '', page: 1 });
  const set = (patch) => setFilters((f) => ({ ...f, page: 1, ...patch }));
  const query = useQuery({
    queryKey: ['audit', filters],
    queryFn: () =>
      api.get('/audit-logs', {
        action: filters.action,
        page: filters.page,
        // Date inputs are local days; send the exact instants they start and end.
        from: filters.from && new Date(`${filters.from}T00:00:00`).toISOString(),
        to: filters.to && new Date(`${filters.to}T23:59:59.999`).toISOString(),
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader title="Audit log" description="A permanent record of security and administration changes in your school" />
      <Panel>
        <div className="border-line flex flex-wrap gap-3 border-b p-3">
          <select aria-label="Activity type" value={filters.action} onChange={(e) => set({ action: e.target.value })} className={`${controlClass} sm:w-56`}>
            {GROUPS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm">
            From <input type="date" value={filters.from} onChange={(e) => set({ from: e.target.value })} className={controlClass} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            To <input type="date" value={filters.to} onChange={(e) => set({ to: e.target.value })} className={controlClass} />
          </label>
        </div>
        {query.isError ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : (
          <>
            <Table
              loading={query.isLoading}
              rows={query.data?.items}
              empty={<EmptyState title="No matching activity">Try a wider date range or a different activity type.</EmptyState>}
              columns={[
                { header: 'When', cell: (l) => <span className="whitespace-nowrap">{formatDateTime(l.createdAt)}</span> },
                { header: 'Who', cell: (l) => l.actorName ?? 'System' },
                { header: 'What', cell: (l) => labelOf(l.action) },
                { header: 'Details', cell: (l) => <span className="text-xs break-all text-slate-500">{Object.keys(l.metadata).length ? JSON.stringify(l.metadata) : ''}</span> },
                { header: 'Address', cell: (l) => l.ipAddress ?? '' },
              ]}
            />
            {query.data && <Pagination {...query.data} onPage={(page) => setFilters((f) => ({ ...f, page }))} />}
          </>
        )}
      </Panel>
    </>
  );
}
