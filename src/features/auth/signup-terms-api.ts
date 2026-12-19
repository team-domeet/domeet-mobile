import { getApiEndpoint, getAuthEndpoint } from './auth-endpoint';
import type { SignupTerm } from './signup-terms';

export type SignupTermsResult =
  | 'accepted'
  | 'profile'
  | 'interests'
  | 'configuration'
  | 'invalidConsents'
  | 'invalidToken'
  | 'conflict'
  | 'unavailable'
  | 'network';

export async function submitSignupTerms(
  token: string,
  consents: readonly Pick<SignupTerm, 'id' | 'version'>[],
  controller: AbortController,
): Promise<SignupTermsResult> {
  const endpoint = getAuthEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, 'signup/terms-consents');
  if (!endpoint) return 'configuration';

  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ consents }),
      signal: controller.signal,
      redirect: 'error',
    });

    switch (response.status) {
      case 200: {
        const body: unknown = await response.json().catch(() => null);
        if (!body || typeof body !== 'object' || !('nextStep' in body)) return 'unavailable';
        switch (body.nextStep) {
          case 'IDENTITY_VERIFICATION': return 'accepted';
          case 'PROFILE': return 'profile';
          case 'INTERESTS': return 'interests';
          default: return 'unavailable';
        }
      }
      case 400:
        return 'invalidConsents';
      case 401:
        return 'invalidToken';
      case 409:
        return 'conflict';
      default:
        return 'unavailable';
    }
  } catch {
    return 'network';
  } finally {
    clearTimeout(timeout);
  }
}

export type SignupTermsCatalog = { draft: boolean; terms: SignupTerm[] };

export async function fetchSignupTerms(controller: AbortController): Promise<SignupTermsCatalog> {
  const endpoint = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, 'terms');
  if (!endpoint) throw new Error('Missing API endpoint');
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(endpoint, { signal: controller.signal, redirect: 'error', cache: 'no-store' });
    if (!response.ok) throw new Error('Terms unavailable');
    return parseSignupTerms(await response.json());
  } finally {
    clearTimeout(timeout);
  }
}

export function parseSignupTerms(value: unknown): SignupTermsCatalog {
  if (!value || typeof value !== 'object' || !('draft' in value) || typeof value.draft !== 'boolean'
    || !('terms' in value) || !Array.isArray(value.terms) || value.terms.length !== 2) {
    throw new Error('Invalid terms catalog');
  }
  const terms = value.terms.map((item: unknown): SignupTerm => {
    if (!item || typeof item !== 'object' || !('id' in item) || (item.id !== 'service' && item.id !== 'privacy')
      || !('required' in item) || item.required !== true || !('version' in item) || typeof item.version !== 'string'
      || !item.version.trim() || !('title' in item) || typeof item.title !== 'string' || !item.title.trim()
      || !('body' in item) || typeof item.body !== 'string' || !item.body.trim()) {
      throw new Error('Invalid terms document');
    }
    return { id: item.id, version: item.version, title: item.title, paragraphs: [item.body] };
  });
  if (new Set(terms.map(({ id }) => id)).size !== 2) throw new Error('Duplicate terms');
  return { draft: value.draft, terms };
}