import { getApiEndpoint } from '@/features/auth/auth-endpoint';

import { GroupRequestError } from './group-api';
import { invitationLink, parseInvitationLink } from './invitation-link';

export type InvitationPreview = { groupId: number; groupName: string; memberCount: number };

export async function issueInvitation(groupId: number, accessToken: string, signal: AbortSignal) {
  const endpoint = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, `groups/${groupId}/invitations`);
  if (!endpoint) throw new GroupRequestError(0);
  const response = await fetch(endpoint, {
    method: 'POST', headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'omit', cache: 'no-store', redirect: 'error', signal,
  });
  const data = await response.json().catch(() => null);
  if (response.status !== 201) throw new GroupRequestError(response.status, data?.code);
  if (typeof data?.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(data.token)
    || typeof data.expiresAt !== 'string' || !(Date.parse(data.expiresAt) > Date.now())) {
    throw new GroupRequestError(502);
  }
  return { link: invitationLink(data.token), expiresAt: Date.parse(data.expiresAt) };
}

export function readInvitationToken(input: string) {
  const prefix = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, 'group-invitations/');
  const value = input.trim();
  const linked = parseInvitationLink(value);
  if (linked) return linked;
  const token = prefix && value.startsWith(prefix) ? value.slice(prefix.length) : value;
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

async function invitationRequest(token: string, signal: AbortSignal, accessToken?: string) {
  const accepting = accessToken !== undefined;
  const endpoint = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, `group-invitations/${token}${accepting ? '/accept' : ''}`);
  if (!endpoint || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new GroupRequestError(400);
  const response = await fetch(endpoint, {
    method: accepting ? 'POST' : 'GET',
    headers: accepting ? { Authorization: `Bearer ${accessToken}` } : {},
    credentials: 'omit', cache: 'no-store', redirect: 'error', signal,
  });
  const data: unknown = await response.json().catch(() => null);
  if (response.status !== (accepting ? 201 : 200) || !data || typeof data !== 'object') {
    const code = data && typeof data === 'object' && 'code' in data && typeof data.code === 'string' ? data.code : undefined;
    throw new GroupRequestError(response.status, code);
  }
  if (!('groupId' in data) || typeof data.groupId !== 'number' || !Number.isSafeInteger(data.groupId) || data.groupId < 1) {
    throw new GroupRequestError(502);
  }
  return { data, groupId: data.groupId };
}

export async function previewInvitation(token: string, signal: AbortSignal): Promise<InvitationPreview> {
  const { data, groupId } = await invitationRequest(token, signal);
  if (!('groupName' in data) || typeof data.groupName !== 'string' ||
      !('memberCount' in data) || typeof data.memberCount !== 'number' || !Number.isInteger(data.memberCount)) {
    throw new GroupRequestError(502);
  }
  return { groupId, groupName: data.groupName, memberCount: data.memberCount };
}

export async function acceptInvitation(token: string, accessToken: string, signal: AbortSignal) {
  return (await invitationRequest(token, signal, accessToken)).groupId;
}
