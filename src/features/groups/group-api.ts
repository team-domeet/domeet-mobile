import { getApiEndpoint } from '@/features/auth/auth-endpoint';

export type MyGroups = {
  selectedGroupId: number | null;
  groups: { groupId: number; name: string; memberCount: number }[];
};

export type GroupDetail = {
  id: number;
  name: string;
  description: string | null;
  profileImageKey: string | null;
  region: { name: string };
  interests: { id: number; name: string }[];
  memberCount: number;
  members: { nickname: string }[];
  isFavorite: boolean;
};

export type GroupCard = Pick<GroupDetail, 'id' | 'name' | 'region' | 'interests' | 'memberCount' | 'profileImageKey'>;
type GroupPage = { groups: GroupCard[]; nextCursor: string | null };

export type DiscoveryFilter = {
  gender: 'ALL' | 'MALE' | 'FEMALE' | 'MIXED';
  minAge: number | null;
  maxAge: number | null;
  regionCodes: string[];
  interestIds: number[];
};
export type DiscoveryRegion = { code: string; name: string; parentCode: string | null; level: 'SIDO' | 'SIGUNGU' | 'EUPMYEONDONG' };
export type DiscoveryOptions = { regions: DiscoveryRegion[]; interests: { id: number; name: string }[] };
export const defaultDiscoveryFilter: DiscoveryFilter = { gender: 'ALL', minAge: null, maxAge: null, regionCodes: [], interestIds: [] };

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
  constructor(readonly status: number, readonly code?: string) {
    super('Group request failed');
  }
}

async function request(token: string, path: string, signal: AbortSignal,
  method: 'GET' | 'PUT' | 'DELETE' = 'GET', body?: { groupId: number } | DiscoveryFilter) {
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
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const code = body && typeof body === 'object' && 'code' in body && typeof body.code === 'string' ? body.code : undefined;
    throw new GroupRequestError(response.status, code);
  }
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

export async function getDiscoveryFilter(token: string, signal: AbortSignal): Promise<DiscoveryFilter> {
  return (await request(token, 'users/me/discover-filter', signal)).json();
}
export async function getDiscoveryOptions(token: string, signal: AbortSignal): Promise<DiscoveryOptions> {
  return (await request(token, 'users/me/discover-filter-options', signal)).json();
}
export async function saveDiscoveryFilter(token: string, filter: DiscoveryFilter, signal: AbortSignal): Promise<DiscoveryFilter> {
  return (await request(token, 'users/me/discover-filter', signal, 'PUT', filter)).json();
}

export async function listGroups(token: string, name: string, filter: DiscoveryFilter, cursor: string | null, signal: AbortSignal): Promise<GroupPage> {
  const query = new URLSearchParams();
  if (name) query.set('name', name);
  else for (const code of filter.regionCodes) query.append('regionCode', code);
  if (filter.gender !== 'ALL') query.set('gender', filter.gender);
  if (filter.minAge !== null && filter.maxAge !== null) {
    query.set('minAge', String(filter.minAge));
    query.set('maxAge', String(filter.maxAge));
  }
  for (const id of filter.interestIds) query.append('interestId', String(id));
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
