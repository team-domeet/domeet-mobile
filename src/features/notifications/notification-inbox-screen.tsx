import { Link, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Button, FlatList, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { ChatRequestError, listChatRooms } from '@/features/chat/chat-api';

import { listNotifications, markNotificationRead, NotificationRequestError, type InboxNotification } from './notification-api';
import { NotificationVoteSummary } from './notification-vote-summary';
import { PushPermissionAction } from './push-permission-action';
import { PushPreferenceAction } from './push-preference-action';

type Props = { token: string; onExpired: () => void };

export function NotificationInboxScreen({ token, onExpired }: Props) {
  const router = useRouter();
  const [items, setItems] = useState<InboxNotification[]>([]);
  const [beforeId, setBeforeId] = useState<number | null>(null);
  const [selected, setSelected] = useState<InboxNotification | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);

  const run = useCallback(async (action: (signal: AbortSignal) => Promise<void>, failure: string) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      await action(controller.signal);
    } catch (cause) {
      if (controller.signal.aborted) return;
      if ((cause instanceof NotificationRequestError || cause instanceof ChatRequestError) && cause.status === 401) {
        onExpired();
      } else {
        setError(failure);
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }, [onExpired]);

  const load = useCallback((cursor?: number) => run(async (signal) => {
    const page = await listNotifications(token, cursor, signal);
    if (signal.aborted) return;
    setItems((previous) => {
      if (cursor === undefined) return page.notifications;
      const known = new Set(previous.map((item) => item.id));
      return [...previous, ...page.notifications.filter((item) => !known.has(item.id))];
    });
    setBeforeId(page.nextBeforeId);
    setLoaded(true);
  }, '알림을 불러오지 못했어요. 다시 시도해 주세요.'), [run, token]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => {
      request.current?.abort();
      request.current = null;
      setSelected(null);
    };
  }, [load]));

  function open(item: InboxNotification) {
    void run(async (signal) => {
      if (!item.readAt) {
        try {
          await markNotificationRead(token, item.id, signal);
        } catch (cause) {
          if (signal.aborted) return;
          if (!(cause instanceof NotificationRequestError) || cause.status !== 404) throw cause;
          setItems((previous) => previous.filter((entry) => entry.id !== item.id));
          setError('이 알림은 더 이상 볼 수 없어요.');
          return;
        }
        if (signal.aborted) return;
        const readItem = { ...item, readAt: new Date().toISOString() };
        setItems((previous) => previous.map((entry) => entry.id === item.id ? readItem : entry));
        setSelected(readItem);
      } else {
        setSelected(item);
      }
    }, '알림을 열지 못했어요. 다시 시도해 주세요.');
  }

  function openChatRoom(roomId: number) {
    void run(async (signal) => {
      const rooms = await listChatRooms(token, signal);
      if (signal.aborted) return;
      const room = rooms.find((candidate) => candidate.roomId === roomId);
      if (!room) {
        setSelected((item) => item ? { ...item, chatRoomId: null } : item);
        setError('이 알림에 연결된 채팅방에 들어갈 수 없어요.');
        return;
      }
      router.push({ pathname: '/chat-rooms/[id]', params: { id: String(room.roomId), roomType: room.roomType, title: room.groupName } });
    }, '채팅방을 확인하지 못했어요. 다시 시도해 주세요.');
  }

  return (
    <ThemedView style={styles.screen}>
      <SafeAreaView style={styles.screen}>
        <ThemedView style={styles.section}>
          <Link href="/home" dismissTo><ThemedText type="link">홈</ThemedText></Link>
          <ThemedText type="subtitle">알림함</ThemedText>
          {!selected && <>
            <PushPreferenceAction token={token} onExpired={onExpired} />
            <PushPermissionAction />
          </>}
          {!!error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
          {!!error && !selected && <Button title="목록 다시 불러오기" onPress={() => void load()} />}
        </ThemedView>
        {selected ? (
          <ScrollView contentContainerStyle={styles.section}>
            <ThemedText type="smallBold">{selected.title}</ThemedText>
            <ThemedText>{selected.body}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{new Date(selected.createdAt).toLocaleString()}</ThemedText>
            {selected.sanctionId && selected.type.startsWith('SANCTION_') && (
              <Link href={{ pathname: '/sanction-appeal/[id]', params: { id: String(selected.sanctionId) } }}>
                <ThemedText type="link">이의제기 및 처리 상태 확인</ThemedText>
              </Link>
            )}
            {selected.chatRoomId ? (
              <Button title="채팅방 열기" disabled={busy} onPress={() => openChatRoom(selected.chatRoomId!)} />
            ) : (selected.type === 'CHAT_ROOM_CLOSED' || selected.type === 'CHAT_REINVITED' ||
              selected.type === 'CHAT_NEW_MESSAGE' || selected.type === 'MATCH_SUCCEEDED') && (
              <>
                <ThemedText>이 알림에 연결된 채팅방에 들어갈 수 없어요.</ThemedText>
                <Link href="/chat" dismissTo><ThemedText type="link">채팅 목록</ThemedText></Link>
              </>
            )}
            {selected.matchRequestId ? (
              <>
                <NotificationVoteSummary key={selected.matchRequestId} token={token}
                  matchRequestId={selected.matchRequestId} onExpired={onExpired} />
                <Link href={{ pathname: '/match-votes/[id]', params: { id: String(selected.matchRequestId) } }}>
                  <ThemedText type="link">매칭 투표 현황 열기</ThemedText>
                </Link>
              </>
            ) :
              (selected.type === 'MATCH_VOTING_STARTED' || selected.type === 'MATCH_VOTING_REMINDER') && (
                <ThemedText>이 알림에 연결된 투표를 열 수 없어요.</ThemedText>
              )}
            <Button title="알림 목록" onPress={() => setSelected(null)} />
          </ScrollView>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.section}
            refreshing={busy}
            onRefresh={() => void load()}
            ListEmptyComponent={busy && !loaded ? <ActivityIndicator accessibilityLabel="알림 불러오는 중" /> : loaded && !error ? (
              <ThemedText>알림이 없어요.</ThemedText>
            ) : undefined}
            ListFooterComponent={beforeId !== null ? (
              <Button title="이전 알림 보기" disabled={busy} onPress={() => void load(beforeId)} />
            ) : undefined}
            renderItem={({ item }) => (
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => open(item)}>
                <ThemedView type={item.readAt ? 'backgroundElement' : 'backgroundSelected'} style={styles.item}>
                  <ThemedText type="smallBold">{item.title}{!item.readAt && ' · 미확인'}</ThemedText>
                  <ThemedText numberOfLines={2}>{item.body}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">{new Date(item.createdAt).toLocaleString()}</ThemedText>
                </ThemedView>
              </Pressable>
            )}
          />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  section: { padding: Spacing.four, gap: Spacing.three },
  item: { padding: Spacing.three, gap: Spacing.one, borderRadius: Spacing.three },
});
