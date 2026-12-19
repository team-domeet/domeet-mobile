import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { GroupRequestError } from './group-api';

type ResourceState<T> =
  | { status: 'loading' | 'failed' | 'unavailable' }
  | { status: 'ready'; data: T };

export function useGroupResource<T>(
  load: (signal: AbortSignal) => Promise<T>,
  refreshSession: () => Promise<void>,
) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ revision: number; state: ResourceState<T> }>();
  const state: ResourceState<T> = result?.revision === revision ? result.state : { status: 'loading' };
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState(false);
  const action = useRef<AbortController | null>(null);

  function reload() {
    setRevision((value) => value + 1);
  }

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    let active = true;
    setResult({ revision, state: { status: 'loading' } });
    const timeout = setTimeout(() => controller.abort(), 12_000);
    void load(controller.signal).then((data) => {
      if (active) setResult({ revision, state: { status: 'ready', data } });
    }).catch(async (error: unknown) => {
      if (!active) return;
      if (error instanceof GroupRequestError && error.status === 401) {
        await refreshSession();
      }
      if (!active) return;
      const unavailable = error instanceof GroupRequestError && (error.status === 403 || error.status === 404);
      setResult({ revision, state: { status: unavailable ? 'unavailable' : 'failed' } });
    }).finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
      action.current?.abort();
    };
  }, [load, refreshSession, revision]));

  async function update(save: (signal: AbortSignal) => Promise<void>) {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setSaving(true);
    setActionError(false);
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 12_000);
    try {
      await save(controller.signal);
      if (!controller.signal.aborted) reload();
    } catch (error) {
      if (controller.signal.aborted && !timedOut) return;
      if (error instanceof GroupRequestError && error.status === 401) await refreshSession();
      if (!controller.signal.aborted || timedOut) {
        setActionError(true);
        reload();
      }
    } finally {
      clearTimeout(timeout);
      action.current = null;
      setSaving(false);
    }
  }

  return { state, reload, update, saving, actionError };
}
