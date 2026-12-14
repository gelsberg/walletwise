import * as React from 'react';

const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * One key per form "session": the same key is reused if the person double-clicks or retries after a
 * network error (so the server creates the record only once), and renewed once a save succeeds or
 * the form is reopened (`resetWhen` changes).
 */
export function useSubmitKey(resetWhen?: unknown): { key: string; renew: () => void } {
  const [key, setKey] = React.useState(newKey);
  React.useEffect(() => {
    setKey(newKey());
  }, [resetWhen]);
  return { key, renew: React.useCallback(() => setKey(newKey()), []) };
}
