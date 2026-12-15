// Builds a form and its Zod schema from a field list. The server validates again.
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, controlClass, Field, FormError } from './ui.jsx';
import { applyServerError } from '../utils/forms.js';

function schemaFor(fields) {
  return z.object(
    Object.fromEntries(
      fields.map((f) => {
        if (f.type === 'checkbox') return [f.name, z.boolean()];
        let s = z.string().trim();
        if (f.required) s = s.min(1, 'Required');
        if (f.type === 'email') s = s.refine((v) => !v || /^\S+@\S+\.\S+$/.test(v), 'Enter a valid email address');
        return [f.name, s];
      }),
    ),
  );
}

const initial = (field, row) => {
  const value = row?.[field.name] ?? field.defaultValue;
  if (field.type === 'checkbox') return Boolean(value);
  if (field.type === 'date') return value ? String(value).slice(0, 10) : '';
  return value == null ? '' : String(value);
};

export function SchemaForm({ fields, row, onSubmit, submitLabel = 'Save', children }) {
  const visible = fields.filter((f) => !(row && f.createOnly));
  const { register, handleSubmit, setError, watch, reset, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schemaFor(visible)),
    defaultValues: Object.fromEntries(visible.map((f) => [f.name, initial(f, row)])),
  });
  const values = watch();

  const submit = handleSubmit(async (data) => {
    try {
      await onSubmit(data);
    } catch (error) {
      applyServerError(error, setError, visible.map((f) => f.name));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormError message={errors.root?.message} />
      {visible.map((f) => {
        const error = errors[f.name]?.message;
        if (f.type === 'checkbox') {
          return (
            <label key={f.name} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" {...register(f.name)} />
              <span>
                {f.label}
                {f.hint && <span className="block text-xs text-slate-500">{f.hint}</span>}
              </span>
            </label>
          );
        }
        const options = typeof f.options === 'function' ? f.options(values) : f.options;
        return (
          <Field key={f.name} label={f.required ? f.label : `${f.label} (optional)`} error={error} hint={f.hint}>
            {(a11y) =>
              f.type === 'select' ? (
                <select {...a11y} {...register(f.name)} className={controlClass}>
                  <option value="">{f.emptyLabel ?? 'Choose'}</option>
                  {(options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : f.type === 'textarea' ? (
                <textarea {...a11y} {...register(f.name)} rows={3} className={controlClass} />
              ) : (
                <input {...a11y} {...register(f.name)} type={f.type ?? 'text'} readOnly={f.readOnly} step={f.step} className={controlClass} />
              )
            }
          </Field>
        );
      })}
      {children}
      <div className="flex gap-2">
        <Button type="submit" busy={isSubmitting}>{submitLabel}</Button>
        {!row && <Button variant="secondary" onClick={() => reset()}>Clear</Button>}
      </div>
    </form>
  );
}
