import { isRunningInExpoGo } from 'expo';
import { NativeModules, Platform } from 'react-native';

import { getAuthEndpoint } from './auth-endpoint';
import { submitSocialIdToken, type GoogleLoginOutcome } from './google-login-api';

export async function signInWithKakao(): Promise<GoogleLoginOutcome> {
  if (isRunningInExpoGo()) return 'buildRequired';
  const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  const attemptEndpoint = getAuthEndpoint(baseUrl, 'social-login-attempts');
  const loginEndpoint = getAuthEndpoint(baseUrl, 'social-logins');
  if (!/^[a-f0-9]{32}$/i.test(process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY?.trim() ?? '') ||
    !attemptEndpoint || !loginEndpoint) return 'configuration';
  if (!NativeModules.RNKakaoLogins) return 'buildRequired';

  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  let attempt: unknown;
  try {
    const response = await fetch(attemptEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'KAKAO' }),
      redirect: 'error',
      signal: controller.signal,
    });
    if (response.status !== 201) return 'serverUnavailable';
    attempt = await response.json().catch(() => null);
  } catch {
    return 'network';
  } finally {
    clearTimeout(timeout);
  }
  if (!attempt || typeof attempt !== 'object' || !('attemptId' in attempt) ||
    typeof attempt.attemptId !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(attempt.attemptId) ||
    !('nonce' in attempt) || typeof attempt.nonce !== 'string' || !attempt.nonce.trim() ||
    !('expiresIn' in attempt) || typeof attempt.expiresIn !== 'number' ||
    !Number.isSafeInteger(attempt.expiresIn) || attempt.expiresIn < 1) return 'serverUnavailable';

  try {
    const { login, loginWithKakaoAccount } = await import('@react-native-seoul/kakao-login');
    const authenticate = Platform.OS === 'ios' ? loginWithKakaoAccount : login;
    const { idToken } = await authenticate({ nonce: attempt.nonce });
    if (!idToken?.trim() || Date.now() >= startedAt + attempt.expiresIn * 1000) return 'failure';
    return submitSocialIdToken(loginEndpoint, { provider: 'KAKAO', idToken, attemptId: attempt.attemptId });
  } catch (error) {
    if (error instanceof Error && /cancel(?:led|ed|lation)?\b/i.test(error.message)) return 'cancelled';
    return 'failure';
  }
}
