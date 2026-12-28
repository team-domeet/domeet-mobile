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

async function request(token: string, path: string, method: 'GET' | 'PUT', signal?: AbortSignal, body?: string) {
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
      headers: body === undefined ? { Authorization: `Bearer ${token}` }
        : { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body,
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

export async function hasUnreadNotifications(token: string, signal: AbortSignal): Promise<boolean> {
  const result = await request(token, 'notifications/unread-status', 'GET', signal);
  return result.hasUnread === true;
}

export async function getPushPreference(token: string, roomId: number | undefined, signal: AbortSignal): Promise<boolean> {
  if (roomId === undefined) {
    const result: { pushEnabled: boolean } = await request(token, 'notifications/push-settings', 'GET', signal);
    return result.pushEnabled;
  }
  const result: { pushMuted: boolean } = await request(token, `chat-rooms/${roomId}/push-settings`, 'GET', signal);
  return result.pushMuted;
}

export async function setPushPreference(token: string, roomId: number | undefined, value: boolean, signal: AbortSignal) {
  if (roomId === undefined) {
    await request(token, 'notifications/push-settings', 'PUT', signal, JSON.stringify({ pushEnabled: value }));
  } else {
    await request(token, `chat-rooms/${roomId}/push-settings`, 'PUT', signal, JSON.stringify({ pushMuted: value }));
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
