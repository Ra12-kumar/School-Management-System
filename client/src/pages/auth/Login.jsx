import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from 'react-router';
import { z } from 'zod';
import { Button, FormError, TextField } from '../../components/ui.jsx';
import { useAuth } from '../../context/auth.jsx';
import { applyServerError } from '../../utils/forms.js';
import { AuthCard } from './AuthCard.jsx';

const schema = z.object({
  schoolCode: z.string().trim().min(3, 'Enter your school code'),
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
  code: z.string().trim().optional(),
});

export function Login() {
  const { login } = useAuth();
  const [needsCode, setNeedsCode] = useState(false);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { schoolCode: localStorage.getItem('schoolCode') ?? '' },
  });

  const submit = handleSubmit(async (values) => {
    try {
      await login({ ...values, code: values.code || undefined });
      localStorage.setItem('schoolCode', values.schoolCode);
    } catch (error) {
      if (['MFA_REQUIRED', 'MFA_INVALID'].includes(error.code)) setNeedsCode(true);
      applyServerError(error, setError, ['schoolCode', 'email', 'password', 'code']);
    }
  });

  return (
    <AuthCard
      title="Sign in"
      footer={<p>Setting up a new school? <Link to="/register" className="text-accent underline">Register your school</Link></p>}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError message={errors.root?.message} />
        <TextField label="School code" autoComplete="organization" error={errors.schoolCode?.message} {...register('schoolCode')} />
        <TextField label="Email" type="email" autoComplete="username" error={errors.email?.message} {...register('email')} />
        <TextField label="Password" type="password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
        {needsCode && (
          <TextField label="Verification code" autoComplete="one-time-code" autoFocus hint="6 digit code from your authenticator app, or a recovery code" error={errors.code?.message} {...register('code')} />
        )}
        <Button type="submit" busy={isSubmitting}>Sign in</Button>
        <Link to="/forgot-password" className="text-accent text-sm underline">Forgot your password?</Link>
      </form>
    </AuthCard>
  );
}
