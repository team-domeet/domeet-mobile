import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { readRestriction, type Restriction } from './sanctions-api';

type Status = { kind: 'loading' | 'error' } | Restriction;

export function useRestriction(token: string | null) {
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const [revision, setRevision] = useState(0);
  const retry = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const load = () => {
      setStatus({ kind: 'loading' });
      void readRestriction(token).then(value => {
        if (!cancelled) setStatus(value);
      }).catch(() => {
        if (!cancelled) setStatus({ kind: 'error' });
      });
    };
    load();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') load();
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [token, revision]);
  return { status, retry };
}
