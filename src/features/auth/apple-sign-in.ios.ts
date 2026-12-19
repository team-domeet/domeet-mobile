import { isRunningInExpoGo } from 'expo';
import { getAuthEndpoint } from './auth-endpoint';
import { submitSocialIdToken, type GoogleLoginOutcome } from './google-login-api';
import { requestSocialLoginAttempt } from './social-login-attempt-api';

export async function signInWithApple(): Promise<GoogleLoginOutcome> {
  if (isRunningInExpoGo()) return 'buildRequired';
  const attemptEndpoint = getAuthEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, 'social-login-attempts');
  const loginEndpoint = getAuthEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, 'social-logins');
  if (!attemptEndpoint || !loginEndpoint) return 'configuration';

  try {
    const apple = await import('expo-apple-authentication');
    if (!await apple.isAvailableAsync()) return 'buildRequired';
    const attempt = await requestSocialLoginAttempt(attemptEndpoint, 'APPLE');
    if (typeof attempt === 'string') return attempt;
    const credential = await apple.signInAsync({ nonce: attempt.nonce, state: attempt.attemptId });
    if (credential.state !== attempt.attemptId || !credential.identityToken?.trim() ||
      !credential.authorizationCode?.trim() || Date.now() >= attempt.expiresAt) return 'failure';
    return submitSocialIdToken(loginEndpoint, {
      provider: 'APPLE', idToken: credential.identityToken, attemptId: attempt.attemptId,
      authorizationCode: credential.authorizationCode,
    });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ERR_REQUEST_CANCELED') return 'cancelled';
    return 'failure';
  }
}
