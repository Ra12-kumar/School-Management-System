// Hands a school's outbox to whatever is configured to send it. Messages are already in the
// database, so a lost signal only delays them until the scheduled sweep.
const listeners = new Set();
const pending = new Set();

export const onQueued = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// Deferred briefly so that the transaction which wrote the rows has committed.
export function publishAfterCommit(schoolId) {
  if (!listeners.size || pending.has(schoolId)) return;
  pending.add(schoolId);
  setTimeout(() => {
    pending.delete(schoolId);
    for (const listener of listeners) listener(schoolId);
  }, 500).unref();
}
