import { getApiEndpoint, getAuthEndpoint } from './auth-endpoint';

export function parseMemberTokens(body: object, requestStartedAt: number) {
  if (
    !('accessToken' in body) || typeof body.accessToken !== 'string' || !body.accessToken.trim() ||
    !('refreshToken' in body) || typeof body.refreshToken !== 'string' || !body.refreshToken.trim() ||
    !('accessTokenExpiresIn' in body) || typeof body.accessTokenExpiresIn !== 'number' ||
    !Number.isInteger(body.accessTokenExpiresIn) || body.accessTokenExpiresIn <= 0 ||
    body.accessTokenExpiresIn > Math.floor(2_147_483_647 / 1000)
  ) return null;

  return {
    accessToken: body.accessToken,
    refreshToken: body.refreshToken,
    expiresAt: requestStartedAt + body.accessTokenExpiresIn * 1000,
  };
}

export type MemberTokens = NonNullable<ReturnType<typeof parseMemberTokens>>;

export type LogoutScope = 'current' | 'all';

export class LogoutRequestError extends Error {
  constructor(readonly status: number) {
    super('Logout unavailable');
  }
}

export class WithdrawalRequestError extends Error {
  constructor(readonly status: number) {
    super('Account withdrawal failed');
  }
}

export async function withdrawMember(accessToken: string) {
  const endpoint = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, 'users/me');
  if (!endpoint) throw new Error('Missing withdrawal endpoint');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(endpoint, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    });
    if (response.status !== 204) throw new WithdrawalRequestError(response.status);
    return response.headers.get('X-Domeet-Google-Unlink-Subject');
  } finally {
    clearTimeout(timer);
  }
}

export async function logoutMember(accessToken: string, scope: LogoutScope) {
  const endpoint = getAuthEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL,
    scope === 'all' ? 'all-device-logouts' : 'logouts');
  if (!endpoint) throw new Error('Missing logout endpoint');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      redirect: 'error',
      signal: controller.signal,
    });
    if (response.status === 204) return;
    throw new LogoutRequestError(response.status);
  } finally {
    clearTimeout(timer);
  }
}

export async function refreshMemberTokens(refreshToken: string): Promise<MemberTokens | 'rejected'> {
  const endpoint = getAuthEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, 'token-refreshes');
  if (!endpoint) throw new Error('Missing refresh endpoint');
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      redirect: 'error',
      signal: controller.signal,
    });
    if (response.status === 401) return 'rejected';
    if (response.status === 200) {
      const body: unknown = await response.json();
      const tokens = body && typeof body === 'object' ? parseMemberTokens(body, startedAt) : null;
      if (tokens) return tokens;
    }
    throw new Error('Session refresh unavailable');
  } finally {
    clearTimeout(timer);
  }
}
