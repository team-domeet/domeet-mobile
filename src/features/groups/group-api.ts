import { getApiEndpoint } from '@/features/auth/auth-endpoint';

export type MyGroups = {
  selectedGroupId: number | null;
  groups: { groupId: number; name: string; memberCount: number }[];
};

export type GroupDetail = {
  id: number;
  name: string;
  description: string | null;
  region: { name: string };
  interests: { id: number; name: string }[];
  memberCount: number;
  members: { nickname: string }[];
  isFavorite: boolean;
};

export type GroupCard = Pick<GroupDetail, 'id' | 'name' | 'region' | 'interests' | 'memberCount'>;
type GroupPage = { groups: GroupCard[]; nextCursor: string | null };

export type RecentGroup = {
  groupId: number;
  name: string;
  region: { code: string; name: string };
  memberCount: number;
  viewedAt: string;
};

export type FavoriteGroup = {
  groupId: number;
  name: string;
  profileImageKey: string | null;
  region: { code: string; name: string };
  memberCount: number;
  favoritedAt: string;
};

export class GroupRequestError extends Error {
  constructor(readonly status: number) {
    super('Group request failed');
  }
}

async function request(token: string, path: string, signal: AbortSignal,
  method: 'GET' | 'PUT' | 'DELETE' = 'GET', body?: { groupId: number }) {
  const url = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, path);
  if (!url) throw new Error('Missing group endpoint');

  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  if (!response.ok) throw new GroupRequestError(response.status);
  return response;
}

export async function getMyGroups(token: string, signal: AbortSignal): Promise<MyGroups> {
  return (await request(token, 'users/me/groups', signal)).json();
}

export async function selectMyGroup(token: string, groupId: number, signal: AbortSignal) {
  await request(token, 'users/me/groups/selected', signal, 'PUT', { groupId });
}

export async function getGroupDetail(token: string, groupId: number, signal: AbortSignal): Promise<GroupDetail> {
  return (await request(token, `groups/${groupId}`, signal)).json();
}

export async function listGroups(token: string, name: string, cursor: string | null, signal: AbortSignal): Promise<GroupPage> {
  const query = new URLSearchParams();
  if (name) query.set('name', name);
  if (cursor) query.set('cursor', cursor);
  const encoded = query.toString();
  return (await request(token, encoded ? `groups?${encoded}` : 'groups', signal)).json();
}

export async function listRecentGroups(token: string, signal: AbortSignal): Promise<{ groups: RecentGroup[] }> {
  return (await request(token, 'users/me/recent-groups', signal)).json();
}

export async function deleteRecentGroup(token: string, groupId: number, signal: AbortSignal) {
  await request(token, `users/me/recent-groups/${groupId}`, signal, 'DELETE');
}

export async function listFavoriteGroups(token: string, cursor: string | null, signal: AbortSignal):
  Promise<{ groups: FavoriteGroup[]; nextCursor: string | null }> {
  const path = cursor ? 'users/me/favorite-groups?cursor=' + encodeURIComponent(cursor) : 'users/me/favorite-groups';
  return (await request(token, path, signal)).json();
}

export async function setGroupFavorite(token: string, groupId: number, favorite: boolean, signal: AbortSignal) {
  await request(token, `users/me/favorite-groups/${groupId}`, signal, favorite ? 'PUT' : 'DELETE');
}
