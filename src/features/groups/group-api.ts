import { getApiEndpoint } from '@/features/auth/auth-endpoint';

export type GroupDraft = {
  name: string;
  description: string | null;
  profileImageKey: string | null;
  regionCode: string;
  interestIds: number[];
};

export type MyGroups = {
  selectedGroupId: number | null;
  groups: { groupId: number; name: string; memberCount: number; profileImageKey: string | null }[];
};

export type GroupDetail = {
  id: number;
  name: string;
  description: string | null;
  profileImageKey: string | null;
  region: { code: string; name: string };
  interests: { id: number; name: string }[];
  memberCount: number;
  members: { nickname: string }[];
  isFavorite: boolean;
};

export type GroupCard = Pick<GroupDetail, 'id' | 'name' | 'interests' | 'memberCount' | 'profileImageKey' | 'description'> & {
  region: { name: string };
  averageAge: number | null;
  memberProfileImageKeys: string[];
};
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
  profileImageKey: string | null;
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
  method: 'GET' | 'PUT' | 'DELETE' | 'POST' = 'GET', body?: { longitude: number; latitude: number } | { groupId: number } | { targetUserId: number } | DiscoveryFilter | GroupDraft | FormData,
  requestKey?: string) {
  const url = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, path);
  if (!url) throw new Error('Missing group endpoint');

  const json = body !== undefined && !(body instanceof FormData);
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(json && { 'Content-Type': 'application/json' }),
      ...(requestKey && { 'Idempotency-Key': requestKey }) },
    body: json ? JSON.stringify(body) : body as FormData | undefined,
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

export async function uploadGroupPhoto(token: string, photo: FormData, signal: AbortSignal): Promise<{ profileImageKey: string }> {
  return (await request(token, 'groups/photos', signal, 'POST', photo)).json();
}

export async function createGroup(token: string, requestKey: string, draft: GroupDraft, signal: AbortSignal): Promise<{ id: number; createdAt: string }> {
  return (await request(token, 'groups', signal, 'POST', draft, requestKey)).json();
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

export type MapRegion = DiscoveryRegion & {
  fullName: string; longitude: number; latitude: number; version: string;
};
type Ring = [number, number][];
export type Boundary = {
  id: string;
  properties: { attribution: string; version: string };
  geometry: { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };
};

export async function listRegions(token: string, parent: string, query: string, signal: AbortSignal): Promise<MapRegion[]> {
  const params = query ? '?q=' + encodeURIComponent(query) : parent ? '?parentCode=' + encodeURIComponent(parent) : '';
  return (await (await request(token, 'regions' + params, signal)).json()).regions;
}

export async function getBoundary(token: string, code: string, signal: AbortSignal): Promise<Boundary> {
  return (await request(token, 'regions/' + encodeURIComponent(code) + '/boundary', signal)).json();
}

export async function resolveRegion(token: string, longitude: number, latitude: number, signal: AbortSignal): Promise<MapRegion> {
  return (await request(token, 'regions/resolve', signal, 'POST', { longitude, latitude })).json();
}

// Returns null when the point is outside every administrative dong.
export async function resolveRegionCode(token: string, longitude: number, latitude: number, signal: AbortSignal) {
  try {
    return (await resolveRegion(token, longitude, latitude, signal)).code;
  } catch (error) {
    if (error instanceof GroupRequestError && error.status === 404) return null;
    throw error;
  }
}

export type GroupManagement = {
  canManage: boolean;
  isLeader: boolean;
  memberCount: number;
  candidates: { userId: number; nickname: string | null }[];
};

export type PendingDelegation = { delegationId: number; expiresAt: string };

export async function getGroupManagement(token: string, id: number, signal: AbortSignal): Promise<GroupManagement> {
  return (await request(token, `groups/${id}/management`, signal)).json();
}

export async function updateGroup(token: string, id: number, draft: GroupDraft, signal: AbortSignal): Promise<GroupDetail> {
  return (await request(token, `groups/${id}`, signal, 'PUT', draft)).json();
}

export async function getPendingDelegations(token: string, id: number, signal: AbortSignal): Promise<PendingDelegation[]> {
  const response = await request(token, `groups/${id}/leadership-delegations/pending`, signal);
  return (await response.json()).delegations;
}

export async function leaveGroup(token: string, id: number, signal: AbortSignal) {
  await request(token, `groups/${id}/members/me`, signal, 'DELETE');
}

export async function delegateLeader(token: string, id: number, targetUserId: number, signal: AbortSignal) {
  await request(token, `groups/${id}/leadership-delegations`, signal, 'POST', { targetUserId });
}

export async function decideDelegation(token: string, id: number, delegationId: number,
  choice: 'accept' | 'reject', signal: AbortSignal) {
  await request(token, `groups/${id}/leadership-delegations/${delegationId}/${choice}`, signal, 'POST');
}
