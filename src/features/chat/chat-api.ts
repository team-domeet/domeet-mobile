import { getApiEndpoint } from '@/features/auth/auth-endpoint';

export type ChatRoom = {
  roomId: number;
  roomType: 'GROUP' | 'OFFICIAL';
  groupName: string;
  unreadCount: number;
  participantCount: number;
  participants: { nickname: string | null }[];
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
};

export type ChatMessage = {
  id: number;
  content: string;
  createdAt: string;
  unreadParticipantCount?: number;
  imageCount: number;
};

export type OutgoingMessage = { clientMessageId: string; content: string };

export class ChatRequestError extends Error {
  constructor(readonly status: number) {
    super('Chat request failed');
  }
}

async function request(token: string, path: string, options: RequestInit = {}) {
  const url = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, path);
  if (!url) throw new Error('Missing chat endpoint');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, {
      ...options,
      headers: { Authorization: `Bearer ${token}`, ...options.headers },
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) throw new ChatRequestError(response.status);
    return response.status === 204 ? undefined : await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export function listChatRooms(token: string): Promise<ChatRoom[]> {
  return request(token, 'chat-rooms');
}

export function listChatMessages(token: string, roomId: number, cursor?: string):
  Promise<{ messages: ChatMessage[]; nextCursor: string | null }> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return request(token, `chat-rooms/${roomId}/messages${query}`);
}

export function syncChatMessages(token: string, roomId: number, afterMessageId: number):
  Promise<{ messages: ChatMessage[]; nextAfterMessageId: number | null }> {
  return request(token, `chat-rooms/${roomId}/messages/sync?afterMessageId=${afterMessageId}`);
}

function sendChatText(token: string, roomId: number, message: OutgoingMessage):
  Promise<Pick<ChatMessage, 'id' | 'content' | 'createdAt'>> {
  return request(token, `chat-rooms/${roomId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(message),
  });
}

export async function sendChatTextWithRetry(token: string, roomId: number, message: OutgoingMessage) {
  try {
    return await sendChatText(token, roomId, message);
  } catch (error) {
    if (!canRetrySend(error)) throw error;
    return sendChatText(token, roomId, message);
  }
}

export async function markChatRead(token: string, roomId: number, messageId: number) {
  await request(token, `chat-rooms/${roomId}/read-position`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messageId }),
  });
}

export function isUnavailableRoom(error: unknown) {
  return error instanceof ChatRequestError && (error.status === 403 || error.status === 404);
}

export function canRetrySend(error: unknown) {
  return !(error instanceof ChatRequestError) || error.status >= 500;
}
