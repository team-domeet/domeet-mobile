import { Redirect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { useMemberSession } from '@/features/auth/member-session';
import { ChatRoomScreen } from '@/features/chat/chat-room-screen';

export default function ChatRoomRoute() {
  const { id, title, roomType } = useLocalSearchParams<{ id: string; title?: string; roomType?: string }>();
  const { session, refreshSession } = useMemberSession();
  const onExpired = useCallback(() => void refreshSession(), [refreshSession]);
  const roomId = Number(id);
  if (session?.type !== 'authenticated') return <Redirect href="/" />;
  if (!/^[1-9][0-9]*$/.test(id ?? '') || !Number.isSafeInteger(roomId)) return <Redirect href="/chat" />;
  return <ChatRoomScreen key={roomId} roomId={roomId} title={title} token={session.accessToken}
    official={roomType === 'OFFICIAL'} onExpired={onExpired} />;
}
