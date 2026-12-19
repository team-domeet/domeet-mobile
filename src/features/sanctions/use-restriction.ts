import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { readRestriction, SanctionsApiError, type Restriction } from './sanctions-api';

type Status = { kind: 'loading' | 'error' } | Restriction;

export function useRestriction(token: string | null, refreshSession: () => Promise<void>) {
  const [result, setResult] = useState<{ token: string; revision: number; status: Status }>();
  const [revision, setRevision] = useState(0);
  const status: Status = result?.token === token && result.revision === revision ? result.status : { kind: 'loading' };
  const retry = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let request: AbortController | null = null;
    const load = () => {
      if (request) return;
      const controller = new AbortController();
      request = controller;
      void readRestriction(token, controller.signal).then(value => {
        if (!cancelled) setResult({ token, revision, status: value });
      }).catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof SanctionsApiError && error.status === 401) void refreshSession();
        setResult({ token, revision, status: { kind: 'error' } });
      }).finally(() => { request = null; });
    };
    load();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') load();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') load();
    }, 30_000);
    return () => {
      cancelled = true;
      request?.abort();
      clearInterval(timer);
      subscription.remove();
    };
  }, [token, revision, refreshSession]);
  return { status, retry };
}
