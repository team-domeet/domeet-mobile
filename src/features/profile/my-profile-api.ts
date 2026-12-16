import { getApiEndpoint } from '@/features/auth/auth-endpoint';

export type MyProfile = {
  nickname: string;
  bio: string | null;
  region: { code: string; name: string };
  interests: { id: number; name: string }[];
};

export async function getMyProfile(token: string, signal: AbortSignal): Promise<MyProfile | 'expired' | 'unavailable'> {
  const url = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, 'users/me/profile');
  if (!url) throw new Error('Missing profile endpoint');

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  if (response.status === 401) return 'expired';
  if (response.status === 403 || response.status === 404) return 'unavailable';
  if (!response.ok) throw new Error('Profile request failed');
  return response.json();
}
