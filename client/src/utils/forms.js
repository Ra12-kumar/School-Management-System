// Places server side field errors next to their inputs; anything else is shown above the form.
export function applyServerError(error, setError, fields) {
  const unmatched = [];
  for (const [field, message] of Object.entries(error.details ?? {})) {
    if (fields.includes(field)) setError(field, { message });
    else unmatched.push(message);
  }
  setError('root', { message: unmatched[0] ?? error.message });
}
