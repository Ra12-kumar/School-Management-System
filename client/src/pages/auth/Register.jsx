import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from 'react-router';
import { z } from 'zod';
import { Button, FormError, TextField } from '../../components/ui.jsx';
import { useAuth } from '../../context/auth.jsx';
import { applyServerError } from '../../utils/forms.js';
import { AuthCard } from './AuthCard.jsx';

const schema = z.object({
  school: z.object({
    name: z.string().trim().min(3, 'Enter the school name'),
    code: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/, 'Use 3 to 40 lower case letters, numbers or hyphens'),
  }),
  admin: z.object({
    fullName: z.string().trim().min(2, 'Enter your full name'),
    email: z.email('Enter a valid email address'),
    password: z.string().min(12, 'Use at least 12 characters').max(128),
  }),
  acceptTerms: z.literal(true, { error: 'You must accept the terms to continue' }),
});

export function Register() {
  const { registerSchool } = useAuth();
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { acceptTerms: false },
  });

  const submit = handleSubmit(async (values) => {
    try {
      await registerSchool(values);
      localStorage.setItem('schoolCode', values.school.code);
    } catch (error) {
      applyServerError(error, setError, ['school.name', 'school.code', 'admin.fullName', 'admin.email', 'admin.password', 'acceptTerms']);
    }
  });

  return (
    <AuthCard
      title="Register your school"
      intro="This creates a separate workspace for your school with you as its first Admin."
      footer={<p>Already registered? <Link to="/login" className="text-accent underline">Sign in</Link></p>}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError message={errors.root?.message} />
        <TextField label="School name" error={errors.school?.name?.message} {...register('school.name')} />
        <TextField label="School code" hint="Staff, students and parents type this when they sign in" error={errors.school?.code?.message} {...register('school.code')} />
        <TextField label="Your full name" autoComplete="name" error={errors.admin?.fullName?.message} {...register('admin.fullName')} />
        <TextField label="Your email" type="email" autoComplete="username" error={errors.admin?.email?.message} {...register('admin.email')} />
        <TextField label="Password" type="password" autoComplete="new-password" hint="At least 12 characters" error={errors.admin?.password?.message} {...register('admin.password')} />
        <div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" {...register('acceptTerms')} />
            <span>
              I accept the draft <Link to="/legal/terms" target="_blank" className="text-accent underline">Terms of Service</Link> and{' '}
              <Link to="/legal/privacy" target="_blank" className="text-accent underline">Privacy Policy</Link>.
            </span>
          </label>
          {errors.acceptTerms && <p className="text-danger m-0 mt-1 text-xs">{errors.acceptTerms.message}</p>}
        </div>
        <Button type="submit" busy={isSubmitting}>Create school</Button>
      </form>
    </AuthCard>
  );
}
