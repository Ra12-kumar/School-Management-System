import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Badge, Button, controlClass, EmptyState, ErrorState, PageHeader, Pagination, Panel, SkeletonLines, Table } from '../../components/ui.jsx';
import { FormDialog, filled } from '../../components/FormDialog.jsx';
import { Tabs, useRefresh } from '../../components/ResourcePage.jsx';
import { useToast } from '../../context/toast.jsx';
import { api } from '../../services/api.js';
import { formatDateTime, labelOf } from '../../utils/format.js';

const CHANNELS = [['IN_APP', 'In app'], ['EMAIL', 'Email'], ['SMS', 'SMS'], ['WHATSAPP', 'WhatsApp']];
const channelName = (value) => CHANNELS.find(([v]) => v === value)?.[1] ?? value;
const STATUSES = ['PENDING_APPROVAL', 'QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'NOT_CONFIGURED', 'CANCELLED'];
const statusName = (s) => (s === 'NOT_CONFIGURED' ? 'Not set up' : labelOf(s));
const tone = (s) => (['DELIVERED', 'READ'].includes(s) ? 'success' : ['FAILED', 'NOT_CONFIGURED', 'PENDING_APPROVAL'].includes(s) ? 'warning' : 'neutral');

function SetupNotice({ channels }) {
  const missing = (channels ?? []).filter((c) => !c.configured).map((c) => channelName(c.channel));
  if (!missing.length) return null;
  return (
    <p className="border-line m-0 border-b px-4 py-3 text-sm">
      Not set up on the server: {missing.join(', ')}. Messages on these channels are recorded and marked "Not set up". Nothing is sent.
    </p>
  );
}

function History() {
  const [filter, setFilter] = useState({ page: 1, status: '', channel: '' });
  const toast = useToast();
  const refresh = useRefresh();
  const query = useQuery({
    queryKey: ['message-log', filter], queryFn: () => api.get('/notifications/log', filter), placeholderData: keepPreviousData,
    // Watched only while something is on its way out.
    refetchInterval: (q) => (q.state.data?.items.some((n) => ['QUEUED', 'SENDING'].includes(n.status)) ? 3000 : false),
  });
  const act = async (action, row) => {
    try {
      await api.post(`/notifications/${action}`, { ids: [row.id] });
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  const select = (name, label, options) => (
    <select aria-label={label} value={filter[name]} onChange={(e) => setFilter((f) => ({ ...f, [name]: e.target.value, page: 1 }))} className={`${controlClass} sm:w-48`}>
      <option value="">{label}: all</option>
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>
  );
  return (
    <Panel>
      <SetupNotice channels={query.data?.channels} />
      <div className="border-line flex flex-wrap gap-3 border-b p-3">
        {select('status', 'Status', STATUSES.map((s) => [s, statusName(s)]))}
        {select('channel', 'Channel', CHANNELS)}
      </div>
      {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
        <Table loading={query.isLoading} rows={query.data?.items} empty={<EmptyState title="No messages match" />}
          columns={[
            { header: 'Created', cell: (n) => formatDateTime(n.createdAt) },
            { header: 'Channel', cell: (n) => channelName(n.channel) },
            { header: 'To', cell: (n) => (n.channel === 'IN_APP' ? 'Account inbox' : n.recipient) },
            { header: 'Message', cell: (n) => <><strong>{n.subject}</strong><div className="max-w-md">{n.body}</div></> },
            { header: 'Status', cell: (n) => <><Badge tone={tone(n.status)}>{statusName(n.status)}</Badge>{n.error && <div className="mt-1 max-w-56 text-xs">{n.error}</div>}{n.attempts > 0 && <div className="text-xs text-slate-500">Attempts: {n.attempts}</div>}</> },
            {
              header: 'Actions',
              cell: (n) => (
                <div className="flex gap-3">
                  {n.status === 'PENDING_APPROVAL' && <Button variant="quiet" className="px-0" onClick={() => act('approve', n)}>Approve</Button>}
                  {['PENDING_APPROVAL', 'QUEUED'].includes(n.status) && <Button variant="quiet" className="text-danger px-0" onClick={() => act('cancel', n)}>Cancel</Button>}
                  {['FAILED', 'NOT_CONFIGURED'].includes(n.status) && <Button variant="quiet" className="px-0" onClick={() => act('retry', n)}>Retry</Button>}
                </div>
              ),
            },
          ]} />
      )}
      {query.data && <Pagination {...query.data} onPage={(page) => setFilter((f) => ({ ...f, page }))} />}
    </Panel>
  );
}

function Templates() {
  const toast = useToast();
  const refresh = useRefresh();
  const [editing, setEditing] = useState(null);
  const [sample, setSample] = useState('');
  const query = useQuery({ queryKey: ['templates'], queryFn: () => api.get('/notifications/templates') });
  if (query.isLoading) return <SkeletonLines />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;

  const saved = editing && editing.template.channels[editing.channel];
  const open = (template, channel) => {
    setSample('');
    setEditing({ template, channel });
  };
  return (
    <Panel title="Wording and rules" description="Choose a channel to change its wording, switch it off or require approval">
      <SetupNotice channels={query.data.channels} />
      <Table rows={query.data.items} rowKey="key" columns={[
        { header: 'Message', cell: (t) => <><strong>{t.title}</strong><div className="max-w-md text-xs">{t.defaultBody}</div></> },
        ...CHANNELS.map(([channel, label]) => ({
          header: label,
          cell: (t) => {
            const own = t.channels[channel];
            return (
              <>
                <Button variant="quiet" className="px-0" aria-label={`Edit ${t.title} for ${label}`} onClick={() => open(t, channel)}>Edit</Button>
                <div className="text-xs text-slate-500">{own?.isActive === false ? 'Off' : own?.requiresApproval ? 'Needs approval' : 'On'}</div>
              </>
            );
          },
        })),
      ]} />
      <FormDialog open={Boolean(editing)} onClose={() => setEditing(null)}
        title={editing ? `${editing.template.title}, ${channelName(editing.channel)}` : ''}
        row={editing && {
          subject: saved?.subject ?? editing.template.title, body: saved?.body ?? editing.template.defaultBody, providerName: saved?.providerName ?? '',
          isActive: saved?.isActive ?? true, requiresApproval: saved?.requiresApproval ?? false,
        }}
        fields={editing ? [
          { name: 'subject', label: 'Subject' },
          { name: 'body', label: 'Message', type: 'textarea', required: true, hint: `Fields you can use: ${editing.template.variables.map((v) => `{{${v}}}`).join(' ')}` },
          ...(editing.channel === 'WHATSAPP' ? [{ name: 'providerName', label: 'Approved WhatsApp template name', hint: 'As approved by Meta. Its placeholders must be in the order of the fields listed above.' }] : []),
          { name: 'isActive', label: 'Send this message on this channel', type: 'checkbox' },
          ...(editing.channel === 'IN_APP' ? [] : [{ name: 'requiresApproval', label: 'Hold for approval before sending', type: 'checkbox' }]),
        ] : []}
        onSubmit={async (values) => {
          const { isActive, requiresApproval = false, ...rest } = values;
          await api.put(`/notifications/templates/${editing.template.key}/${editing.channel}`, { ...filled(rest), isActive, requiresApproval });
          setEditing(null);
          toast('Template saved');
          refresh();
        }}>
        {editing && (
          <div className="mb-4 text-sm">
            <Button variant="secondary" onClick={async () => {
              try {
                setSample((await api.post('/notifications/templates/preview', { key: editing.template.key, body: saved?.body ?? editing.template.defaultBody })).body);
              } catch (error) {
                toast(error.message, 'error');
              }
            }}>Preview saved wording</Button>
            {sample && <p className="border-line rounded-panel mt-2 border p-3">{sample}</p>}
          </div>
        )}
      </FormDialog>
    </Panel>
  );
}

export function Communication() {
  return (
    <>
      <PageHeader title="Communication" description="What was sent, what is waiting and how each message is worded" />
      <Tabs tabs={[{ label: 'History', content: <History /> }, { label: 'Templates', content: <Templates /> }]} />
    </>
  );
}
