import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { X } from '@phosphor-icons/react';
import { Badge, Button, controlClass, Dialog, EmptyState, ErrorState, FormError, PageHeader, Pagination, Panel, Table, TextField } from '../../components/ui.jsx';
import { filled, FormDialog } from '../../components/FormDialog.jsx';
import { Tabs, useRefresh } from '../../components/ResourcePage.jsx';
import { useToast } from '../../context/toast.jsx';
import { api } from '../../services/api.js';
import { formatMoney, labelOf } from '../../utils/format.js';

const TONE = { DRAFT: 'warning', APPROVED: 'neutral', PAID: 'success' };
const thisMonth = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
const blank = () => ({ uid: crypto.randomUUID(), name: '', kind: 'ALLOWANCE', amount: '' });

function SalaryForm({ employee, onDone }) {
  const [basic, setBasic] = useState(employee.structure?.basic ?? '');
  const [rows, setRows] = useState(() => employee.structure?.components.map((c) => ({ uid: c.id, name: c.name, kind: c.kind, amount: c.amount })) ?? []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const change = (uid, key, value) => setRows((l) => l.map((r) => (r.uid === uid ? { ...r, [key]: value } : r)));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.put(`/payroll/structures/${employee.employeeType}/${employee.id}`, { basic, components: rows.map(({ uid, ...r }) => r) });
      onDone();
    } catch (err) {
      setError(Object.values(err.details ?? {})[0] ?? err.message);
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <FormError message={error} />
      <TextField label="Basic salary per month" type="number" step="0.01" value={basic} onChange={(e) => setBasic(e.target.value)} />
      {rows.map((r) => (
        <div key={r.uid} className="border-line flex items-end gap-2 border-b pb-3">
          <TextField label="Component" value={r.name} onChange={(e) => change(r.uid, 'name', e.target.value)} />
          <label className="text-navy flex flex-col gap-1 text-sm font-medium">
            Type
            <select value={r.kind} onChange={(e) => change(r.uid, 'kind', e.target.value)} className={controlClass}>
              <option value="ALLOWANCE">Allowance</option>
              <option value="DEDUCTION">Deduction</option>
            </select>
          </label>
          <TextField label="Amount" type="number" step="0.01" value={r.amount} onChange={(e) => change(r.uid, 'amount', e.target.value)} />
          <button type="button" aria-label={`Remove ${r.name || 'component'}`} className="mb-2 cursor-pointer" onClick={() => setRows((l) => l.filter((x) => x.uid !== r.uid))}>
            <X size={16} />
          </button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy}>Save salary</Button>
        <Button variant="secondary" onClick={() => setRows((l) => [...l, blank()])}>Add component</Button>
      </div>
    </form>
  );
}

function Salaries() {
  const toast = useToast();
  const refresh = useRefresh();
  const [editing, setEditing] = useState(null);
  const query = useQuery({ queryKey: ['payroll', 'structures'], queryFn: () => api.get('/payroll/structures') });
  const net = (s) =>
    s.components.reduce((n, c) => n + (c.kind === 'ALLOWANCE' ? 1 : -1) * Number(c.amount), Number(s.basic));

  return (
    <>
      <Panel>
        {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
          <Table loading={query.isLoading} rows={query.data?.items} empty={<EmptyState title="Add teachers or staff first" />}
            columns={[
              { header: 'Employee', cell: (e) => `${e.fullName} (${e.employeeId})` },
              { header: 'Type', cell: (e) => labelOf(e.employeeType) },
              { header: 'Basic', cell: (e) => (e.structure ? formatMoney(e.structure.basic) : 'Not set') },
              { header: 'Monthly net', cell: (e) => (e.structure ? formatMoney(net(e.structure)) : '') },
              { header: 'Actions', cell: (e) => <Button variant="quiet" className="px-0" onClick={() => setEditing(e)}>{e.structure ? 'Edit salary' : 'Set salary'}</Button> },
            ]} />
        )}
      </Panel>
      <Dialog drawer open={Boolean(editing)} onClose={() => setEditing(null)} title={`Salary of ${editing?.fullName}`}>
        {editing && <SalaryForm employee={editing} onDone={() => { setEditing(null); toast('Salary saved'); refresh(); }} />}
      </Dialog>
    </>
  );
}

function Slips() {
  const toast = useToast();
  const refresh = useRefresh();
  const [state, setState] = useState({ month: thisMonth(), page: 1 });
  const [dialog, setDialog] = useState(null);
  const query = useQuery({ queryKey: ['payroll', 'slips', state], queryFn: () => api.get('/payroll/slips', state), placeholderData: keepPreviousData });
  const drafts = query.data?.items.filter((s) => s.status === 'DRAFT') ?? [];
  const act = async (promise, message) => {
    try {
      const result = await promise;
      toast(typeof message === 'function' ? message(result) : message);
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  const finish = (message) => {
    setDialog(null);
    toast(message);
    refresh();
  };

  return (
    <>
      <Panel>
        <div className="border-line flex flex-wrap items-center justify-between gap-3 border-b p-3">
          <label className="flex items-center gap-2 text-sm">
            Month
            <input type="month" value={state.month} onChange={(e) => setState({ month: e.target.value, page: 1 })} className={controlClass} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={!state.month} onClick={() => act(api.post('/payroll/slips/generate', { month: state.month }), (r) => `${r.created} draft slips created`)}>
              Create drafts
            </Button>
            <Button disabled={!drafts.length} onClick={() => setDialog({ type: 'approve' })}>Approve drafts</Button>
          </div>
        </div>
        {query.data && <p className="border-line m-0 border-b px-4 py-2 text-sm">Net total for the month: <strong>{formatMoney(query.data.totalNet)}</strong></p>}
        {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
          <>
            <Table loading={query.isLoading} rows={query.data?.items}
              empty={<EmptyState title="No slips for this month">Set salaries, then create drafts.</EmptyState>}
              columns={[
                { header: 'Employee', cell: (s) => `${s.employeeName} (${s.employeeNo})` },
                { header: 'Basic', cell: (s) => formatMoney(s.basic) },
                { header: 'Allowances', cell: (s) => formatMoney(s.allowances) },
                { header: 'Deductions', cell: (s) => formatMoney(s.deductions) },
                { header: 'Bonus', cell: (s) => formatMoney(s.bonus) },
                { header: 'Adjustment', cell: (s) => formatMoney(s.adjustment) },
                { header: 'Net', cell: (s) => <strong>{formatMoney(s.net)}</strong> },
                { header: 'Status', cell: (s) => <Badge tone={TONE[s.status]}>{labelOf(s.status)}</Badge> },
                {
                  header: 'Actions',
                  cell: (s) => (
                    <div className="flex flex-wrap gap-x-3">
                      <Button variant="quiet" className="px-0" onClick={() => api.download(`/payroll/slips/${s.id}/pdf`, null, 'salary-slip.pdf').catch((e) => toast(e.message, 'error'))}>PDF</Button>
                      {s.status === 'DRAFT' && <Button variant="quiet" className="px-0" onClick={() => setDialog({ type: 'adjust', slip: s })}>Adjust</Button>}
                      {s.status === 'DRAFT' && <Button variant="quiet" className="text-danger px-0" onClick={() => act(api.delete(`/payroll/slips/${s.id}`), 'Draft deleted')}>Delete</Button>}
                      {s.status === 'APPROVED' && <Button variant="quiet" className="px-0" onClick={() => setDialog({ type: 'pay', slip: s })}>Record payment</Button>}
                    </div>
                  ),
                },
              ]} />
            {query.data && <Pagination {...query.data} onPage={(page) => setState((s) => ({ ...s, page }))} />}
          </>
        )}
      </Panel>

      <Dialog open={dialog?.type === 'approve'} onClose={() => setDialog(null)} title="Approve salary slips">
        <p className="mt-0 text-sm">Approve {drafts.length} draft slips for {state.month}. Approved slips can no longer be changed.</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button>
          <Button onClick={() => { setDialog(null); act(api.post('/payroll/slips/approve', { ids: drafts.map((s) => s.id) }), (r) => `${r.approved} slips approved`); }}>Approve</Button>
        </div>
      </Dialog>
      <FormDialog open={dialog?.type === 'adjust'} onClose={() => setDialog(null)} title={`Adjust slip of ${dialog?.slip?.employeeName}`} row={dialog?.slip}
        fields={[
          { name: 'bonus', label: 'Bonus', type: 'number', step: '0.01' },
          { name: 'adjustment', label: 'Adjustment', type: 'number', step: '0.01', hint: 'Use a minus sign to take money off' },
          { name: 'note', label: 'Note on the slip' },
        ]}
        onSubmit={async (values) => {
          await api.patch(`/payroll/slips/${dialog.slip.id}`, { bonus: values.bonus || '0', adjustment: values.adjustment || '0', note: values.note });
          finish('Slip updated');
        }} />
      <FormDialog open={dialog?.type === 'pay'} onClose={() => setDialog(null)} title={`Pay ${dialog?.slip?.employeeName}`}
        fields={[
          { name: 'method', label: 'Method', type: 'select', required: true, options: ['BANK_TRANSFER', 'UPI', 'CHEQUE', 'CASH'].map((v) => ({ value: v, label: labelOf(v) })) },
          { name: 'reference', label: 'Reference' },
          { name: 'paidOn', label: 'Paid on', type: 'date', hint: 'Leave empty for today' },
        ]}
        onSubmit={async (values) => {
          await api.post(`/payroll/slips/${dialog.slip.id}/payment`, filled(values));
          finish('Salary payment recorded');
        }} />
    </>
  );
}

export function Payroll() {
  return (
    <>
      <PageHeader title="Payroll" description="Salaries, monthly slips and payments. This records payments; it does not move money." />
      <Tabs tabs={[{ label: 'Monthly slips', content: <Slips /> }, { label: 'Salaries', content: <Salaries /> }]} />
    </>
  );
}
