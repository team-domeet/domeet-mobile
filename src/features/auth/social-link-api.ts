import { getAuthEndpoint } from './auth-endpoint';

export type LinkProvider = 'GOOGLE' | 'KAKAO';
export type LinkedProvider = LinkProvider | 'APPLE';
export type LinkAttempt = { attemptId: string; nonce: string; expiresAt: number };
export type LinkProof = { provider: LinkProvider; attemptId: string; idToken: string };

export class SocialLinkRequestError extends Error {
  constructor(readonly code: string) {
    super('Social account link request failed');
  }
}

async function request(token: string, path: string, signal: AbortSignal, body?: object): Promise<unknown> {
  const url = getAuthEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, path);
  if (!url) throw new SocialLinkRequestError('CONFIGURATION');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  signal.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(cancel, 12_000);
  try {
    const response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal, redirect: 'error', credentials: 'omit',
    });
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new SocialLinkRequestError(data && typeof data === 'object' && 'code' in data
      && typeof data.code === 'string' ? data.code : 'UNAVAILABLE');
    return data;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  }
}
export function parseLinkedProviders(data: unknown): LinkedProvider[] {
  if (!data || typeof data !== 'object' || !('providers' in data) || !Array.isArray(data.providers)
    || !data.providers.every((item) => item === 'GOOGLE' || item === 'KAKAO' || item === 'APPLE')
    || new Set(data.providers).size !== data.providers.length) throw new SocialLinkRequestError('UNAVAILABLE');
  return data.providers;
}

function parseAttempt(data: unknown, provider: LinkProvider, startedAt: number): LinkAttempt {
  if (!data || typeof data !== 'object' || !('attemptId' in data) || typeof data.attemptId !== 'string'
    || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(data.attemptId)
    || !('nonce' in data) || typeof data.nonce !== 'string'
    || !(provider === 'GOOGLE' ? /^[\da-f]{64}$/ : /^[\w-]{43}$/).test(data.nonce)
    || !('expiresIn' in data) || typeof data.expiresIn !== 'number' || !Number.isInteger(data.expiresIn)
    || data.expiresIn < 1 || data.expiresIn > 300) throw new SocialLinkRequestError('UNAVAILABLE');
  return { attemptId: data.attemptId, nonce: data.nonce, expiresAt: startedAt + data.expiresIn * 1000 };
}

export async function listLinkedProviders(token: string, signal: AbortSignal) {
  return parseLinkedProviders(await request(token, 'social-accounts', signal));
}

export async function startSocialLink(token: string, provider: LinkProvider, signal: AbortSignal) {
  const startedAt = Date.now();
  return parseAttempt(await request(token, 'social-account-link-attempts', signal, { provider }), provider, startedAt);
}

export async function reauthenticateSocialLink(token: string, existing: LinkProof, targetProvider: LinkProvider, signal: AbortSignal) {
  const startedAt = Date.now();
  return parseAttempt(await request(token, 'social-account-link-reauthentications', signal, { existing, targetProvider }), targetProvider, startedAt);
}

export async function completeSocialLink(token: string, proof: LinkProof, signal: AbortSignal) {
  return parseLinkedProviders(await request(token, 'social-account-links', signal, proof));
}
