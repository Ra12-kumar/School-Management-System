import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ActivationLinks } from '../../components/ActivationLinks.jsx';
import { useRefresh } from '../../components/ResourcePage.jsx';
import { StudentPicker } from '../../components/StudentPicker.jsx';
import { Badge, Button, controlClass, Dialog, EmptyState, ErrorState, FormError, PageHeader, Pagination, Panel, Table, TextField } from '../../components/ui.jsx';
import { useToast } from '../../context/toast.jsx';
import { api } from '../../services/api.js';
import { labelOf } from '../../utils/format.js';

function ParentForm({ parent, onDone }) {
  const [form, setForm] = useState({ fullName: '', email: '', phone: '' });
  const [children, setChildren] = useState(parent?.children ?? []);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (name) => ({ value: form[name], onChange: (e) => setForm((f) => ({ ...f, [name]: e.target.value })), error: error?.details?.[name] });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const studentIds = children.map((c) => c.id);
      const result = parent ? await api.put(`/parents/${parent.id}/children`, { studentIds }) : await api.post('/parents', { ...form, studentIds });
      onDone(result?.activation);
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormError message={error?.message} />
      {!parent && <>
        <TextField label="Full name" {...field('fullName')} />
        <TextField label="Email" type="email" {...field('email')} />
        <TextField label="Mobile (optional)" type="tel" {...field('phone')} />
      </>}
      <StudentPicker selected={children} onChange={setChildren} />
      <Button type="submit" busy={busy}>{parent ? 'Save children' : 'Create parent account'}</Button>
    </form>
  );
}

export function Parents() {
  const [state, setState] = useState({ page: 1, search: '' });
  const [editing, setEditing] = useState(null);
  const [links, setLinks] = useState([]);
  const toast = useToast();
  const refresh = useRefresh();
  const query = useQuery({ queryKey: ['parents', state], queryFn: () => api.get('/parents', state), placeholderData: keepPreviousData });
  return (
    <>
      <PageHeader title="Parents" description="Portal accounts and the children each one can see" actions={<Button onClick={() => setEditing('new')}>Add parent</Button>} />
      <Panel>
        <div className="border-line border-b p-3">
          <input type="search" aria-label="Search parents" placeholder="Name or email" value={state.search} onChange={(e) => setState({ page: 1, search: e.target.value })} className={`${controlClass} sm:w-64`} />
        </div>
        {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
          <>
            <Table loading={query.isLoading} rows={query.data?.items} empty={<EmptyState title="No parent accounts yet" />}
              columns={[
                { header: 'Parent', cell: (p) => <><span className="text-navy block font-medium">{p.user.fullName}</span><span className="block text-xs text-slate-500">{p.user.email}</span></> },
                { header: 'Children', cell: (p) => p.children.map((c) => c.fullName).join(', ') },
                { header: 'Consent', cell: (p) => [p.allowEmail && 'Email', p.allowSms && 'SMS', p.allowWhatsapp && 'WhatsApp'].filter(Boolean).join(', ') || 'None given' },
                { header: 'Status', cell: (p) => <Badge tone={p.user.status === 'ACTIVE' ? 'success' : 'warning'}>{labelOf(p.user.status)}</Badge> },
                { header: 'Actions', cell: (p) => <Button variant="quiet" className="px-0" onClick={() => setEditing(p)}>Change children</Button> },
              ]} />
            {query.data && <Pagination {...query.data} onPage={(page) => setState((s) => ({ ...s, page }))} />}
          </>
        )}
      </Panel>
      <Dialog drawer open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add parent' : 'Children'}>
        {editing && <ParentForm key={editing.id ?? 'new'} parent={editing === 'new' ? null : editing}
          onDone={(activation) => { refresh(); setEditing(null); toast('Saved'); if (activation) setLinks([activation]); }} />}
      </Dialog>
      <ActivationLinks links={links} onClose={() => setLinks([])} />
    </>
  );
}
