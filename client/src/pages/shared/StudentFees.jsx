import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { Badge, Button, EmptyState, ErrorState, PageHeader, Panel, SkeletonLines, Table } from '../../components/ui.jsx';
import { filled, FormDialog } from '../../components/FormDialog.jsx';
import { useRefresh } from '../../components/ResourcePage.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { api } from '../../services/api.js';
import { formatDate, formatMoney, labelOf } from '../../utils/format.js';
import { payOnline } from '../../utils/checkout.js';

const TONE = { PAID: 'success', OVERDUE: 'warning', PARTIAL: 'warning', DUE: 'warning', UPCOMING: 'neutral', CANCELLED: 'neutral' };
export const COUNTER_METHODS = ['CASH', 'UPI', 'CARD', 'CHEQUE', 'BANK_TRANSFER'].map((v) => ({ value: v, label: labelOf(v) }));

const amountField = (name, label, defaultValue) => ({ name, label, type: 'number', step: '0.01', required: true, defaultValue });
const reasonField = { name: 'reason', label: 'Reason', required: true };

function Totals({ totals }) {
  const items = [
    ['Charged', totals.assigned],
    ['Discounts', totals.discount],
    ['Paid', totals.paid],
    ['Pending', totals.pending],
    ['Overdue', totals.overdue],
  ];
  return (
    <dl className="border-line bg-surface rounded-panel mb-4 flex flex-wrap border">
      {items.map(([label, value]) => (
        <div key={label} className="border-line min-w-32 flex-1 border-r px-4 py-3 last:border-r-0">
          <dt className="text-xs text-slate-500">{label}</dt>
          <dd className="text-navy m-0 text-lg font-semibold tabular-nums">{formatMoney(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

// Each dialog describes its fields and what to send. The request key is made when the dialog opens,
// so pressing Save again after a failed connection cannot charge or refund twice.
function actionFor(dialog, studentId) {
  const { type, row, key } = dialog;
  const headers = { 'Idempotency-Key': key };
  return {
    pay: {
      title: 'Record a payment',
      done: 'Payment recorded',
      fields: [
        amountField('amount', 'Amount', row?.pending),
        { name: 'method', label: 'Method', type: 'select', options: COUNTER_METHODS, required: true },
        { name: 'reference', label: 'Reference' },
        { name: 'paidOn', label: 'Paid on', type: 'date', hint: 'Leave empty for today' },
      ],
      send: (v) => api.post(`/fees/students/${studentId}/payments`, v, { headers }),
    },
    charge: {
      title: 'Add a charge',
      done: 'Charge added',
      fields: [{ name: 'title', label: 'What is it for', required: true }, amountField('amount', 'Amount'), { name: 'dueDate', label: 'Due date', type: 'date', required: true }],
      send: (v) => api.post(`/fees/students/${studentId}/charges`, v),
    },
    discount: {
      title: `Discount on ${row?.title}`,
      done: 'Discount applied',
      fields: [
        { name: 'kind', label: 'Type', type: 'select', required: true, options: ['DISCOUNT', 'SCHOLARSHIP', 'WAIVER'].map((v) => ({ value: v, label: labelOf(v) })) },
        amountField('amount', 'Amount'),
        reasonField,
      ],
      send: (v) => api.post(`/fees/obligations/${row.id}/discounts`, v),
    },
    cancel: {
      title: `Cancel ${row?.title}`,
      done: 'Charge cancelled',
      fields: [reasonField],
      send: (v) => api.post(`/fees/obligations/${row.id}/cancel`, v),
    },
    refund: {
      title: `Refund from ${row?.receiptNo}`,
      done: 'Refund recorded',
      fields: [amountField('amount', 'Amount to return'), { name: 'method', label: 'Returned by', type: 'select', options: COUNTER_METHODS, required: true }, reasonField],
      send: (v) => api.post(`/fees/payments/${row.id}/refunds`, v, { headers }),
    },
    reverse: {
      title: `Reverse ${row?.receiptNo}`,
      done: 'Payment reversed',
      fields: [{ ...reasonField, hint: 'For a payment that never arrived, such as a returned cheque' }],
      send: (v) => api.post(`/fees/payments/${row.id}/reverse`, v),
    },
  }[type];
}

export function StudentFees() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const refresh = useRefresh();
  const [dialog, setDialog] = useState(null);
  const query = useQuery({ queryKey: ['fees', id], queryFn: () => api.get(`/fees/students/${id}`) });

  if (query.isLoading) return <SkeletonLines lines={8} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const { student, totals, obligations, payments, discounts, onlinePayment } = query.data;
  const manage = can('fee_structures.manage');
  const collect = can('fees.collect');
  const own = can('self.read') || can('children.read');
  const open = (type, row) => setDialog({ type, row, key: crypto.randomUUID() });
  const fail = (error) => toast(error.message, 'error');
  const action = dialog && actionFor(dialog, id);

  const submit = async (values) => {
    await action.send(filled(values));
    setDialog(null);
    toast(action.done);
    refresh();
  };
  const run = async (promise, message) => {
    try {
      await promise;
      toast(message);
      refresh();
    } catch (error) {
      fail(error);
    }
  };

  return (
    <>
      <PageHeader
        title={`Fees: ${student.fullName}`}
        description={`${student.studentCode}, admission ${student.admissionNo}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to={`/students/${id}`} className="text-accent self-center text-sm underline">Student record</Link>
            {manage && <Button variant="secondary" onClick={() => open('charge')}>Add charge</Button>}
            {collect && Number(totals.pending) > 0 && <Button onClick={() => open('pay', totals)}>Record payment</Button>}
            {!collect && own && onlinePayment && Number(totals.pending) > 0 && (
              <Button onClick={() => payOnline(id, totals.pending).then(() => { toast('Payment sent. It appears here once the bank confirms it.'); refresh(); }, fail)}>
                Pay online
              </Button>
            )}
          </div>
        }
      />
      <Totals totals={totals} />

      <div className="flex flex-col gap-4">
        <Panel title="Charges">
          <Table
            rows={obligations}
            empty={<EmptyState title="Nothing has been charged yet">Charges appear when a fee structure is assigned to the class.</EmptyState>}
            columns={[
              { header: 'Charge', cell: (o) => o.title },
              { header: 'Balance', cell: (o) => formatMoney(o.balance) },
              { header: 'Due', cell: (o) => formatDate(o.dueDate) },
              { header: 'Amount', cell: (o) => formatMoney(o.amount) },
              { header: 'Discount', cell: (o) => formatMoney(o.discount) },
              { header: 'Paid', cell: (o) => formatMoney(o.paid) },
              { header: 'Status', cell: (o) => <Badge tone={TONE[o.state]}>{labelOf(o.state)}</Badge> },
              ...(manage
                ? [{
                    header: 'Actions',
                    cell: (o) => (
                      <div className="flex gap-3">
                        {Number(o.balance) > 0 && <Button variant="quiet" className="px-0" onClick={() => open('discount', o)}>Discount</Button>}
                        {o.state !== 'CANCELLED' && Number(o.paid) === 0 && <Button variant="quiet" className="text-danger px-0" onClick={() => open('cancel', o)}>Cancel charge</Button>}
                      </div>
                    ),
                  }]
                : []),
            ]}
          />
        </Panel>

        <Panel title="Payments and receipts">
          <Table
            rows={payments}
            empty={<EmptyState title="No payments yet" />}
            columns={[
              { header: 'Receipt', cell: (p) => p.receiptNo },
              { header: 'Paid on', cell: (p) => formatDate(p.paidOn) },
              { header: 'Method', cell: (p) => labelOf(p.method) },
              { header: 'Amount', cell: (p) => formatMoney(p.amount) },
              {
                header: 'Status',
                cell: (p) => (
                  <div className="flex flex-col items-start gap-1">
                    <Badge tone={p.status === 'SUCCEEDED' ? 'success' : 'warning'}>{p.status === 'SUCCEEDED' ? 'Received' : 'Reversed'}</Badge>
                    {p.refunds.map((r) => <span key={r.id} className="text-xs">Refunded {formatMoney(r.amount)}</span>)}
                  </div>
                ),
              },
              {
                header: 'Actions',
                cell: (p) => (
                  <div className="flex flex-wrap gap-x-3">
                    <Button variant="quiet" className="px-0" onClick={() => api.download(`/fees/payments/${p.id}/receipt`, null, `${p.receiptNo}.pdf`).catch(fail)}>Receipt</Button>
                    {collect && p.status === 'SUCCEEDED' && (
                      <Button variant="quiet" className="px-0"
                        onClick={() => run(api.post(`/fees/payments/${p.id}/reconcile`, { reconciled: !p.reconciledAt }), p.reconciledAt ? 'Marked as not reconciled' : 'Reconciled')}>
                        {p.reconciledAt ? 'Undo reconcile' : 'Reconcile'}
                      </Button>
                    )}
                    {manage && p.status === 'SUCCEEDED' && <Button variant="quiet" className="px-0" onClick={() => open('refund', p)}>Refund</Button>}
                    {manage && p.status === 'SUCCEEDED' && !p.refunds.length && p.method !== 'ONLINE' && (
                      <Button variant="quiet" className="text-danger px-0" onClick={() => open('reverse', p)}>Reverse</Button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </Panel>

        {discounts.length > 0 && (
          <Panel title="Discounts and scholarships">
            <Table
              rows={discounts}
              columns={[
                { header: 'On', cell: (d) => d.obligation.title },
                { header: 'Type', cell: (d) => labelOf(d.kind) },
                { header: 'Amount', cell: (d) => formatMoney(d.amount) },
                { header: 'Reason', cell: (d) => d.reason },
                {
                  header: 'State',
                  cell: (d) =>
                    d.revokedAt ? <Badge>Withdrawn</Badge> : manage ? (
                      <Button variant="quiet" className="text-danger px-0" onClick={() => run(api.delete(`/fees/discounts/${d.id}`), 'Discount withdrawn')}>Withdraw</Button>
                    ) : <Badge tone="success">Applied</Badge>,
                },
              ]}
            />
          </Panel>
        )}
      </div>

      <FormDialog open={Boolean(dialog)} onClose={() => setDialog(null)} title={action?.title} fields={action?.fields} onSubmit={submit} />
    </>
  );
}
