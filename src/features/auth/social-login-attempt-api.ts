import type { GoogleLoginFeedback } from './google-login-api';

type LoginAttempt = { attemptId: string; nonce: string; expiresAt: number };

export async function requestSocialLoginAttempt(endpoint: string, provider: 'KAKAO' | 'APPLE'):
  Promise<LoginAttempt | GoogleLoginFeedback> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider }),
      redirect: 'error',
      signal: controller.signal,
    });
    if (response.status !== 201) return 'serverUnavailable';
    const attempt: unknown = await response.json().catch(() => null);
    if (!attempt || typeof attempt !== 'object' || !('attemptId' in attempt) ||
      typeof attempt.attemptId !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(attempt.attemptId) ||
      !('nonce' in attempt) || typeof attempt.nonce !== 'string' || !attempt.nonce.trim() ||
      !('expiresIn' in attempt) || typeof attempt.expiresIn !== 'number' ||
      !Number.isSafeInteger(attempt.expiresIn) || attempt.expiresIn < 1) return 'serverUnavailable';
    return { attemptId: attempt.attemptId, nonce: attempt.nonce, expiresAt: startedAt + attempt.expiresIn * 1000 };
  } catch {
    return 'network';
  } finally {
    clearTimeout(timeout);
  }
}
