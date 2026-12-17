import { getApiEndpoint } from '@/features/auth/auth-endpoint';

export async function syncAndroidPushToken(accessToken: string, token: string | null, signal: AbortSignal) {
  const url = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, 'notifications/push-token');
  if (!url) throw new Error('Missing push registration endpoint');
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) abort();
  else signal.addEventListener('abort', abort);
  const timer = setTimeout(abort, 12_000);
  try {
    const response = await fetch(url, {
      method: token === null ? 'DELETE' : 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(token === null ? {} : { 'Content-Type': 'application/json' }),
      },
      body: token === null ? undefined : JSON.stringify({ token, platform: 'ANDROID' }),
      redirect: 'error',
      credentials: 'omit',
      signal: controller.signal,
    });
    if (response.status !== 204) throw new Error('Push registration failed');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
