import { getApiEndpoint } from '@/features/auth/auth-endpoint';

export type VoteChoice = 'APPROVE' | 'REJECT';
export type MatchVoteStatus = {
  matchRequestId: number;
  status: 'VOTING' | 'MATCHED' | 'FAILED' | 'ENDED';
  myChoice: VoteChoice | null;
  canVote: boolean;
  remainingSeconds: number;
  groups: { groupId: number; groupName?: string | null; groupDescription?: string | null; eligibleVoterCount: number; approveCount: number }[];
};

export type ActiveMatchVote = {
  matchRequestId: number;
  requesterGroupId: number;
  requesterGroupName: string;
  targetGroupId: number;
  targetGroupName: string;
  status: 'VOTING';
  hasVoted: boolean;
  expiresAt: string;
  remainingSeconds: number;
};

export class MatchingRequestError extends Error {
  constructor(readonly status: number, readonly code?: string) {
    super('Matching request failed');
  }
}

async function request(token: string, path: string, signal: AbortSignal, method: 'GET' | 'POST', choice?: VoteChoice) {
  const url = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, path);
  if (!url) throw new Error('Missing matching endpoint');
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(choice && { 'Content-Type': 'application/json' }) },
    body: choice ? JSON.stringify({ choice }) : undefined,
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new MatchingRequestError(response.status, body?.code);
  }
  return response.json();
}

export type MatchPairStatus = {
  selectedGroupId: number | null;
  status: 'NONE' | 'VOTING' | 'MATCHED' | 'COOLDOWN';
  matchRequestId: number | null;
  reapplyAvailableAt: string | null;
};

export function getMatchPairStatus(token: string, groupId: number, signal: AbortSignal): Promise<MatchPairStatus> {
  return request(token, `groups/${groupId}/match-status`, signal, 'GET');
}

export function createMatchRequest(token: string, groupId: number, signal: AbortSignal): Promise<{ matchRequestId: number }> {
  return request(token, `groups/${groupId}/match-requests`, signal, 'POST');
}

export function getMatchVoteStatus(token: string, matchRequestId: number, signal: AbortSignal): Promise<MatchVoteStatus> {
  return request(token, `match-requests/${matchRequestId}/vote-status`, signal, 'GET');
}

export function listActiveMatchVotes(token: string, signal: AbortSignal): Promise<{ votes: ActiveMatchVote[] }> {
  return request(token, 'users/me/active-match-votes', signal, 'GET');
}

export async function submitMatchVote(token: string, matchRequestId: number, choice: VoteChoice, signal: AbortSignal) {
  await request(token, `match-requests/${matchRequestId}/votes`, signal, 'POST', choice);
}

export type CompletedMatchVote = {
  matchRequestId: number;
  myGroupName: string;
  targetGroupName: string;
  myChoice: VoteChoice;
  status: Exclude<MatchVoteStatus['status'], 'VOTING'>;
  voteEndedAt: string;
};

export function listMatchHistory(token: string, signal: AbortSignal, cursor?: string):
  Promise<{ votes: CompletedMatchVote[]; nextCursor: string | null }> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return request(token, 'users/me/match-votes' + query, signal, 'GET');
}
