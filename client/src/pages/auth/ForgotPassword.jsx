import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from 'react-router';
import { z } from 'zod';
import { Button, FormError, TextField } from '../../components/ui.jsx';
import { api } from '../../services/api.js';
import { applyServerError } from '../../utils/forms.js';
import { AuthCard } from './AuthCard.jsx';

const schema = z.object({
  schoolCode: z.string().trim().min(3, 'Enter your school code'),
  email: z.email('Enter a valid email address'),
});

export function ForgotPassword() {
  const [result, setResult] = useState(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });

  const submit = handleSubmit(async (values) => {
    try {
      setResult(await api.post('/auth/forgot-password', values));
    } catch (error) {
      applyServerError(error, setError, ['schoolCode', 'email']);
    }
  });

  return (
    <AuthCard title="Reset your password" footer={<Link to="/login" className="text-accent underline">Back to sign in</Link>}>
      {result ? (
        <p className="m-0 text-sm">
          {result.emailDeliveryConfigured
            ? 'If that account exists, reset instructions have been sent.'
            : 'Password reset email is not set up yet, so no message was sent. Ask your school Admin to create a password link for you.'}
        </p>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <FormError message={errors.root?.message} />
          <TextField label="School code" error={errors.schoolCode?.message} {...register('schoolCode')} />
          <TextField label="Email" type="email" error={errors.email?.message} {...register('email')} />
          <Button type="submit" busy={isSubmitting}>Continue</Button>
        </form>
      )}
    </AuthCard>
  );
}
