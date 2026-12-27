import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { GroupRequestError, listFavoriteGroups, setGroupFavorite } from './group-api';

export function useHomeFavorites(token: string, onExpired: () => Promise<void>) {
  const [ids, setIds] = useState<Set<number>>();
  const [error, setError] = useState('');
  const retry = useRef<() => void>(() => {});
  const [saving, setSaving] = useState<number>();
  const action = useRef<AbortController | null>(null);

  const reload = useCallback(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let active = true;
    setIds(undefined);
    setError('');
    setSaving(undefined);
    async function load() {
      const saved = new Set<number>();
      const seen = new Set<string>();
      let cursor: string | null = null;
      do {
        const page = await listFavoriteGroups(token, cursor, controller.signal);
        if (!active) return;
        page.groups.forEach((group) => saved.add(group.groupId));
        cursor = page.nextCursor;
        if (cursor && seen.has(cursor)) throw new Error('Repeated cursor');
        if (cursor) seen.add(cursor);
      } while (cursor);
      setIds(saved);
    }
    void load().catch((cause) => {
      if (!active) return;
      if (cause instanceof GroupRequestError && cause.status === 401) void onExpired();
      setError('관심 그룹을 불러오지 못했어요.');
    }).finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
      action.current?.abort();
      action.current = null;
    };
  }, [token, onExpired]);

  useFocusEffect(useCallback(() => {
    let cleanup = reload();
    retry.current = () => {
      cleanup();
      cleanup = reload();
    };
    return () => {
      retry.current = () => {};
      cleanup();
    };
  }, [reload]));

  async function toggle(id: number) {
    if (!ids || action.current) return;
    const controller = new AbortController();
    action.current = controller;
    const timer = setTimeout(() => controller.abort(), 12000);
    setSaving(id);
    setError('');
    try {
      const add = !ids.has(id);
      await setGroupFavorite(token, id, add, controller.signal);
      if (action.current !== controller) return;
      const next = new Set(ids);
      if (add) next.add(id);
      else next.delete(id);
      setIds(next);
    } catch (cause) {
      if (action.current !== controller) return;
      if (cause instanceof GroupRequestError && cause.status === 401) void onExpired();
      setError(cause instanceof GroupRequestError && cause.code === 'FAVORITE_GROUP_LIMIT_EXCEEDED'
        ? '관심 그룹은 최대 100개까지 등록할 수 있어요.' : '관심 상태를 변경하지 못했어요.');
    } finally {
      clearTimeout(timer);
      if (action.current === controller) {
        action.current = null;
        setSaving(undefined);
      }
    }
  }
  return { ids, error, saving, toggle, retry: () => retry.current() };
}
