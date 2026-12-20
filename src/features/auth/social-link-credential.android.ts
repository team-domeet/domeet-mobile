import { isRunningInExpoGo } from 'expo';
import { NativeModules } from 'react-native';

import { SocialLinkRequestError, type LinkAttempt, type LinkProof, type LinkProvider } from './social-link-api';

export async function authenticateSocialLink(provider: LinkProvider, attempt: LinkAttempt): Promise<LinkProof | null> {
  if (isRunningInExpoGo()) throw new SocialLinkRequestError('BUILD_REQUIRED');
  if (Date.now() >= attempt.expiresAt) throw new SocialLinkRequestError('INVALID_SOCIAL_TOKEN');
  let idToken: string | null | undefined;
  if (provider === 'GOOGLE') {
    const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
    const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
    if (!webClientId) throw new SocialLinkRequestError('CONFIGURATION');
    const { GoogleOneTapSignIn, isCancelledResponse, isSuccessResponse } = await import('react-native-nitro-google-signin');
    GoogleOneTapSignIn.configure({ webClientId, iosClientId, nonce: attempt.nonce });
    try {
      await GoogleOneTapSignIn.checkPlayServices();
      const result = await GoogleOneTapSignIn.presentExplicitSignIn();
      if (isCancelledResponse(result)) return null;
      if (isSuccessResponse(result)) idToken = result.data.idToken;
    } finally {
      GoogleOneTapSignIn.configure({ webClientId, iosClientId });
    }
  } else {
    if (!/^[a-f0-9]{32}$/i.test(process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY?.trim() ?? '')) {
      throw new SocialLinkRequestError('CONFIGURATION');
    }
    if (!NativeModules.RNKakaoLogins) throw new SocialLinkRequestError('BUILD_REQUIRED');
    try {
      const { login } = await import('@react-native-seoul/kakao-login');
      idToken = (await login({ nonce: attempt.nonce })).idToken;
    } catch (error) {
      if (error instanceof Error && /cancel(?:led|ed|lation)?\b/i.test(error.message)) return null;
      throw error;
    }
  }
  if (!idToken?.trim() || Date.now() >= attempt.expiresAt) throw new SocialLinkRequestError('INVALID_SOCIAL_TOKEN');
  return { provider, attemptId: attempt.attemptId, idToken };
}
