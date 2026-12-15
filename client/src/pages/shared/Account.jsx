import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Badge, Button, ErrorState, FormError, PageHeader, Panel, Table, TextField } from '../../components/ui.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { api } from '../../services/api.js';
import { formatDateTime } from '../../utils/format.js';
import { applyServerError } from '../../utils/forms.js';

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: z.string().min(12, 'Use at least 12 characters').max(128),
});

function ChangePassword() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(passwordSchema) });
  const submit = handleSubmit(async (values) => {
    try {
      await api.post('/auth/change-password', values);
      reset();
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      toast('Password changed. Other sessions were signed out.');
    } catch (error) {
      applyServerError(error, setError, ['currentPassword', 'newPassword']);
    }
  });
  return (
    <Panel title="Password">
      <form onSubmit={submit} noValidate className="flex max-w-sm flex-col gap-4 p-4">
        <FormError message={errors.root?.message} />
        <TextField label="Current password" type="password" autoComplete="current-password" error={errors.currentPassword?.message} {...register('currentPassword')} />
        <TextField label="New password" type="password" autoComplete="new-password" error={errors.newPassword?.message} {...register('newPassword')} />
        <Button type="submit" busy={isSubmitting} className="self-start">Change password</Button>
      </form>
    </Panel>
  );
}

function TwoStep() {
  const { user, reload } = useAuth();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState(null);
  const [recovery, setRecovery] = useState(null);

  const start = useMutation({ mutationFn: () => api.post('/auth/mfa/setup', { password }), onSuccess: setSetup });
  const enable = useMutation({
    mutationFn: () => api.post('/auth/mfa/enable', { code }),
    onSuccess: async (data) => {
      setRecovery(data.recoveryCodes);
      setSetup(null);
      setPassword('');
      await reload();
      toast('Two step verification is on');
    },
  });
  const disable = useMutation({
    mutationFn: () => api.post('/auth/mfa/disable', { password }),
    onSuccess: async () => {
      setPassword('');
      setRecovery(null);
      await reload();
      toast('Two step verification is off');
    },
  });
  const error = start.error ?? enable.error ?? disable.error;
  const submit = (action) => (e) => {
    e.preventDefault();
    action.mutate();
  };

  return (
    <Panel
      title="Two step verification"
      description="A code from an authenticator app, in addition to your password"
      actions={<Badge tone={user.mfaEnabled ? 'success' : 'warning'}>{user.mfaEnabled ? 'On' : 'Off'}</Badge>}
    >
      <div className="flex max-w-md flex-col gap-4 p-4">
        <FormError message={error?.message} />
        {recovery && (
          <div>
            <p className="m-0 text-sm font-semibold">Save these recovery codes now. They are shown only once.</p>
            <pre className="rounded-control border-line bg-muted mt-2 mb-0 border p-3 text-sm">{recovery.join('\n')}</pre>
          </div>
        )}
        {setup ? (
          <form onSubmit={submit(enable)} className="flex flex-col gap-3">
            <p className="m-0 text-sm">Add an account in your authenticator app using this setup key, then enter the 6 digit code it shows.</p>
            <code className="rounded-control border-line bg-muted border p-2 text-sm break-all">{setup.secret}</code>
            <a href={setup.otpauthUrl} className="text-accent text-sm underline">Open in an authenticator app on this device</a>
            <TextField label="6 digit code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
            <Button type="submit" busy={enable.isPending} className="self-start">Turn on</Button>
          </form>
        ) : (
          <form onSubmit={submit(user.mfaEnabled ? disable : start)} className="flex flex-col gap-3">
            <TextField label="Confirm your password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <Button type="submit" variant={user.mfaEnabled ? 'danger' : 'primary'} disabled={!password} busy={start.isPending || disable.isPending} className="self-start">
              {user.mfaEnabled ? 'Turn off' : 'Set up'}
            </Button>
          </form>
        )}
      </div>
    </Panel>
  );
}

function Sessions() {
  const { logoutAll } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['sessions'], queryFn: () => api.get('/auth/sessions') });
  const revoke = useMutation({
    mutationFn: (id) => api.delete(`/auth/sessions/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      toast('Session signed out');
    },
    onError: (e) => toast(e.message, 'error'),
  });
  return (
    <Panel title="Where you are signed in" actions={<Button variant="danger" onClick={logoutAll}>Sign out everywhere</Button>}>
      {query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <Table
          loading={query.isLoading}
          rows={query.data?.items}
          columns={[
            { header: 'Device', cell: (s) => <span className="block max-w-xs truncate" title={s.userAgent ?? ''}>{s.userAgent ?? 'Unknown'}</span> },
            { header: 'Address', cell: (s) => s.ipAddress ?? 'Unknown' },
            { header: 'Last used', cell: (s) => formatDateTime(s.lastUsedAt) },
            {
              header: 'Action',
              cell: (s) => (s.current ? <Badge tone="success">This session</Badge> : <Button variant="quiet" onClick={() => revoke.mutate(s.id)}>Sign out</Button>),
            },
          ]}
        />
      )}
    </Panel>
  );
}

function Consent() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['consent'], queryFn: () => api.get('/parents/me/preferences') });
  const save = useMutation({
    mutationFn: (body) => api.put('/parents/me/preferences', body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['consent'] });
      toast('Preferences saved');
    },
    onError: (e) => toast(e.message, 'error'),
  });
  if (!query.data?.id) return null;
  const submit = (e) => {
    e.preventDefault();
    const data = new FormData(e.target);
    save.mutate({ phone: data.get('phone'), allowEmail: data.has('allowEmail'), allowSms: data.has('allowSms'), allowWhatsapp: data.has('allowWhatsapp') });
  };
  return (
    <Panel title="Messages from the school" description="Choose how the school may contact you. You can change this at any time.">
      <form onSubmit={submit} className="flex max-w-sm flex-col gap-3 p-4">
        <TextField label="Mobile number" name="phone" type="tel" defaultValue={query.data.phone ?? ''} />
        {[['allowEmail', 'Email'], ['allowSms', 'SMS'], ['allowWhatsapp', 'WhatsApp']].map(([name, label]) => (
          <label key={name} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={name} defaultChecked={query.data[name]} /> {label}
          </label>
        ))}
        <Button type="submit" busy={save.isPending} className="self-start">Save preferences</Button>
      </form>
    </Panel>
  );
}

export function Account() {
  const { can } = useAuth();
  return (
    <>
      <PageHeader title="My account" description="Password, two step verification and active sessions" />
      <div className="flex flex-col gap-4">
        {can('children.read') && <Consent />}
        <ChangePassword />
        <TwoStep />
        <Sessions />
      </div>
    </>
  );
}
