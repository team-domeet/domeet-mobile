import { getApiEndpoint } from '@/features/auth/auth-endpoint';

export type MyProfile = {
  nickname: string;
  profileImageKey: string;
  bio: string | null;
  region: { code: string; name: string };
  interests: { id: number; name: string }[];
};

export class ProfileNicknameError extends Error {}

export type ProfileGender = 'MALE' | 'FEMALE';
export type MyProfileEdit = { profile: MyProfile; gender: ProfileGender; birthYear: number | null };
export type ProfileChanges = {
  nickname: string;
  gender: ProfileGender;
  regionCode: string;
  bio: string | null;
  interestIds: number[];
  photoId?: string;
};

async function request<T>(token: string, signal: AbortSignal, path = '', method = 'GET',
  payload?: FormData | ProfileChanges | ProfileVisibility): Promise<T | 'expired' | 'unavailable' | 'invalid'> {
  const url = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, `users/me/profile${path}`);
  if (!url) throw new Error('Missing profile endpoint');

  const json = payload !== undefined && !(payload instanceof FormData);
  const response = await fetch(url, {
    method,
    body: json ? JSON.stringify(payload) : payload as FormData | undefined,
    headers: { Authorization: `Bearer ${token}`, ...(json && { 'Content-Type': 'application/json' }) },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  if (response.status === 401) return 'expired';
  if (response.status === 403 || response.status === 404) return 'unavailable';
  if (response.status === 400 && method !== 'GET') {
    const body: unknown = await response.json().catch(() => null);
    if (body && typeof body === 'object' && 'code' in body && body.code === 'NICKNAME_NOT_ALLOWED') {
      throw new ProfileNicknameError();
    }
    return 'invalid';
  }
  if (!response.ok) throw new Error('Profile request failed');
  return response.json();
}

export async function getMyProfile(token: string, signal: AbortSignal) {
  const result = await request<MyProfile>(token, signal);
  if (result === 'invalid') throw new Error('Unexpected profile response');
  return result;
}

export function getMyProfileEdit(token: string, signal: AbortSignal) {
  return request<MyProfileEdit>(token, signal, '/edit-details');
}

export function updateMyProfile(token: string, changes: ProfileChanges, signal: AbortSignal) {
  return request<MyProfileEdit>(token, signal, '/edit-details', 'PUT', changes);
}

export function uploadMyProfilePhoto(token: string, photo: FormData, signal: AbortSignal) {
  return request<{ photoId: string }>(token, signal, '/photos', 'POST', photo);
}

export type ProfileVisibility = { agePublic: boolean; genderPublic: boolean };

export function profileVisibility(token: string, signal: AbortSignal, changes?: ProfileVisibility) {
  return request<ProfileVisibility>(token, signal, '/visibility', changes ? 'PUT' : 'GET', changes);
}
