import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, ErrorState, FormError, PageHeader, Panel, SkeletonLines, TextField } from '../../components/ui.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { api } from '../../services/api.js';
import { applyServerError } from '../../utils/forms.js';

const FIELDS = [
  ['name', 'School name'],
  ['contactEmail', 'Contact email'],
  ['contactPhone', 'Contact phone'],
  ['address', 'Address'],
  ['city', 'City'],
  ['state', 'State'],
  ['postalCode', 'Postal code'],
];
const schema = z.object({
  name: z.string().trim().min(3, 'Enter the school name'),
  contactEmail: z.union([z.literal(''), z.email('Enter a valid email address')]),
  contactPhone: z.string(),
  address: z.string().max(500),
  city: z.string().max(100),
  state: z.string().max(100),
  postalCode: z.string().max(12),
});

function ProfileForm({ school, editable }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { reload } = useAuth();
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: Object.fromEntries(FIELDS.map(([key]) => [key, school[key] ?? ''])),
  });
  const submit = handleSubmit(async (values) => {
    try {
      queryClient.setQueryData(['school'], await api.patch('/school', values));
      await reload();
      toast('School profile saved');
    } catch (error) {
      applyServerError(error, setError, FIELDS.map(([key]) => key));
    }
  });
  return (
    <form onSubmit={submit} noValidate className="grid max-w-3xl gap-4 p-4 sm:grid-cols-2">
      {errors.root && <div className="sm:col-span-2"><FormError message={errors.root.message} /></div>}
      {FIELDS.map(([key, label]) => (
        <div key={key} className={key === 'name' || key === 'address' ? 'sm:col-span-2' : ''}>
          <TextField label={label} readOnly={!editable} error={errors[key]?.message} {...register(key)} />
        </div>
      ))}
      {editable && <div><Button type="submit" busy={isSubmitting}>Save changes</Button></div>}
    </form>
  );
}

export function SchoolProfile() {
  const { can } = useAuth();
  const query = useQuery({ queryKey: ['school'], queryFn: () => api.get('/school') });
  return (
    <>
      <PageHeader title="School profile" description={can('school.update') ? 'Details used across your school workspace' : 'Contact an Admin to change these details'} />
      <Panel>
        {query.isLoading && <SkeletonLines lines={7} />}
        {query.isError && <ErrorState error={query.error} onRetry={query.refetch} />}
        {query.data && <ProfileForm school={query.data} editable={can('school.update')} />}
      </Panel>
    </>
  );
}
