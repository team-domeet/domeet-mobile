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

async function request(token: string, path: string, method: 'GET' | 'PUT') {
  const url = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, path);
  if (!url) throw new Error('Missing notification endpoint');
  const controller = new AbortController();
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
  }
}

export async function listNotifications(token: string, beforeId?: number): Promise<InboxPage> {
  const query = beforeId === undefined ? '' : `?beforeId=${beforeId}`;
  return request(token, `notifications${query}`, 'GET');
}

export async function markNotificationRead(token: string, notificationId: number) {
  await request(token, `notifications/${notificationId}/read`, 'PUT');
}

export function getNotificationVoteStatus(token: string, matchRequestId: number): Promise<NotificationVoteStatus> {
  return request(token, `match-requests/${matchRequestId}/vote-status`, 'GET');
}
