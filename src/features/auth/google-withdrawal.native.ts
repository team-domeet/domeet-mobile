import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';

export async function revokeWithdrawnGoogleAccount(encodedSubject: string): Promise<boolean> {
  if (Platform.OS !== 'android' || isRunningInExpoGo()) return false;
  try {
    const subject = decodeURIComponent(encodedSubject);
    if (!/^[A-Za-z0-9_-]{1,255}$/.test(subject)) return false;
    const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
    if (!webClientId) return false;
    const { GoogleOneTapSignIn } = await import('react-native-nitro-google-signin');
    GoogleOneTapSignIn.configure({ webClientId });
    await GoogleOneTapSignIn.revokeAccess(subject);
    return true;
  } catch {
    return false;
  }
}
