import { useEffect, useState } from 'react';
import { getApiEndpoint } from './auth-endpoint';

type Option<T> = { value: T; label: string };

function readOptions<T>(raw: string | undefined, isValue: (value: unknown) => value is T): Option<T>[] {
  if (!raw) return [];
  try {
    const items: unknown = JSON.parse(raw);
    if (!Array.isArray(items)) return [];
    const options: Option<T>[] = [];
    const values = new Set<T>();
    for (const item of items) {
      if (!item || !isValue(item.value) || typeof item.label !== 'string' ||
        !item.label.trim() || values.has(item.value)) return [];
      values.add(item.value);
      options.push({ value: item.value, label: item.label.trim() });
    }
    return options;
  } catch {
    return [];
  }
}

export const signupRegions = readOptions(process.env.EXPO_PUBLIC_SIGNUP_REGIONS,
  (value): value is string => typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= 20);

export const signupInterests = readOptions(process.env.EXPO_PUBLIC_SIGNUP_INTERESTS,
  (value): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 32767);

export type ProfileOptions = { regions: Option<string>[]; interests: Option<number>[] };

export function parseProfileOptions(value: unknown): ProfileOptions {
  if (!value || typeof value !== 'object' || !('regions' in value) || !Array.isArray(value.regions)
    || !('interests' in value) || !Array.isArray(value.interests)) throw new Error('Invalid profile options');
  const regions = value.regions.map((item: unknown) => {
    if (!item || typeof item !== 'object' || !('code' in item) || typeof item.code !== 'string'
      || !item.code.trim() || item.code.length > 20 || !('name' in item) || typeof item.name !== 'string'
      || !item.name.trim()) throw new Error('Invalid region');
    return { value: item.code, label: item.name };
  });
  const interests = value.interests.map((item: unknown) => {
    if (!item || typeof item !== 'object' || !('id' in item) || typeof item.id !== 'number'
      || !Number.isInteger(item.id) || item.id < 1 || item.id > 32767 || !('name' in item)
      || typeof item.name !== 'string' || !item.name.trim()) throw new Error('Invalid interest');
    return { value: item.id, label: item.name };
  });
  if (new Set(regions.map(({ value }) => value)).size !== regions.length
    || new Set(interests.map(({ value }) => value)).size !== interests.length) throw new Error('Duplicate options');
  return { regions, interests };
}

export function useProfileOptions(enabled: boolean) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; options: ProfileOptions | null }>();
  useEffect(() => {
    if (!enabled) return;
    const endpoint = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, 'users/profile-options');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    let active = true;
    async function load() {
      try {
        if (!endpoint) throw new Error('Missing API endpoint');
        const response = await fetch(endpoint, { signal: controller.signal, redirect: 'error', cache: 'no-store' });
        if (!response.ok) throw new Error('Profile options unavailable');
        const options = parseProfileOptions(await response.json());
        if (active) setResult({ attempt, options });
      } catch {
        if (active) setResult({ attempt, options: null });
      } finally {
        clearTimeout(timeout);
      }
    }
    void load();
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [attempt, enabled]);
  const current = enabled && result?.attempt === attempt ? result : undefined;
  return {
    options: current?.options,
    loading: enabled && !current,
    retry: () => setAttempt((value) => value + 1),
  };
}