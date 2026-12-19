import { isRunningInExpoGo } from 'expo';
import { NativeModules } from 'react-native';

import { getAuthEndpoint } from './auth-endpoint';
import { submitSocialIdToken, type GoogleLoginOutcome } from './google-login-api';
import { requestSocialLoginAttempt } from './social-login-attempt-api';

export async function signInWithKakao(): Promise<GoogleLoginOutcome> {
  if (isRunningInExpoGo()) return 'buildRequired';
  const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  const attemptEndpoint = getAuthEndpoint(baseUrl, 'social-login-attempts');
  const loginEndpoint = getAuthEndpoint(baseUrl, 'social-logins');
  if (!/^[a-f0-9]{32}$/i.test(process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY?.trim() ?? '') ||
    !attemptEndpoint || !loginEndpoint) return 'configuration';
  if (!NativeModules.RNKakaoLogins) return 'buildRequired';

  const attempt = await requestSocialLoginAttempt(attemptEndpoint, 'KAKAO');
  if (typeof attempt === 'string') return attempt;

  try {
    const { login } = await import('@react-native-seoul/kakao-login');
    const { idToken } = await login({ nonce: attempt.nonce });
    if (!idToken?.trim() || Date.now() >= attempt.expiresAt) return 'failure';
    return submitSocialIdToken(loginEndpoint, { provider: 'KAKAO', idToken, attemptId: attempt.attemptId });
  } catch (error) {
    if (error instanceof Error && /cancel(?:led|ed|lation)?\b/i.test(error.message)) return 'cancelled';
    return 'failure';
  }
}
