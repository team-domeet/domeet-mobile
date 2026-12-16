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
  const { session, refreshSession } = useMemberSession();
  const token = session?.type === 'authenticated' ? session.accessToken : null;
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const reload = useRef<(() => void) | null>(null);

  useFocusEffect(useCallback(() => {
    if (!token) return;
    let active = true;
    let running = false;
    reload.current = () => {
      if (running) return;
      running = true;
      setLoading(true);
      setFailed(false);
      listChatRooms(token).then((results) => {
        if (active) setRooms(results);
      }).catch((error: unknown) => {
        if (!active) return;
        setRooms([]);
        setFailed(true);
        if (error instanceof ChatRequestError && error.status === 401) void refreshSession();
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
  }, [token, refreshSession]));

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen}>
        <ThemedText type="title" style={styles.heading}>채팅</ThemedText>
        {!token ? <ThemedText style={styles.heading}>로그인하면 채팅을 이용할 수 있어요.</ThemedText> : (
          <FlatList
            data={rooms}
            keyExtractor={(room) => String(room.roomId)}
            contentContainerStyle={styles.list}
            refreshing={loading}
            onRefresh={() => reload.current?.()}
            ListEmptyComponent={loading ? <ActivityIndicator /> : failed ? (
              <>
                <ThemedText accessibilityRole="alert">채팅 목록을 불러오지 못했어요.</ThemedText>
                <Button title="다시 시도" onPress={() => reload.current?.()} />
              </>
            ) : <ThemedText>참여 중인 채팅방이 없어요.</ThemedText>}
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
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  heading: { padding: Spacing.four },
  list: { padding: Spacing.four, paddingBottom: BottomTabInset + Spacing.four, gap: Spacing.three },
  room: { borderRadius: Spacing.three, padding: Spacing.four, gap: Spacing.one },
});
