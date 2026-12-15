// A searchable, paginated list with create, edit and delete for one kind of record.
import { useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, controlClass, Dialog, EmptyState, ErrorState, PageHeader, Pagination, Panel, Table } from './ui.jsx';
import { ActivationLinks } from './ActivationLinks.jsx';
import { SchemaForm } from './SchemaForm.jsx';
import { useAuth } from '../context/auth.jsx';
import { useToast } from '../context/toast.jsx';
import { api } from '../services/api.js';

export function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries();
}

export function ResourcePage({
  title, description, endpoint, noun, columns, fields, permission, searchable, filters = [], rowActions, canDelete = true, toBody = (v) => v, header = true, actions,
}) {
  const { can } = useAuth();
  const manage = !permission || can(permission);
  const toast = useToast();
  const refresh = useRefresh();
  const [state, setState] = useState({ page: 1, search: '' });
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [links, setLinks] = useState([]);

  const query = useQuery({ queryKey: ['resource', endpoint, state], queryFn: () => api.get(endpoint, state), placeholderData: keepPreviousData });

  const save = async (values) => {
    const row = editing === 'new' ? null : editing;
    const result = row ? await api.patch(`${endpoint}/${row.id}`, toBody(values, row)) : await api.post(endpoint, toBody(values, null));
    refresh();
    setEditing(null);
    toast(`${noun} saved`);
    if (result?.activation) setLinks([result.activation]);
  };
  const remove = async () => {
    try {
      await api.delete(`${endpoint}/${deleting.id}`);
      refresh();
      toast(`${noun} deleted`);
    } catch (error) {
      toast(error.message, 'error');
    }
    setDeleting(null);
  };

  const allColumns = manage
    ? [...columns, {
        header: 'Actions',
        cell: (row) => (
          <div className="flex flex-wrap gap-x-3">
            {fields && <Button variant="quiet" className="px-0" onClick={() => setEditing(row)}>Edit</Button>}
            {rowActions?.(row, { refresh, toast, setLinks })}
            {canDelete && <Button variant="quiet" className="text-danger px-0" onClick={() => setDeleting(row)}>Delete</Button>}
          </div>
        ),
      }]
    : columns;

  const buttons = (
    <div className="flex flex-wrap gap-2">
      {actions}
      {manage && fields && <Button onClick={() => setEditing('new')}>Add {noun.toLowerCase()}</Button>}
    </div>
  );

  return (
    <>
      {header ? <PageHeader title={title} description={description} actions={buttons} /> : <div className="mb-3 flex justify-end">{buttons}</div>}
      <Panel>
        {(searchable || filters.length > 0) && (
          <div className="border-line flex flex-wrap gap-3 border-b p-3">
            {searchable && (
              <input type="search" aria-label={`Search ${title}`} placeholder="Search" value={state.search}
                onChange={(e) => setState((s) => ({ ...s, search: e.target.value, page: 1 }))} className={`${controlClass} sm:w-64`} />
            )}
            {filters.map((f) => (
              <select key={f.name} aria-label={f.label} value={state[f.name] ?? ''} onChange={(e) => setState((s) => ({ ...s, [f.name]: e.target.value, page: 1 }))} className={`${controlClass} sm:w-48`}>
                <option value="">{f.label}: all</option>
                {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ))}
          </div>
        )}
        {query.isError ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : (
          <>
            <Table loading={query.isLoading} rows={query.data?.items} columns={allColumns}
              empty={<EmptyState title={`No ${title.toLowerCase()} yet`}>{manage && fields ? `Use "Add ${noun.toLowerCase()}" to create the first one.` : undefined}</EmptyState>} />
            {query.data && <Pagination {...query.data} onPage={(page) => setState((s) => ({ ...s, page }))} />}
          </>
        )}
      </Panel>

      <Dialog drawer open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? `Add ${noun.toLowerCase()}` : `Edit ${noun.toLowerCase()}`}>
        {editing && <SchemaForm key={editing.id ?? 'new'} fields={fields} row={editing === 'new' ? null : editing} onSubmit={save} />}
      </Dialog>
      <Dialog open={Boolean(deleting)} onClose={() => setDeleting(null)} title={`Delete ${noun.toLowerCase()}`}>
        <p className="mt-0 text-sm">This cannot be undone. Records that are in use cannot be deleted.</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleting(null)}>Cancel</Button>
          <Button variant="danger" onClick={remove}>Delete</Button>
        </div>
      </Dialog>
      <ActivationLinks links={links} onClose={() => setLinks([])} />
    </>
  );
}

export function Tabs({ tabs }) {
  const [active, setActive] = useState(0);
  return (
    <>
      <div role="tablist" className="border-line mb-4 flex flex-wrap gap-1 border-b">
        {tabs.map((t, i) => (
          <button key={t.label} type="button" role="tab" aria-selected={i === active} onClick={() => setActive(i)}
            className={`cursor-pointer border-b-2 px-3 py-2 text-sm ${i === active ? 'border-accent text-navy font-semibold' : 'border-transparent'}`}>
            {t.label}
          </button>
        ))}
      </div>
      {/* Keyed so that each tab gets its own list state and data. */}
      <div key={tabs[active].label}>{tabs[active].content}</div>
    </>
  );
}
