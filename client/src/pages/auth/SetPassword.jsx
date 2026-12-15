import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation } from 'react-router';
import { z } from 'zod';
import { Button, FormError, TextField } from '../../components/ui.jsx';
import { api } from '../../services/api.js';
import { applyServerError } from '../../utils/forms.js';
import { AuthCard } from './AuthCard.jsx';

const schema = z
  .object({ password: z.string().min(12, 'Use at least 12 characters').max(128), confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The passwords do not match' });

export function SetPassword() {
  const token = new URLSearchParams(useLocation().hash.slice(1)).get('token');
  const [done, setDone] = useState(false);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });

  const submit = handleSubmit(async ({ password }) => {
    try {
      await api.post('/auth/set-password', { token, password });
      setDone(true);
    } catch (error) {
      applyServerError(error, setError, ['password']);
    }
  });

  return (
    <AuthCard title="Set your password" footer={<Link to="/login" className="text-accent underline">Go to sign in</Link>}>
      {!token && <p className="m-0 text-sm">This link is incomplete. Copy the whole link and open it again.</p>}
      {token && done && <p className="m-0 text-sm">Your password is set. You can sign in now.</p>}
      {token && !done && (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <FormError message={errors.root?.message} />
          <TextField label="New password" type="password" autoComplete="new-password" error={errors.password?.message} {...register('password')} />
          <TextField label="Repeat password" type="password" autoComplete="new-password" error={errors.confirm?.message} {...register('confirm')} />
          <Button type="submit" busy={isSubmitting}>Save password</Button>
        </form>
      )}
    </AuthCard>
  );
}
