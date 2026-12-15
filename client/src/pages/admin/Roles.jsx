import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Badge, Button, Dialog, ErrorState, FormError, PageHeader, Panel, SkeletonLines, Table, TextField } from '../../components/ui.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { api } from '../../services/api.js';
import { labelOf } from '../../utils/format.js';
import { applyServerError } from '../../utils/forms.js';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter a role name').max(80),
  description: z.string().trim().max(200),
  permissionKeys: z.array(z.string()),
});

function RoleForm({ role, permissions, readOnly, onSaved }) {
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: role?.name ?? '', description: role?.description ?? '', permissionKeys: role?.permissions ?? [] },
  });

  const submit = handleSubmit(async ({ name, ...values }) => {
    try {
      if (role) await api.patch(`/roles/${role.id}`, { ...values, ...(!role.isSystem && { name }) });
      else await api.post('/roles', { name, ...values });
      onSaved();
    } catch (error) {
      applyServerError(error, setError, ['name', 'description']);
    }
  });

  const modules = Object.entries(Object.groupBy(permissions, (p) => p.module));

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormError message={errors.root?.message} />
      <TextField label="Role name" readOnly={readOnly || role?.isSystem} error={errors.name?.message} {...register('name')} />
      <TextField label="Description" readOnly={readOnly} error={errors.description?.message} {...register('description')} />
      {modules.map(([module, list]) => (
        <fieldset key={module} className="border-line m-0 border-0 border-t p-0 pt-2">
          <legend className="text-navy pr-2 text-sm font-semibold">{labelOf(module)}</legend>
          {list.map((p) => (
            <label key={p.key} className="flex items-start gap-2 py-1 text-sm">
              <input type="checkbox" value={p.key} disabled={readOnly || p.adminOnly} className="mt-1" {...register('permissionKeys')} />
              <span>
                {p.description}
                {p.adminOnly && <span className="text-slate-500"> (Admin only)</span>}
                {!p.available && <span className="text-slate-500"> (module not released yet)</span>}
              </span>
            </label>
          ))}
        </fieldset>
      ))}
      {!readOnly && <Button type="submit" busy={isSubmitting}>{role ? 'Save role' : 'Create role'}</Button>}
    </form>
  );
}

export function Roles() {
  const { can } = useAuth();
  const manage = can('roles.manage');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(null); // 'new', a role, or null
  const [deleting, setDeleting] = useState(null);
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api.get('/roles') });
  const permissions = useQuery({ queryKey: ['permissions'], queryFn: () => api.get('/roles/permissions') });

  const refresh = () => {
    for (const key of ['roles', 'audit']) queryClient.invalidateQueries({ queryKey: [key] });
  };
  const remove = async () => {
    try {
      await api.delete(`/roles/${deleting.id}`);
      refresh();
      toast('Role deleted');
    } catch (error) {
      toast(error.message, 'error');
    }
    setDeleting(null);
  };

  const columns = [
    {
      header: 'Role',
      cell: (r) => (
        <>
          <span className="text-navy block font-medium">{r.name}</span>
          <span className="block text-xs text-slate-500">{r.description}</span>
        </>
      ),
    },
    { header: 'Type', cell: (r) => <Badge>{r.isSystem ? 'Built in' : 'Custom'}</Badge> },
    { header: 'Users', cell: (r) => <span className="tabular-nums">{r.userCount}</span> },
    { header: 'Permissions', cell: (r) => <span className="tabular-nums">{r.permissions.length}</span> },
    {
      header: 'Actions',
      cell: (r) => (
        <div className="flex gap-3">
          <Button variant="quiet" className="px-0" onClick={() => setOpen(r)}>{manage && r.key !== 'admin' ? 'Edit' : 'View'}</Button>
          {manage && !r.isSystem && (
            <Button variant="quiet" className="text-danger px-0" disabled={r.userCount > 0} title={r.userCount ? 'Remove it from all users first' : undefined} onClick={() => setDeleting(r)}>
              Delete
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Roles and permissions"
        description="Decide what each kind of user can do. Create extra roles for job duties such as accountant or librarian."
        actions={manage && <Button onClick={() => setOpen('new')}>New role</Button>}
      />
      <Panel>
        {roles.isError ? <ErrorState error={roles.error} onRetry={roles.refetch} /> : <Table loading={roles.isLoading} rows={roles.data?.items} columns={columns} />}
      </Panel>

      <Dialog drawer open={Boolean(open)} onClose={() => setOpen(null)} title={open === 'new' ? 'New role' : (open?.name ?? '')}>
        {permissions.data ? (
          <RoleForm
            key={open?.id ?? 'new'}
            role={open === 'new' ? null : open}
            permissions={permissions.data.items}
            readOnly={!manage || open?.key === 'admin'}
            onSaved={() => {
              refresh();
              setOpen(null);
              toast('Role saved');
            }}
          />
        ) : (
          <SkeletonLines />
        )}
      </Dialog>

      <Dialog open={Boolean(deleting)} onClose={() => setDeleting(null)} title="Delete role">
        <p className="mt-0 text-sm">Delete the role {deleting?.name}? This cannot be undone.</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleting(null)}>Cancel</Button>
          <Button variant="danger" onClick={remove}>Delete role</Button>
        </div>
      </Dialog>
    </>
  );
}
