import { useEffect, useId, useRef } from 'react';
import { CircleNotch, Tray, WarningCircle, X } from '@phosphor-icons/react';

const cx = (...parts) => parts.filter(Boolean).join(' ');

const variants = {
  primary: 'bg-accent border-accent text-surface hover:bg-accent-strong',
  secondary: 'bg-surface border-line-strong text-navy hover:bg-muted',
  danger: 'bg-surface border-danger text-danger hover:bg-muted',
  quiet: 'border-transparent text-accent hover:underline',
};

export function Button({ variant = 'primary', busy = false, className, children, type = 'button', ...props }) {
  return (
    <button
      type={type}
      {...props}
      disabled={props.disabled || busy}
      className={cx(
        'inline-flex min-h-9 cursor-pointer items-center justify-center gap-2 rounded-control border px-3.5 text-sm font-medium',
        'disabled:cursor-not-allowed disabled:opacity-60',
        variants[variant],
        className,
      )}
    >
      {busy && <CircleNotch size={16} className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export const controlClass =
  'w-full min-h-9 rounded-control border border-line-strong bg-field px-2.5 py-1.5 text-sm text-slate-ink aria-invalid:border-danger';

export function Field({ label, error, hint, children }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-navy text-sm font-medium">
        {label}
      </label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': error || hint ? `${id}-note` : undefined })}
      {(error || hint) && (
        <p id={`${id}-note`} className={cx('m-0 text-xs', error ? 'text-danger' : 'text-slate-500')}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

export function TextField({ label, error, hint, ...props }) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(a11y) => <input {...a11y} {...props} className={controlClass} />}
    </Field>
  );
}

export function FormError({ message }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-danger border-danger rounded-control m-0 flex items-start gap-2 border px-3 py-2 text-sm">
      <WarningCircle size={18} className="mt-0.5 shrink-0" />
      {message}
    </p>
  );
}

export function Panel({ title, description, actions, children, className }) {
  return (
    <section className={cx('rounded-panel border border-line bg-surface', className)}>
      {(title || actions) && (
        <header className="border-line flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div>
            <h2 className="m-0 text-base font-semibold">{title}</h2>
            {description && <p className="m-0 text-sm text-slate-500">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, description, actions }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="m-0 text-2xl font-semibold">{title}</h1>
        {description && <p className="mt-1 mb-0 max-w-2xl text-sm text-slate-500">{description}</p>}
      </div>
      {actions}
    </div>
  );
}

const tones = {
  success: 'border-success text-success',
  warning: 'border-warning text-warning',
  neutral: 'border-line-strong text-slate-ink',
};
export const Badge = ({ tone = 'neutral', children }) => (
  <span className={cx('rounded-tag inline-block border px-1.5 text-xs font-medium whitespace-nowrap', tones[tone])}>{children}</span>
);

export function Table({ columns, rows, loading, rowKey = 'id', empty }) {
  if (!loading && rows?.length === 0) return empty;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-line border-b">
            {columns.map((c) => (
              <th key={c.header} scope="col" className="text-navy px-4 py-2.5 font-semibold whitespace-nowrap">
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading
            ? Array.from({ length: 5 }, (_, i) => (
                <tr key={i} className="border-line border-b last:border-0">
                  {columns.map((c) => (
                    <td key={c.header} className="px-4 py-3">
                      <div className="skeleton h-4 w-full max-w-40" />
                    </td>
                  ))}
                </tr>
              ))
            : rows.map((row) => (
                <tr key={row[rowKey]} className="border-line border-b last:border-0">
                  {columns.map((c) => (
                    <td key={c.header} className="px-4 py-2.5 align-top">
                      {c.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="flex flex-col items-start gap-2 px-4 py-8">
      <Tray size={28} className="text-slate-500" />
      <p className="text-navy m-0 font-semibold">{title}</p>
      {children && <p className="m-0 max-w-prose text-sm text-slate-500">{children}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 px-4 py-8">
      <WarningCircle size={28} className="text-danger" />
      <p className="text-navy m-0 font-semibold">This could not be loaded</p>
      <p className="m-0 text-sm">{error.message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function SkeletonLines({ lines = 4 }) {
  return (
    <div className="flex flex-col gap-3 p-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton h-4" style={{ width: `${90 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage }) {
  if (!total) return null;
  const last = Math.ceil(total / pageSize);
  return (
    <div className="border-line flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-sm">
      <span>
        {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, total)} of {total}
      </span>
      <div className="flex gap-2">
        <Button variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button variant="secondary" disabled={page >= last} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}

// Native dialog gives focus trapping and Escape handling. "drawer" docks to the right edge.
export function Dialog({ open, onClose, title, children, drawer = false }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const node = ref.current;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={cx(
        'bg-surface text-slate-ink border-line-strong border p-0',
        drawer
          ? 'my-0 mr-0 ml-auto h-dvh max-h-dvh w-[min(28rem,100vw)]'
          : 'rounded-dialog m-auto w-[min(32rem,calc(100vw-2rem))]',
      )}
    >
      {open && (
        <>
          <header className="border-line flex items-center justify-between gap-3 border-b px-5 py-3">
            <h2 id={titleId} className="m-0 text-lg font-semibold">
              {title}
            </h2>
            <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer">
              <X size={20} />
            </button>
          </header>
          <div className="px-5 py-4">{children}</div>
        </>
      )}
    </dialog>
  );
}
