import { getApiEndpoint } from '@/features/auth/auth-endpoint';

export type InboxNotification = {
  id: number;
  type: string;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  chatRoomId: number | null;
  matchRequestId: number | null;
  sanctionId?: number | null;
};

type InboxPage = { notifications: InboxNotification[]; nextBeforeId: number | null };

export type NotificationVoteStatus = {
  status: 'VOTING' | 'MATCHED' | 'FAILED' | 'ENDED';
  myChoice: 'APPROVE' | 'REJECT' | null;
  remainingSeconds: number;
  groups: {
    groupId: number;
    eligibleVoterCount: number;
    approveCount: number;
    rejectCount: number;
    pendingCount: number;
  }[];
};

export class NotificationRequestError extends Error {
  constructor(readonly status: number) {
    super('Notification request failed');
  }
}

async function request(token: string, path: string, method: 'GET' | 'PUT', signal?: AbortSignal) {
  const url = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, path);
  if (!url) throw new Error('Missing notification endpoint');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel);
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) throw new NotificationRequestError(response.status);
    return method === 'GET' ? await response.json() : undefined;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}

export async function listNotifications(token: string, beforeId?: number, signal?: AbortSignal): Promise<InboxPage> {
  const query = beforeId === undefined ? '' : `?beforeId=${beforeId}`;
  return request(token, `notifications${query}`, 'GET', signal);
}

export async function markNotificationRead(token: string, notificationId: number, signal?: AbortSignal) {
  await request(token, `notifications/${notificationId}/read`, 'PUT', signal);
}

export function getNotificationVoteStatus(token: string, matchRequestId: number, signal?: AbortSignal): Promise<NotificationVoteStatus> {
  return request(token, `match-requests/${matchRequestId}/vote-status`, 'GET', signal);
}
