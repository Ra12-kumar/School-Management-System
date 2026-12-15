import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useSearchParams } from 'react-router';
import { z } from 'zod';
import { Badge, Button, controlClass, Dialog, EmptyState, ErrorState, FormError, PageHeader, Pagination, Panel, SkeletonLines, Table, TextField } from '../../components/ui.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { api } from '../../services/api.js';
import { formatDateTime, labelOf } from '../../utils/format.js';
import { applyServerError } from '../../utils/forms.js';

const STATUS_TONE = { ACTIVE: 'success', INVITED: 'warning', DISABLED: 'neutral' };

const schema = z.object({
  fullName: z.string().trim().min(2, 'Enter the full name'),
  email: z.email('Enter a valid email address'),
  phone: z.string().trim().regex(/^$|^\+?[0-9 -]{7,20}$/, 'Enter a valid phone number'),
  roleIds: z.array(z.string()).min(1, 'Select at least one role'),
});

function useRoles(enabled) {
  return useQuery({ queryKey: ['roles'], queryFn: () => api.get('/roles'), enabled });
}

function UserForm({ user, roles, onSaved }) {
  const { user: me } = useAuth();
  const self = user?.id === me.id;
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: user?.fullName ?? '',
      email: user?.email ?? '',
      phone: user?.phone ?? '',
      roleIds: user?.roles.map((r) => r.id) ?? [],
    },
  });

  const submit = handleSubmit(async ({ email, roleIds, ...values }) => {
    try {
      const result = user
        ? await api.patch(`/users/${user.id}`, { ...values, ...(!self && { roleIds }) })
        : await api.post('/users', { ...values, email, roleIds });
      onSaved(result);
    } catch (error) {
      applyServerError(error, setError, ['fullName', 'email', 'phone', 'roleIds']);
    }
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormError message={errors.root?.message} />
      <TextField label="Full name" error={errors.fullName?.message} {...register('fullName')} />
      <TextField label="Email" type="email" readOnly={Boolean(user)} hint={user ? 'Used to sign in and cannot be changed' : undefined} error={errors.email?.message} {...register('email')} />
      <TextField label="Phone (optional)" type="tel" error={errors.phone?.message} {...register('phone')} />
      <fieldset className="m-0 border-0 p-0">
        <legend className="text-navy mb-1 text-sm font-medium">Roles</legend>
        {roles.map((role) => (
          <label key={role.id} className="border-line flex items-start gap-2 border-b py-2 text-sm last:border-0">
            <input type="checkbox" value={role.id} disabled={self} className="mt-1" {...register('roleIds')} />
            <span>
              <span className="block font-medium">{role.name}</span>
              <span className="block text-xs text-slate-500">{role.description}</span>
            </span>
          </label>
        ))}
        {self && <p className="m-0 text-xs text-slate-500">You cannot change your own roles.</p>}
        {errors.roleIds && <p className="text-danger m-0 text-xs">{errors.roleIds.message}</p>}
      </fieldset>
      <Button type="submit" busy={isSubmitting}>{user ? 'Save changes' : 'Create account'}</Button>
    </form>
  );
}

function LinkNotice({ link }) {
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link.url);
      toast('Link copied');
    } catch {
      toast('Copy failed. Select the link and copy it.', 'error');
    }
  };
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="m-0">
        Nothing has been emailed, because no email provider is connected. Give this one time link to the person yourself. It stops working on {formatDateTime(link.expiresAt)}.
      </p>
      <input readOnly value={link.url} aria-label="One time password link" onFocus={(e) => e.target.select()} className={controlClass} />
      <Button onClick={copy} className="self-start">Copy link</Button>
    </div>
  );
}

export function Users() {
  const { can, user: me } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const manage = can('users.manage');
  const [params] = useSearchParams();
  const [filters, setFilters] = useState({ search: params.get('search') ?? '', status: '', roleId: '', sort: 'fullName', page: 1 });
  const [editing, setEditing] = useState(null); // 'new', a user, or null
  const [link, setLink] = useState(null);
  const [disabling, setDisabling] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (patch) => setFilters((f) => ({ ...f, page: 1, ...patch }));

  useEffect(() => {
    const search = params.get('search');
    if (search !== null) set({ search });
  }, [params]);

  const roles = useRoles(manage || can('roles.read'));
  const query = useQuery({
    queryKey: ['users', 'list', filters],
    queryFn: () => api.get('/users', { ...filters, order: filters.sort === 'fullName' ? 'asc' : 'desc' }),
    placeholderData: keepPreviousData,
  });

  const refresh = () => {
    for (const key of ['users', 'roles', 'audit']) queryClient.invalidateQueries({ queryKey: [key] });
  };
  const run = async (action, message) => {
    setBusy(true);
    try {
      await action();
      refresh();
      if (message) toast(message);
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const onSaved = (result) => {
    refresh();
    setEditing(null);
    if (result.activation) setLink(result.activation);
    else toast('User updated');
  };

  const columns = [
    {
      header: 'Name',
      cell: (u) => (
        <>
          <span className="text-navy block font-medium">{u.fullName}</span>
          <span className="block text-xs text-slate-500">{u.email}</span>
        </>
      ),
    },
    { header: 'Roles', cell: (u) => <div className="flex flex-wrap gap-1">{u.roles.map((r) => <Badge key={r.id}>{r.name}</Badge>)}</div> },
    { header: 'Status', cell: (u) => <Badge tone={STATUS_TONE[u.status]}>{labelOf(u.status)}</Badge> },
    { header: 'Last sign in', cell: (u) => <span className="whitespace-nowrap">{formatDateTime(u.lastLoginAt)}</span> },
    ...(manage
      ? [{
          header: 'Actions',
          cell: (u) => (
            <div className="flex flex-wrap gap-x-3">
              <Button variant="quiet" className="px-0" onClick={() => setEditing(u)}>Edit</Button>
              {u.id !== me.id && u.status !== 'DISABLED' && (
                <>
                  <Button variant="quiet" className="px-0" disabled={busy} onClick={() => run(async () => setLink(await api.post(`/users/${u.id}/password-link`)))}>
                    Password link
                  </Button>
                  <Button variant="quiet" className="text-danger px-0" onClick={() => setDisabling(u)}>Disable</Button>
                </>
              )}
              {u.status === 'DISABLED' && (
                <Button variant="quiet" className="px-0" disabled={busy} onClick={() => run(() => api.patch(`/users/${u.id}`, { status: 'ACTIVE' }), 'Account enabled')}>
                  Enable
                </Button>
              )}
            </div>
          ),
        }]
      : []),
  ];

  const filtered = filters.search || filters.status || filters.roleId;

  return (
    <>
      <PageHeader title="Users" description="Accounts that can sign in to your school" actions={manage && <Button onClick={() => setEditing('new')}>Add user</Button>} />
      <Panel>
        <div className="border-line flex flex-wrap gap-3 border-b p-3">
          <input type="search" aria-label="Filter by name or email" placeholder="Name or email" value={filters.search} onChange={(e) => set({ search: e.target.value })} className={`${controlClass} sm:w-64`} />
          <select aria-label="Role" value={filters.roleId} onChange={(e) => set({ roleId: e.target.value })} className={`${controlClass} sm:w-44`}>
            <option value="">All roles</option>
            {roles.data?.items.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <select aria-label="Status" value={filters.status} onChange={(e) => set({ status: e.target.value })} className={`${controlClass} sm:w-40`}>
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INVITED">Invited</option>
            <option value="DISABLED">Disabled</option>
          </select>
          <select aria-label="Sort by" value={filters.sort} onChange={(e) => set({ sort: e.target.value })} className={`${controlClass} sm:w-44`}>
            <option value="fullName">Sort by name</option>
            <option value="createdAt">Newest first</option>
            <option value="lastLoginAt">Recent sign in first</option>
          </select>
        </div>
        {query.isError ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : (
          <>
            <Table
              loading={query.isLoading}
              rows={query.data?.items}
              columns={columns}
              empty={<EmptyState title={filtered ? 'No users match these filters' : 'No users yet'} />}
            />
            {query.data && <Pagination {...query.data} onPage={(page) => setFilters((f) => ({ ...f, page }))} />}
          </>
        )}
      </Panel>

      <Dialog drawer open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add user' : 'Edit user'}>
        {roles.data ? (
          <UserForm key={editing?.id ?? 'new'} user={editing === 'new' ? null : editing} roles={roles.data.items} onSaved={onSaved} />
        ) : (
          <SkeletonLines />
        )}
      </Dialog>

      <Dialog open={Boolean(link)} onClose={() => setLink(null)} title="One time password link">
        {link && <LinkNotice link={link} />}
      </Dialog>

      <Dialog open={Boolean(disabling)} onClose={() => setDisabling(null)} title="Disable account">
        <p className="mt-0 text-sm">
          {disabling?.fullName} will be signed out immediately and cannot sign in until the account is enabled again. Records are kept.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDisabling(null)}>Cancel</Button>
          <Button
            variant="danger"
            busy={busy}
            onClick={() => run(() => api.patch(`/users/${disabling.id}`, { status: 'DISABLED' }), 'Account disabled').then(() => setDisabling(null))}
          >
            Disable account
          </Button>
        </div>
      </Dialog>
    </>
  );
}
