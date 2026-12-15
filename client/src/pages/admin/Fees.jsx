import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { X } from '@phosphor-icons/react';
import { Badge, Button, controlClass, Dialog, EmptyState, ErrorState, Field, FormError, PageHeader, Pagination, Panel, SkeletonLines, Table, TextField } from '../../components/ui.jsx';
import { ResourcePage, Tabs, useRefresh } from '../../components/ResourcePage.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { useClasses, useOptions, useYears } from '../../hooks/useOptions.js';
import { api } from '../../services/api.js';
import { formatDate, formatMoney, labelOf } from '../../utils/format.js';

const FREQUENCIES = ['MONTHLY', 'QUARTERLY', 'YEARLY', 'ONCE', 'ADMISSION'].map((v) => ({ value: v, label: labelOf(v) }));
const blankItem = () => ({ uid: crypto.randomUUID(), categoryId: '', amount: '', frequency: 'MONTHLY', firstDueDate: '' });

function Select({ label, value, onChange, options, ...props }) {
  return (
    <Field label={label}>
      {(a11y) => (
        <select {...a11y} {...props} value={value} onChange={(e) => onChange(e.target.value)} className={controlClass}>
          <option value="">Choose</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </Field>
  );
}

function StructureForm({ onDone }) {
  const years = useYears();
  const classes = useClasses();
  const categories = useOptions('/fees/categories', (c) => c.name);
  const [head, setHead] = useState({ name: '', academicYearId: '', classId: '', lateFee: '0', graceDays: '0' });
  const [items, setItems] = useState([blankItem()]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (value) => setHead((h) => ({ ...h, [key]: value }));
  const setItem = (uid, key, value) => setItems((list) => list.map((i) => (i.uid === uid ? { ...i, [key]: value } : i)));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/fees/structures', { ...head, items: items.map(({ uid, ...item }) => item) });
      onDone();
    } catch (err) {
      setError(Object.values(err.details ?? {})[0] ?? err.message);
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <FormError message={error} />
      {!categories.loading && categories.options.length === 0 && (
        <FormError message="There are no fee categories yet. Close this, add one in the Categories tab, then add the structure." />
      )}
      <TextField required label="Name" value={head.name} onChange={(e) => set('name')(e.target.value)} />
      <Select required label="Academic year" value={head.academicYearId} onChange={set('academicYearId')} options={years.options} />
      <Select required label="Class" value={head.classId} onChange={set('classId')} options={classes.options} />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Late fee" type="number" step="0.01" value={head.lateFee} onChange={(e) => set('lateFee')(e.target.value)} />
        <TextField label="Grace days" type="number" value={head.graceDays} onChange={(e) => set('graceDays')(e.target.value)} />
      </div>
      {items.map((item, index) => (
        <fieldset key={item.uid} className="border-line rounded-panel m-0 flex flex-col gap-3 border p-3">
          <legend className="text-navy px-1 text-sm font-semibold">Fee item {index + 1}</legend>
          <Select required label="Category" value={item.categoryId} onChange={(v) => setItem(item.uid, 'categoryId', v)} options={categories.options} />
          <TextField required label="Amount" type="number" step="0.01" value={item.amount} onChange={(e) => setItem(item.uid, 'amount', e.target.value)} />
          <Select required label="How often" value={item.frequency} onChange={(v) => setItem(item.uid, 'frequency', v)} options={FREQUENCIES} />
          <TextField required label="First due date" type="date" value={item.firstDueDate} onChange={(e) => setItem(item.uid, 'firstDueDate', e.target.value)} />
          {items.length > 1 && (
            <Button variant="quiet" className="text-danger self-start px-0" onClick={() => setItems((l) => l.filter((i) => i.uid !== item.uid))}>
              <X size={14} /> Remove item
            </Button>
          )}
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy}>Save structure</Button>
        <Button variant="secondary" onClick={() => setItems((l) => [...l, blankItem()])}>Add fee item</Button>
      </div>
    </form>
  );
}

function Structures() {
  const { can } = useAuth();
  const manage = can('fee_structures.manage');
  const toast = useToast();
  const refresh = useRefresh();
  const [adding, setAdding] = useState(false);
  const query = useQuery({ queryKey: ['fee-structures'], queryFn: () => api.get('/fees/structures') });
  const act = async (promise, message) => {
    try {
      const result = await promise;
      toast(message(result));
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  };

  return (
    <>
      {manage && (
        <div className="mb-3 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => act(api.post('/fees/late-fees/run'), (r) => `${r.added} late fees added`)}>Apply late fees now</Button>
          <Button onClick={() => setAdding(true)}>Add fee structure</Button>
        </div>
      )}
      <Panel>
        {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
          <Table loading={query.isLoading} rows={query.data?.items}
            empty={<EmptyState title="No fee structures yet">Add fee categories first, then a structure for each class.</EmptyState>}
            columns={[
              { header: 'Structure', cell: (s) => s.name },
              { header: 'Class', cell: (s) => `${s.schoolClass.name}, ${s.academicYear.name}` },
              {
                header: 'Items',
                cell: (s) => (
                  <ul className="m-0 list-none p-0">
                    {s.items.map((i) => <li key={i.id}>{i.category.name}: {formatMoney(i.amount)}, {labelOf(i.frequency).toLowerCase()} from {formatDate(i.firstDueDate)}</li>)}
                  </ul>
                ),
              },
              { header: 'Late fee', cell: (s) => `${formatMoney(s.lateFee)} after ${s.graceDays} days` },
              { header: 'State', cell: (s) => <Badge tone={s.status === 'ACTIVE' ? 'success' : 'neutral'}>{labelOf(s.status)}</Badge> },
              ...(manage ? [{
                header: 'Actions',
                cell: (s) => (
                  <div className="flex flex-wrap gap-x-3">
                    {s.status === 'ACTIVE' && (
                      <Button variant="quiet" className="px-0" onClick={() => act(api.post(`/fees/structures/${s.id}/assign`), (r) => `New charges: ${r.charges}. Students in the class: ${r.students}.`)}>
                        Charge the class
                      </Button>
                    )}
                    <Button variant="quiet" className="px-0"
                      onClick={() => act(api.patch(`/fees/structures/${s.id}`, { status: s.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE' }), () => 'Structure updated')}>
                      {s.status === 'ACTIVE' ? 'Archive' : 'Restore'}
                    </Button>
                  </div>
                ),
              }] : []),
            ]} />
        )}
      </Panel>
      <Dialog drawer open={adding} onClose={() => setAdding(false)} title="Add fee structure">
        {adding && <StructureForm onDone={() => { setAdding(false); toast('Fee structure saved'); refresh(); }} />}
      </Dialog>
    </>
  );
}

function List({ endpoint, columns, filter, exportName, empty, footer }) {
  const [state, setState] = useState({ page: 1 });
  const toast = useToast();
  const query = useQuery({ queryKey: ['fees', endpoint, state], queryFn: () => api.get(endpoint, state), placeholderData: keepPreviousData });
  const download = (format) =>
    api.download(`${endpoint}/export`, { ...state, page: '', format }, `${exportName}.${format}`).catch((e) => toast(e.message, 'error'));
  return (
    <Panel>
      <div className="border-line flex flex-wrap items-center justify-between gap-3 border-b p-3">
        {filter(state, (patch) => setState((s) => ({ ...s, ...patch, page: 1 })))}
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => download('xlsx')}>Excel</Button>
          <Button variant="secondary" onClick={() => download('pdf')}>PDF</Button>
        </div>
      </div>
      {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
        <>
          {query.data && footer?.(query.data)}
          <Table loading={query.isLoading} rows={query.data?.items} columns={columns} empty={<EmptyState title={empty} />} />
          {query.data && <Pagination {...query.data} onPage={(page) => setState((s) => ({ ...s, page }))} />}
        </>
      )}
    </Panel>
  );
}

const studentLink = (id, name) => <Link to={`/students/${id}/fees`} className="text-accent underline">{name}</Link>;

function Outstanding() {
  const classes = useClasses();
  const { can } = useAuth();
  const toast = useToast();
  const remind = async () => {
    try {
      const { queued } = await api.post('/notifications/fee-reminders', {});
      toast(queued ? `Reminders created: ${queued}` : 'No new reminders. Overdue families were already reminded today or none are overdue.');
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  return (
    <List endpoint="/fees/outstanding" exportName="outstanding-fees" empty="Nothing is outstanding"
      footer={(data) => <p className="border-line m-0 border-b px-4 py-2 text-sm">Total pending: <strong>{formatMoney(data.totalPending)}</strong>
        {(can('fees.collect') || can('notifications.manage')) && <Button variant="secondary" className="ml-4" onClick={remind}>Send overdue reminders</Button>}</p>}
      filter={(state, set) => (
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="Class" value={state.classId ?? ''} onChange={(e) => set({ classId: e.target.value })} className={`${controlClass} sm:w-48`}>
            <option value="">All classes</option>
            {classes.options.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={state.overdueOnly === 'true'} onChange={(e) => set({ overdueOnly: e.target.checked ? 'true' : '' })} />
            Overdue only
          </label>
        </div>
      )}
      columns={[
        { header: 'Student', cell: (r) => studentLink(r.id, r.studentName) },
        { header: 'Student ID', cell: (r) => r.studentCode },
        { header: 'Pending', cell: (r) => formatMoney(r.pending) },
        { header: 'Overdue', cell: (r) => formatMoney(r.overdue) },
        { header: 'Oldest due', cell: (r) => formatDate(r.oldestDue) },
      ]} />
  );
}

function Payments() {
  return (
    <List endpoint="/fees/payments" exportName="fee-payments" empty="No payments found"
      filter={(state, set) => (
        <div className="flex flex-wrap gap-3">
          <label className="flex items-center gap-2 text-sm">From <input type="date" value={state.from ?? ''} onChange={(e) => set({ from: e.target.value })} className={controlClass} /></label>
          <label className="flex items-center gap-2 text-sm">To <input type="date" value={state.to ?? ''} onChange={(e) => set({ to: e.target.value })} className={controlClass} /></label>
        </div>
      )}
      columns={[
        { header: 'Receipt', cell: (p) => p.receiptNo },
        { header: 'Paid on', cell: (p) => formatDate(p.paidOn) },
        { header: 'Student', cell: (p) => studentLink(p.studentId, p.studentName) },
        { header: 'Method', cell: (p) => labelOf(p.method) },
        { header: 'Amount', cell: (p) => formatMoney(p.amount) },
        { header: 'Refunded', cell: (p) => formatMoney(p.refunded) },
        { header: 'Status', cell: (p) => <Badge tone={p.status === 'SUCCEEDED' ? 'success' : 'warning'}>{p.status === 'SUCCEEDED' ? 'Received' : 'Reversed'}</Badge> },
        { header: 'Reconciled', cell: (p) => (p.reconciledAt ? 'Yes' : 'No') },
      ]} />
  );
}

function Summary() {
  const query = useQuery({ queryKey: ['fees', 'summary'], queryFn: () => api.get('/fees/summary') });
  if (query.isLoading) return <SkeletonLines lines={8} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const d = query.data;
  const figures = [
    ['Collected this month', d.collectedThisMonth], ['Collected this year', d.collectedThisYear],
    ['Charged', d.totals.assigned], ['Pending', d.totals.pending], ['Overdue', d.totals.overdue],
  ];
  return (
    <div className="flex flex-col gap-4">
      <dl className="border-line bg-surface rounded-panel m-0 flex flex-wrap border">
        {figures.map(([label, value]) => (
          <div key={label} className="border-line min-w-44 flex-1 border-r px-4 py-3 last:border-r-0">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="text-navy m-0 text-xl font-semibold tabular-nums">{formatMoney(value)}</dd>
          </div>
        ))}
      </dl>
      <Panel title="By class">
        <Table rows={d.byClass} rowKey="className" empty={<EmptyState title="No charges yet" />}
          columns={[
            { header: 'Class', cell: (r) => r.className },
            { header: 'Due after discounts', cell: (r) => formatMoney(r.due) },
            { header: 'Paid', cell: (r) => formatMoney(r.paid) },
            { header: 'Pending', cell: (r) => formatMoney(r.pending) },
          ]} />
      </Panel>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Collected by month">
          <Table rows={d.monthly} rowKey="month" empty={<EmptyState title="Nothing collected yet" />}
            columns={[{ header: 'Month', cell: (r) => r.month }, { header: 'Collected', cell: (r) => formatMoney(r.collected) }]} />
        </Panel>
        <Panel title="Collected by method">
          <Table rows={d.byMethod} rowKey="method" empty={<EmptyState title="Nothing collected yet" />}
            columns={[{ header: 'Method', cell: (r) => labelOf(r.method) }, { header: 'Collected', cell: (r) => formatMoney(r.collected) }]} />
        </Panel>
      </div>
    </div>
  );
}

export function Fees() {
  const { can } = useAuth();
  const reports = can('fees.reports');
  const tabs = [
    reports && { label: 'Summary', content: <Summary /> },
    reports && { label: 'Outstanding', content: <Outstanding /> },
    (reports || can('fees.collect')) && { label: 'Payments', content: <Payments /> },
    { label: 'Structures', content: <Structures /> },
    {
      label: 'Categories',
      content: (
        <ResourcePage header={false} title="Fee categories" noun="Category" endpoint="/fees/categories" permission="fee_structures.manage"
          fields={[{ name: 'name', label: 'Name', required: true }, { name: 'description', label: 'Description' }]}
          columns={[{ header: 'Name', cell: (c) => c.name }, { header: 'Description', cell: (c) => c.description }]} />
      ),
    },
  ].filter(Boolean);

  return (
    <>
      <PageHeader title="Fees" description="Price list, money received and what is still owed" />
      <Tabs tabs={tabs} />
    </>
  );
}
