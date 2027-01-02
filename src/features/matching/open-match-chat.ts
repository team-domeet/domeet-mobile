import { router } from 'expo-router';

import { listChatRooms } from '@/features/chat/chat-api';

/** 매칭 요청의 공식 채팅방을 연다. 방을 찾지 못하면 채팅 목록의 매칭 그룹 탭으로 보낸다. */
export async function openMatchChat(token: string, matchRequestId: number, signal?: AbortSignal) {
  const rooms = await listChatRooms(token, signal).catch(() => []);
  const room = rooms.find((item) => item.roomType === 'OFFICIAL' && item.matchRequestId === matchRequestId);
  if (signal?.aborted) return;
  if (room) {
    router.push({ pathname: '/chat-rooms/[id]', params: { id: room.roomId, title: room.groupName, roomType: room.roomType } });
  } else {
    router.push({ pathname: '/chat', params: { tab: 'OFFICIAL', at: String(Date.now()) } });
  }
}
