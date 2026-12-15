// A drawer with a generated form. The form is remounted each time it opens.
import { Dialog } from './ui.jsx';
import { SchemaForm } from './SchemaForm.jsx';

// Empty inputs are left out so that the server applies its own defaults.
export const filled = (values) => Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ''));

export function FormDialog({ open, onClose, title, fields, row, submitLabel, onSubmit, children }) {
  return (
    <Dialog drawer open={open} onClose={onClose} title={title}>
      {open && (
        <>
          {children}
          <SchemaForm fields={fields} row={row} submitLabel={submitLabel} onSubmit={onSubmit} />
        </>
      )}
    </Dialog>
  );
}
