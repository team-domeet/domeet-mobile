import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Button, FlatList, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useMemberSession } from '@/features/auth/member-session';

import { ChatRequestError, listChatRooms, type ChatRoom } from './chat-api';

export function ChatListScreen() {
  const { session, refreshSession, refreshStatus } = useMemberSession();
  const token = session?.type === 'authenticated' ? session.accessToken : null;

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen}>
        <ThemedText type="title" style={styles.heading}>채팅</ThemedText>
        {token ? <ChatRooms key={token} token={token} onExpired={refreshSession} /> :
          refreshStatus === 'pending' ? <ActivityIndicator accessibilityLabel="로그인 상태 확인 중" /> :
            refreshStatus === 'failed' ? (
              <ThemedView style={styles.status}>
                <ThemedText accessibilityRole="alert">로그인 상태를 확인하지 못했어요.</ThemedText>
                <Button title="다시 시도" onPress={() => void refreshSession()} />
              </ThemedView>
            ) : <ThemedText style={styles.heading}>로그인하면 채팅을 이용할 수 있어요.</ThemedText>}
      </SafeAreaView>
    </ThemedView>
  );
}

function ChatRooms({ token, onExpired }: { token: string; onExpired: () => Promise<void> }) {
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const reload = useRef<(() => void) | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    let running = false;
    reload.current = () => {
      if (running) return;
      running = true;
      setLoading(true);
      setFailed(false);
      listChatRooms(token).then((results) => {
        if (!active) return;
        setRooms(results);
        setLoaded(true);
      }).catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ChatRequestError && (error.status === 401 || error.status === 403)) {
          setRooms([]);
          setLoaded(false);
          if (error.status === 401) {
            void onExpired();
            return;
          }
        }
        setFailed(true);
      }).finally(() => {
        running = false;
        if (active) setLoading(false);
      });
    };
    reload.current();
    return () => {
      active = false;
      reload.current = null;
    };
  }, [token, onExpired]));

  return (
    <>
      {failed && (
        <ThemedView style={styles.status}>
          <ThemedText accessibilityRole="alert">채팅 목록을 불러오지 못했어요.</ThemedText>
          <Button title="다시 시도" onPress={() => reload.current?.()} />
        </ThemedView>
      )}
      <FlatList
        data={rooms}
        keyExtractor={(room) => String(room.roomId)}
        contentContainerStyle={styles.list}
        refreshing={loaded && loading}
        onRefresh={() => reload.current?.()}
        ListEmptyComponent={failed ? undefined : loaded ? <ThemedText>참여 중인 채팅방이 없어요.</ThemedText>
          : <ActivityIndicator accessibilityLabel="채팅 목록 불러오는 중" />}
        renderItem={({ item }) => (
          <Link href={{ pathname: '/chat-rooms/[id]', params: {
            id: item.roomId, title: item.groupName, roomType: item.roomType,
          } }} asChild>
            <Pressable accessibilityRole="link">
              <ThemedView type="backgroundElement" style={styles.room}>
                <ThemedText type="smallBold">{item.groupName}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {item.roomType === 'GROUP' ? '우리 그룹' : '공식 매칭'} · {item.participantCount}명
                </ThemedText>
                <ThemedText type="small" numberOfLines={1}>
                  {item.participants.map((member) => member.nickname).filter(Boolean).join(', ')}
                </ThemedText>
                <ThemedText numberOfLines={1}>{item.lastMessagePreview ?? '아직 메시지가 없어요.'}</ThemedText>
                {!!item.lastMessageAt && <ThemedText type="small">{new Date(item.lastMessageAt).toLocaleString()}</ThemedText>}
                {item.unreadCount > 0 && <ThemedText type="smallBold">안 읽은 메시지 {item.unreadCount}개</ThemedText>}
              </ThemedView>
            </Pressable>
          </Link>
        )}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  heading: { padding: Spacing.four },
  status: { paddingHorizontal: Spacing.four, gap: Spacing.two },
  list: { padding: Spacing.four, paddingBottom: BottomTabInset + Spacing.four, gap: Spacing.three },
  room: { borderRadius: Spacing.three, padding: Spacing.four, gap: Spacing.one },
});
