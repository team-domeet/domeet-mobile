import { fetch as expoFetch } from 'expo/fetch';

import { getApiEndpoint } from '@/features/auth/auth-endpoint';
import type { ReportReason, ReportStatus } from '@/features/reports/report-api';

export type ChatRoom = {
  roomId: number;
  roomType: 'GROUP' | 'OFFICIAL';
  groupName: string;
  groupId?: number | null;
  matchRequestId?: number | null;
  profileImageKey?: string | null;
  unreadCount: number;
  participantCount: number;
  participants: { nickname: string | null }[];
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
};

export type ChatMessage = {
  id: number;
  senderUserId?: number | null;
  content: string;
  createdAt: string;
  unreadParticipantCount?: number;
  imageCount: number;
  deleted?: boolean;
  isMine?: boolean;
  canDelete?: boolean;
  senderBlocked?: boolean;
};

export type OutgoingMessage = { clientMessageId: string; content: string };
export type OutgoingPhotos = { clientMessageId: string; photos: readonly Blob[] };
export type ChatReportReason = ReportReason;
export type ChatReportStatus = ReportStatus;

export class ChatRequestError extends Error {
  constructor(readonly status: number, readonly code?: string) {
    super('Chat request failed');
  }
}

async function request(token: string, path: string, method?: 'POST' | 'PUT' | 'DELETE', body?: string | FormData,
  signal?: AbortSignal) {
  const url = getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL, path);
  if (!url) throw new Error('Missing chat endpoint');
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort);
  const multipart = body instanceof FormData;
  const timeout = setTimeout(() => controller.abort(), multipart ? 90_000 : 12_000);
  try {
    const send = multipart ? expoFetch : fetch;
    const response = await send(url, {
      method,
      body,
      credentials: 'omit',
      headers: typeof body === 'string'
        ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
        : { Authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) {
      const error: { code?: unknown } | null = await response.json().catch(() => null);
      throw new ChatRequestError(response.status, typeof error?.code === 'string' ? error.code : undefined);
    }
    return response.status === 204 ? undefined : await response.json();
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

export function listChatRooms(token: string, signal?: AbortSignal): Promise<ChatRoom[]> {
  return request(token, 'chat-rooms', undefined, undefined, signal);
}

export async function refreshChatView(token: string, roomId: number, viewId: string) {
  await request(token, `chat-rooms/${roomId}/views/${viewId}`, 'PUT');
}

export async function clearChatView(token: string, viewId: string) {
  await request(token, `chat-rooms/views/${viewId}`, 'DELETE');
}

export function listChatMessages(token: string, roomId: number, cursor?: string, signal?: AbortSignal):
  Promise<{ messages: ChatMessage[]; nextCursor: string | null; firstUnreadMessageId?: number | null }> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return request(token, `chat-rooms/${roomId}/messages${query}`, undefined, undefined, signal);
}

export function syncChatMessages(token: string, roomId: number, afterMessageId: number, knownMessageIds: number[],
  signal?: AbortSignal):
  Promise<{ messages: ChatMessage[]; nextAfterMessageId: number | null; deletedMessageIds?: number[] }> {
  const query = new URLSearchParams({ afterMessageId: String(afterMessageId) });
  if (knownMessageIds.length) query.set('knownMessageIds', knownMessageIds.join(','));
  return request(token, `chat-rooms/${roomId}/messages/sync?${query}`, undefined, undefined, signal);
}

export function searchChatMessages(token: string, roomId: number, keyword: string, cursor?: string):
  Promise<{ messages: ChatMessage[]; nextCursor: string | null }> {
  const query = new URLSearchParams({ keyword });
  if (cursor) query.set('cursor', cursor);
  return request(token, `chat-rooms/${roomId}/messages/search?${query}`);
}

export function getChatSearchSource(token: string, roomId: number, messageId: number): Promise<ChatMessage> {
  return request(token, `chat-rooms/${roomId}/messages/${messageId}`);
}

export async function deleteChatMessage(token: string, roomId: number, messageId: number) {
  await request(token, `chat-rooms/${roomId}/messages/${messageId}`, 'DELETE');
}

export function listReinviteCandidates(token: string, roomId: number):
  Promise<{ userId: number; nickname: string | null }[]> {
  return request(token, `chat-rooms/${roomId}/reinvite-candidates`);
}

export async function reinviteChatMember(token: string, roomId: number, userId: number) {
  await request(token, `chat-rooms/${roomId}/participants/${userId}`, 'PUT');
}

export function previewOfficialChatLeave(token: string, roomId: number): Promise<{ closesRoom: boolean }> {
  return request(token, `chat-rooms/${roomId}/participants/me/leave-preview`);
}

export async function leaveOfficialChat(token: string, roomId: number, expectedClosure: boolean) {
  await request(token, `chat-rooms/${roomId}/participants/me?expectedClosure=${expectedClosure}`, 'DELETE');
}

export function reportChatMessage(token: string, roomId: number, messageId: number, reason: ChatReportReason,
  description: string): Promise<ChatReportStatus> {
  return request(token, `chat-rooms/${roomId}/messages/${messageId}/reports`, 'POST',
    JSON.stringify({ reason, description: description.trim() || null }));
}

export function getChatReportStatus(token: string, reportId: number): Promise<ChatReportStatus> {
  return request(token, `users/me/reports/${reportId}`);
}

function sendChatMessage(token: string, roomId: number, message: OutgoingMessage | OutgoingPhotos):
  Promise<ChatMessage> {
  if ('content' in message) {
    return request(token, `chat-rooms/${roomId}/messages`, 'POST', JSON.stringify(message))
      .then((sent) => ({ ...sent, imageCount: 0, isMine: true, canDelete: true, deleted: false }));
  }

  const form = new FormData();
  form.append('clientMessageId', message.clientMessageId);
  message.photos.forEach((photo, index) => {
    form.append('photos', photo, `${index + 1}.${photo.type === 'image/png' ? 'png' : 'jpg'}`);
  });
  return request(token, `chat-rooms/${roomId}/photo-messages`, 'POST', form)
    .then((sent) => ({ ...sent, content: '', isMine: true, canDelete: true, deleted: false }));
}

export async function sendChatMessageWithRetry(token: string, roomId: number, message: OutgoingMessage | OutgoingPhotos) {
  try {
    return await sendChatMessage(token, roomId, message);
  } catch (error) {
    if (!canRetrySend(error)) throw error;
    return sendChatMessage(token, roomId, message);
  }
}

export function chatPhotoEndpoint(roomId: number, messageId: number, position: number) {
  return getApiEndpoint(process.env.EXPO_PUBLIC_API_BASE_URL,
    `chat-rooms/${roomId}/messages/${messageId}/photos/${position}`);
}

export async function markChatRead(token: string, roomId: number, messageId: number, signal?: AbortSignal) {
  await request(token, `chat-rooms/${roomId}/read-position`, 'PUT', JSON.stringify({ messageId }), signal);
}

export function isUnavailableRoom(error: unknown) {
  return error instanceof ChatRequestError &&
    (error.status === 403 || (error.status === 404 && (!error.code || error.code === 'CHAT_ROOM_NOT_FOUND')));
}

export function canRetrySend(error: unknown) {
  return !(error instanceof ChatRequestError) || error.status >= 500;
}
