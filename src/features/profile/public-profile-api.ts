import { getApiEndpoint } from '@/features/auth/auth-endpoint';

export type PublicMemberProfile = {
  nickname: string;
  isLeader: boolean;
  age?: number;
  gender?: 'MALE' | 'FEMALE';
  profileImageKey: string;
  bio: string | null;
  interests: { id: number; name: string }[];
};

export class PublicProfileRequestError extends Error {
  constructor(readonly status: number) {
    super('Public profile request failed');
  }
}

export async function listPublicMemberProfiles(token: string, groupId: number, signal: AbortSignal): Promise<{ members: PublicMemberProfile[] }> {
  const url = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, `groups/${groupId}/member-profiles`);
  if (!url) throw new Error('Missing public profile endpoint');
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  if (!response.ok) throw new PublicProfileRequestError(response.status);
  return response.json();
}
